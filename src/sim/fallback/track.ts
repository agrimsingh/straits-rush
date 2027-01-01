/** Placeholder polyline track runtime. The real one lives in src/sim/track. */
import { clamp, headingFrom, wrapAngle, type Vec3 } from '../../core/math';
import { clearSpawn, roamCandidates } from './roam';
import { PLAY_AREA, pointInRing } from '../../core/geo';
import type { Checkpoint, CollisionProvider, GroundHit, Pose, RacingLineDef, RouteDef, RoutePoint, RouteSample, TrackDef, TrackRuntime, WallHit, ZoneShape, RailDef, RailHit } from '../trackTypes';

interface Path { id: string; pts: RoutePoint[]; cum: number[]; len: number; loop: boolean; s0: number; s1: number }

function makePath(r: RouteDef, loop: boolean, s0 = 0, s1 = 0): Path {
  const pts = loop ? [...r.points, r.points[0]] : r.points;
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const len = cum[cum.length - 1];
  return { id: r.id, pts, cum, len, loop, s0, s1: s1 || len };
}
const toMain = (p: Path, rs: number) => p.s0 + (rs / p.len) * (p.s1 - p.s0);
const fromMain = (p: Path, s: number) => clamp((s - p.s0) / (p.s1 - p.s0), 0, 1) * p.len;

