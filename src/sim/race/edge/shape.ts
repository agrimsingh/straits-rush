// Builds the edge shape from the live bounds or from a course's collision walls.
import type { Rect2 } from '../../../core/geo';
import type { Vec3 } from '../../../core/math';
import type { Track } from '../../track/track';
import type { Glide, TrackSample } from '../../track/types';
import type { TrackRuntime } from '../../trackTypes';
import { world } from '../../world';
import { dressingOf } from './dressing';
import { unionRings, type Capsule } from './outline';
import { EDGE } from './tuning';
import type { EdgeKind, EdgeShape, EdgeSpan } from './types';

const S = EDGE.shape;
type Dir = { x: number; z: number };

/** The parts of the roads service read here. */
export interface EdgeRoad { id: number; pts: ArrayLike<number>; width: number; kind?: string; grade?: string; inBuilding?: boolean }
export interface EdgeSite {
  ground(x: number, z: number): number;
  water(x: number, z: number): boolean;
  waterY(x: number, z: number): number;
  roads(r: Rect2): readonly EdgeRoad[];
  /** Height of the drivable surface nearest `y`, decks included. */
  deck?(x: number, z: number, y: number): number | null;
}

export function worldSite(): EdgeSite {
  const r = world.services.get('roads');
  const water = (x: number, z: number) => !!r?.isWater?.(x, z);
  return {
    ground: (x, z) => world.groundHeight(x, z),
    water,
    waterY: (x, z) => { const h = r?.surfaceAt?.(x, z); return h?.kind === 'water' ? h.y : Math.min(world.groundHeight(x, z), world.services.get('geo')?.waterY ?? 0); },
    roads: (b) => (typeof r?.edgesIn === 'function' ? r.edgesIn(b) : []),
    deck: (x, z, y) => (typeof r?.deckHeight === 'function' ? r.deckHeight(x, z, y) : null),
  };
}

const isRect = (b: any): b is Rect2 => !!b && [b.minX, b.minZ, b.maxX, b.maxZ].every(Number.isFinite) && b.maxX > b.minX && b.maxZ > b.minZ;

/** The bounds the kart terrain enforces, resolved the same way the controller does. */
export function liveBounds(rt: TrackRuntime, options: Record<string, any> = {}): Rect2 | null {
  const def = rt.def, param = (k: string) => options[k] ?? def.params?.[k];
  const flag = param('terrain');
  if (flag === false || (!flag && !(def.layout === 'open' && def.inCity))) return null;
  const asked = param('bounds'), given = asked === undefined ? (def.inCity ? world.bounds : null) : asked;
  return isRect(given) ? given : null;
}

// ---------------------------------------------------------------- polyline helpers

interface Cut { a: number; b: number; y: number; width: number }

function cumulative(p: readonly Vec3[]) {
  const c = [0];
  for (let i = 1; i < p.length; i++) c.push(c[i - 1] + Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z));
  return c;
}
function segAt(c: number[], s: number) { let lo = 0, hi = c.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; } return lo; }
function pointOn(p: readonly Vec3[], c: number[], s: number): Vec3 {
  const i = segAt(c, s), a = p[i], b = p[i + 1], t = Math.max(0, Math.min(1, (s - c[i]) / (c[i + 1] - c[i] || 1)));
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}
function slice(p: readonly Vec3[], c: number[], a: number, b: number): Vec3[] {
  const out = [pointOn(p, c, a)];
  for (let i = segAt(c, a) + 1; i < p.length && c[i] < b - 0.05; i++) if (c[i] > a + 0.05) out.push({ ...p[i] });
  out.push(pointOn(p, c, b));
  return out;
}
function thin(p: Vec3[], tol: number): Vec3[] {
  if (p.length < 3) return p;
  const keep = new Uint8Array(p.length), stack = [0, p.length - 1];
  keep[0] = keep[p.length - 1] = 1;
  while (stack.length) {
    const b = stack.pop()!, a = stack.pop()!, A = p[a], B = p[b], ex = B.x - A.x, ez = B.z - A.z, l = Math.hypot(ex, ez) || 1;
    let m = -1, md = tol;
    for (let i = a + 1; i < b; i++) {
      const t = (i - a) / (b - a), d = Math.max(Math.abs((p[i].x - A.x) * ez - (p[i].z - A.z) * ex) / l, Math.abs(p[i].y - (A.y + (B.y - A.y) * t)), Math.hypot(ex, ez) > 40 ? tol * 1.01 * (1 - Math.abs(2 * t - 1)) : 0);
      if (d > md) { md = d; m = i; }
    }
    if (m > 0) { keep[m] = 1; stack.push(a, m, m, b); }
  }
  return p.filter((_, i) => keep[i]);
}

