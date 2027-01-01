// Small mesh builder for edge hardware. Every vertex carries its own baked light.
import * as THREE from 'three';
import { listLength, parkBuilder, parkNow } from '../../../../perf/mem/dressing/park';
import { Blocks } from '../../../../perf/mem/dressing/scratch';
import { dressingSave } from '../../../../perf/mem/dressing/stats';

export type V = [number, number, number];
export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V): V => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const UP: V = [0, 1, 0];
const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export const rgb = (h: number, k = 1): V => [lin((h >> 16) & 255) * k, lin((h >> 8) & 255) * k, lin(h & 255) * k];

/** Surface kinds. 0-5 are tiled layers of the atlas. */
export const S = { conc: 0, pale: 1, galv: 2, foam: 3, hedge: 4, cloth: 5, pic: 6, flat: 7, glow: 8, grate: 9, mesh: 10, shade: 11, unit: 12 } as const;
const SCALE = [2.2, 2.6, 1.2, 1.6, 1.3, 2.4];
/** Mean linear level of each tiled layer, so tints read as albedo. */
const MEAN = [0.4, 0.51, 0.35, 0.48, 1, 0.3];

export interface Pic { layer: number; u0: number; v0: number; u1: number; v1: number }
export const board = (i: number): Pic => { i = ((i % 12) + 12) % 12; const v = (i % 2) * 0.5; return { layer: i < 8 ? 6 + (i >> 1) : 7 + (i >> 1), u0: 0.004, v0: v + 0.006, u1: 0.996, v1: v + 0.494 }; };
/** Photographed face of one whole unit: 0-3 precast blocks, 4-5 parapet, 6 divider kerb, 7 hazard paint. */
export const unit = (i: number): Pic => { const v = (i % 4) * 0.25; return { layer: 13 + (i >> 2), u0: 0.004, v0: v + 0.006, u1: 0.996, v1: v + 0.244 }; };
/** Chevrons pointing left for dir > 0. */
export const chevron = (dir: number): Pic => { const v = dir > 0 ? 0.25 : 0; return { layer: 10, u0: 0.004, v0: v + 0.005, u1: 0.996, v1: v + 0.245 }; };
export const brake = (i: number): Pic => ({ layer: 10, u0: (i * 170 + 3) / 512, v0: 0.506, u1: ((i + 1) * 170 - 3) / 512, v1: 0.994 });

const STRIDE = 16; // pos3 nrm3 uv2 col3 surf3 light2

export class Mesh {
  blocks: Blocks | null = dressingSave() ? new Blocks(STRIDE) : null;
  a: Float32Array = new Float32Array(this.blocks ? 0 : STRIDE * 2048); n = 0; idx: number[] = [];
  kind: number = S.flat; col: V = [1, 1, 1]; layer = 0; par = 0; pic: Pic | null = null;
  /** Light reaching a point, in exposed units. */
  light: (p: V, n: V) => number = () => 1;

  m(kind: number, hex = 0xffffff, k = 1, par = 0) {
    this.kind = kind; this.pic = null; this.par = par; this.layer = kind < 6 ? kind : 0;
    this.col = rgb(hex, k / (kind < 6 ? MEAN[kind]! : 1));
    return this;
  }
  image(p: Pic, k = 0.8, glow = 0) { this.kind = S.pic; this.pic = p; this.layer = p.layer; this.par = glow; this.col = [k, k, k]; return this; }

  /** Concrete face mapped once over a unit. */
  unit(p: Pic, hex: number, k = 1) { this.kind = S.unit; this.pic = p; this.layer = p.layer; this.par = 0; this.col = rgb(hex, k / MEAN[0]!); return this; }

