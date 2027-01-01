// Conversions between the engine TrackRuntime and gameplay's Course / KartWorld.
import type * as T from '../../trackTypes';
import type { SurfaceType } from '../../types';
import { buildCourse, type Course, type CourseFeature, type CourseFeatureKind, type CoursePoint, type EdgeKind, type RouteDesc, type RouteKind, type TraversalMode } from '../course';
import { flatWorld, makeGroundHit, makeWallHits, type CoinSpot, type KartWorld, type Pose, type RailHit, type SurfaceKind, type Vec3 } from '../kart';

export function toSurface(s: SurfaceType, offroad = 0): SurfaceKind {
  switch (s) {
    case 'grass': return 'grass'; case 'sand': return 'sand'; case 'dirt': return 'dirt'; case 'water': return 'water';
    case 'boost': return 'boostPad';
    case 'glide': return 'glidePad';
    default: return offroad > 0.7 ? 'grass' : offroad > 0.3 ? 'dirt' : offroad > 0 ? 'kerb' : 'road';
  }
}
const fromSurface = (s: SurfaceKind): SurfaceType => (s === 'road' ? 'asphalt' : s === 'boostPad' ? 'boost' : s === 'glidePad' ? 'glide' : s === 'kerb' ? 'concrete' : s);
const offroadOf = (s: SurfaceKind) => (s === 'sand' ? 1 : s === 'grass' ? 0.8 : s === 'dirt' ? 0.6 : 0);
export const toPose = (p: T.Pose): Pose => ({ x: p.pos.x, y: p.pos.y, z: p.pos.z, heading: p.heading });
export const fromPose = (p: Pose): T.Pose => ({ pos: { x: p.x, y: p.y, z: p.z }, heading: p.heading });

export function worldFromTrack(t: T.TrackRuntime): KartWorld {
  const q = { x: 0, y: 0, z: 0 };
  const rails = t.def.rails ?? [];
  const rail = (h: T.RailHit | null | undefined): RailHit | null =>
    h ? { id: Math.max(0, rails.findIndex((r) => r.id === h.rail.id)), s: h.railS, length: h.length, pos: h.point, dir: h.tangent } : null;
  const coins: CoinSpot[] = (t.def.pickups ?? []).filter((p) => p.kind === 'coin' || p.kind === 'guli').map((p, id) => {
    const g = t.groundAt(p.pos, 1);
    return { id, x: p.pos.x, y: g && p.pos.y - g.y < 0.3 ? g.y + 0.7 : p.pos.y, z: p.pos.z };
  });
  const w: KartWorld = {
    killY: t.def.killY ?? -200,
    coins,
    ground(x, y, z, maxUp, out) {
      q.x = x; q.y = y; q.z = z;
      let g = t.groundAt(q, maxUp);
      if (g && g.surface === 'void') g = null;
      const wat = t.def.water?.length ? t.waterAt?.(q) : null;
      if (wat && wat.y <= y + maxUp && (!g || wat.y >= g.y - 0.01)) {
        if (!wat.drivable) return null;
        out.y = wat.y; out.normal.x = 0; out.normal.y = 1; out.normal.z = 0; out.surface = 'water'; out.ramp = false; out.launch = 0;
        return out;
      }
      if (!g) return null;
      out.y = g.y;
      out.normal.x = g.normal.x; out.normal.y = g.normal.y; out.normal.z = g.normal.z;
      out.surface = toSurface(g.surface, g.offroad);
      out.ramp = !!g.trickable;
      out.launch = g.launch ?? 0;
      return out;
    },
    walls(x, y, z, r, out) {
      q.x = x; q.y = y; q.z = z;
      let n = 0;
      const put = (h: T.WallHit | null) => {
        if (!h || n >= out.length) return;
        const o = out[n++];
        o.nx = h.normal.x; o.nz = h.normal.z; o.depth = h.depth; o.rideable = !!h.rideZone;
      };
      if (t.wallsAt) for (const h of t.wallsAt(q, r)) put(h);
      else put(t.wallAt(q, r));
      return n;
    },
    respawn: (x, y, z) => toPose(t.respawnPose(t.project({ x, y, z }).s)),
    probe(x, y, z) {
      const m = t.project({ x, y, z }, undefined, t.def.main.id);
      return { s: m.s, length: t.length, offset: m.lateral, halfWidth: m.halfWidth, heading: m.heading, centre: m.center };
    },
    poseAt: (s, off) => ({ ...t.pointAt(s, off), heading: t.sampleAt(s).heading }),
  };
  if (rails.length) {
    w.nearestRail = (x, y, z, d) => rail(t.railNear?.({ x, y, z }, d));
    w.railAt = (id, s) => (rails[id] ? rail(t.railSample?.(rails[id].id, s)) : null);
  }
  return w;
}

