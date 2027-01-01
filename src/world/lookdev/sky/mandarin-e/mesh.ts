// Massing of the hotel: two wings meeting at the corner toward the bay, end fins, crown, podium and rear terraces.
import { Rng, convexHull, orient, simplify, triangulate } from '../../../buildings/core/geom';
import { BAND, BASE, BAY, BAYS, CORE, CUT, FIN, FIN_EAST, FIN_TOP, FLOOR, FLOORS, HEAD, K, PODIUM, ROOFBOX, SLAB, SLOT, TOP } from './plan';

type V2 = [number, number];
type V3 = [number, number, number];
type C3 = [number, number, number];
export interface Part { id: string; footprint: V2[]; minY: number; maxY: number }
export interface Frame { o: V2; t: V2; n: V2; len: number }

export const WHITE: C3 = [0.74, 0.72, 0.68];
export const GREEN: C3 = [0.115, 0.19, 0.14];
const DARK: C3 = [0.03, 0.035, 0.045], ROOF: C3 = [0.17, 0.17, 0.165], LEAF: C3 = [0.07, 0.12, 0.04];

export function frame(a: V2, b: V2): Frame {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, t: V2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  return { o: a, t, n: [-t[1], t[0]], len };
}
const at = (f: Frame, s: number, h: number, d = 0): V3 => [f.o[0] + f.t[0] * s + f.n[0] * d, h, f.o[1] + f.t[1] * s + f.n[1] * d];
const xz = (v: V3): V2 => [v[0], v[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Mesh {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; kind: number[] = []; col: number[] = []; idx: number[] = [];
  private k = [0, 0, 0, 0]; private c: C3 = WHITE; private ao = 1;
  constructor(readonly gy: number) {}
  get tris() { return this.idx.length / 3; }
  use(kind: number, c: C3 = WHITE, a = 0, b = 0, e = 0, ao = 1) { this.k = [kind, a, b, e]; this.c = c; this.ao = ao; return this; }
  private v(p: V3, n: V3, u: number, v: number, ao = this.ao) {
    this.pos.push(p[0], p[1] + this.gy, p[2]); this.nrm.push(...n); this.uv.push(u, v); this.kind.push(...this.k); this.col.push(...this.c, ao);
    return this.pos.length / 3 - 1;
  }
  quad(a: V3, b: V3, c: V3, d: V3, uv: [number, number, number, number] | null = null, ao0 = this.ao, ao1 = this.ao) {
    const e = sub(b, a), f = sub(d, a), w = Math.hypot(...e), h = Math.hypot(...f);
    if (w < 1e-4 || h < 1e-4) return;
    const n = unit(cross(e, f)), [u0, v0, u1, v1] = uv ?? [0, 0, w, h];
    const i = this.v(a, n, u0, v0, ao0); this.v(b, n, u1, v0, ao0); this.v(c, n, u1, v1, ao1); this.v(d, n, u0, v1, ao1);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** Wall panel; uv in metres from its lower left unless given. */
  rect(f: Frame, s0: number, h0: number, s1: number, h1: number, d = 0, uv?: [number, number, number, number]) {
    if (s1 - s0 < 1e-3 || h1 - h0 < 1e-3) return;
    this.quad(at(f, s0, h0, d), at(f, s1, h0, d), at(f, s1, h1, d), at(f, s0, h1, d), uv ?? [0, 0, s1 - s0, h1 - h0]);
  }
  /** Box between depths d0 and d1. Sides: 1 front, 2 back, 4 left, 8 right, 16 top, 32 bottom. */
  box(f: Frame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides = 61) {
    const P = (s: number, h: number, d: number) => at(f, s, h, d), w = s1 - s0, t = d1 - d0;
    if (sides & 1) this.quad(P(s0, h0, d1), P(s1, h0, d1), P(s1, h1, d1), P(s0, h1, d1), [s0, h0, s1, h1]);
    if (sides & 2) this.quad(P(s1, h0, d0), P(s0, h0, d0), P(s0, h1, d0), P(s1, h1, d0), [0, h0, w, h1]);
    if (sides & 4) this.quad(P(s0, h0, d0), P(s0, h0, d1), P(s0, h1, d1), P(s0, h1, d0), [0, h0, t, h1]);
    if (sides & 8) this.quad(P(s1, h0, d1), P(s1, h0, d0), P(s1, h1, d0), P(s1, h1, d1), [0, h0, t, h1]);
    if (sides & 16) this.quad(P(s0, h1, d1), P(s1, h1, d1), P(s1, h1, d0), P(s0, h1, d0), [0, 0, w, t]);
    if (sides & 32) this.quad(P(s0, h0, d0), P(s1, h0, d0), P(s1, h0, d1), P(s0, h0, d1), [0, 0, w, t], this.ao * 0.7, this.ao * 0.7);
  }
  /** Inward faces of a recess from depth d1 back to d0. */
  reveal(f: Frame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number, sides = 60) {
    const P = (s: number, h: number, d: number) => at(f, s, h, d), a = this.ao;
    if (sides & 4) this.quad(P(s0, h0, d1), P(s0, h0, d0), P(s0, h1, d0), P(s0, h1, d1), null, a, a);
    if (sides & 8) this.quad(P(s1, h0, d0), P(s1, h0, d1), P(s1, h1, d1), P(s1, h1, d0), null, a, a);
    if (sides & 16) this.quad(P(s0, h0, d1), P(s1, h0, d1), P(s1, h0, d0), P(s0, h0, d0), null, a, a * 0.6);
    if (sides & 32) this.quad(P(s0, h1, d0), P(s1, h1, d0), P(s1, h1, d1), P(s0, h1, d1), null, a * 0.5, a * 0.8);
  }
  cap(ring: V2[], y: number, down = false) {
    const t = triangulate(ring), i = this.pos.length / 3, n: V3 = [0, down ? -1 : 1, 0];
    for (const q of t.pts) this.v([q[0], y, q[1]], n, q[0], q[1]);
    for (let k = 0; k < t.idx.length; k += 3) this.idx.push(i + t.idx[k], i + t.idx[k + (down ? 2 : 1)], i + t.idx[k + (down ? 1 : 2)]);
  }
  walls(ring: V2[], y0: number, y1: number, skip?: (f: Frame) => boolean) {
    const r = orient(ring) as V2[]; let s = 0;
    for (let k = 0; k < r.length; k++) {
      const f = frame(r[k], r[(k + 1) % r.length]);
      if (!skip?.(f)) this.quad(at(f, 0, y0), at(f, f.len, y0), at(f, f.len, y1), at(f, 0, y1), [s, y0, s + f.len, y1]);
      s += f.len;
    }
  }
}

/** The two public faces of the L-shaped slab, each running left to right seen from outside. */
export function wings(slab: V2[]) {
  const r = orient(slab) as V2[], fs = r.map((p, i) => frame(p, r[(i + 1) % r.length]));
  let best = 0, bl = 0;
  fs.forEach((f, i) => { const l = Math.min(f.len, fs[(i + 1) % fs.length].len); if (l > bl) { bl = l; best = i; } });
  const n = fs.length, A = fs[best], B = fs[(best + 1) % n];
  return { A, B, endA: fs[(best + n - 1) % n], endB: fs[(best + 2) % n] };
}

function wing(m: Mesh, f: Frame, w: number, lod: number) {
  const L = f.len, inner = w === 0, fin = inner ? FIN : FIN_EAST; // wing 0 has the corner on its right
  // Span measured from the outer end.
  const X = (a: number, b: number): [number, number] => (inner ? [a, b] : [L - b, L - a]);
  const g0 = fin + SLOT, g1 = L - CUT - BAY, cell = (g1 - g0) / BAYS;
  const [f0, f1] = X(0, fin), [s0, s1] = X(fin, g0), [a0, a1] = X(g0, g1), [b0, b1] = X(g1, L - CUT), [c0, c1] = X(g0, L - CUT);
  const out = 0.5, back = -1.6, deep = lod === 2 ? 0 : 1;

  // End fin with its lit mark.
  m.use(K.green, GREEN).box(f, f0, -2, -7.5, f1, FIN_TOP, out, lod === 2 ? 12 | 16 : 30);
  m.use(K.mark, GREEN, fin, FIN_TOP).rect(f, f0, -2, f1, FIN_TOP, out, [0, -2, fin, FIN_TOP]);

  // Stair slot between fin and grid.
  const sd = deep ? back : 0.05;
  m.use(K.stair, DARK, SLOT, w, 0, 0.8).rect(f, s0, -2, s1, TOP - 1.2, sd, [0, -2 - BASE, SLOT, TOP - 1.2 - BASE]);
  if (deep) { m.use(K.solid, WHITE, 0, 0, 0, 0.75).reveal(f, s0, -2, s1, TOP, back, 0, inner ? 8 : 4); m.use(K.roof, ROOF).cap([xz(at(f, s0, 0, 0)), xz(at(f, s1, 0, 0)), xz(at(f, s1, 0, back)), xz(at(f, s0, 0, back))], TOP - 1.2); }

  // Window grid.
  m.use(K.grid, WHITE, cell, w).rect(f, a0, BASE, a1, HEAD);

  // Open bays beside the corner.
  if (lod === 0) {
    const D = 2.4, th = BAND * FLOOR;
    m.use(K.glass, WHITE, BAY, 0, 0, 0.85).rect(f, b0, BASE, b1, HEAD, -D);
    m.use(K.solid, WHITE, 0, 0, 0, 0.8).reveal(f, b0, BASE, b1, HEAD, -D, 0, 12);
    m.use(K.solid, WHITE).reveal(f, b0, BASE, b1, HEAD, -D, 0, 48);
    for (let k = 0; k < FLOORS; k++) { const y = BASE + k * FLOOR; m.use(K.solid, WHITE, 0, 0, 0, 0.95).box(f, b0, y, -D, b1, y + th, 0, 1 | 16 | 32); }
    m.use(K.solid, WHITE).box(f, inner ? b1 - 0.3 : b0, BASE, -0.4, inner ? b1 : b0 + 0.3, HEAD, 0, 13);
  } else m.use(K.bay, WHITE, BAY, inner ? 1 : 0).rect(f, b0, BASE, b1, HEAD);

  // Sign band.
  m.use(K.sign, GREEN, c1 - c0, TOP - HEAD).rect(f, c0, HEAD, c1, TOP, 0.08);
  m.use(K.green, GREEN).box(f, c0, HEAD, -0.6, c1, TOP, 0.08, 2 | 12 | 16 | 32);

  // Podium: two tall glazed storeys under a row of vents.
  const pod = BASE - 10.2;
  m.use(K.podium, WHITE, cell, w, inner ? 0 : BAY).rect(f, c0, 10.2, c1, BASE, 0, [0, 0, c1 - c0, pod]);
  if (lod < 2) {
    m.use(K.solid, WHITE);
    m.box(f, c0, 10.0, 0, c1, 10.9, 0.7, 61);
    if (lod === 0) { m.box(f, c0, 15.6, 0, c1, 16.2, 0.35, 61); m.box(f, c0, BASE - 0.5, 0, c1, BASE, 0.3, 61); }
  }
  if (w === 0) {
    // Entrance: recessed lobby under two green canopies.
    const r = deep ? -2.2 : 0;
    m.use(K.lobby, DARK, c1 - c0, 4.8, 0, 0.7).rect(f, c0, -2, c1, 4.8, r, [0, -2, c1 - c0, 4.8]);
    m.use(K.green, GREEN).box(f, c0 - 0.2, 4.6, r, c1 + 1.5, 6.9, 4.2, 61);
    m.use(K.lobby, DARK, c1 - c0, 1.7, 1, 0.7).rect(f, c0, 6.9, c1, 8.6, r * 0.5);
    m.use(K.green, GREEN).box(f, c0 + 3, 8.5, r * 0.5, c1 - 2, 10.1, 2.6, 61);
    if (deep) { m.use(K.solid, WHITE, 0, 0, 0, 0.7).reveal(f, c0, -2, c1, 8.6, r, 0, 12); m.use(K.solid, WHITE).rect(f, c0, 6.9, c1, 10.2, r * 0.5 - 0.05); }
    if (lod === 0) for (let s = c0 + 4; s < c1 - 2; s += cell * 2) m.use(K.solid, DARK).box(f, s - 0.3, -1, 2.6, s + 0.3, 4.6, 3.2, 15);
  } else {
    // The pool deck of the neighbour stands against this side.
    m.use(K.solid, WHITE).rect(f, c0, -2, c1, 10.2, 0, [0, -2, c1 - c0, 10.2]);
  }
}

export function buildHotel(parts: Part[], gy: number, lod: number): Mesh {
  const m = new Mesh(gy), part = (id: string) => parts.find((p) => p.id === id)!;
  const slab = part(SLAB), { A, B, endA, endB } = wings(slab.footprint);
  wing(m, A, 0, lod); wing(m, B, 1, lod);

  // Chamfered corner with its dark slot.
  const pa = xz(at(A, A.len - CUT, 0)), pb = xz(at(B, CUT, 0)), cf = frame(pa, pb), cd = lod === 2 ? 0 : -1.2;
  m.use(K.slot, DARK, cf.len, 0, 0, 0.8).rect(cf, 0, -2, cf.len, TOP - 1.5, cd, [0, -2 - BASE, cf.len, TOP - 1.5 - BASE]);
  if (cd) {
    m.use(K.solid, WHITE, 0, 0, 0, 0.85).reveal(cf, 0, -2, cf.len, TOP, cd, 0, 12);
    m.use(K.roof, ROOF).cap([pa, pb, xz(at(cf, cf.len, 0, cd)), xz(at(cf, 0, 0, cd))], TOP - 1.5);
  }

  // Body behind the faces.
  const body: V2[] = [xz(at(A, 1, 0, -3)), xz(at(A, A.len - 3, 0, -3)), xz(at(B, B.len - 1, 0, -3)), xz(at(B, B.len - 1, 0, -9)), xz(at(A, A.len - 9, 0, -9)), xz(at(A, 1, 0, -9.5))];
  m.use(K.roof, ROOF).cap(orient(body) as V2[], TOP - 1.4);
  const deck: V2[] = [xz(at(A, FIN, 0, -0.3)), xz(at(A, A.len - CUT, 0, -0.3)), xz(at(B, CUT, 0, -0.3)), xz(at(B, B.len - FIN_EAST, 0, -0.3)), xz(at(B, B.len - FIN_EAST, 0, -4)), xz(at(A, A.len - 4, 0, -4)), xz(at(A, FIN, 0, -4))];
  m.cap(orient(deck) as V2[], TOP - 1.4);
  m.use(K.rear, WHITE).walls(body, -2, TOP - 1.4, (f) => f.n[0] * A.n[0] + f.n[1] * A.n[1] > 0.9 || f.n[0] * B.n[0] + f.n[1] * B.n[1] > 0.9 || f.len < 12);
  // White return behind each fin.
  for (const [f, s] of [[A, 0.6], [B, B.len - 0.6]] as [Frame, number][]) {
    const len = (f === A ? endA : endB).len;
    m.use(K.solid, WHITE).box(f, f === A ? s : s - 3, -2, -Math.max(len, 12) - 3, f === A ? s + 3 : s, TOP - 3.5, -7, 31);
  }

  // Rear: terraced rooms stepping down toward the north.
  const hidden = (f: Frame) => {
    const p = at(f, f.len / 2, 0, 1.5);
    const inside = (g: Frame) => { const dx = p[0] - g.o[0], dz = p[2] - g.o[1], s = dx * g.t[0] + dz * g.t[1], d = dx * g.n[0] + dz * g.n[1]; return s > -1 && s < g.len + 1 && d < 0.5 && d > -12; };
    return inside(A) || inside(B);
  };
  const core = part(CORE), pod = part(PODIUM), top = part(ROOFBOX);
  const rng = new Rng(5);
  if (pod) { m.use(K.rear, WHITE).walls(pod.footprint, -2, pod.maxY - gy, hidden); m.use(K.roof, [0.16, 0.2, 0.1]).cap(pod.footprint, pod.maxY - gy); }
  if (core) { m.use(K.rear, WHITE).walls(lod === 2 ? (convexHull(core.footprint) as V2[]) : core.footprint, core.minY - gy, core.maxY - gy, hidden); m.use(K.roof, ROOF).cap(core.footprint, core.maxY - gy); }
  if (top) { m.use(K.solid, WHITE).walls(top.footprint, top.minY - gy - 1, top.maxY - gy); m.use(K.roof, ROOF).cap(top.footprint, top.maxY - gy); }
  const steps = parts.filter((p) => ![SLAB, CORE, PODIUM, ROOFBOX].includes(p.id)).sort((a, b) => a.maxY - b.maxY);
  steps.forEach((p, i) => {
    if (lod === 2 && i % 3 !== 2 && i !== steps.length - 1) return;
    const y1 = p.maxY - gy, y0 = lod === 2 ? steps[Math.max(0, i - 2)].minY - gy : p.minY - gy;
    const ring = (lod === 2 ? convexHull(steps[Math.max(0, i - 2)].footprint) : lod === 1 ? simplify(p.footprint, 1.2) : p.footprint) as V2[];
    m.use(K.rear, WHITE).walls(ring, y0, y1);
    m.use(K.leaf, LEAF).cap(ring, y1);
    if (lod === 0) {
      const r = orient(ring) as V2[];
      r.forEach((q, k) => { const f = frame(q, r[(k + 1) % r.length]); if (f.len > 1.5) { m.use(K.solid, WHITE).box(f, 0, y1 - 0.2, -0.3, f.len, y1 + 1, 0.15, 19); if (rng.chance(0.5)) m.use(K.leaf, LEAF).box(f, 0.2, y1, -1.4, f.len - 0.2, y1 + 1.5, -0.4, 17); } });
    }
  });
  return m;
}
