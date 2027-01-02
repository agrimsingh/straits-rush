/** Growable vertex soup in the packed layout the track shader reads, plus simple solid primitives. */
import { ATLAS_H, ATLAS_W, T, TILE_M, type Rect } from './atlas';

export type V = [number, number, number];
export const UP: V = [0, 1, 0];

/** Shading modes understood by material.ts. */
export const M = { tile: 0, road: 1, sign: 2, kerb: 3, boost: 4, ramp: 5, water: 6, glow: 7, ride: 8, hazard: 9, chequer: 10, paint: 11, lamp: 12, glass: 13, foam: 14, runoff: 15 } as const;

/** Bytes per vertex: pos 3f, uv 2f, normal 3i8 + light i8, colour 4u8, info 4u8, ext 2i16. */
export const STRIDE = 36;
const F = STRIDE / 4;
/** Added to the mode of surfaces laid over the road, which are pulled toward the eye. */
export const DECAL = 32;

export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V): V => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const up = (a: V, h: number): V => [a[0], a[1] + h, a[2]];
export const dist = (a: V, b: V) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const shade = (c: number, k: number) => (Math.min(255, ((c >> 16) & 255) * k) << 16) | (Math.min(255, ((c >> 8) & 255) * k) << 8) | Math.min(255, (c & 255) * k);
export const blend = (a: number, b: number, t: number) => {
  const f = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
  return f(16) | f(8) | f(0);
};
export const hex = (c: string | number) => (typeof c === 'number' ? c : parseInt(c.replace('#', ''), 16));

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Local frame: origin, right (x) and forward (z) horizontal axes. */
export class Fr {
  constructor(readonly o: V, readonly x: V, readonly z: V) {}
  /** Frame whose +z points along (fx, fz); +x is to its left. */
  static at(o: V, fx: number, fz: number) { const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l; return new Fr(o, [fz, 0, -fx], [fx, 0, fz]); }
  p(x: number, y: number, z: number): V { const { o, x: a, z: b } = this; return [o[0] + a[0] * x + b[0] * z, o[1] + y + a[1] * x + b[1] * z, o[2] + a[2] * x + b[2] * z]; }
  dir(x: number, y: number, z: number): V { const { x: a, z: b } = this; return [a[0] * x + b[0] * z, y, a[2] * x + b[2] * z]; }
  child(x: number, y: number, z: number, yaw = 0) { const c = Math.cos(yaw), s = Math.sin(yaw); return Fr.at(this.p(x, y, z), this.z[0] * c + this.x[0] * s, this.z[2] * c + this.x[2] * s); }
}

export interface Packed { data: ArrayBuffer; index: Uint16Array | Uint32Array; verts: number; min: V; max: V }

export class Mesh {
  n = 0;
  ni = 0;
  private buf = new ArrayBuffer(STRIDE * 1024);
  private f = new Float32Array(this.buf);
  private b = new Uint8Array(this.buf);
  private s8 = new Int8Array(this.buf);
  private s16 = new Int16Array(this.buf);
  idx = new Uint32Array(2048);

  // Current material.
  r = 255; g = 255; bl = 255; e = 0;
  mode: number = M.tile; tile: number = T.plain; p0 = 0; p1 = 0;
  /** Baked lamp light 0..1. */
  light = 0.5;
  /** Multiplies texture repeats. */
  scale = 1;
  /** Per-vertex lamp light lookup, used when set. */
  lightAt: ((x: number, y: number, z: number) => number) | null = null;
  ao = 1;
  /** Companion mesh for alpha-cut foliage. */
  cut: Mesh | null = null;
  /** Companion mesh for lantern sprites. */
  glowCut: Mesh | null = null;
  /** Extra per-vertex values in metres (centimetre steps). */
  e0 = 0; e1 = 0;

  private grow() {
    const nb = new ArrayBuffer(this.buf.byteLength * 2);
    new Uint8Array(nb).set(this.b);
    this.buf = nb; this.f = new Float32Array(nb); this.b = new Uint8Array(nb); this.s8 = new Int8Array(nb); this.s16 = new Int16Array(nb);
  }