const MODES = new Set(['road', 'water', 'air', 'glide', 'rail', 'wall', 'scripted']);
const KINDS = new Set(['alternate', 'shortcut', 'rail', 'wall', 'glide', 'hidden']);
const edgeKind = (k: string): EdgeKind => (k === 'wall' || k === 'drop' || k === 'verge' ? k : k === 'none' || k === 'open' ? 'drop' : 'verge');

export function courseFromTrack(t: T.TrackRuntime, opts: { autoPickups?: boolean } = {}): Course {
  const def = t.def;
  const world = worldFromTrack(t);
  const g = makeGroundHit(), wh = makeWallHits(4);
  const hinted = (r: T.RouteDef) => (m: T.RouteSample): CoursePoint => {
    const lx = -Math.cos(m.heading), lz = Math.sin(m.heading);
    const pt = (o: number) => [m.center.x + lx * o, m.center.y, m.center.z + lz * o] as const;
    let mode: TraversalMode | undefined = m.traversal && MODES.has(m.traversal) ? (m.traversal as TraversalMode) : undefined;
    const ground = world.ground(m.center.x, m.center.y, m.center.z, 1.5, g);
    const solid = !!ground && m.center.y - ground.y < 4;
    const surface = solid ? ground!.surface : toSurface(m.surface);
    if (!mode) {
      const gz = gzones.some((z) => z.sStart !== undefined && (z.route ?? def.main.id) === r.id && m.s >= z.sStart && m.s <= z.sEnd!);
      mode = gz && !solid ? 'glide' : !solid ? 'air' : surface === 'water' || (m.surface === 'water') ? 'water' : 'road';
    }
    const side = (sg: number, info?: T.EdgeInfo): [EdgeKind, number] => {
      if (info) return [edgeKind(info.kind), info.runoff ?? (info.kind === 'verge' ? 6 : 0)];
      if (!solid) return ['drop', 0];
      for (let d = 0; d <= 10; d += 2) {
        const [x, y, z] = pt(sg * (m.halfWidth + d));
        if (world.walls(x, y, z, 1.1, wh) > 0) return [d >= 4 ? 'verge' : 'wall', d];
        const h = world.ground(x, y, z, 2.5, g);
        if (!h || y - h.y > 4) return ['drop', d];
      }
      return ['verge', 10];
    };
    const [edgeL, runoffL] = side(1, m.left), [edgeR, runoffR] = side(-1, m.right);
    return { x: m.center.x, y: m.center.y, z: m.center.z, halfWidth: Math.max(1.5, m.halfWidth), edgeL, edgeR, runoffL, runoffR, surface: surface === 'boostPad' || surface === 'glidePad' ? 'road' : surface, mode };
  };
  const gzones = (def.glideZones ?? []).map((z) => z.shape);
  const sampleRoute = (r: T.RouteDef, a: number, b: number, closed: boolean, step = 4): CoursePoint[] => {
    const f = hinted(r), out: CoursePoint[] = [];
    const n = Math.max(3, Math.round((b - a) / step));
    for (let i = 0; i < (closed ? n : n + 1); i++) out.push(f(t.sampleAt(a + ((b - a) * i) / n, r.id)));
    return out;
  };
  const closed = t.loop;
  const grid = Array.from({ length: 12 }, (_, i) => toPose(t.spawnPose(i)));
  const branches: RouteDesc[] = (def.shortcuts ?? []).filter((c) => c.sEnd > c.sStart + 5 && c.points.length > 1).map((c) => {
    let kind: RouteKind = c.kind && KINDS.has(c.kind) ? (c.kind as RouteKind) : c.requires === 'rail' ? 'rail' : c.requires === 'glide' ? 'glide' : c.requires && c.requires !== 'none' ? 'shortcut' : 'alternate';
    if (c.aiWeight === 0) kind = 'hidden';
    const rail = (def.rails ?? []).findIndex((r) => r.route === c.id);
    const pts = sampleRoute(c, c.sStart, c.sEnd, false, 3);
    if (kind === 'rail' || kind === 'glide') for (let i = 2; i < pts.length - 2; i++) pts[i].mode = kind;
    return { id: c.id, kind, points: pts, p0: c.sStart, p1: c.sEnd, boosts: c.boosts ?? (c.requires === 'boost' || c.requires === 'item' ? 1 : 0), gain: c.gain, risk: c.risk ?? (c.requires === 'skill' ? 0.25 : undefined), capacity: c.capacity, aiWeight: c.aiWeight, railId: rail >= 0 ? rail : undefined };
  });
  const base = { id: def.id, name: def.name, version: def.version, closed, laps: def.laps, smooth: false, mainLength: t.length, evenMain: true, main: sampleRoute(def.main, 0, t.length, closed), branches, grid };
  const c = buildCourse({ ...base, pickups: [], startP: 0, finishP: closed ? undefined : Math.max(10, t.length - 8) }, world);
  c.track = t;
  c.checkpoints = t.checkpoints.map((p) => p.s);
  if (!closed) {
    c.startP = Math.max(0, Math.min(c.length * 0.5, Math.max(...grid.slice(0, 3).map((p) => c.locateOn(0, p.x, p.y, p.z).p)) + 4));
    if (typeof def.params?.startS === 'number') c.startP = def.params.startS;
    if (typeof def.params?.finishS === 'number') c.finishP = def.params.finishS;
    c.lapLength = c.finishP - c.startP;
    c.sectors = def.sectors?.length ? [...new Set(def.sectors)].filter((v) => v > c.startP && v < c.finishP).sort((a, b) => a - b) : [c.startP + c.lapLength / 3, c.startP + (2 * c.lapLength) / 3];
  }
  const ri = (id?: string) => Math.max(0, c.routes.findIndex((r) => r.id === id));

  c.rails = (def.rails ?? []).map((r, id) => ({ id, ref: r.id, points: r.points, length: r.points.reduce((a, p, i) => (i ? a + Math.hypot(p.x - r.points[i - 1].x, p.y - r.points[i - 1].y, p.z - r.points[i - 1].z) : 0), 0) }));
  const feat = (kind: CourseFeatureKind, ref: string, z: T.ZoneShape) => {
    let f: CourseFeature | null = null;
    if (z.sStart !== undefined && z.sEnd !== undefined) {
      const route = ri(z.route), s0 = c.routeS(route, z.sStart), s1 = c.routeS(route, z.sEnd);
      const hw = c.sampleAt(route, s0).halfWidth;
      const lo = Math.max(-hw, z.lateralMin ?? -hw), hi = Math.min(hw, z.lateralMax ?? hw);
      f = { kind, route, s0, s1: Math.max(s1, s0 + 1), offset: (lo + hi) / 2, halfWidth: Math.max(0.5, (hi - lo) / 2), ref };
    } else {
      let ctr: Vec3 | null = z.box?.center ?? null, len = z.box?.half.z ?? 3, wid = z.box?.half.x ?? 3;
      if (!ctr && z.polygon?.length) {
        const n = z.polygon.length;
        ctr = { x: z.polygon.reduce((a, p) => a + p[0], 0) / n, y: z.minY ?? 0, z: z.polygon.reduce((a, p) => a + p[1], 0) / n };
        const o = ctr;
        wid = len = Math.max(2, ...z.polygon.map((p) => Math.hypot(p[0] - o.x, p[1] - o.z))) * 0.8;
      }
      if (ctr) {
        const l = c.locate(ctr.x, z.box ? ctr.y : c.sampleAt(0, t.project({ ...ctr, y: c.sampleAt(0, 0).pos.y }).s).pos.y, ctr.z);
        f = { kind, route: l.route, s0: Math.max(0, l.s - len), s1: l.s + len, offset: l.offset, halfWidth: wid, ref };
      }
    }
    if (f) c.features.push(f);
    return f;
  };
  for (const z of def.boostPads ?? []) feat('boostPad', z.id, z.shape);
  for (const z of def.ramps ?? []) feat(z.glide ? 'glidePad' : 'ramp', z.id, z.shape);
  for (const z of def.glideZones ?? []) feat('glidePad', z.id, z.shape);
  for (const z of def.hazards ?? []) feat('hazard', z.id, z.shape);
  for (const z of def.wallRides ?? []) {
    const f = feat('wallRide', z.id, z.shape);
    if (f) { f.offset = (z.side === 'left' ? 1 : -1) * c.sampleAt(f.route, f.s0).halfWidth; f.halfWidth = 1; }
  }
  for (const r of c.rails) {
    if (r.points.length < 2) continue;
    const a = r.points[0], b = r.points[r.points.length - 1];
    const la = c.locate(a.x, a.y, a.z), lb = c.locateOn(la.route, b.x, b.y, b.z);
    c.features.push({ kind: 'rail', route: la.route, s0: la.s, s1: lb.s >= la.s ? lb.s : lb.s + c.length, offset: la.offset, halfWidth: 1, railId: r.id, ref: r.ref });
  }

  // Pickups grouped in rows.
  const boxes = (def.pickups ?? []).filter((p) => p.kind !== 'coin' && p.kind !== 'guli');
  const rows = new Map<string, number>();
  let auto = 1000;
  const located = boxes.map((b) => ({ b, l: c.locate(b.pos.x, b.pos.y, b.pos.z) })).sort((x, y) => x.l.p - y.l.p);
  let lastP = -1e9;
  const pk: NonNullable<Course['pickups']> = located.map(({ b, l }, id) => {
    let row: number;
    if (b.row !== undefined) { if (!rows.has(b.row)) rows.set(b.row, rows.size); row = rows.get(b.row)!; }
    else { if (l.p - lastP > 15) auto++; lastP = l.p; row = auto; }
    const h = world.ground(b.pos.x, b.pos.y, b.pos.z, 1, g);
    return { id, row, route: l.route, s: l.s, p: l.p, offset: l.offset, double: !!b.double, pos: { x: b.pos.x, y: h && b.pos.y - h.y < 0.4 ? h.y + 1 : b.pos.y, z: b.pos.z } };
  });
  c.pickups.length = 0;
  if (pk.length || opts.autoPickups === false) c.pickups.push(...pk);
  else {
    const n = Math.max(1, Math.round(c.lapLength / 450)), gap = c.lapLength / n;
    for (let r = 0; r < n; r++) {
      let s = c.startP + Math.min(220, gap * 0.45) + r * gap;
      for (let i = 0; i < 30 && c.sampleAt(0, s).mode !== 'road' && c.sampleAt(0, s).mode !== 'water'; i++) s -= 6;
      const m = Math.max(1, Math.min(7, Math.floor((c.sampleAt(0, s).halfWidth * 2 - 2) / 3) + 1));
      for (let i = 0; i < m; i++) {
        const offset = (i - (m - 1) / 2) * 3, p = c.poseAt(0, s, offset);
        c.pickups.push({ id: c.pickups.length, row: r, route: 0, s, p: s, offset, pos: { x: p.x, y: p.y + 1, z: p.z }, double: r > 0 && i === 1 });
      }
    }
  }
  return c;
}

