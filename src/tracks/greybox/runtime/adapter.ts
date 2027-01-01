/**
 * Adapter from the greybox KartWorld and layout to the engine's TrackDef / TrackRuntime.
 * Pure and Node-safe. Depends only on the layout/types.ts shapes and KartWorld.
 *
 * LAUNCHES: exactly one path carries ramp launches, never both.
 *   Default (`def.params.launchPath = 'ground'`): groundAt() reports `trickable` and `launch` on ramp
 *   surfaces, and the controller launches when it leaves that ground (`launch` 0 = ballistic only).
 *   rampAt() then always returns null, so a controller that fires rampAt instantly and also honours
 *   ground launches cannot launch twice. def.ramps still describes every ramp for AI and tools.
 *   Opt-in (`def.params.launchPath = 'rampAt'`) for controllers that only know instant ramps: groundAt()
 *   omits trickable/launch and rampAt() fires in a short strip at each ramp's lip.
 *
 * Boost and glide pads appear both as ground surfaces ('boost' / 'glide', with zoneId) and as
 * boostPadAt() / glideZoneAt() hits for the same zone. Consumers should act on one of them.
 */
import { pointInRing } from '../../../core/geo';
import { clamp, forwardX, forwardZ, headingFrom, type Vec3 } from '../../../core/math';
import { tuning } from '../../../sim/kart/tuning';
import { makeGroundHit, makeWallHits, type Pose as KartPose, type RailHit as KartRailHit } from '../../../sim/kart/types';
import type {
  BoostPadDef, Checkpoint, CollisionProvider, GlideZoneDef, GroundHit, PickupDef, Pose, RacingLineDef, RailDef, RailHit,
  RampDef, RoutePoint, RouteSample, ShortcutDef, TrackDef, TrackRuntime, WallHit, WallRideZoneDef, WaterZoneDef, ZoneShape,
} from '../../../sim/trackTypes';
import type { GreyboxTrack, RoadSample, WallDesc } from '../layout/types';
import { buildRoutes, endS, locate, nextOf, offroadOf, surfaceOf, type Loc, type Route } from './routes';

export interface GreyboxRuntime extends TrackRuntime {
  /** The native greybox, for a controller that drives KartWorld directly. */
  readonly source: GreyboxTrack;
}

const LIP = 1.5;
const PICKUP_HEIGHT = 1;
const NO_FLOW: Vec3 = { x: 0, y: 0, z: 0 };
const toPose = (p: KartPose): Pose => ({ pos: { x: p.x, y: p.y, z: p.z }, heading: p.heading });

/** Oriented box between two centre-line points. */
function spanBox(a: Vec3, b: Vec3, width: number, halfH = 2.5): ZoneShape {
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  return { box: { center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }, half: { x: width / 2, y: halfH + Math.abs(b.y - a.y) / 2, z: len / 2 }, heading: headingFrom(b.x - a.x, b.z - a.z) } };
}
const ahead = (p: Vec3, h: number, d: number, up = 0): Vec3 => ({ x: p.x + forwardX(h) * d, y: p.y + up, z: p.z + forwardZ(h) * d });

function inBox(z: ZoneShape, p: Vec3): boolean {
  if (!z.box) return false;
  const { center: c, half, heading } = z.box;
  const dx = p.x - c.x, dz = p.z - c.z, co = Math.cos(heading), si = Math.sin(heading);
  return Math.abs(dx * co - dz * si) <= half.x && Math.abs(dx * si + dz * co) <= half.z && Math.abs(p.y - c.y) <= half.y;
}

function distToLine(pts: Vec3[], p: Vec3): number {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dz = b.z - a.z;
    const f = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    best = Math.min(best, Math.hypot(p.x - a.x - dx * f, p.z - a.z - dz * f));
  }
  return best;
}

/** Contiguous runs of segments matching `pred`, as [first, end] sample indices (end may equal n). */
function runs(r: Route, pred: (c: RoadSample) => boolean): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < r.segs; i++) {
    if (!pred(r.S[i])) continue;
    const k = out[out.length - 1];
    if (k && k[1] === i) k[1] = i + 1; else out.push([i, i + 1]);
  }
  return out;
}

interface Meta {
  lip: ZoneShape;
  instant: RampDef;
}

