import type { MeshBuilder, Surf, Vec3 } from '../_kit/kit';

export type B4 = { x0: number; x1: number; z0: number; z1: number };
export type Dir = 'n' | 's' | 'e' | 'w';

/** Planar polygon (convex, CCW from the front) with metric UVs projected from the world unless given. */
export function face(b: MeshBuilder, s: Surf, p: readonly Vec3[], uv?: readonly (readonly [number, number])[]) {
  const a = p[0], c = p[2], d = p[p.length - 1], e = p[1];
  const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2];
  const vx = d[0] - e[0], vy = d[1] - e[1], vz = d[2] - e[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-8) return;
  nx /= l; ny /= l; nz /= l;
  const h = Math.hypot(nx, nz);
  b.begin(s);
  let first = -1, prev = -1;
  for (let i = 0; i < p.length; i++) {
    const [x, y, z] = p[i];
    const U = uv ? uv[i][0] : h > 0.3 ? (x * nz - z * nx) / h : x;
    const V = uv ? uv[i][1] : h > 0.3 ? y : -z;
    const id = b.vert(x, y, z, nx, ny, nz, U, V);
    if (i === 0) first = id; else if (i > 1) b.tri(first, prev, id);
    prev = id;
  }
}

/** Emitted faces of a box: t top, b bottom, n s e w sides. */
export const N_ = 1, S_ = 2, E_ = 4, W_ = 8, T_ = 16, D_ = 32, SIDES = 15, ALL = 63;

export function cub(b: MeshBuilder, s: Surf, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, m = SIDES | T_) {
  if (m & S_) face(b, s, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]);
  if (m & N_) face(b, s, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]);
  if (m & E_) face(b, s, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]]);
  if (m & W_) face(b, s, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]);
  if (m & T_) face(b, s, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]]);
  if (m & D_) face(b, s, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]);
}

export interface Skin {
  /** Pattern origin: u of the left edge and the v offset subtracted from y. */
  u0?: number; v0?: number;
  /** Fit this many metres of pattern over the full side. */
  fit?: number;
}

/**
 * One side of a (possibly tapered) volume. Coordinates: t in 0..1 left→right seen from outside,
 * y height, o metres outward.
 */
