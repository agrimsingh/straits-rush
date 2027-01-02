/** Small vector helpers and a growable mesh. Pure. */
import { MeshPool } from '../../../perf/mem/dressing/scratch';
export type V = [number, number, number];

export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: V) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V): V => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const UP: V = [0, 1, 0];

export class Rng {
  constructor(private s: number) { this.s = (Math.imul(s | 0, 2654435761) >>> 0) || 7; this.next(); }
  next() { let t = (this.s = (this.s + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  r(a: number, b: number) { return a + (b - a) * this.next(); }
  i(n: number) { return Math.floor(this.next() * n); }
  p(q: number) { return this.next() < q; }
  pick<T>(a: readonly T[]): T { return a[this.i(a.length)]; }
  /** Roughly normal, unit spread. */
  g() { return (this.next() + this.next() + this.next() - 1.5) * 2; }
  g3(k = 1): V { return [this.g() * k, this.g() * k, this.g() * k]; }
  dir(): V { const y = this.r(-1, 1), a = this.r(0, 6.2832), r = Math.sqrt(1 - y * y); return [r * Math.cos(a), y, r * Math.sin(a)]; }
}

/** Floats per vertex while building: position 3, normal 3, uv 2, tone, hue, sway, flood, sky, bounce. */
export const ST = 14;

/** Storage shared by meshes that live only while one tree is built. */
export const meshPool = new MeshPool();

export class Mesh {
  a: Float32Array; n = 0;
  idx: Uint32Array; ni = 0;
  constructor() {
    const s = meshPool.take();
    this.a = s ? s.a : new Float32Array(ST * 2048); this.idx = s ? s.idx : new Uint32Array(4096);
  }
  v(p: V, n: V, u: number, w: number, tone = 1, hue = 0, sway = 0) {
    if ((this.n + 1) * ST > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; }
    const a = this.a, o = this.n * ST;
    a[o] = p[0]; a[o + 1] = p[1]; a[o + 2] = p[2]; a[o + 3] = n[0]; a[o + 4] = n[1]; a[o + 5] = n[2];
    a[o + 6] = u; a[o + 7] = w; a[o + 8] = tone; a[o + 9] = hue; a[o + 10] = sway; a[o + 11] = 0; a[o + 12] = 1; a[o + 13] = 0;
    return this.n++;
  }
  tri(i: number, j: number, k: number) {
    if (this.ni + 3 > this.idx.length) { const b = new Uint32Array(this.idx.length * 2); b.set(this.idx); this.idx = b; }
    this.idx[this.ni++] = i; this.idx[this.ni++] = j; this.idx[this.ni++] = k;
  }
  quad(i: number, j: number, k: number, l: number) { this.tri(i, j, k); this.tri(i, k, l); }
}