function describe(src: GreyboxTrack) {
  const { layout, world } = src;
  const R = buildRoutes(layout);
  const { main } = R;
  const g = makeGroundHit();
  const loc = (r: Route, i: number): Loc => ({ route: r, i: Math.min(i, r.segs - 1), f: i >= r.segs ? 1 : 0, lateral: 0, dist: 0 });

  const points = (r: Route): RoutePoint[] => {
    const out: RoutePoint[] = [];
    let last = -Infinity;
    let prevKey = '';
    for (let i = 0; i < r.n; i++) {
      const c = r.S[i];
      const walls = c.wallL ? (c.wallR ? 'both' : 'left') : c.wallR ? 'right' : 'none';
      const k = `${walls}${c.solid}${c.surface}${!!c.ramp}`;
      const before = r.S[(i + 1) % r.n];
      const changes = before.solid !== c.solid || !!before.ramp !== !!c.ramp;
      if (k === prevKey && !changes && c.s - last < 8 && (r.loop || i < r.n - 1)) continue;
      last = c.s; prevKey = k;
      const pt: RoutePoint = { x: c.pos.x, y: c.pos.y, z: c.pos.z, width: c.halfWidth * 2, surface: surfaceOf(c.surface), walls, shoulder: Math.max(c.shoulderL, c.shoulderR) };
      // Positive bank raises the right edge, i.e. lowers the left.
      if (Math.abs(c.left.y) > 1e-3) pt.bank = Math.asin(clamp(-c.left.y, -1, 1));
      if (!c.solid) pt.gap = true;
      const tags: string[] = c.ramp ? ['ramp'] : [];
      if (r === main) for (const f of layout.features) if (c.s >= f.s0 && c.s < f.s1) tags.push(f.kind);
      if (tags.length) pt.tags = [...new Set(tags)];
      out.push(pt);
    }
    return out;
  };

  const ramps: RampDef[] = [];
  const rampMeta: Meta[] = [];
  const addRamp = (id: string, foot: Vec3, top: Vec3, width: number, launch: number, glide = false) => {
    const def: RampDef = { id, shape: spanBox(foot, top, width), launch, trickable: true, ...(glide ? { glide } : {}) };
    const len = Math.hypot(top.x - foot.x, top.z - foot.z) || 1;
    const u = Math.max(0, 1 - LIP / len);
    const from = { x: foot.x + (top.x - foot.x) * u, y: foot.y + (top.y - foot.y) * u, z: foot.z + (top.z - foot.z) * u };
    const slope = (top.y - foot.y) / len;
    ramps.push(def);
    rampMeta.push({ lip: spanBox(from, top, width), instant: { ...def, launch: launch > 0 ? launch : Math.max(2, slope * tuning.speed.topSpeed) } });
  };
  for (const d of layout.ramps) addRamp(d.id, d, ahead(d, d.heading, d.length, d.height), d.width, d.launch);

  const boostPads: BoostPadDef[] = [];
  const glideZones: GlideZoneDef[] = [];
  for (const p of layout.pads) {
    const shape: ZoneShape = { box: { center: { x: p.x, y: p.y, z: p.z }, half: { x: p.width / 2, y: 2.5, z: p.length / 2 }, heading: p.heading } };
    if (p.kind === 'boostPad') boostPads.push({ id: p.id, shape, duration: tuning.boost.padDuration });
    else {
      const under = world.ground(p.x, p.y, p.z, 1, g);
      glideZones.push({ id: p.id, shape, ...(under?.ramp && under.launch > 0 ? { launch: under.launch } : {}) });
    }
  }

  const water: WaterZoneDef[] = layout.water.map((w) => ({ id: w.id, y: w.y, shape: { polygon: w.outline.map(([x, z]) => [x, z] as const), minY: w.y - 5, maxY: w.y + 3 }, drivable: true }));

  // Surfaces baked into ribbons.
  const spanned: { route: string; a: number; b: number; def: WaterZoneDef | BoostPadDef | GlideZoneDef }[] = [];
  for (const r of R.all) {
    const span = (a: number, b: number): ZoneShape => ({ route: r.id, sStart: R.mainS(loc(r, a)), sEnd: b >= r.segs && r.loop ? r.len : R.mainS(loc(r, b)) });
    for (const [a, b] of runs(r, (c) => !!c.ramp && c.solid)) {
      const c = r.S[a], s = R.mainS(loc(r, a));
      const f = layout.features.find((q) => (q.kind === 'ramp' || q.kind === 'gap' || q.kind === 'glide') && s >= q.s0 - 5 && s <= q.s1);
      const id = f && !ramps.some((q) => q.id === f.id) ? f.id : `${r.id}-ramp-${a}`;
      addRamp(id, c.pos, nextOf(r, b - 1).pos, (c.halfWidth + Math.max(c.shoulderL, c.shoulderR)) * 2, c.launch ?? 0, c.surface === 'glidePad');
    }
    for (const [a, b] of runs(r, (c) => c.surface === 'water' && c.solid)) {
      const mid = r.S[(a + b) >> 1].pos;
      // A polygon already describes this stretch.
      if (water.some((w) => w.shape.polygon && Math.abs(w.y - mid.y) < 2 && pointInRing(mid.x, mid.z, w.shape.polygon))) continue;
      const def: WaterZoneDef = { id: `${r.id}-water-${a}`, y: r.S[a].pos.y, shape: span(a, b), drivable: true };
      water.push(def); spanned.push({ route: r.id, a: r.S[a].s, b: endS(r, b - 1), def });
    }
    for (const [a, b] of runs(r, (c) => c.surface === 'boostPad')) {
      const def: BoostPadDef = { id: `${r.id}-boost-${a}`, shape: span(a, b), duration: tuning.boost.padDuration };
      boostPads.push(def); spanned.push({ route: r.id, a: r.S[a].s, b: endS(r, b - 1), def });
    }
    for (const [a, b] of runs(r, (c) => c.surface === 'glidePad')) {
      const def: GlideZoneDef = { id: `${r.id}-glide-${a}`, shape: span(a, b), ...(r.S[a].launch ? { launch: r.S[a].launch } : {}) };
      glideZones.push(def); spanned.push({ route: r.id, a: r.S[a].s, b: endS(r, b - 1), def });
    }
  }

  const rails: RailDef[] = layout.rails.filter((q) => q.points.length > 1).map((q) => ({
    id: String(q.id), points: (q.closed ? [...q.points, q.points[0]] : q.points).map((p) => ({ ...p })), route: R.project(q.points[q.points.length >> 1]).route.id,
  }));

  const rideWalls: WallDesc[] = layout.walls.filter((w) => w.rideable && w.points.length > 1);
  const wallRides: WallRideZoneDef[] = rideWalls.map((w) => {
    const [p, q] = [w.points[0], w.points[w.points.length - 1]];
    const mid = w.points[w.points.length >> 1];
    const l = R.project(mid);
    let [s0, s1] = [R.mainS(locate(l.route, p)), R.mainS(locate(l.route, q))].sort((a, b) => a - b);
    if (s1 - s0 > R.main.len / 2) [s0, s1] = [s1, s0 + R.main.len];
    const side = l.lateral >= 0 ? 'left' : 'right';
    const inner = l.lateral - Math.sign(l.lateral || 1) * 5;
    const ys = w.points.map((v) => v.y);
    return { id: w.id, side, height: w.height, shape: { route: l.route.id, sStart: s0, sEnd: s1, lateralMin: Math.min(inner, l.lateral), lateralMax: Math.max(inner, l.lateral), minY: Math.min(...ys) - 1, maxY: Math.max(...ys) + w.height } };
  });

  const shortcuts: ShortcutDef[] = R.all.slice(1).map((r) => {
    const c = r.S[r.n >> 1];
    const gain = r.s1 - r.s0 - r.len;
    return { id: r.id, points: points(r), sStart: r.s0, sEnd: r.s1, requires: offroadOf(c.surface) > 0 ? 'boost' : 'none', gain, aiWeight: 0.2 };
  });

  // Pickups: layout coins, plus item rows on clear, fairly straight road.
  const pickups: PickupDef[] = (world.coins ?? layout.coins).map((c) => ({ kind: 'coin', pos: { x: c.x, y: c.y, z: c.z } }));
  const clear = (s: number) => {
    const l = R.at(main, s), c = main.S[l.i];
    if (!c.solid || c.ramp || Math.abs(c.left.y) > 0.08 || Math.abs(main.curv[l.i]) > 0.01 || c.surface !== 'road') return false;
    if (R.all.some((r) => r !== main && Math.abs(R.delta(r.s0, s)) < 30)) return false;
    for (const f of [-20, -10, 0, 10, 20]) {
      const p = R.point(R.at(main, s + f), 0);
      const h = world.ground(p.x, p.y, p.z, 3, g);
      if (!h || h.ramp || h.surface !== 'road' || Math.abs(h.y - p.y) > 0.3) return false;
      if (layout.coins.some((k) => Math.hypot(k.x - p.x, k.z - p.z) < 12)) return false;
    }
    return !layout.ramps.some((k) => Math.hypot(k.x - c.pos.x, k.z - c.pos.z) < 40);
  };
  const rows = main.len > 1200 ? 3 : 2;
  for (let k = 0; k < rows; k++) {
    const want = (main.len * (k + 0.35)) / rows;
    let s = want;
    for (let d = 0; d < 200; d += 5) {
      if (clear(want + d)) { s = want + d; break; }
      if (clear(want - d)) { s = want - d; break; }
    }
    const l = R.at(main, s), hw = main.S[l.i].halfWidth;
    for (const o of [-0.66, -0.22, 0.22, 0.66]) {
      const p = R.point(l, o * hw);
      pickups.push({ kind: 'itemBox', row: `row-${k + 1}`, pos: { x: p.x, y: p.y + PICKUP_HEIGHT, z: p.z } });
    }
  }

  return { R, main: { id: main.id, points: points(main) }, shortcuts, ramps, rampMeta, boostPads, glideZones, water, spanned, rails, rideWalls, wallRides, pickups };
}