/** Inward normals. With `left` the inside lies left of travel. */
function normals(p: readonly Vec3[], left: boolean): Dir[] {
  const sg = left ? 1 : -1;
  return p.map((_, i) => {
    let x = 0, z = 0;
    for (const j of [i - 1, i]) {
      if (j < 0 || j + 1 >= p.length) continue;
      const dx = p[j + 1].x - p[j].x, dz = p[j + 1].z - p[j].z, l = Math.hypot(dx, dz) || 1;
      x += (dz / l) * sg; z -= (dx / l) * sg;
    }
    const l = Math.hypot(x, z) || 1;
    return { x: x / l, z: z / l };
  });
}

/** Where road centrelines cross segment A-B. `reach` extends road ends that stop just short. */
function cross(A: Vec3, B: Vec3, e: EdgeRoad, reach: number, dy: number, out: Cut[], base: number) {
  const P = e.pts, ex = B.x - A.x, ez = B.z - A.z, L = Math.hypot(ex, ez);
  if (L < 1e-3) return;
  const n = P.length / 3;
  for (let i = 0; i + 1 < n; i++) {
    const ax = P[3 * i], az = P[3 * i + 2], fx = P[3 * i + 3] - ax, fz = P[3 * i + 5] - az;
    const den = ex * fz - ez * fx, M = Math.hypot(fx, fz);
    if (M < 1e-3) continue;
    const cos = Math.abs(den) / (L * M);
    if (cos < S.crossCos) continue;
    const qx = ax - A.x, qz = az - A.z, t = (qx * fz - qz * fx) / den, u = (qx * ez - qz * ex) / den;
    if (t < 0 || t >= 1 || u < (i === 0 ? -reach / M : 0) || u > 1 + (i + 2 === n ? reach / M : 0)) continue;
    const y = P[3 * i + 1] + (P[3 * i + 4] - P[3 * i + 1]) * Math.max(0, Math.min(1, u));
    if (Math.abs(y - (A.y + (B.y - A.y) * t)) > dy) continue;
    const half = Math.min(S.crossMax, e.width / cos) / 2, s = base + t * L;
    out.push({ a: s - half, b: s + half, y, width: e.width });
  }
}

function mergeCuts(cuts: Cut[], L: number): Cut[] {
  cuts.sort((p, q) => p.a - q.a || p.y - q.y);
  const out: Cut[] = [];
  for (const c of cuts) {
    const a = Math.max(0, c.a), b = Math.min(L, c.b);
    if (b - a < 1) continue;
    // Merge only with crossings on the same level, so stacked decks each keep a span.
    let last: Cut | undefined;
    for (let i = out.length - 1; i >= 0 && !last; i--) if (a < out[i].b + S.crossMerge && Math.abs(out[i].y - c.y) < S.level) last = out[i];
    if (last) { last.b = Math.max(last.b, b); last.width = Math.round((last.b - last.a) * 10) / 10; }
    else out.push({ a, b, y: c.y, width: c.width });
  }
  return out;
}

// ---------------------------------------------------------------- free roam