export class Side {
  readonly len: number;
  readonly n: readonly [number, number];
  constructor(readonly b: MeshBuilder, readonly dir: Dir, readonly at: (y: number) => B4, yRef: number, readonly fitU = 0) {
    this.n = dir === 's' ? [0, 1] : dir === 'n' ? [0, -1] : dir === 'e' ? [1, 0] : [-1, 0];
    const r = at(yRef);
    this.len = dir === 's' || dir === 'n' ? r.x1 - r.x0 : r.z1 - r.z0;
  }
  p(t: number, y: number, o = 0): Vec3 {
    const r = this.at(y);
    switch (this.dir) {
      case 's': return [r.x0 + (r.x1 - r.x0) * t, y, r.z1 + o];
      case 'n': return [r.x1 - (r.x1 - r.x0) * t, y, r.z0 - o];
      case 'e': return [r.x1 + o, y, r.z1 - (r.z1 - r.z0) * t];
      default: return [r.x0 - o, y, r.z0 + (r.z1 - r.z0) * t];
    }
  }
  /** Convert a plan coordinate along the side (x or z) to t at height y. */
  t(c: number, y: number) {
    const r = this.at(y);
    switch (this.dir) {
      case 's': return (c - r.x0) / (r.x1 - r.x0);
      case 'n': return (r.x1 - c) / (r.x1 - r.x0);
      case 'e': return (r.z1 - c) / (r.z1 - r.z0);
      default: return (c - r.z0) / (r.z1 - r.z0);
    }
  }
  m(metres: number) { return metres / this.len; }
  /** Skin quad. */
  q(s: Surf, t0: number, t1: number, y0: number, y1: number, o = 0, k: Skin = {}) {
    const W = k.fit ?? (this.fitU || this.len), u0 = k.u0 ?? 0, v0 = k.v0 ?? 0;
    face(this.b, s, [this.p(t0, y0, o), this.p(t1, y0, o), this.p(t1, y1, o), this.p(t0, y1, o)],
      [[u0 + t0 * W, y0 - v0], [u0 + t1 * W, y0 - v0], [u0 + t1 * W, y1 - v0], [u0 + t0 * W, y1 - v0]]);
  }
  /** Box standing proud of the side. Faces: 1 front, 2 top, 4 bottom, 8 ends. */
  bx(s: Surf, t0: number, t1: number, y0: number, y1: number, o0: number, o1: number, m = 15) {
    const b = this.b, P = (t: number, y: number, o: number) => this.p(t, y, o);
    if (m & 1) face(b, s, [P(t0, y0, o1), P(t1, y0, o1), P(t1, y1, o1), P(t0, y1, o1)]);
    if (m & 2) face(b, s, [P(t0, y1, o1), P(t1, y1, o1), P(t1, y1, o0), P(t0, y1, o0)]);
    if (m & 4) face(b, s, [P(t0, y0, o0), P(t1, y0, o0), P(t1, y0, o1), P(t0, y0, o1)]);
    if (m & 8) {
      face(b, s, [P(t0, y0, o0), P(t0, y0, o1), P(t0, y1, o1), P(t0, y1, o0)]);
      face(b, s, [P(t1, y0, o1), P(t1, y0, o0), P(t1, y1, o0), P(t1, y1, o1)]);
    }
  }
  /** Recessed opening: back wall, reveals, soffit and sill. */
  recess(back: Surf, reveal: Surf, t0: number, t1: number, y0: number, y1: number, d: number, k: Skin = {}, soffit: Surf = reveal, o = 0) {
    const b = this.b, P = (t: number, y: number, q: number) => this.p(t, y, q);
    const o0 = o - d;
    const A = P(t0, y0, o), [nx, nz] = this.n;
    const deep = (x: number, _y: number, z: number) => 0.95 - 0.5 * Math.min(1, Math.max(0, -((x - A[0]) * nx + (z - A[2]) * nz) / Math.max(d, 0.1)));
    b.shade({ ao: 0.5 }, () => this.q(back, t0, t1, y0, y1, o0, k));
    b.shade({ ao: deep }, () => face(b, reveal, [P(t0, y0, o), P(t0, y0, o0), P(t0, y1, o0), P(t0, y1, o)]));
    b.shade({ ao: deep }, () => face(b, reveal, [P(t1, y0, o0), P(t1, y0, o), P(t1, y1, o), P(t1, y1, o0)]));
    b.shade({ ao: 0.5 }, () => face(b, soffit, [P(t0, y1, o0), P(t1, y1, o0), P(t1, y1, o), P(t0, y1, o)]));
    face(b, reveal, [P(t0, y0, o), P(t1, y0, o), P(t1, y0, o0), P(t0, y0, o0)]);
  }
}

export type Sides = Record<Dir, Side>;
export function sides(b: MeshBuilder, at: (y: number) => B4, yRef: number, fitX = 0, fitZ = 0): Sides {
  return { s: new Side(b, 's', at, yRef, fitX), n: new Side(b, 'n', at, yRef, fitX), e: new Side(b, 'e', at, yRef, fitZ), w: new Side(b, 'w', at, yRef, fitZ) };
}
export const fixed = (x0: number, z0: number, x1: number, z1: number) => { const r = { x0, x1, z0, z1 }; return () => r; };

export function lid(b: MeshBuilder, s: Surf, r: B4, y: number, down = false) {
  cub(b, s, r.x0, y, r.z0, r.x1, y, r.z1, down ? D_ : T_);
}