const described = new WeakMap<GreyboxTrack, ReturnType<typeof describe>>();
const dataFor = (src: GreyboxTrack) => {
  let d = described.get(src);
  if (!d) described.set(src, (d = describe(src)));
  return d;
};

export function greyboxTrackDef(src: GreyboxTrack): TrackDef {
  const d = dataFor(src);
  return {
    id: 'greybox',
    name: src.layout.name,
    description: 'Handling test course.',
    layout: src.layout.ribbons[0].closed ? 'circuit' : 'sprint',
    laps: tuning.stage.laps,
    version: '1',
    main: d.main,
    shortcuts: d.shortcuts,
    spawn: src.layout.spawns.map(toPose),
    boostPads: d.boostPads,
    ramps: d.ramps,
    rails: d.rails,
    wallRides: d.wallRides,
    glideZones: d.glideZones,
    water: d.water,
    pickups: d.pickups,
    killY: src.world.killY,
    inCity: false,
    stub: true,
    params: { launchPath: 'ground' },
    createRuntime: (def, extra) => createGreyboxRuntime(src, def, extra),
  };
}

/** Local rail queries for worlds that don't provide them. */
function railHit(rail: RailDef, rs: number): KartRailHit {
  const acc = railLen(rail);
  const L = acc[acc.length - 1];
  rs = clamp(rs, 0, L);
  let i = 0;
  while (i < acc.length - 2 && acc[i + 1] < rs) i++;
  const a = rail.points[i], b = rail.points[i + 1], l = acc[i + 1] - acc[i] || 1, f = (rs - acc[i]) / l;
  const dir = { x: (b.x - a.x) / l, y: (b.y - a.y) / l, z: (b.z - a.z) / l };
  return { id: Number(rail.id), s: rs, length: L, dir, pos: { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f } };
}
const accCache = new WeakMap<RailDef, number[]>();
function railLen(rail: RailDef): number[] {
  let acc = accCache.get(rail);
  if (!acc) {
    acc = [0];
    for (let i = 1; i < rail.points.length; i++) { const a = rail.points[i - 1], b = rail.points[i]; acc.push(acc[i - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)); }
    accCache.set(rail, acc);
  }
  return acc;
}
function nearestLocal(rails: RailDef[], p: Vec3, max: number): KartRailHit | null {
  let best: KartRailHit | null = null;
  for (const r of rails) {
    const acc = railLen(r);
    for (let i = 0; i + 1 < r.points.length; i++) {
      const a = r.points[i], b = r.points[i + 1], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const f = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / (dx * dx + dy * dy + dz * dz || 1), 0, 1);
      const d = Math.hypot(a.x + dx * f - p.x, a.y + dy * f - p.y, a.z + dz * f - p.z);
      if (d <= max) { max = d; best = railHit(r, acc[i] + (acc[i + 1] - acc[i]) * f); }
    }
  }
  return best;
}