export function roamShape(b: Rect2, site: EdgeSite, version = 1): EdgeShape {
  const spans: EdgeSpan[] = [];
  const C = [[b.minX, b.minZ], [b.maxX, b.minZ], [b.maxX, b.maxZ], [b.minX, b.maxZ]];
  const names = ['north', 'east', 'south', 'west'];
  for (let k = 0; k < 4; k++) {
    const [ax, az] = C[k], [bx, bz] = C[(k + 1) & 3], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
    const inward = { x: -uz + 0, z: ux + 0 };
    const at = (s: number, y?: number): Vec3 => {
      const x = ax + ux * s, z = az + uz * s, ix = x + inward.x, iz = z + inward.z;
      return { x, z, y: y ?? (site.water(ix, iz) ? site.waterY(ix, iz) : site.ground(ix, iz)) };
    };
    const A = { x: ax, y: 0, z: az }, B = { x: bx, y: 0, z: bz }, cuts: Cut[] = [];
    const box = { minX: Math.min(ax, bx) - 10, minZ: Math.min(az, bz) - 10, maxX: Math.max(ax, bx) + 10, maxZ: Math.max(az, bz) + 10 };
    for (const e of site.roads(box)) if (e.grade !== 'tunnel' && !e.inBuilding && e.width >= 3) cross(A, B, e, 8, Infinity, cuts, 0);
    let n = 0;
    const push = (points: Vec3[], kind: EdgeKind, width?: number) => spans.push({ id: `${names[k]}-${n++}`, points, inward: points.map(() => ({ ...inward })), kind, crossing: width !== undefined, dressed: false, ...(width !== undefined ? { width } : {}) });
    const fill = (a: number, c: number) => {
      if (c - a < 0.5) return;
      const m = Math.max(1, Math.ceil((c - a) / S.step)), w = (c - a) / m;
      const kindAt = (i: number): EdgeKind => { const s = a + (i + 0.5) * w; return site.water(ax + ux * s + inward.x * 2, az + uz * s + inward.z * 2) ? 'water' : 'ground'; };
      for (let i = 0; i < m;) {
        const kind = kindAt(i);
        let j = i + 1;
        while (j < m && (j - i + 1) * w <= S.maxSpan && kindAt(j) === kind) j++;
        const pts: Vec3[] = [];
        for (let q = i; q <= j; q++) { const x = ax + ux * (a + q * w), z = az + uz * (a + q * w); pts.push({ x, z, y: kind === 'water' ? site.waterY(x + inward.x * 2, z + inward.z * 2) : site.ground(x + inward.x, z + inward.z) }); }
        push(pts, kind);
        i = j;
      }
    };
    let s = 0;
    for (const c of mergeCuts(cuts, L)) {
      // Each level gets its own span. The ground run continues beneath decks.
      const m = at((c.a + c.b) / 2), deck = site.deck?.(m.x + inward.x, m.z + inward.z, c.y);
      const y = deck != null && Math.abs(deck - c.y) < 1 ? deck : c.y;
      push([at(c.a, y), at(c.b, y)], 'road', c.width);
      if (Math.abs(y - m.y) > S.level) continue;
      fill(s, c.a); s = Math.max(s, c.b);
    }
    fill(s, L);
  }
  return { mode: 'roam', version, bounds: { minX: b.minX, minZ: b.minZ, maxX: b.maxX, maxZ: b.maxZ }, rings: [C.flat()], spans };
}

// ---------------------------------------------------------------- courses

const offset = (q: TrackSample, d: number, y = q.pos.y + q.crossSlope * d): Vec3 => ({ x: q.pos.x - Math.cos(q.heading) * d, y, z: q.pos.z + Math.sin(q.heading) * d });

export const glideAt = (t: Track, path: number, s: number): Glide | null => (t.data.glides.length ? t.find(t.data.glides, path, s) : null);

/** Half extent of the playable corridor on one side. */
export function reachOf(t: Track, q: TrackSample, left: boolean): number {
  const st = t.strips[q.path], i = Math.min(q.index, st.segs - 1);
  if (!q.solid && q.kind === 'glide') { const g = glideAt(t, q.path, q.s); return g ? g.halfWidth : Math.max(q.halfWidth, st.airHalf[i]); }
  return q.halfWidth + (left ? q.shoulderL + q.runoffL : q.shoulderR + q.runoffR);
}

function kindOf(q: TrackSample): EdgeKind {
  switch (q.kind) {
    case 'water': return 'water';
    case 'glide': case 'gap': case 'scripted': return 'air';
    case 'road': case 'deck': case 'bridge': case 'interior': case 'rail': return 'road';
    default: { const never: never = q.kind; return never; }
  }
}

interface RoadGrid { near(x: number, z: number): EdgeRoad[] }
function roadGrid(roads: readonly EdgeRoad[]): RoadGrid {
  const m = new Map<number, EdgeRoad[]>(), key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;
  for (const e of roads) {
    const seen = new Set<number>();
    const P = e.pts;
    for (let i = 0; i + 5 < P.length; i += 3) for (let n = Math.ceil(Math.hypot(P[i + 3] - P[i], P[i + 5] - P[i + 2]) / 16) || 1, q = 0; q <= n; q++) {
      const ci = Math.floor((P[i] + ((P[i + 3] - P[i]) * q) / n) / 32), cj = Math.floor((P[i + 2] + ((P[i + 5] - P[i + 2]) * q) / n) / 32);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const k = key(ci + a, cj + b);
        if (seen.has(k)) continue;
        seen.add(k);
        const l = m.get(k); if (l) l.push(e); else m.set(k, [e]);
      }
    }
  }
  return { near: (x, z) => m.get(key(Math.floor(x / 32), Math.floor(z / 32))) ?? [] };
}