  /** Tiled, tinted surface. `glow` 0..1 adds self light. */
  use(c: number, tile: number = T.plain, glow = 0, scale = 1) { return this.mat(M.tile, c, tile, glow, 0, 0, scale); }
  glow(c: number, k = 1, anim = 0) { return this.mat(M.glow, c, anim, k); }
  mat(mode: number, c: number, tile = 0, glow = 0, p0 = 0, p1 = 0, scale = 1) {
    this.mode = mode; this.tile = tile; this.p0 = p0; this.p1 = p1; this.scale = scale; this.ao = 1; this.e0 = this.e1 = 0;
    this.r = (c >> 16) & 255; this.g = (c >> 8) & 255; this.bl = c & 255; this.e = Math.round(Math.max(0, Math.min(1, glow)) * 255);
    return this;
  }
  col(c: number) { this.r = (c >> 16) & 255; this.g = (c >> 8) & 255; this.bl = c & 255; return this; }

  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number): number {
    if ((this.n + 1) * STRIDE > this.buf.byteLength) this.grow();
    const i = this.n++, o = i * F, q = i * STRIDE, f = this.f, b = this.b, s = this.s8;
    f[o] = x; f[o + 1] = y; f[o + 2] = z; f[o + 3] = u; f[o + 4] = w;
    s[q + 20] = nx * 127; s[q + 21] = ny * 127; s[q + 22] = nz * 127;
    const L = this.lightAt ? this.lightAt(x, y, z) : this.light;
    s[q + 23] = (L < 0 ? 0 : L > 1 ? 1 : L) * 127;
    const a = this.ao;
    b[q + 24] = this.r * a; b[q + 25] = this.g * a; b[q + 26] = this.bl * a; b[q + 27] = this.e;
    this.s16[q / 2 + 16] = Math.round(this.e0 * 100); this.s16[q / 2 + 17] = Math.round(this.e1 * 100);
    b[q + 28] = this.mode; b[q + 29] = this.tile; b[q + 30] = this.p0; b[q + 31] = this.p1;
    return i;
  }
  vert(p: V, n: V, u = 0, w = 0) { return this.v(p[0], p[1], p[2], n[0], n[1], n[2], u, w); }

  tri(a: number, b: number, c: number) {
    if (this.ni + 3 > this.idx.length) { const x = new Uint32Array(this.idx.length * 2); x.set(this.idx); this.idx = x; }
    this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c;
  }
  /** Triangle wound to face along the first vertex's normal. */
  face(a: number, b: number, c: number) {
    const f = this.f, A = a * F, B = b * F, C = c * F;
    const ux = f[B] - f[A], uy = f[B + 1] - f[A + 1], uz = f[B + 2] - f[A + 2], vx = f[C] - f[A], vy = f[C + 1] - f[A + 1], vz = f[C + 2] - f[A + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, q = a * STRIDE + 20, s = this.s8;
    if (nx * s[q] + ny * s[q + 1] + nz * s[q + 2] < 0) this.tri(a, c, b); else this.tri(a, b, c);
  }
  quadI(a: number, b: number, c: number, d: number) {
    // Pick the winding from the diagonals so degenerate corners do not flip it.
    const f = this.f, A = a * F, B = b * F, C = c * F, D = d * F;
    const ux = f[C] - f[A], uy = f[C + 1] - f[A + 1], uz = f[C + 2] - f[A + 2], vx = f[D] - f[B], vy = f[D + 1] - f[B + 1], vz = f[D + 2] - f[B + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, q = a * STRIDE + 20, s = this.s8;
    if (nx * s[q] + ny * s[q + 1] + nz * s[q + 2] < 0) { this.tri(a, c, b); this.tri(a, d, c); } else { this.tri(a, b, c); this.tri(a, c, d); }
  }
  /** Join a grid of rows x cols vertices starting at base. */
  grid(base: number, rows: number, cols: number) {
    for (let r = 0; r + 1 < rows; r++) for (let c = 0; c + 1 < cols; c++) { const a = base + r * cols + c; this.quadI(a, a + 1, a + cols + 1, a + cols); }
  }

  private k() { return this.mode === M.tile ? this.scale / TILE_M[this.tile] : this.scale; }

  /** Flat quad a-b-c-d (a bottom-left, b bottom-right, c top-right, d top-left). Faces `hint` when given. */
  quad(a: V, b: V, c: V, d: V, hint?: V, u0 = 0, v0 = 0, ao0 = 1) {
    let n = norm(cross(sub(c, a), sub(d, b)));
    if (hint && dot(n, hint) < 0) n = mul(n, -1);
    const k = this.k(), w = dist(a, b) * k, h = dist(a, d) * k, keep = this.ao;
    this.ao = keep * ao0;
    const i = this.vert(a, n, u0, v0 + h); this.vert(b, n, u0 + w, v0 + h);
    this.ao = keep;
    this.vert(c, n, u0 + w, v0); this.vert(d, n, u0, v0);
    this.quadI(i, i + 1, i + 2, i + 3);
  }
  quad2(a: V, b: V, c: V, d: V) { const n = norm(cross(sub(c, a), sub(d, b))); this.quad(a, b, c, d, n); this.quad(a, b, c, d, mul(n, -1)); }
  tri3(a: V, b: V, c: V, hint?: V) {
    let n = norm(cross(sub(b, a), sub(c, a)));
    if (hint && dot(n, hint) < 0) n = mul(n, -1);
    const k = this.k(), i = this.vert(a, n, 0, 0);
    this.vert(b, n, dist(a, b) * k, 0); this.vert(c, n, 0, dist(a, c) * k);
    this.face(i, i + 1, i + 2);
  }
  tri2(a: V, b: V, c: V) { const n = norm(cross(sub(b, a), sub(c, a))); this.tri3(a, b, c, n); this.tri3(a, b, c, mul(n, -1)); }

  /** Sign quad: a bottom-left, b bottom-right as the viewer sees it. */
  sign(a: V, b: V, c: V, d: V, r: Rect, glow = 0.3, flip = false, tint = 0xffffff) {
    this.mat(M.sign, tint, 0, glow);
    const n = norm(cross(sub(b, a), sub(d, a)));
    let u0 = r[0] / ATLAS_W, u1 = (r[0] + r[2]) / ATLAS_W;
    const v0 = r[1] / ATLAS_H, v1 = (r[1] + r[3]) / ATLAS_H;
    if (flip) [u0, u1] = [u1, u0];
    const i = this.vert(a, n, u0, v1); this.vert(b, n, u1, v1); this.vert(c, n, u1, v0); this.vert(d, n, u0, v0);
    this.quadI(i, i + 1, i + 2, i + 3);
  }

  /** Box centred at (x, y, z) in frame f. */
  box(f: Fr, x: number, y: number, z: number, sx: number, sy: number, sz: number, bottom = false) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2, P = (a: number, b: number, c: number) => f.p(x + a * hx, y + b * hy, z + c * hz);
    const a = P(-1, -1, -1), b = P(1, -1, -1), c = P(1, -1, 1), d = P(-1, -1, 1), A = P(-1, 1, -1), B = P(1, 1, -1), C = P(1, 1, 1), D = P(-1, 1, 1);
    this.quad(a, b, B, A, mul(f.z, -1)); this.quad(b, c, C, B, f.x); this.quad(c, d, D, C, f.z); this.quad(d, a, A, D, mul(f.x, -1));
    this.quad(A, B, C, D, UP);
    if (bottom) this.quad(a, b, c, d, [0, -1, 0]);
  }
  /** Box standing on y. */
  post(f: Fr, x: number, y: number, z: number, sx: number, sy: number, sz: number) { this.box(f, x, y + sy / 2, z, sx, sy, sz); }

  private axes(a: V, b: V): [V, V, V] {
    const t = norm(sub(b, a)), ref: V = Math.abs(t[1]) > 0.95 ? [1, 0, 0] : UP;
    const s = norm(cross(t, ref));
    return [t, s, cross(s, t)];
  }
  /** Rectangular beam from a to b. */
  beam(a: V, b: V, w: number, h = w, caps = false) {
    const [t, s, u] = this.axes(a, b);
    const c = (p: V, i: number, j: number) => add(add(p, s, (i * w) / 2), u, (j * h) / 2);
    const A = [c(a, -1, -1), c(a, 1, -1), c(a, 1, 1), c(a, -1, 1)], B = [c(b, -1, -1), c(b, 1, -1), c(b, 1, 1), c(b, -1, 1)];
    const N = [mul(u, -1), s, u, mul(s, -1)];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(A[i], B[i], B[j], A[j], N[i]); }
    if (caps) { this.quad(A[0], A[1], A[2], A[3], mul(t, -1)); this.quad(B[0], B[1], B[2], B[3], t); }
  }
  /** Smooth tapered tube. */
  tube(a: V, b: V, r0: number, r1 = r0, sides = 6, cap = false) {
    const [t, s, u] = this.axes(a, b), k = this.k(), L = dist(a, b) * k, base = this.n;
    for (let i = 0; i <= sides; i++) {
      const an = (i / sides) * Math.PI * 2, n = add(mul(s, Math.cos(an)), u, Math.sin(an));
      this.vert(add(a, n, r0), n, (i / sides) * r0 * 6.28 * k, 0); this.vert(add(b, n, r1), n, (i / sides) * r0 * 6.28 * k, L);
    }
    for (let i = 0; i < sides; i++) { const q = base + i * 2; this.quadI(q, q + 2, q + 3, q + 1); }
    if (cap && r1 > 0) {
      const c = this.vert(b, t);
      for (let i = 0; i <= sides; i++) { const an = (i / sides) * Math.PI * 2; this.vert(add(add(b, s, Math.cos(an) * r1), u, Math.sin(an) * r1), t); }
      for (let i = 0; i < sides; i++) this.face(c, c + 1 + i, c + 2 + i);
    }
  }
  /** Tube swept along a polyline. */
  sweep(pts: V[], r: number | ((i: number) => number), sides = 5) {
    if (pts.length < 2) return;
    const base = this.n, k = this.k();
    let acc = 0, s: V | null = null;
    for (let i = 0; i < pts.length; i++) {
      const t = norm(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]));
      if (i) acc += dist(pts[i], pts[i - 1]);
      if (!s) s = norm(cross(t, Math.abs(t[1]) > 0.95 ? [1, 0, 0] : UP));
      else s = norm(add(s, t, -dot(s, t)));
      const u = cross(s, t), rr = typeof r === 'number' ? r : r(i);
      for (let j = 0; j <= sides; j++) {
        const an = ((j + 0.5) / sides) * Math.PI * 2, n = add(mul(s, Math.cos(an)), u, Math.sin(an));
        this.vert(add(pts[i], n, rr), n, acc * k, (j / sides) * rr * 6.28 * k);
      }
    }
    this.grid(base, pts.length, sides + 1);
  }
  /** Lathe around the vertical through o. prof: [radius, height] bottom to top. */
  lathe(o: V, prof: [number, number][], sides = 8) {
    const base = this.n, k = this.k();
    for (let i = 0; i < prof.length; i++) {
      const [r, h] = prof[i], a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)];
      const dr = b[0] - a[0], dh = b[1] - a[1], l = Math.hypot(dr, dh) || 1;
      for (let j = 0; j <= sides; j++) {
        const an = (j / sides) * Math.PI * 2, c = Math.cos(an), s = Math.sin(an);
        this.v(o[0] + c * r, o[1] + h, o[2] + s * r, (c * dh) / l, -dr / l, (s * dh) / l, (j / sides) * 2, h * k);
      }
    }
    this.grid(base, prof.length, sides + 1);
  }
  blob(c: V, rx: number, ry: number, rz = rx, sides = 6, rings = 4, jitter = 0, R?: () => number) {
    const base = this.n, jit: number[] = [];
    for (let i = 0; i <= rings; i++) for (let j = 0; j < sides; j++) jit.push(1 + (R ? (R() - 0.5) * jitter : 0));
    const keep = this.ao;
    for (let i = 0; i <= rings; i++) {
      const ph = (i / rings) * Math.PI - Math.PI / 2, y = Math.sin(ph), rr = Math.cos(ph);
      if (jitter) this.ao = keep * (0.6 + 0.4 * (i / rings));
      for (let j = 0; j <= sides; j++) {
        const an = (j / sides) * Math.PI * 2, m = i === 0 || i === rings ? 1 : jit[i * sides + (j % sides)];
        const nx = Math.cos(an) * rr, nz = Math.sin(an) * rr;
        this.v(c[0] + nx * rx * m, c[1] + y * ry * m, c[2] + nz * rz * m, nx, y, nz, (j / sides) * 2 * this.scale, (i / rings) * this.scale);
      }
    }
    this.ao = keep;
    this.grid(base, rings + 1, sides + 1);
  }

  /** Foliage card centred on c, spanning right and upv half-axes. `n` shades it. */
  card(c: V, right: V, upv: V, cell: number, tint = 0xffffff, n: V = UP, low = 0.7, lit = 0) {
    const g = this.cut ?? this;
    g.mat(0, tint, 0, lit);
    const u0 = (cell % 4) / 4 + 0.004, v0 = Math.floor(cell / 4) / 4 + 0.004, w = 0.242;
    const P = (a: number, b: number) => add(add(c, right, a), upv, b);
    g.ao = low; const i = g.vert(P(-1, -1), n, u0, v0 + w); g.vert(P(1, -1), n, u0 + w, v0 + w);
    g.ao = 1; g.vert(P(1, 1), n, u0 + w, v0); g.vert(P(-1, 1), n, u0, v0);
    g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
  }
  /** Camera-facing lantern sprite. `kind` 0 silk with caps and tassel, 1 paper. `hang` is the cord above it in radii. */
  sprite(c: V, r: number, tall: number, col: number, kind: number, hang = 0.4, gain = 1) {
    const g = this.glowCut ?? this;
    g.mat(0, col, kind, gain, Math.min(255, Math.round(hang * 40)), Math.floor(Math.abs(c[0] * 7.3 + c[2] * 3.1) * 13) % 256);
    g.e0 = r; g.e1 = tall;
    const X = 2.1, lo = -Math.max(X, tall + 1.2), hi = Math.max(X, tall + hang);
    const i = g.vert(c, UP, -X, lo); g.vert(c, UP, X, lo); g.vert(c, UP, X, hi); g.vert(c, UP, -X, hi);
    g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
  }
  /** Thin member seen from any side: two crossed strips. */
  wire(a: V, b: V, w: number) {
    const [, s, u] = this.axes(a, b);
    for (const [x, n] of [[s, u], [u, s]] as [V, V][]) {
      const i = this.vert(add(a, x, -w), n); this.vert(add(a, x, w), n); this.vert(add(b, x, w), n); this.vert(add(b, x, -w), n);
      this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3); this.tri(i, i + 2, i + 1); this.tri(i, i + 3, i + 2);
    }
  }

  get tris() { return this.ni / 3; }

  /** Hands over the finished geometry and lets go of the working buffers. */
  pack(pad = 0, reverse = false): Packed {
    const data = this.buf.slice(0, this.n * STRIDE), f = new Float32Array(data);
    this.buf = new ArrayBuffer(STRIDE); this.f = new Float32Array(this.buf); this.b = new Uint8Array(this.buf); this.s8 = new Int8Array(this.buf); this.s16 = new Int16Array(this.buf);
    this.lightAt = null;
    const min: V = [Infinity, Infinity, Infinity], max: V = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < this.n; i++) for (let a = 0; a < 3; a++) { const v = f[i * F + a]; if (v < min[a]) min[a] = v; if (v > max[a]) max[a] = v; }
    for (let a = 0; a < 3; a++) { min[a] -= pad; max[a] += pad; }
    const src = this.idx.subarray(0, this.ni);
    // Reversing keeps each triangle's winding.
    if (reverse) src.reverse();
    this.idx = new Uint32Array(3);
    return { data, index: this.n < 65536 ? Uint16Array.from(src) : src.slice(), verts: this.n, min, max };
  }
}