export function createGreyboxRuntime(src: GreyboxTrack, def: TrackDef = greyboxTrackDef(src), extra: CollisionProvider[] = []): GreyboxRuntime {
  const { world } = src;
  const d = dataFor(src);
  const R = d.R;
  const gb = makeGroundHit();
  const wb = makeWallHits(12);
  const providers = extra.filter((c) => c.inRaces);
  const instant = def.params?.launchPath === 'rampAt';
  const railById = new Map(d.rails.map((r) => [r.id, r]));

  const sampleAt = (s: number, route?: string) => R.sample(R.at(R.find(route), s));
  const pointAt = (s: number, lateral = 0, route?: string) => R.point(R.at(R.find(route), s), lateral);
  const ground = (p: Vec3, up = 1.5) => world.ground(p.x, p.y, p.z, up, gb);
  /** Ground directly under a kart standing at p. */
  const touching = (p: Vec3) => {
    const h = ground(p);
    return h && Math.abs(p.y - h.y) < 1 ? h : null;
  };
  const zoneFor = <T extends { id: string; shape: ZoneShape }>(list: T[], p: Vec3, at?: RouteSample): T | null => {
    for (const z of list) if (inBox(z.shape, p)) return z;
    if (d.spanned.length) {
      const m = at ?? R.sample(R.project(p));
      const sp = d.spanned.find((q) => q.route === m.route && m.routeS >= q.a && m.routeS <= q.b && (list as unknown[]).includes(q.def));
      if (sp) return sp.def as unknown as T;
    }
    return list[0] ?? null;
  };

  const waterZone = (p: Vec3, y: number, at?: RouteSample): WaterZoneDef | null => {
    for (const z of d.water) if (z.shape.polygon && y >= z.shape.minY! && y <= z.shape.maxY! && pointInRing(p.x, p.z, z.shape.polygon)) return z;
    return zoneFor(d.water, p, at);
  };

  const rideFor = (p: Vec3): WallRideZoneDef | undefined => {
    let best: WallRideZoneDef | undefined, bd = Infinity;
    d.rideWalls.forEach((w, i) => { const x = distToLine(w.points, p); if (x < bd) { bd = x; best = d.wallRides[i]; } });
    return best;
  };

  const wallsAt = (p: Vec3, radius: number): WallHit[] => {
    const n = world.walls(p.x, p.y, p.z, radius, wb);
    const out: WallHit[] = [];
    for (let i = 0; i < n; i++) {
      const h = wb[i], dist = radius - h.depth;
      const w: WallHit = { point: { x: p.x - h.nx * dist, y: p.y, z: p.z - h.nz * dist }, normal: { x: h.nx, y: 0, z: h.nz }, depth: h.depth };
      if (h.rideable) { w.kind = 'rideable'; w.rideZone = rideFor(w.point)?.id ?? 'rideable'; }
      out.push(w);
    }
    for (const c of providers) { const w = c.wallAt?.(p, radius); if (w) out.push(w); }
    return out;
  };

  const toRail = (h: KartRailHit | null | undefined): RailHit | null => {
    const rail = h && railById.get(String(h.id));
    return h && rail ? { rail, railS: h.s, point: { ...h.pos }, tangent: { ...h.dir }, length: h.length } : null;
  };

  const L = R.main.len;
  const cAt = Array.isArray(def.checkpoints) ? def.checkpoints : Array.from({ length: def.checkpoints ?? Math.max(8, Math.round(L / 100)) }, (_, i) => {
    const s = (i * L) / (typeof def.checkpoints === 'number' ? def.checkpoints : Math.max(8, Math.round(L / 100)));
    let q = s;
    // Keep gates off gaps.
    for (let k = 0; i > 0 && k < 20 && !R.main.S[R.at(R.main, q).i].solid; k++) q += 3;
    return q;
  });
  const checkpoints: Checkpoint[] = cAt.map((s, index) => {
    const m = sampleAt(s);
    return { index, s: m.s, pos: m.center, heading: m.heading, halfWidth: m.halfWidth + Math.max(m.left?.runoff ?? 0, m.right?.runoff ?? 0) + 2 };
  });
  const racingLines: RacingLineDef[] = def.racingLines ?? [0, -0.4, 0.4].map((o, i) => {
    const n = Math.ceil(L / 10);
    return { id: `auto-${i}`, weight: 1, points: Array.from({ length: n }, (_, j) => { const l = R.at(R.main, (j * L) / n); return { ...R.point(l, o * R.main.S[l.i].halfWidth), s: R.mainS(l) }; }) };
  });

  return {
    source: src, def, length: L, loop: R.main.loop, checkpoints, racingLines,
    groundAt(pos, maxStep = 1.5, hint) {
      let other: GroundHit | null = null;
      for (const c of providers) { const h = c.groundAt?.(pos, maxStep); if (h && (!other || h.y > other.y)) other = h; }
      const h = ground(pos, maxStep);
      if (!h) return other;
      if (other && other.y > h.y) return other;
      const { y, surface, ramp, launch } = h;
      const out: GroundHit = {
        y, normal: { x: h.normal.x, y: h.normal.y, z: h.normal.z }, surface: surfaceOf(surface), offroad: offroadOf(surface),
        route: R.all.length > 1 ? R.project({ x: pos.x, y, z: pos.z }, hint?.s, hint?.route).route.id : R.main.id,
      };
      let zone: { id: string } | null = null;
      if (ramp) {
        if (!instant) { out.trickable = true; out.launch = launch; }
        zone = zoneFor(d.ramps, pos, hint);
      } else if (surface === 'boostPad') zone = zoneFor(d.boostPads, pos, hint);
      else if (surface === 'glidePad') zone = zoneFor(d.glideZones, pos, hint);
      else if (surface === 'water') zone = waterZone(pos, y, hint);
      if (zone) out.zoneId = zone.id;
      return out;
    },
    wallAt(pos, radius) {
      let best: WallHit | null = null;
      for (const w of wallsAt(pos, radius)) if (!best || w.depth > best.depth) best = w;
      return best;
    },
    wallsAt,
    project: (pos, hintS, hintRoute) => R.sample(R.project(pos, hintS, hintRoute)),
    sampleAt,
    pointAt,
    deltaS: R.delta,
    spawnPose(i) {
      const list = def.spawn ?? [];
      if (list.length) return { pos: { ...list[i % list.length].pos }, heading: list[i % list.length].heading };
      const m = sampleAt(L - 6 - i * 4);
      return { pos: m.center, heading: m.heading };
    },
    respawnPose(s) {
      const c = pointAt(s);
      return toPose(world.respawn(c.x, c.y, c.z));
    },
    boostPadAt(pos, at) {
      if (!d.boostPads.length) return null;
      return touching(pos)?.surface === 'boostPad' ? zoneFor(d.boostPads, pos, at) : null;
    },
    // See "LAUNCHES" at the top of this file.
    rampAt(pos) {
      if (!instant || !touching(pos)?.ramp) return null;
      return d.rampMeta.find((m) => inBox(m.lip, pos))?.instant ?? null;
    },
    hazardsAt: () => [],
    railNear: (pos, radius) => (!d.rails.length ? null : toRail(world.nearestRail ? world.nearestRail(pos.x, pos.y, pos.z, radius) : nearestLocal(d.rails, pos, radius))),
    railSample(id, rs) {
      const r = railById.get(id);
      if (!r) return null;
      return toRail(world.railAt ? world.railAt(Number(id), rs) : railHit(r, rs));
    },
    wallRideAt(pos) {
      for (let i = 0; i < d.rideWalls.length; i++) {
        const z = d.wallRides[i];
        if (pos.y >= z.shape.minY! && pos.y <= z.shape.maxY! && distToLine(d.rideWalls[i].points, pos) <= 5) return z;
      }
      return null;
    },
    glideZoneAt(pos, at) {
      if (!d.glideZones.length) return null;
      // The launch region holds a few metres above the pad so the take-off frame still sees it.
      const h = ground(pos);
      return h && h.surface === 'glidePad' && pos.y - h.y < 3 ? zoneFor(d.glideZones, pos, at) : null;
    },
    waterAt(pos) {
      if (!d.water.length) return null;
      const h = ground(pos);
      if (!h || h.surface !== 'water') return null;
      const z = waterZone(pos, h.y);
      return { y: h.y, flow: z?.flow ?? NO_FLOW, drivable: true, zoneId: z?.id };
    },
  };
}