/** Deterministic hash in 0..1. */
export function hash(a: number, b = 0, c = 0) {
  let h = Math.imul(Math.round(a * 16) | 0, 374761393) ^ Math.imul(Math.round(b * 16) | 0, 668265263) ^ Math.imul(Math.round(c * 16) | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Flat polygon with any winding, turned toward n. */
export function faceTo(b: MeshBuilder, s: Surf, p: Vec3[], n: Vec3) {
  const [a, c, d] = p;
  const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  const k = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2];
  face(b, s, k < 0 ? p.slice().reverse() : p);
}

/** Faces of a Wall box. */
export const F = 1, UP = 2, DN = 4, LT = 8, RT = 16, BK = 32, BOX = 31;

/**
 * Flat wall in metres: u runs left to right seen from outside, o points outward.
 * `from` is the left end in plan.
 */
export class Wall {
  readonly len: number;
  readonly d: readonly [number, number];
  readonly n: readonly [number, number];
  constructor(readonly b: MeshBuilder, readonly from: readonly [number, number], to: readonly [number, number]) {
    const dx = to[0] - from[0], dz = to[1] - from[1];
    this.len = Math.hypot(dx, dz);
    this.d = [dx / this.len, dz / this.len];
    this.n = [-this.d[1], this.d[0]];
  }
  p(u: number, y: number, o = 0): Vec3 { return [this.from[0] + this.d[0] * u + this.n[0] * o, y, this.from[1] + this.d[1] * u + this.n[1] * o]; }
  /** u of a plan coordinate along the wall. */
  u(c: number) { return Math.abs(this.d[0]) > 0.5 ? (c - this.from[0]) * this.d[0] : (c - this.from[1]) * this.d[1]; }
  /** Front quad with metric uvs. */
  q(s: Surf, u0: number, u1: number, y0: number, y1: number, o = 0, v0 = 0) {
    if (u1 - u0 < 1e-3 || y1 - y0 < 1e-3) return;
    face(this.b, s, [this.p(u0, y0, o), this.p(u1, y0, o), this.p(u1, y1, o), this.p(u0, y1, o)], [[u0, y0 - v0], [u1, y0 - v0], [u1, y1 - v0], [u0, y1 - v0]]);
  }
  /** Horizontal quad facing up or down. */
  h(s: Surf, u0: number, u1: number, y: number, o0: number, o1: number, down = false) {
    const P = [this.p(u0, y, o1), this.p(u1, y, o1), this.p(u1, y, o0), this.p(u0, y, o0)];
    face(this.b, s, down ? P.reverse() : P);
  }
  /** Side quad at u facing left (-1) or right (1). */
  e(s: Surf, u: number, y0: number, y1: number, o0: number, o1: number, dir: number) {
    const P = [this.p(u, y0, o1), this.p(u, y0, o0), this.p(u, y1, o0), this.p(u, y1, o1)];
    face(this.b, s, dir > 0 ? P : P.reverse());
  }
  box(s: Surf, u0: number, u1: number, y0: number, y1: number, o0: number, o1: number, m = BOX) {
    if (m & F) this.q(s, u0, u1, y0, y1, o1);
    if (m & UP) this.h(s, u0, u1, y1, o0, o1);
    if (m & DN) this.h(s, u0, u1, y0, o0, o1, true);
    if (m & LT) this.e(s, u0, y0, y1, o0, o1, -1);
    if (m & RT) this.e(s, u1, y0, y1, o0, o1, 1);
    if (m & BK) face(this.b, s, [this.p(u1, y0, o0), this.p(u0, y0, o0), this.p(u0, y1, o0), this.p(u1, y1, o0)]);
  }
  /** Occlusion that deepens from o back to o - d. */
  deep(o: number, d: number, lo = 0.4) {
    return (x: number, _y: number, z: number) => {
      const q = (x - this.from[0]) * this.n[0] + (z - this.from[1]) * this.n[1];
      return 1 - (1 - lo) * Math.min(1, Math.max(0, (o - q) / d));
    };
  }
  /** Inward-facing shell of a recess from o back to o - d. */
  shell(back: Surf | null, side: Surf, u0: number, u1: number, y0: number, y1: number, d: number, o = 0, top: Surf = side, floor: Surf | null = side, v0 = 0) {
    if (back) this.q(back, u0, u1, y0, y1, o - d, v0);
    this.e(side, u0, y0, y1, o - d, o, 1); this.e(side, u1, y0, y1, o - d, o, -1);
    this.h(top, u0, u1, y1, o - d, o, true);
    if (floor) this.h(floor, u0, u1, y0, o - d, o);
  }
  /** Wall skin with rectangular holes [u0, u1, y0, y1]. */
  cut(s: Surf, u0: number, u1: number, y0: number, y1: number, holes: readonly Rect[], o = 0, v0 = 0) {
    for (const r of subtract([u0, u1, y0, y1], holes)) this.q(s, r[0], r[1], r[2], r[3], o, v0);
  }
}

export type Rect = readonly [number, number, number, number];

/** Pieces of a rectangle left after removing holes. */
export function subtract(r: Rect, holes: readonly Rect[]): Rect[] {
  const hs = holes.filter((h) => h[0] < r[1] && h[1] > r[0] && h[2] < r[3] && h[3] > r[2]);
  if (!hs.length) return [r];
  const xs = [...new Set([r[0], r[1], ...hs.flatMap((h) => [Math.max(r[0], h[0]), Math.min(r[1], h[1])])])].sort((a, b) => a - b);
  const out: Rect[] = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = xs[i], c = xs[i + 1];
    let y = r[2];
    for (const h of hs.filter((h) => h[0] <= a + 1e-6 && h[1] >= c - 1e-6).sort((p, q) => p[2] - q[2])) {
      if (h[2] > y + 1e-3) out.push([a, c, y, h[2]]);
      y = Math.max(y, h[3]);
    }
    if (r[3] > y + 1e-3) out.push([a, c, y, r[3]]);
  }
  return out;
}