const cache = new WeakMap<T.TrackDef, Course>();
/** Course for a runtime, reusing baked samples per definition. */
export function sharedCourse(t: T.TrackRuntime): Course {
  const own = owners.get(t);
  if (own) return own;
  let c = cache.get(t.def);
  if (!c) { c = courseFromTrack(t); cache.set(t.def, c); return c; }
  const world = worldFromTrack(t);
  return { ...c, track: t, world };
}
const owners = new WeakMap<T.TrackRuntime, Course>();

/** Expose a fixture Course as an engine TrackRuntime. */
export function trackFromCourse(c: Course): T.TrackRuntime {
  const w = c.world, g = makeGroundHit(), wh = makeWallHits(6);
  const rp = (q: Course['routes'][0]['samples'][0]): T.RoutePoint => ({ x: q.pos.x, y: q.pos.y, z: q.pos.z, width: q.halfWidth * 2, surface: fromSurface(q.surface) });
  const pads: T.BoostPadDef[] = c.features.filter((f) => f.kind === 'boostPad').map((f, i) => ({ id: `pad${i}`, shape: { route: c.routes[f.route].id, sStart: c.progressOf(f.route, f.s0), sEnd: c.progressOf(f.route, f.s1), lateralMin: f.offset - f.halfWidth, lateralMax: f.offset + f.halfWidth }, duration: 1 }));
  const gpad: T.RampDef[] = c.features.filter((f) => f.kind === 'glidePad').map((f, i) => ({ id: `glide${i}`, glide: true, launch: 6, shape: { route: c.routes[f.route].id, sStart: c.progressOf(f.route, f.s0), sEnd: c.progressOf(f.route, f.s1) } }));
  const rails: T.RailDef[] = c.rails.map((r) => ({ id: r.ref, points: r.points }));
  const def: T.TrackDef = {
    id: c.id, name: c.name, layout: c.closed ? 'circuit' : 'sprint', laps: c.laps, killY: w.killY,
    main: { id: 'main', points: c.routes[0].samples.map(rp) },
    shortcuts: c.routes.slice(1).map((r) => ({ id: r.id, sStart: r.p0, sEnd: r.p1, points: r.samples.map(rp), kind: r.kind, boosts: r.info.boosts, gain: r.info.gain, risk: r.info.risk, capacity: r.info.capacity })),
    spawn: c.grid.map(fromPose), boostPads: pads, ramps: gpad, rails,
  };
  const idx = (id?: string) => (id ? Math.max(0, c.routes.findIndex((r) => r.id === id)) : 0);
  const smp = (route: number, s: number, lateral: number): T.RouteSample => {
    const q = c.sampleAt(route, s), p = c.poseAt(route, s, 0);
    return { route: c.routes[route].id, s: c.progressOf(route, s), routeS: s, lateral, center: { x: p.x, y: p.y, z: p.z }, up: { x: 0, y: 1, z: 0 }, tangent: q.tangent, heading: p.heading, halfWidth: q.halfWidth, surface: fromSurface(q.surface), curvature: q.curvature, traversal: q.mode, left: { kind: q.edgeL, halfWidth: q.halfWidth, runoff: q.runoffL }, right: { kind: q.edgeR, halfWidth: q.halfWidth, runoff: q.runoffR } };
  };
  const n = Math.max(4, Math.round(c.lapLength / 80));
  const inZ = <Z extends { shape: T.ZoneShape }>(list: Z[], pos: Vec3) => {
    if (!list.length) return null;
    const l = c.locate(pos.x, pos.y, pos.z);
    return list.find(({ shape: z }) => idx(z.route) === l.route && l.p >= z.sStart! && l.p <= z.sEnd! && l.offset >= (z.lateralMin ?? -99) && l.offset <= (z.lateralMax ?? 99)) ?? null;
  };
  const hit = (h: RailHit | null | undefined): T.RailHit | null => (h && rails[h.id] ? { rail: rails[h.id], railS: h.s, point: h.pos, tangent: h.dir, length: h.length } : null);
  const t: T.TrackRuntime = {
    def, length: c.length, loop: c.closed, racingLines: [],
    checkpoints: Array.from({ length: n }, (_, index) => { const s = c.startP + ((index + 1) / n) * c.lapLength; const p = c.poseAt(0, s); return { index, s: c.closed ? s % c.length : s, pos: { x: p.x, y: p.y, z: p.z }, heading: p.heading, halfWidth: 14 }; }),
    groundAt(pos, maxStep = 1.5) {
      if (!w.ground(pos.x, pos.y, pos.z, maxStep, g)) return null;
      return { y: g.y, normal: g.normal.y === 1 ? UP : { ...g.normal }, surface: fromSurface(g.surface), offroad: offroadOf(g.surface), route: 'main', trickable: g.ramp, launch: g.launch };
    },
    wallsAt(pos, r) {
      const k = w.walls(pos.x, pos.y, pos.z, r, wh), out: T.WallHit[] = [];
      for (let i = 0; i < k; i++) out.push({ point: { ...pos }, normal: { x: wh[i].nx, y: 0, z: wh[i].nz }, depth: wh[i].depth, rideZone: wh[i].rideable ? 'wall' : undefined });
      return out;
    },
    wallAt: (pos, r) => t.wallsAt!(pos, r)[0] ?? null,
    project(pos, hintS, hintRoute) {
      const h = hintS === undefined ? null : ({ ...c.locateOn(idx(hintRoute), pos.x, pos.y, pos.z, c.routeS(idx(hintRoute), hintS)) });
      const l = c.locate(pos.x, pos.y, pos.z, h);
      return smp(l.route, l.s, l.offset);
    },
    sampleAt: (s, route) => smp(idx(route), c.routeS(idx(route), s), 0),
    pointAt(s, lat = 0, route) { const i = idx(route), p = c.poseAt(i, c.routeS(i, s), lat); return { x: p.x, y: p.y, z: p.z }; },
    deltaS: (a, b) => c.delta(a, b),
    spawnPose: (i) => fromPose(c.grid[i] ?? c.poseAt(0, c.startP - 6 - i * 3)),
    respawnPose: (s) => fromPose(c.poseAt(0, s)),
    boostPadAt: (pos, at) => (at ? pads.find(({ shape: z }) => z.route === at.route && at.s >= z.sStart! && at.s <= z.sEnd! && at.lateral >= z.lateralMin! && at.lateral <= z.lateralMax!) ?? null : inZ(pads, pos)),
    rampAt: gpad.length ? (pos) => inZ(gpad, pos) : undefined,
    railNear: w.nearestRail ? (pos, r) => hit(w.nearestRail!(pos.x, pos.y, pos.z, r)) : undefined,
    railSample: w.railAt ? (id, s) => hit(w.railAt!(rails.findIndex((r) => r.id === id), s)) : undefined,
  };
  owners.set(t, c);
  return t;
}
const UP = { x: 0, y: 1, z: 0 };

let flat: Course | undefined;
/** Endless flat ground for calibration and isolated tests. */
export function flatTrack(): T.TrackRuntime {
  flat ??= buildCourse({ id: 'flat', name: 'Flat', closed: false, main: [{ x: 0, z: 200, halfWidth: 2000 }, { x: 0, z: -3000, halfWidth: 2000 }], smooth: false, grid: [{ x: 0, y: 0, z: 0, heading: 0 }], pickups: [] }, flatWorld());
  const t = trackFromCourse(flat);
  const fixed = t.sampleAt(200);
  t.project = () => fixed;
  return t;
}
