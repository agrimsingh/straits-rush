// The track edge under the fitted layer: the kit's plinth gives way to one row of low kerb blocks
// carrying the green railing. Where the kit lays its own painted corner kerb, that kerb stays the only row.
import * as THREE from 'three';
import type { EdgeLine } from '../../../trackside/it/maxwell-rails/open';
import type { TracksideCut } from '../../../trackside/types';
import { Geo, Rng, UP, add, cross, dot, mul, norm, paint, sub, surf, toned, type Surf, type V } from '../maxwell-photo/geo';
import { sample, type Station } from '../maxwell-photo/plants';
import { M } from '../maxwell-photo/props';
import type { Host } from './host';

/** Height of the kerb above the route, its depth, and where the railing stands on it. */
const KERB = 0.16;
const DEEP = 0.2, RAIL_X = 0.125, RAIL_TOP = 1.05;

export type Span = [number, number, number];
/** What lies behind the kerb at a point: its level above the route, how far out it starts, and its surface. */
export interface Behind { y: number; w: number; m: Surf; bed?: boolean }

interface Hit { line: Line; d: number; w: number; y: number }

/** A stretch of one kit barrier, with `out` pointing away from the road. */
class Line {
  d: number[] = [0];
  out: V[] = [];
  flip = 1;
  /** Wanted and chosen extents along the line. */
  a = 0; b = 0; c0 = 0; c1 = 0;
  open0 = false; open1 = false;
  quads: [number, number][] = [];
  kit: [number, number][] = [];
  constructor(public pts: V[], public side: number) {
    for (let i = 1; i < pts.length; i++) this.d.push(this.d[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![2] - pts[i - 1]![2]));
    this.turn(1);
  }
  get len() { return this.d[this.d.length - 1]!; }
  turn(flip: number) {
    this.flip = flip;
    this.out = this.pts.map((_, i) => {
      const f = sub(this.pts[Math.min(this.pts.length - 1, i + 1)]!, this.pts[Math.max(0, i - 1)]!);
      return norm([f[2] * flip, 0, -f[0] * flip]);
    });
  }
  at(d: number): Station {
    let lo = 0, hi = this.d.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.d[m]! <= d) lo = m; else hi = m; }
    const A = this.pts[lo]!, B = this.pts[hi]!, t = Math.min(1, Math.max(0, (d - this.d[lo]!) / (this.d[hi]! - this.d[lo]! || 1)));
    const p: V = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t];
    const o = norm(add(mul(this.out[lo]!, 1 - t), this.out[hi]!, t));
    return { at: (w, y) => [p[0] + o[0] * w, p[1] + y, p[2] + o[2] * w], out: o, d, width: DEEP, height: 0 };
  }
  stations(a: number, b: number, step: number): Station[] {
    const n = Math.max(1, Math.ceil((b - a) / step));
    return Array.from({ length: n + 1 }, (_, i) => this.at(a + ((b - a) * i) / n));
  }
}

const CELL = 4;
const key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;

/** Finds the nearest line to a point. */
class Index {
  private grid = new Map<number, [Line, number][]>();
  constructor(lines: Line[], reach = 1.2) {
    for (const l of lines) for (let i = 0; i + 1 < l.pts.length; i++) {
      const A = l.pts[i]!, B = l.pts[i + 1]!;
      for (let x = Math.floor((Math.min(A[0], B[0]) - reach) / CELL); x <= Math.floor((Math.max(A[0], B[0]) + reach) / CELL); x++)
        for (let z = Math.floor((Math.min(A[2], B[2]) - reach) / CELL); z <= Math.floor((Math.max(A[2], B[2]) + reach) / CELL); z++) {
          const k = key(x, z); let c = this.grid.get(k); if (!c) this.grid.set(k, (c = [])); c.push([l, i]);
        }
    }
  }
  find(x: number, y: number, z: number, reach = 1.0): Hit | null {
    const c = this.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!c) return null;
    let best = reach * reach, hit: Hit | null = null;
    for (const [l, i] of c) {
      const A = l.pts[i]!, B = l.pts[i + 1]!, dx = B[0] - A[0], dz = B[2] - A[2], L2 = dx * dx + dz * dz || 1;
      const raw = ((x - A[0]) * dx + (z - A[2]) * dz) / L2, t = Math.min(1, Math.max(0, raw));
      const ex = x - A[0] - dx * t, ez = z - A[2] - dz * t, e = ex * ex + ez * ez;
      if (e >= best) continue;
      best = e;
      const L = Math.sqrt(L2), over = (i === 0 && raw < 0) || (i === l.pts.length - 2 && raw > 1) ? raw : t;
      hit = { line: l, d: l.d[i]! + over * L, w: ((ex * dz - ez * dx) / L) * l.flip, y: y - (A[1] + (B[1] - A[1]) * t) };
    }
    return hit;
  }
}