/** Tapered box member from a to c with half sizes [w, h] at each end. */
export function member(b: MeshBuilder, s: Surf, a: Vec3, c: Vec3, wa: number, ha: number, wc = wa, hc = ha, caps = false) {
  let dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2];
  const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
  let sx = -dz, sz = dx; const sl = Math.hypot(sx, sz);
  if (sl < 1e-3) { sx = 1; sz = 0; } else { sx /= sl; sz /= sl; }
  const ux = -sz * dy, uy = sz * dx - sx * dz, uz = sx * dy;
  const ring = (p: Vec3, w: number, h: number): Vec3[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [p[0] + sx * w * i + ux * h * j, p[1] + uy * h * j, p[2] + sz * w * i + uz * h * j]);
  const A = ring(a, wa, ha), C = ring(c, wc, hc);
  const mid: Vec3 = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, q = [A[i], A[j], C[j], C[i]];
    faceTo(b, s, q, [(A[i][0] + A[j][0]) / 2 - a[0], (A[i][1] + A[j][1]) / 2 - a[1], (A[i][2] + A[j][2]) / 2 - a[2]]);
  }
  if (caps) { faceTo(b, s, A, [a[0] - mid[0], a[1] - mid[1], a[2] - mid[2]]); faceTo(b, s, C, [c[0] - mid[0], c[1] - mid[1], c[2] - mid[2]]); }
}

/** Closed faceted solid between a base ring and a top ring of equal length. */
export function hull(b: MeshBuilder, s: Surf | ((i: number) => Surf), A: readonly Vec3[], C: readonly Vec3[], skip: readonly number[] = []) {
  const n = A.length, mid = A.reduce((m, p) => [m[0] + p[0] / n, m[1] + p[2] / n], [0, 0]);
  for (let i = 0; i < n; i++) {
    if (skip.includes(i)) continue;
    const j = (i + 1) % n, surf = typeof s === 'function' ? s(i) : s;
    const out: Vec3 = [(A[i][0] + A[j][0]) / 2 - mid[0], 0, (A[i][2] + A[j][2]) / 2 - mid[1]];
    faceTo(b, surf, [A[i], A[j], C[j]], out);
    faceTo(b, surf, [A[i], C[j], C[i]], out);
  }
}