function segAt(p: Path, rs: number): number {
  let lo = 0, hi = p.cum.length - 2;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (p.cum[m] <= rs) lo = m; else hi = m - 1; }
  return lo;
}
function segHeading(p: Path, i: number) {
  const n = p.pts.length - 1;
  i = p.loop ? ((i % n) + n) % n : clamp(i, 0, n - 1);
  return headingFrom(p.pts[i + 1].x - p.pts[i].x, p.pts[i + 1].z - p.pts[i].z);
}
function sample(p: Path, i: number, t: number, lateral: number): RouteSample & { pt: RoutePoint } {
  const a = p.pts[i], b = p.pts[i + 1];
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.hypot(dx, dy, dz) || 1;
  const segLen = p.cum[i + 1] - p.cum[i];
  const rs = p.cum[i] + segLen * t;
  const h = segHeading(p, i);
  return {
    route: p.id, s: toMain(p, rs), routeS: rs, lateral,
    center: { x: a.x + dx * t, y: a.y + dy * t, z: a.z + dz * t },
    tangent: { x: dx / l, y: dy / l, z: dz / l }, up: { x: 0, y: 1, z: 0 }, heading: h,
    halfWidth: (a.width + (b.width - a.width) * t) / 2, surface: a.surface ?? 'asphalt',
    curvature: wrapAngle(segHeading(p, i + 1) - h) / (segLen || 1), pt: a,
  };
}
function projectOn(p: Path, pos: Vec3) {
  let best = Infinity, bi = 0, bt = 0;
  for (let i = 0; i < p.pts.length - 1; i++) {
    const a = p.pts[i], b = p.pts[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z;
    const t = clamp(((pos.x - a.x) * dx + (pos.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    const ex = pos.x - (a.x + dx * t), ez = pos.z - (a.z + dz * t), ey = (pos.y - (a.y + (b.y - a.y) * t)) * 3;
    const d = ex * ex + ez * ez + ey * ey;
    if (d < best) { best = d; bi = i; bt = t; }
  }
  const a = p.pts[bi], b = p.pts[bi + 1];
  const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
  const lateral = ((pos.x - a.x) * dz - (pos.z - a.z) * dx) / l;
  return { smp: sample(p, bi, bt, lateral), d: Math.sqrt(best) };
}

export function inZone(z: ZoneShape, pos: Vec3, at?: RouteSample): boolean {
  if (z.minY !== undefined && pos.y < z.minY) return false;
  if (z.maxY !== undefined && pos.y > z.maxY) return false;
  if (z.polygon) return pointInRing(pos.x, pos.z, z.polygon);
  if (z.box) {
    const { center: c, half, heading } = z.box;
    const dx = pos.x - c.x, dz = pos.z - c.z, co = Math.cos(heading), si = Math.sin(heading);
    return Math.abs(dx * co - dz * si) <= half.x && Math.abs(dx * si + dz * co) <= half.z && Math.abs(pos.y - c.y) <= half.y;
  }
  if (z.sStart !== undefined && z.sEnd !== undefined && at) {
    if (z.route && z.route !== at.route) return false;
    return at.s >= z.sStart && at.s <= z.sEnd && at.lateral >= (z.lateralMin ?? -Infinity) && at.lateral <= (z.lateralMax ?? Infinity) && Math.abs(pos.y - at.center.y) < 3;
  }
  return false;
}

function railAt(rail: RailDef, railS: number): RailHit | null {
  let acc = 0, res: RailHit | null = null;
  const P = rail.points;
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.hypot(dx, dy, dz) || 1;
    if (!res && (railS <= acc + l || i === P.length - 2)) {
      const t = clamp((railS - acc) / l, 0, 1);
      res = { rail, railS: acc + t * l, point: { x: a.x + dx * t, y: a.y + dy * t, z: a.z + dz * t }, tangent: { x: dx / l, y: dy / l, z: dz / l }, length: 0 };
    }
    acc += l;
  }
  if (res) res.length = acc;
  return res;
}

export const isBaseGround = (c: CollisionProvider) => c.base ?? (/^(roads|terrain|ground)/.test(c.id) && !!c.groundAt ? true : coversCity(c));

export function createFallbackTrack(def: TrackDef, extra: CollisionProvider[] = []): TrackRuntime {
  const loop = def.layout === 'circuit';
  if (def.layout !== 'open') extra = extra.filter((c) => c.inRaces);
  const floorless = def.layout === 'open' && (def.params?.floor === false || (def.params?.floor !== true && extra.some((c) => c.base ?? (!!def.inCity && isBaseGround(c)))));
  const exclusive = extra.filter((c) => c.exclusiveAt);
  const valid = (h: GroundHit | null | undefined, pos: Vec3, up: number): h is GroundHit => !!h && h.surface !== 'void' && h.y <= pos.y + up + 1e-3;
  const main = makePath(def.main, loop);
  const paths = [main, ...(def.shortcuts ?? []).map((s) => makePath(s, false, s.sStart, s.sEnd))];
  const find = (id?: string) => paths.find((p) => p.id === id) ?? main;
  const wrap = (s: number) => (loop ? ((s % main.len) + main.len) % main.len : clamp(s, 0, main.len));
  const best = (pos: Vec3) => {
    let b = projectOn(main, pos);
    for (const p of paths.slice(1)) {
      const c = projectOn(p, pos);
      if (Math.abs(c.smp.lateral) < c.smp.halfWidth && c.d < b.d && Math.abs(b.smp.lateral) > b.smp.halfWidth * 0.8) b = c;
    }
    return b.smp;
  };
  const sampleAt = (s: number, route?: string) => {
    const p = find(route);
    const rs = fromMain(p, p === main ? wrap(s) : s);
    const i = segAt(p, rs);
    return sample(p, i, (rs - p.cum[i]) / (p.cum[i + 1] - p.cum[i] || 1), 0);
  };
  const offset = (smp: RouteSample, lat: number): Vec3 => ({ x: smp.center.x - Math.cos(smp.heading) * lat, y: smp.center.y, z: smp.center.z + Math.sin(smp.heading) * lat });
  const pointAt = (s: number, lat = 0, route?: string) => offset(sampleAt(s, route), lat);
  const cpSpec = def.checkpoints ?? Math.max(4, Math.round(main.len / 60));
  const cpS = Array.isArray(cpSpec) ? cpSpec : Array.from({ length: cpSpec }, (_, i) => (loop ? (i / cpSpec) * main.len : ((i + 1) / cpSpec) * (main.len - 5)));
  const checkpoints: Checkpoint[] = cpS.map((s, index) => { const m = sampleAt(s); return { index, s, pos: m.center, heading: m.heading, halfWidth: m.halfWidth * 1.5 }; });
  const racingLines: RacingLineDef[] = def.racingLines ?? [0, -0.4, 0.4].map((o, i) => ({
    id: `auto-${i}`, weight: 1,
    points: Array.from({ length: Math.ceil(main.len / 10) }, (_, j) => { const m = sampleAt(j * 10); return { ...offset(m, o * m.halfWidth), s: m.s }; }),
  }));
  const zone = <T extends { shape: ZoneShape }>(list: T[] | undefined, pos: Vec3, at?: RouteSample) => {
    if (!list?.length) return null;
    const a = at ?? best(pos);
    return list.find((z) => inZone(z.shape, pos, a)) ?? null;
  };
  const isOpen = def.layout === 'open';

  const rt: TrackRuntime = {
    def, length: main.len, loop, checkpoints, racingLines, colliders: extra,
    wallsAt: (pos, r) => {
      const ex = exclusive.find((c) => c.exclusiveAt?.(pos));
      if (ex) { const h = ex.wallAt?.(pos, r); return h ? [h] : []; }
      if (!isOpen) { const h = rt.wallAt(pos, r); return h ? [h] : []; }
      return extra.map((c) => c.wallAt?.(pos, r)).filter((h): h is WallHit => !!h);
    },
    respawnNear: extra.some((c) => c.respawnNear) ? (pos) => { for (const c of extra) { const p = c.respawnNear?.(pos); if (p) return p; } return null; } : undefined,
    groundAt(pos, maxStep = 1.5): GroundHit | null {
      const ex = exclusive.length ? exclusive.find((c) => c.exclusiveAt!(pos)) : undefined;
      if (ex) return ex.groundAt?.(pos, maxStep) ?? null;
      let hit: GroundHit | null = null;
      for (const c of extra) { const h = c.groundAt?.(pos, maxStep); if (valid(h, pos, maxStep) && (!hit || h.y > hit.y)) hit = h; }
      if (floorless) return hit;
      const m = best(pos);
      const off = Math.abs(m.lateral) - m.halfWidth;
      const limit = m.pt.shoulder ?? (isOpen ? Infinity : 8);
      if (!m.pt.gap && off <= limit && m.center.y <= pos.y + maxStep && (!hit || m.center.y > hit.y)) {
        const offroad = isOpen ? 0 : off > 0 ? 1 : 0;
        hit = { y: m.center.y, normal: { x: 0, y: 1, z: 0 }, surface: offroad ? 'grass' : m.surface, offroad, route: m.route };
      }
      return hit;
    },
    wallAt(pos, r): WallHit | null {
      const ex = exclusive.length ? exclusive.find((c) => c.exclusiveAt!(pos)) : undefined;
      if (ex) return ex.wallAt?.(pos, r) ?? null;
      let deepest: WallHit | null = null;
      for (const c of extra) { const h = c.wallAt?.(pos, r); if (h && (!deepest || h.depth > deepest.depth)) deepest = h; }
      if (deepest) return deepest;
      if (isOpen) return null;
      const m = best(pos);
      const walls = m.pt.walls ?? 'both';
      const edge = m.halfWidth + (m.pt.shoulder ?? 0);
      const depth = Math.abs(m.lateral) + r - edge;
      const side = m.lateral > 0 ? 'left' : 'right';
      if (depth <= 0 || depth > 6 || (walls !== 'both' && walls !== side) || pos.y > m.center.y + 3) return null;
      const sg = -Math.sign(m.lateral);
      return { point: offset(m, Math.sign(m.lateral) * edge), normal: { x: -Math.cos(m.heading) * sg, y: 0, z: Math.sin(m.heading) * sg }, depth };
    },
    project: (pos) => best(pos),
    sampleAt, pointAt,
    deltaS(a, b) { let d = b - a; if (loop) { d = wrap(d); if (d > main.len / 2) d -= main.len; } return d; },
    spawnPose(i): Pose {
      if (def.spawn?.length) return def.spawn[i % def.spawn.length];
      const row = Math.floor(i / 3), col = (i % 3) - 1;
      const s = loop ? main.len - 6 - row * 6 - (i % 3) : 30 - row * 6;
      const m = sampleAt(s);
      return { pos: offset(m, col * m.halfWidth * 0.55), heading: m.heading };
    },
    respawnPose(s) { const m = sampleAt(s); return { pos: m.center, heading: m.heading }; },
    boostPadAt: (p, a) => zone(def.boostPads, p, a),
    rampAt: (p, a) => zone(def.ramps, p, a),
    wallRideAt: (p, a) => zone(def.wallRides, p, a),
    glideZoneAt: (p, a) => zone(def.glideZones, p, a),
    waterAt(p) {
      const z = zone(def.water, p);
      return z ? { y: z.y, flow: z.flow ?? { x: 0, y: 0, z: 0 }, drivable: z.drivable ?? true, zoneId: z.id } : null;
    },
    hazardsAt: (p, _r, _t) => (def.hazards ?? []).filter((h) => inZone(h.shape, p, best(p))).map((hazard) => ({ hazard, pos: hazard.shape.box?.center ?? p })),
    railSample(id, rs) { const r = def.rails?.find((x) => x.id === id); return r ? railAt(r, rs) : null; },
    railNear(p, radius) {
      for (const r of def.rails ?? []) {
        let acc = 0;
        for (let i = 0; i < r.points.length - 1; i++) {
          const a = r.points[i], b = r.points[i + 1], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l2 = dx * dx + dy * dy + dz * dz || 1;
          const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / l2, 0, 1);
          if (Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y, a.z + dz * t - p.z) < (r.radius ?? radius)) return railAt(r, acc + Math.sqrt(l2) * t);
          acc += Math.sqrt(l2);
        }
      }
      return null;
    },
  };
  if (floorless) {
    // Authored spawn heights may predate real terrain.
    const spawn = rt.spawnPose;
    rt.spawnPose = (i) => {
      const p = spawn(i);
      const g = rt.groundAt(p.pos, 3) ?? rt.groundAt(p.pos, 500);
      const q = g ? { ...p, pos: { ...p.pos, y: g.y } } : p;
      if (def.stub && i === 0 && rt.wallAt(q.pos, 3)) return rt.respawnNear?.(q.pos) ?? clearSpawn(rt, roamCandidates([], q)) ?? q;
      return q;
    };
  }
  return rt;
}

const coverage = new WeakMap<CollisionProvider, boolean>();
/** Whether a provider acts as city-wide ground. */
function coversCity(c: CollisionProvider): boolean {
  if (!c.groundAt) return false;
  const hit = coverage.get(c);
  if (hit) return true;
  const A = PLAY_AREA; let n = 0;
  for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) {
    const h = c.groundAt({ x: A.minX + ((i + 0.5) / 7) * (A.maxX - A.minX), y: 0, z: A.minZ + ((j + 0.5) / 7) * (A.maxZ - A.minZ) }, 1000);
    if (h && h.surface !== 'void') n++;
  }
  if (n >= 20) coverage.set(c, true);
  return n >= 20;
}