// Cross-section coordinates of the kit's plinth, plain and modelled.
const ch = Math.hypot(0.03, 0.03);
const FAR_V = [0, 0.45, 0.75, 1.2], NEAR_V = [0, 0.42, 0.42 + ch, 0.66 + ch, 0.66 + 2 * ch, 1.08 + 2 * ch];
const isEdge = (list: number[], a: number, b: number) => list.some((v, i) => i + 1 < list.length && Math.abs(v - a) < 0.004 && Math.abs(list[i + 1]! - b) < 0.004);

interface Quad { a: number; b: number; c: number; d: number; v0: number; v1: number; len: number }
const quadsOf = new WeakMap<THREE.BufferGeometry, Map<number, Quad>>();
/**
 * Quads of extrusions in a kit mesh, keyed by the first vertex of their triangles: a-b at the first station,
 * c-d at the second. Batches reorder vertices, so quads are read from pairs of triangles.
 */
function quads(g: THREE.BufferGeometry, box: THREE.Box3) {
  let map = quadsOf.get(g);
  if (map) return map;
  quadsOf.set(g, (map = new Map()));
  const P = g.attributes.position, U = g.attributes.aUv, A = g.attributes.aMat, I = g.index?.array;
  if (!P || !U || !A || !I) return map;
  for (let t = 0; t + 5 < I.length; t += 3) {
    const v = I[t]!, pat = A.getZ(v);
    if ((pat !== 1 && pat !== 2 && pat !== 13 && pat !== 19) || I[t + 3] !== v || I[t + 1] === v || map.has(v)) continue;
    const x = P.getX(v), z = P.getZ(v);
    if (x < box.min.x - 20 || x > box.max.x + 20 || z < box.min.z - 20 || z > box.max.z + 20) continue;
    const set = [...new Set([v, I[t + 1]!, I[t + 2]!, I[t + 4]!, I[t + 5]!])];
    if (set.length !== 4) continue;
    const us = set.map((k) => U.getX(k)), vs = set.map((k) => U.getY(k));
    const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
    if (u1 <= u0 || v1 <= v0) continue;
    const at = (u: number, w: number) => set[us.findIndex((x, k) => x === u && vs[k] === w)] ?? -1;
    const q = { a: at(u0, v0), b: at(u0, v1), c: at(u1, v0), d: at(u1, v1), v0, v1, len: u1 - u0 };
    if (q.a < 0 || q.b < 0 || q.c < 0 || q.d < 0) continue;
    map.set(v, q); t += 3;
  }
  return map;
}
const plinthQuad = (q: Quad | undefined) => !!q && (isEdge(FAR_V, q.v0, q.v1) || isEdge(NEAR_V, q.v0, q.v1));

export interface EdgeOpts {
  spans: Span[];
  /** Ground behind the edge at a point on it. */
  behind(p: V, out: V, s: number, side: number): Behind | null;
  /** Takes over the boundary above the kerb. */
  open?(l: EdgeLine): void;
}