  v(p: V, n: V, u: number, w: number, ao = 1) {
    let a: Float32Array, o: number;
    if (this.blocks) { a = this.blocks.block(this.n); o = this.blocks.at(this.n); }
    else {
      if ((this.n + 1) * STRIDE > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; }
      a = this.a; o = this.n * STRIDE;
    }
    const sc = this.kind < 6 ? 1 / SCALE[this.kind]! : 1;
    a[o] = p[0]; a[o + 1] = p[1]; a[o + 2] = p[2]; a[o + 3] = n[0]; a[o + 4] = n[1]; a[o + 5] = n[2];
    a[o + 6] = u * sc; a[o + 7] = w * sc;
    a[o + 8] = this.col[0]; a[o + 9] = this.col[1]; a[o + 10] = this.col[2];
    a[o + 11] = this.kind; a[o + 12] = this.layer; a[o + 13] = this.par;
    a[o + 14] = this.kind === S.glow || this.kind === S.shade ? 0 : this.light(p, n); a[o + 15] = ao;
    return this.n++;
  }
  /** Quad a b c d, counter-clockwise from the front; a and b are the lower edge. uv in metres or 0..1 on pictures. */
  quad(a: V, b: V, c: V, d: V, ao0 = 1, ao1 = 1, uv?: number[]) {
    let n = cross(sub(c, a), sub(d, b));
    if (len(n) < 1e-9) return;
    n = norm(n);
    let t = uv ?? [0, 0, len(sub(b, a)), 0, len(sub(b, a)), len(sub(d, a)), 0, len(sub(d, a))];
    const P = this.pic;
    if (P) { const q = uv ?? [0, 0, 1, 0, 1, 1, 0, 1]; t = q.map((x, i) => (i % 2 ? P.v1 + (P.v0 - P.v1) * x : P.u0 + (P.u1 - P.u0) * x)); }
    else if (this.kind < 6) t = t.map((x, i) => (i % 2 ? -x : x));
    const i = this.v(a, n, t[0]!, t[1]!, ao0); this.v(b, n, t[2]!, t[3]!, ao0); this.v(c, n, t[4]!, t[5]!, ao1); this.v(d, n, t[6]!, t[7]!, ao1);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** Quad facing along `toward`. */
  face(a: V, b: V, c: V, d: V, toward: V, ao0 = 1, ao1 = 1, uv?: number[]) {
    if (dot(cross(sub(c, a), sub(d, b)), toward) >= 0) this.quad(a, b, c, d, ao0, ao1, uv);
    else this.quad(b, a, d, c, ao0, ao1, uv && [uv[2]!, uv[3]!, uv[0]!, uv[1]!, uv[6]!, uv[7]!, uv[4]!, uv[5]!]);
  }
  /** Box in a frame: origin o, axes x (right), z (front). */
  box(f: Frame, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, ao = 1, bottom = false) {
    const p = (x: number, y: number, z: number) => f.p(x, y, z);
    this.quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), ao);
    this.quad(p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), ao);
    this.quad(p(x1, y0, z1), p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), ao);
    this.quad(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), ao);
    this.quad(p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), p(x0, y1, z0));
    if (bottom) this.quad(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1), ao, ao);
  }
  panel(f: Frame, x0: number, y0: number, x1: number, y1: number, z: number, ao0 = 1, ao1 = 1) { this.quad(f.p(x0, y0, z), f.p(x1, y0, z), f.p(x1, y1, z), f.p(x0, y1, z), ao0, ao1); }
  /** Prism between two points. */
  bar(a: V, b: V, r: number, sides = 4, ao = 1, r2 = r) {
    const d = norm(sub(b, a)), x = norm(cross(d, Math.abs(d[1]) > 0.95 ? [1, 0, 0] : UP)), y = cross(d, x), L = len(sub(b, a));
    const ring = (i: number): V => { const t = ((i + 0.5) / sides) * Math.PI * 2; return add([x[0] * Math.cos(t), x[1] * Math.cos(t), x[2] * Math.cos(t)], y, Math.sin(t)); };
    if (sides > 4) {
      const base = this.n;
      for (let i = 0; i <= sides; i++) { const q = ring(i); this.v(add(a, q, r), q, (i / sides) * 6 * r, 0, ao); this.v(add(b, q, r2), q, (i / sides) * 6 * r, L, 1); }
      for (let i = 0; i < sides; i++) { const k = base + i * 2; this.idx.push(k, k + 2, k + 3, k, k + 3, k + 1); }
      return;
    }
    for (let i = 0; i < sides; i++) { const q0 = ring(i), q1 = ring(i + 1); this.quad(add(a, q0, r), add(a, q1, r), add(b, q1, r2), add(b, q0, r2), ao); }
  }
  get tris() { return listLength(this) / 3; }
  geometry() {
    let src: Float32Array; const own = !!this.blocks;
    if (this.blocks) { src = this.blocks.take(this.n); this.blocks = null; }
    else src = this.a.slice(0, this.n * STRIDE);
    const g = new THREE.BufferGeometry(), ib = new THREE.InterleavedBuffer(src, STRIDE);
    const at = (k: string, n: number, o: number) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(ib, n, o));
    at('position', 3, 0); at('normal', 3, 3); at('cUv', 2, 6); at('cCol', 3, 8); at('cSurf', 3, 11); at('cLit', 2, 14);
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.idx), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    if (own) parkNow(this, 'a', g, 'circuit-c builder');
    parkBuilder(this, g, own ? null : 'a', 'circuit-c builder', 'list');
    return g;
  }
}

export class Frame {
  x: V; y: V; z: V;
  constructor(public o: V, fx: number, fz: number) { this.z = norm([fx, 0, fz]); this.y = UP; this.x = cross(UP, this.z); }
  p(x: number, y: number, z: number): V { return [this.o[0] + this.x[0] * x + this.y[0] * y + this.z[0] * z, this.o[1] + this.x[1] * x + this.y[1] * y + this.z[1] * z, this.o[2] + this.x[2] * x + this.y[2] * y + this.z[2] * z]; }
  roll(k: number) { const f = Object.create(Frame.prototype) as Frame; f.o = this.o; f.z = this.z; f.x = norm(add(this.x, this.y, k)); f.y = cross(f.z, f.x); return f; }
}

export class Rng {
  constructor(private s: number) {}
  f() { this.s = (this.s + 0x6d2b79f5) >>> 0; let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  r(a: number, b: number) { return a + (b - a) * this.f(); }
  i(n: number) { return Math.floor(this.f() * n); }
}