export function courseShape(t: Track, inCity: boolean, site: EdgeSite | null, version = 1): EdgeShape {
  const d = t.data, dress = dressingOf(d), spans: EdgeSpan[] = [];
  const grid = inCity && site ? roadGrid(site.roads(d.bounds).filter((e) => e.kind !== 'service' && e.grade !== 'tunnel' && e.width >= 5 && !e.inBuilding)) : null;

  /** Split one polyline into spans of uniform kind and dressing, with crossings cut out. */
  const emit = (id: string, pts: Vec3[], left: boolean, path: number, s0: number, side: number, classify: (q: TrackSample, i: number) => { kind: EdgeKind; dressed: boolean }) => {
    const c = cumulative(pts), L = c[c.length - 1];
    if (L < 0.5) return;
    const P = d.paths[path];
    let hint = s0;
    const cls = (s: number) => {
      const p = pointOn(pts, c, s), l = t.locateOn(path, p.x, p.y, p.z, hint);
      hint = l.s;
      const i = Math.min(l.index, P.samples.length - 1), q = P.samples[i];
      return { q, ...classify(q, i) };
    };
    const cuts: Cut[] = [];
    if (grid && side) for (let i = 0; i + 1 < pts.length; i++) for (const e of grid.near(pts[i].x, pts[i].z)) cross(pts[i], pts[i + 1], e, 4, S.crossDy, cuts, c[i]);
    const marks = mergeCuts(cuts, L).filter((k) => {
      const m = (k.a + k.b) / 2, { q } = cls(m);
      if (q.kind !== 'road') return false;
      const p = pointOn(pts, c, m), o = t.locate(p.x + (p.x - q.pos.x) * 0.8, p.y, p.z + (p.z - q.pos.z) * 0.8);
      return o.outside > 2;
    });
    let n = 0;
    const add = (a: number, b: number, kind: EdgeKind, dressed: boolean, width?: number) => {
      if (b - a < 0.3) return;
      const points = thin(slice(pts, c, a, b), S.thin);
      spans.push({ id: `${id}:${n++}`, points, inward: normals(points, left), kind, crossing: width !== undefined, dressed, ...(width !== undefined ? { width } : {}) });
    };
    const fill = (a: number, b: number) => {
      const m = Math.max(1, Math.round((b - a) / 4)), w = (b - a) / m;
      let from = a, cur = cls(a + w / 2);
      for (let i = 1; i <= m; i++) {
        const s = a + i * w, nx = i < m ? cls(s + w / 2) : cur;
        if (i === m || nx.kind !== cur.kind || nx.dressed !== cur.dressed || s - from >= S.raceSpan) { add(from, s, cur.kind, cur.dressed); from = s; cur = nx; }
      }
    };
    let s = 0;
    for (const k of marks) {
      fill(s, k.a);
      const q = cls((k.a + k.b) / 2);
      add(k.a, k.b, 'road', q.dressed, k.width);
      s = k.b;
    }
    fill(s, L);
  };

  for (const w of d.walls) {
    if (w.points.length < 2) continue;
    const bit = w.side > 0 ? 1 : 2;
    emit(w.id, w.points, w.side < 0, w.path, w.s0, w.side, (q, i) => ({
      kind: w.invisible && !q.solid ? 'air' : kindOf(q),
      dressed: !w.invisible && (w.side === 0 ? !w.rideable : w.rideable || q.kind === 'rail' || (dress.sides[w.path][i] & bit) !== 0),
    }));
  }

  // Open edges: glide corridors, drops and verges.
  const caps: Capsule[] = [];
  for (const p of d.paths) {
    const Q = p.samples, N = Q.length, segs = p.closed ? N : N - 1;
    const every = Math.max(1, Math.round(6 / p.spacing));
    let prev: { x: number; z: number; r: number } | null = null;
    for (let i = 0; !p.branch?.hidden; i += every) {
      const j = Math.min(i, segs), q = Q[j % N], l = reachOf(t, q, true), r = reachOf(t, q, false), o = offset(q, (l - r) / 2);
      const cur = { x: o.x, z: o.z, r: Math.max(3, (l + r) / 2) };
      if (prev) caps.push({ ax: prev.x, az: prev.z, bx: cur.x, bz: cur.z, ra: prev.r, rb: cur.r });
      prev = cur;
      if (j === segs) break;
    }
    for (const left of [true, false]) {
      const open = (i: number) => {
        const q = Q[i % N];
        if (q.kind === 'scripted' || q.kind === 'rail' || q.kind === 'interior') return false;
        if (!q.solid) return q.kind === 'glide' || q.kind === 'gap';
        return (left ? q.edgeL : q.edgeR) !== 'wall';
      };
      const yOf = (q: TrackSample, dd: number) => {
        const g = q.kind === 'glide' ? glideAt(t, p.index, q.s) : null;
        return offset(q, dd, g ? g.flightY + g.flightSlope * (q.s - g.s0) : undefined);
      };
      let run = 0;
      for (let i = 0; i < segs; i++) {
        if (!open(i)) continue;
        let j = i;
        while (j < segs && open(j) && Q[j % N].kind === Q[i].kind) j++;
        if ((j - i) * p.spacing >= S.minOpen) {
          const pts: Vec3[] = [];
          for (let k = i; k <= j; k++) { const q = Q[k % N], r = reachOf(t, Q[Math.min(k, j - 1) % N], left); pts.push(yOf(q, left ? r : -r)); }
          emit(`${p.id}-${left ? 'L' : 'R'}-open${run++}`, pts, !left, p.index, Q[i].s, left ? 1 : -1, (q) => ({ kind: q.kind === 'road' ? 'ground' : kindOf(q), dressed: false }));
        }
        i = j;
      }
    }
  }
  const b = d.bounds;
  return { mode: 'race', version, bounds: { minX: b.minX, minZ: b.minZ, maxX: b.maxX, maxZ: b.maxZ }, rings: unionRings(caps, S.cell), spans };
}