const WHITE = surf('render', { rough: 0.6, k: 1.45, glow: 0.04 }), BLACK = surf('render', { rough: 0.6, k: 0.08 });

/** Quad wound to agree with its normals, whichever way the line runs. */
function wind(g: Geo, a: number, b: number, c: number, d: number) {
  const P = (i: number): V => [g.pos[i * 3]!, g.pos[i * 3 + 1]!, g.pos[i * 3 + 2]!];
  const n: V = [g.nrm[a * 3]!, g.nrm[a * 3 + 1]!, g.nrm[a * 3 + 2]!];
  if (dot(cross(sub(P(c), P(a)), sub(P(d), P(b))), n) < 0) g.quadI(a, d, c, b); else g.quadI(a, b, c, d);
}
const PLAIN = toned(M.concrete, 1.25);

/** Replaces the kit's balustrade along `spans`. Returns whether a point lies on a replaced stretch. */
export function buildEdge(h: Host, o: EdgeOpts) {
  const lines: Line[] = [];
  for (const bar of h.ts.edgeCover?.barriers ?? []) {
    if (bar.kind !== 'balustrade' || bar.points.length < 2) continue;
    for (const [a, b, side] of o.spans) {
      const c = h.out((a + b) / 2, side, 0), R = (b - a) / 2 + 30;
      if (!bar.points.some((p) => Math.abs(p[0] - c[0]) < R && Math.abs(p[2] - c[2]) < R)) continue;
      const inside = bar.points.map((p) => { const l = h.locate(p[0], p[2]); return !!l && l.side === side && l.s > a && l.s < b && l.o < 13; });
      for (let i = 0; i < inside.length;) {
        if (!inside[i]) { i++; continue; }
        let j = i; while (j + 1 < inside.length && inside[j + 1]) j++;
        const dist = (p: number, q: number) => { let s = 0; for (let k = p; k < q; k++) s += Math.hypot(bar.points[k + 1]![0] - bar.points[k]![0], bar.points[k + 1]![2] - bar.points[k]![2]); return s; };
        // Short tails join the stretch.
        if (dist(0, i) < 8) i = 0;
        if (dist(j, inside.length - 1) < 8) j = inside.length - 1;
        if (j > i && dist(i, j) > 1) {
          let i0 = i, j1 = j;
          while (i0 > 0 && dist(i0, i) < 14) i0--;
          while (j1 < inside.length - 1 && dist(j, j1) < 14) j1++;
          const l = new Line(bar.points.slice(i0, j1 + 1) as V[], side);
          l.a = l.d[i - i0]!; l.b = l.d[j - i0]!; l.open0 = i0 < i; l.open1 = j1 > j;
          const m = l.pts[(i + j) / 2 - i0 | 0]!, loc = h.locate(m[0], m[2]);
          if (loc) { const od = h.outDir(loc.s, side), q = l.out[(i + j) / 2 - i0 | 0]!; if (od[0] * q[0] + od[2] * q[2] < 0) l.turn(-1); }
          lines.push(l);
        }
        i = j + 1;
      }
    }
  }
  const index = new Index(lines);
  const box = new THREE.Box3();
  for (const l of lines) for (const p of l.pts) box.expandByPoint(new THREE.Vector3(...p));
  box.expandByScalar(2);

  // Read the kit's plinth and corner kerbs along those lines.
  const votes = new Map<Line, number>();
  const tops: [V, V, V][] = [], kits: [V, V][] = [];
  for (const obj of h.ts.layers.solid ?? []) {
    const g = (obj as THREE.Mesh).geometry;
    if (!g || obj.name.startsWith('trackside-hero-near')) continue;
    const P = g.attributes.position, U = g.attributes.aUv, A = g.attributes.aMat;
    if (!P || !U || !A) continue;
    if (!g.boundingBox) g.computeBoundingBox();
    if (!g.boundingBox!.intersectsBox(box)) continue;
    const pt = (i: number): V => [P.getX(i), P.getY(i), P.getZ(i)];
    for (const q of quads(g, box).values()) {
      const pat = A.getZ(q.a), top = pat === 1 && Math.abs(q.v0 - 0.45) < 0.004 && Math.abs(q.v1 - 0.75) < 0.004;
      const kerb = (pat === 13 || pat === 19) && Math.abs(q.v1 - q.v0 - 0.27) < 0.01 && q.v0 > 0.05 && q.v0 < 0.2 && q.len < 1.5;
      if (!top && !kerb) continue;
      const x = P.getX(q.a), z = P.getZ(q.a);
      if (x < box.min.x || x > box.max.x || z < box.min.z || z > box.max.z) continue;
      if (top) tops.push([pt(q.a), pt(q.c), pt(q.b)]); else kits.push([pt(q.b), pt(q.d)]);
    }
  }
  for (const [p, , r] of tops) {
    const hit = index.find(p[0], p[1] - 0.25, p[2], 0.25);
    if (!hit) continue;
    const st = hit.line.at(hit.d);
    votes.set(hit.line, (votes.get(hit.line) ?? 0) + Math.sign((r[0] - p[0]) * st.out[0] + (r[2] - p[2]) * st.out[2]));
  }
  for (const [l, v] of votes) if (v < 0) l.turn(-l.flip);
  const span = (p: V, q: V, dy: number, reach: number) => {
    const m = index.find((p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - dy, (p[2] + q[2]) / 2, reach);
    if (!m || Math.abs(m.y) > 0.3) return null;
    const on = (r: V) => { const e = index.find(r[0], r[1] - dy, r[2], reach + 0.3); return e && e.line === m.line ? e.d : m.d; };
    const a = on(p), b = on(q);
    return { line: m.line, r: [Math.min(a, b), Math.max(a, b)] as [number, number], w: m.w };
  };
  for (const [p, q] of tops) { const s = span(p, q, 0.25, 0.3); if (s) s.line.quads.push(s.r); }
  for (const [p, q] of kits) { const s = span(p, q, 0.16, 0.5); if (s && s.w < 0.1) s.line.kit.push(s.r); }

  // End open stretches on a joint of the kit's plinth.
  const live = lines.filter((l) => {
    const take = l.quads.filter(([a, b]) => { const m = (a + b) / 2; return m > l.a - (l.open0 ? 0 : 1) && m < l.b + (l.open1 ? 0 : 1); });
    if (!take.length) return false;
    l.c0 = l.open0 ? Math.min(...take.map((q) => q[0])) : 0;
    l.c1 = l.open1 ? Math.max(...take.map((q) => q[1])) : l.len;
    return l.c1 - l.c0 > 1;
  });
  const on = new Set(live);
  const within = (e: Hit, pad = 0) => on.has(e.line) && e.d > e.line.c0 - (e.line.open0 ? pad : 0.6) && e.d < e.line.c1 + (e.line.open1 ? pad : 0.6);

  const signs = (h.ts.edgeCover?.posts ?? []).filter((p) => p.sign);
  const nearSign = (x: number, z: number) => signs.some((p) => Math.abs(p.x - x) < 0.4 && Math.abs(p.z - z) < 0.4);
  const cut: TracksideCut = {
    layers: ['solid', 'detail', 'fence'], box,
    hit: (x, y, z, v, g) => {
      if (y < h.y0 - 1.5 || y > h.y0 + 3) return false;
      const e = index.find(x, y, z, 0.7);
      if (!e || !on.has(e.line) || e.y < -0.25 || e.y > 1.3) return false;
      const A = g.attributes.aMat, P = g.attributes.position!;
      const pat = A && g.attributes.aUv && g.attributes.aExt ? A.getZ(v) : -1;
      const mid = (i: number, k: number) => index.find((P.getX(i) + P.getX(k)) / 2, (P.getY(i) + P.getY(k)) / 2, (P.getZ(i) + P.getZ(k)) / 2, 0.7);
      if (pat === 1) {
        if (e.y > 0.3) return false;
        const q = quads(g, box).get(v);
        if (plinthQuad(q)) { const m = mid(q!.a, q!.d); return !!m && m.w > -0.15 && m.w < 0.45 && within(m); }
        // End caps: three vertices of their own inside the plinth's section.
        if (v + 2 >= P.count || !within(e, 0.05)) return false;
        for (let k = 0; k < 3; k++) {
          const c = index.find(P.getX(v + k), P.getY(v + k), P.getZ(v + k), 0.5);
          if (!c || c.w < -0.06 || c.w > 0.36 || c.y < -0.23 || c.y > 0.28 || Math.abs(c.d - e.d) > 0.3) return false;
        }
        return true;
      }
      if (pat === 13 || pat === 19) return false;
      // The railing above, and the feet of its posts.
      if (e.y < 0.27 && !(pat === 2 && e.y > 0.2)) return false;
      if (Math.abs(e.w - 0.15) > 0.4 || nearSign(x, z)) return false;
      const q = pat === 2 ? quads(g, box).get(v) : undefined;
      if (q) { const m = mid(q.a, q.d); return !!m && within(m); }
      if (pat === 0 && A!.getX(v) === 2 && v + 3 < P.count) {
        // Fence panels run a, b, c, d; find the far corner.
        let k = v + 1, far = 0;
        for (let j = v + 1; j < v + 4; j++) { const e2 = Math.hypot(P.getX(j) - P.getX(v), P.getZ(j) - P.getZ(v)); if (e2 > far) { far = e2; k = j; } }
        const m = mid(v, k); return !!m && within(m);
      }
      return within(e, 0.3);
    },
  };
  if (live.length) h.undo.push(h.ts.cut!(cut));

  let blocks = 0;
  live.forEach((l, li) => {
    const rng = new Rng(300 + li);
    // Modelled plinth units may reach past a joint; the kerb runs on under them.
    const a = l.open0 ? Math.max(0, l.c0 - 1.6) : l.c0, b = l.open1 ? Math.min(l.len, l.c1 + 1.6) : l.c1;
    const n = Math.max(1, Math.round(b - a)), L = (b - a) / n;
    const sOf = (q: Station) => { const p = q.at(0, 0); return h.locate(p[0], p[2])?.s ?? 1100; };
    const ground = Array.from({ length: n + 1 }, (_, i) => { const q = l.at(a + i * L); return o.behind(q.at(0, 0), q.out, sOf(q), l.side); });
    const topOf = (i: number) => { const g = ground[i]; return g ? Math.min(0.26, Math.max(KERB, g.y + 0.02)) : KERB; };
    // Ease steps in height over a few blocks.
    const raw = ground.map((_, i) => topOf(i));
    const top = raw.map((_, i) => {
      let t = 0, c = 0;
      for (let k = Math.max(0, i - 2); k <= Math.min(n, i + 2); k++) { t += raw[k]!; c++; }
      return Math.max(t / c, Math.min(0.26, (ground[i]?.y ?? 0) + 0.005));
    });
    const inKit = (d: number) => l.kit.some(([p, q]) => d > p - 0.2 && d < q + 0.2);
    for (let k0 = 0; k0 < n; k0 += 30) {
      const k1 = Math.min(n, k0 + 30), seed = Math.floor(rng.f() * 1e5);
      h.both(sOf(l.at(a + (k0 + 0.5) * L)), null, (g, far) => {
        const r = new Rng(seed);
        for (let i = k0; i < k1; i++) {
          const d0 = a + i * L, d1 = d0 + L, G = ground[i] ?? ground[i + 1] ?? null, G1 = ground[i + 1] ?? G;
          const tone = r.r(0.9, 1.05), u = r.f() * 3;
          const A = l.at(d0), B = l.at(d1);
          const fill = (w0: number, y0: number, y1: number) => {
            const w1 = Math.max(w0 + 0.05, (G?.w ?? 0.3) + 0.12), w2 = Math.max(w0 + 0.05, (G1?.w ?? G?.w ?? 0.3) + 0.12);
            const b0 = G ? Math.min(y0, G.y) : y0 - 0.06, b1 = G1 ? Math.min(y1, G1.y) : y1 - 0.06;
            g.use(G?.m ?? PLAIN);
            wind(g, g.vm(A.at(w0, y0), UP, d0, w0, 0.8), g.vm(B.at(w0, y1), UP, d1, w0, 0.8), g.vm(B.at(w2, b1), UP, d1, w2, 0.9), g.vm(A.at(w1, b0), UP, d0, w1, 0.9));
            if (!G) g.quad(A.at(w1, -0.3), B.at(w2, -0.3), B.at(w2, b1), A.at(w1, b0), 0.6, 0.9, A.out);
          };
          if (inKit((d0 + d1) / 2)) {
            // The kit's corner kerb is the row here; the ground behind runs up to its back.
            const y0 = Math.max(0.14, Math.min(0.26, G?.y ?? 0.14)), y1 = Math.max(0.14, Math.min(0.26, G1?.y ?? 0.14));
            fill(-0.12, y0, y1);
            g.use(PLAIN).quad(A.at(-0.12, -0.2), B.at(-0.12, -0.2), B.at(-0.12, y1), A.at(-0.12, y0), 0.6, 0.9, mul(A.out, -1));
            continue;
          }
          const gap = far ? 0 : 0.006, tuck = d1 <= l.c0 + 0.3 && l.open0 || d0 >= l.c1 - 0.3 && l.open1 ? 0.01 : 0;
          const P = l.at(d0 + gap), Q = l.at(d1 - gap);
          const m = i % 2 ? BLACK : WHITE;
          g.use(toned(m, tone));
          const t0 = top[i]!, t1 = top[i + 1]!;
          const prof = (t: number): [number, number][] => far ? [[0, -0.2], [0.03, t], [DEEP, t], [DEEP, -0.1]]
            : [[0, -0.25], [0, 0.03], [0.03, t - 0.02], [0.05, t], [DEEP - 0.015, t], [DEEP, t - 0.015], [DEEP, -0.2]];
          const pa = prof(t0 - tuck * 2).map(([w, y]) => [w + tuck, y] as [number, number]), pb = prof(t1 - tuck * 2).map(([w, y]) => [w + tuck, y] as [number, number]);
          for (let j = 0; j + 1 < pa.length; j++) {
            const [w0, y0] = pa[j]!, [w1, y1] = pa[j + 1]!, len = Math.hypot(w1 - w0, y1 - y0) || 1;
            const nw = -(y1 - y0) / len, ny = (w1 - w0) / len, nA = add(mul(P.out, nw), UP, ny), nB = add(mul(Q.out, nw), UP, ny);
            const ao0 = j === 0 ? 0.55 : j === 1 && !far ? 0.8 : 1, ao1 = j === 0 && !far ? 0.8 : 1;
            wind(g, g.vm(P.at(w0, y0), nA, u, j * 0.15, ao0), g.vm(Q.at(pb[j]![0], pb[j]![1]), nB, u + L, j * 0.15, ao0), g.vm(Q.at(pb[j + 1]![0], pb[j + 1]![1]), nB, u + L, j * 0.15 + len, ao1), g.vm(P.at(w1, y1), nA, u, j * 0.15 + len, ao1));
          }
          for (const [q, t, sg, end] of [[P, t0, -1, i === 0 || inKit(d0 - L / 2)], [Q, t1, 1, i === n - 1 || inKit(d1 + L / 2)]] as const)
            if (end) g.quad(q.at(0, -0.25), q.at(DEEP, -0.25), q.at(DEEP, t), q.at(0.03, t), 0.6, 0.9, mul(sub(B.at(0, 0), A.at(0, 0)), sg));
          fill(DEEP - 0.01, G ? Math.min(t0 - 0.02, G.y) : t0 - 0.03, G1 ? Math.min(t1 - 0.02, G1.y) : t1 - 0.03);
        }
      });
    }
    blocks += n;
    const r0 = l.c0, r1 = l.c1;
    if (o.open) {
      const at = (d: number) => ground[Math.min(n, Math.max(0, Math.round((d - a) / L)))];
      o.open({ side: l.side, d0: r0, d1: r1, at: (d) => l.at(d), ground: (d) => at(d)?.y ?? KERB - 0.04, bed: (d) => !!at(d)?.bed,
        barred: (p, q) => (g, far) => edgeRail(g, l.stations(p, q, far ? 4 : 1.5), far) });
      return;
    }
    // Railing in pieces that follow the cells.
    const parts = Math.max(1, Math.ceil((r1 - r0) / 30));
    for (let k = 0; k < parts; k++) {
      const p = r0 + ((r1 - r0) * k) / parts, q = r0 + ((r1 - r0) * (k + 1)) / parts;
      h.both(sOf(l.at(p + 0.5)), null, (g, far) => edgeRail(g, l.stations(p, q, far ? 4 : 1.5), far));
    }
  });

  return {
    lines: live.length,
    missed: lines.filter((l) => !on.has(l)).map((l) => { const p = l.at((l.a + l.b) / 2).at(0, 0); return Math.round(h.locate(p[0], p[2])?.s ?? 0) + (l.side > 0 ? 'L' : 'R'); }), blocks, kit: live.reduce((s, l) => s + l.kit.length, 0),
    covers(p: V) { const e = index.find(p[0], p[1], p[2], 0.8); return !!e && within(e, 0.5); },
    /** The foot of the railing beside a point on a replaced stretch. */
    railAt(x: number, y: number, z: number): V | null {
      const e = index.find(x, y, z, 0.7);
      return e && e.w > -0.2 && e.w < 0.6 && within(e) ? e.line.at(e.d).at(RAIL_X, 0) : null;
    },
  };
}

const STEEL = paint(0x284634, 0.5, 0.1);

/** Dark green railing with round posts and close bars, its feet sunk into the kerb. */
function edgeRail(g: Geo, st: Station[], far: boolean, X = RAIL_X, y0 = KERB, top = RAIL_TOP) {
  const d0 = st[0]!.d, d1 = st[st.length - 1]!.d, n = Math.max(1, Math.round((d1 - d0) / 1.9)), L = (d1 - d0) / n, low = y0 + 0.14;
  g.use(STEEL);
  const bar = (y: number, r: number, seg: number) => g.tube(st.map((q) => q.at(X, y)), r, seg);
  bar(top, 0.035, far ? 3 : 6);
  bar(low, 0.024, far ? 3 : 4);
  bar(top - 0.15, far ? 0.022 : 0.018, far ? 3 : 4);
  for (let i = 0; i <= n; i++) {
    const q = sample(st, d0 + L * i);
    g.tube([q.at(X, y0 - 0.08), q.at(X, top + 0.06)], far ? 0.04 : 0.042, far ? 4 : 8, 0.95, !far);
    if (i === n) break;
    const m = Math.max(2, Math.round(L / (far ? 0.48 : 0.21))), r = far ? 0.026 : 0.017;
    for (let k = 1; k < m; k++) {
      const p = sample(st, d0 + L * (i + k / m)), c = p.at(X, 0), ax: V = [p.out[2], 0, -p.out[0]];
      const nn = norm(add(mul(p.out, -1), UP, 0.25));
      const a = g.vert(add(add(c, ax, -r), UP, low), nn, 0, 0, 0.85), b = g.vert(add(add(c, ax, r), UP, low), nn, 0.05, 0, 0.85);
      wind(g, a, b, g.vert(add(add(c, ax, r), UP, top), nn, 0.05, 0.7), g.vert(add(add(c, ax, -r), UP, top), nn, 0, 0.7));
    }
  }
}