/** Courses without compiled track data: walls found by probing the runtime. */
export function plainShape(rt: TrackRuntime, version = 1): EdgeShape {
  const spans: EdgeSpan[] = [], caps: Capsule[] = [];
  const b = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  const routes = [{ id: rt.def.main.id, sStart: 0, sEnd: rt.length }, ...(rt.def.shortcuts ?? [])];
  for (const r of routes) {
    const n = Math.max(1, Math.ceil((r.sEnd - r.sStart) / 5)), M = Array.from({ length: n + 1 }, (_, i) => rt.sampleAt(r.sStart + ((r.sEnd - r.sStart) * i) / n, r.id));
    if ((r as { kind?: string }).kind !== 'hidden') M.forEach((m, i) => {
      const c = m.center;
      b.minX = Math.min(b.minX, c.x - m.halfWidth); b.maxX = Math.max(b.maxX, c.x + m.halfWidth); b.minZ = Math.min(b.minZ, c.z - m.halfWidth); b.maxZ = Math.max(b.maxZ, c.z + m.halfWidth);
      if (i) caps.push({ ax: M[i - 1].center.x, az: M[i - 1].center.z, bx: c.x, bz: c.z, ra: M[i - 1].halfWidth, rb: m.halfWidth });
    });
    for (const sg of [1, -1]) {
      let pts: Vec3[] = [], run = 0;
      const flush = () => {
        if (pts.length > 1) { const points = thin(pts, S.thin); spans.push({ id: `${r.id}-${sg > 0 ? 'L' : 'R'}-${run++}`, points, inward: normals(points, sg < 0), kind: 'road', crossing: false, dressed: true }); }
        pts = [];
      };
      for (const m of M) {
        const e = sg > 0 ? m.left : m.right, p = rt.pointAt(m.s, sg * ((e?.halfWidth ?? m.halfWidth) + (e?.runoff ?? 0)), r.id);
        if (rt.wallAt({ x: p.x, y: p.y + 0.5, z: p.z }, 1)) { pts.push({ x: p.x, y: p.y, z: p.z }); if (pts.length > 32) { flush(); pts.push({ x: p.x, y: p.y, z: p.z }); } }
        else flush();
      }
      flush();
    }
  }
  return { mode: 'race', version, bounds: b, rings: unionRings(caps, S.cell), spans };
}
