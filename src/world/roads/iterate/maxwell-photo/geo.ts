// Small mesh builder for the streetscape: sweeps, bevelled blocks, tubes and lathes in a local frame.
import * as THREE from 'three';
import { TILES, tileIndex, type Tile } from './atlas';

export type V = [number, number, number];
export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V): V => mul(a, 1 / (len(a) || 1));
export const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const UP: V = [0, 1, 0];
const ONE: V = [1, 1, 1];

export class Rng {
  constructor(private s: number) { this.s = (s * 2654435761) >>> 0 || 1; }
  f() { let t = (this.s = (this.s + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  r(a: number, b: number) { return a + (b - a) * this.f(); }
  pick<T>(l: readonly T[]): T { return l[Math.floor(this.f() * l.length)]!; }
}
const hash = (x: number, y: number) => { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); };
/** Smooth value noise in -1..1. */
export function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const p = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * a, q = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * a;
  return (p + (q - p) * b) * 2 - 1;
}

export interface Surf { tile: Tile; tint: V; rough: number; metal: number; leaf: number; glow: number; scale: number }
const lin = (h: number): V => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255].map((c) => c ** 2.2) as V;
export const surf = (tile: Tile, o: Partial<Surf> & { k?: number } = {}): Surf => ({ tile, tint: o.tint ?? [o.k ?? 1, o.k ?? 1, o.k ?? 1], rough: o.rough ?? 0.8, metal: o.metal ?? 0, leaf: o.leaf ?? 0, glow: o.glow ?? 0, scale: o.scale ?? 1 });
/** Painted surface of the given sRGB colour over the grained plain tile. */
export const paint = (hex: number, rough = 0.5, metal = 0, glow = 0): Surf => surf('plain', { tint: mul(lin(hex), 1 / 0.48), rough, metal, glow });
export const toned = (s: Surf, k: number): Surf => ({ ...s, tint: mul(s.tint, k) });

/** Local frame: u along, v up, w across. */
export class Frame {
  constructor(public o: V, public u: V, public w: V) {}
  p(u: number, v: number, w: number): V { return [this.o[0] + this.u[0] * u + this.w[0] * w, this.o[1] + v, this.o[2] + this.u[2] * u + this.w[2] * w]; }
  d(u: number, v: number, w: number): V { return [this.u[0] * u + this.w[0] * w, v, this.u[2] * u + this.w[2] * w]; }
  /** Frame whose -w faces along (dx, dz). */
  static facing(o: V, dx: number, dz: number) { const l = Math.hypot(dx, dz) || 1, w: V = [-dx / l, 0, -dz / l]; return new Frame(o, [w[2], 0, -w[0]], w); }
  moved(u: number, v: number, w: number, yaw = 0) {
    const c = Math.cos(yaw), s = Math.sin(yaw), r = (a: V): V => [a[0] * c - a[2] * s, 0, a[0] * s + a[2] * c];
    return new Frame(this.p(u, v, w), r(this.u), r(this.w));
  }
}

export class Geo {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; col: number[] = []; mat: number[] = []; idx: number[] = [];
  s: Surf = surf('plain');
  /** Per-vertex hue drift of foliage, from its position. */
  drift: ((p: V) => V) | null = null;
  /** Offset added to tiled coordinates so neighbours differ. */
  shift: [number, number] = [0, 0];
  f = new Frame([0, 0, 0], [1, 0, 0], [0, 0, 1]);
  get n() { return this.pos.length / 3; }
  get tris() { return this.idx.length / 3; }
  use(s: Surf) { this.s = s; return this; }

  /** Vertex with coordinates in tile repeats. */
  vert(p: V, n: V, u: number, v: number, ao = 1, k = 1) {
    const s = this.s, c = (x: number) => Math.min(255, Math.max(0, Math.round(x * 255)));
    this.pos.push(p[0], p[1], p[2]); this.nrm.push(n[0], n[1], n[2]); this.uv.push(u, v, tileIndex[s.tile]);
    const q = this.drift && s.leaf ? this.drift(p) : ONE;
    this.col.push(c(s.tint[0] * q[0] * k * 0.5), c(s.tint[1] * q[1] * k * 0.5), c(s.tint[2] * q[2] * k * 0.5), c(ao));
    this.mat.push(c(s.rough), c(s.metal), c(s.leaf), c(s.glow));
    return this.n - 1;
  }
  /** Vertex with coordinates in metres. */
  vm(p: V, n: V, u: number, v: number, ao = 1, k = 1) {
    const t = TILES[this.s.tile], m = t[4];
    return this.vert(p, n, u / (t[5] * this.s.scale) + (m ? this.shift[0] : 0), v / (t[6] * this.s.scale) + (m === 1 ? this.shift[1] : 0), ao, k);
  }
  quadI(a: number, b: number, c: number, d: number) { this.idx.push(a, b, c, a, c, d); }

  /** Flat quad a-b-c-d (a, b along the bottom), facing `toward` when given. Coordinates in metres. */
  quad(a: V, b: V, c: V, d: V, ao0 = 1, ao1 = ao0, toward?: V, uv0: [number, number] = [0, 0]) {
    let n = norm(cross(sub(b, a), sub(d, a)));
    if (len(n) === 0) n = norm(cross(sub(c, b), sub(a, b)));
    if (toward && dot(n, toward) < 0) n = mul(n, -1);
    const W = len(sub(b, a)), H = len(sub(d, a)), [u, v] = uv0;
    this.quadI(this.vm(a, n, u, v, ao0), this.vm(b, n, u + W, v, ao0), this.vm(c, n, u + W, v + H, ao1), this.vm(d, n, u, v + H, ao1));
  }
  /** Quad showing one whole tile, upright and unmirrored seen from `toward`. */
  image(a: V, b: V, c: V, d: V, toward: V, ao = 1, r: [number, number, number, number] = [0, 0, 1, 1]) {
    let n = norm(cross(sub(b, a), sub(d, a)));
    if (dot(n, toward) < 0) { [a, b, c, d] = [b, a, d, c]; n = mul(n, -1); }
    this.quadI(this.vert(a, n, r[0], r[1], ao), this.vert(b, n, r[2], r[1], ao), this.vert(c, n, r[2], r[3], ao), this.vert(d, n, r[0], r[3], ao));
  }

  /** Box in the frame with chamfered top and vertical edges. `foot` darkens the base. */
  box(u0: number, v0: number, w0: number, u1: number, v1: number, w1: number, bev = 0, foot = 1, bottom = false) {
    const F = this.f, P = (u: number, v: number, w: number) => F.p(u, v, w), c = P((u0 + u1) / 2, (v0 + v1) / 2, (w0 + w1) / 2);
    const q = (a: V, b: V, cc: V, d: V, a0 = 1, a1 = 1, o: [number, number] = [0, 0]) => this.quad(a, b, cc, d, a0, a1, sub(mix(a, cc, 0.5), c), o);
    const e = Math.min(bev, (u1 - u0) / 3, (w1 - w0) / 3, (v1 - v0) / 3), vt = v1 - e;
    const ring: [number, number][] = e > 0
      ? [[u0 + e, w0], [u1 - e, w0], [u1, w0 + e], [u1, w1 - e], [u1 - e, w1], [u0 + e, w1], [u0, w1 - e], [u0, w0 + e]]
      : [[u0, w0], [u1, w0], [u1, w1], [u0, w1]];
    const inner: [number, number][] = [[u0 + e, w0 + e], [u1 - e, w0 + e], [u1 - e, w0 + e], [u1 - e, w1 - e], [u1 - e, w1 - e], [u0 + e, w1 - e], [u0 + e, w1 - e], [u0 + e, w0 + e]];
    let run = u0 + w0;
    for (let i = 0; i < ring.length; i++) {
      const A = ring[i]!, B = ring[(i + 1) % ring.length]!;
      q(P(A[0], v0, A[1]), P(B[0], v0, B[1]), P(B[0], vt, B[1]), P(A[0], vt, A[1]), foot, 1, [run, v0]);
      run += Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (e > 0) {
        const C = inner[(i + 1) % ring.length]!, D = inner[i]!;
        q(P(A[0], vt, A[1]), P(B[0], vt, B[1]), P(C[0], v1, C[1]), P(D[0], v1, D[1]), 1, 1, [run, vt]);
      }
    }
    q(P(u0 + e, v1, w0 + e), P(u1 - e, v1, w0 + e), P(u1 - e, v1, w1 - e), P(u0 + e, v1, w1 - e), 1, 1, [u0, w0]);
    if (bottom) q(P(u0, v0, w0), P(u1, v0, w0), P(u1, v0, w1), P(u0, v0, w1), 0.6);
  }

  /** Smooth tube through world points. */
  tube(pts: V[], r: number | number[], seg = 6, ao = 1, cap = false) {
    const base = this.n; let run = 0, side: V | null = null;
    for (let i = 0; i < pts.length; i++) {
      const t = norm(sub(pts[Math.min(i + 1, pts.length - 1)]!, pts[Math.max(i - 1, 0)]!));
      if (!side) side = norm(cross(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : UP));
      else side = norm(add(side, t, -dot(side, t)));
      const o = cross(t, side), R = typeof r === 'number' ? r : r[i]!;
      if (i) run += len(sub(pts[i]!, pts[i - 1]!));
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * Math.PI * 2, n = add(mul(side, Math.cos(a)), o, Math.sin(a));
        this.vm(add(pts[i]!, n, R), n, run, (k / seg) * R * 6.28, ao);
      }
      if (i) for (let k = 0; k < seg; k++) { const a = base + (i - 1) * (seg + 1) + k; this.quadI(a, a + 1, a + seg + 2, a + seg + 1); }
    }
    if (cap) {
      const t = norm(sub(pts[pts.length - 1]!, pts[pts.length - 2]!)), c = this.vm(pts[pts.length - 1]!, t, 0, 0, ao), b = base + (pts.length - 1) * (seg + 1);
      for (let k = 0; k < seg; k++) this.idx.push(c, b + k, b + k + 1);
    }
  }
  rod(a: V, b: V, r: number, seg = 6, ao = 1) { this.tube([this.f.p(...a), this.f.p(...b)], r, seg, ao); }

  /** Turned profile [radius, height, ao?] around a vertical axis in the frame. `reps` maps whole repeats around and up. */
  lathe(u: number, w: number, prof: [number, number, number?][], seg = 10, reps?: [number, number]) {
    const t = TILES[this.s.tile], v0 = prof[0]![1], v1 = prof[prof.length - 1]![1];
    for (let i = 0; i < prof.length - 1; i++) {
      const [r0, h0, a0 = 1] = prof[i]!, [r1, h1, a1 = 1] = prof[i + 1]!;
      const dr = r1 - r0, dh = h1 - h0, l = Math.hypot(dr, dh) || 1, base = this.n;
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), n = this.f.d((c * dh) / l, -dr / l, (s * dh) / l);
        const U = reps ? (k / seg) * reps[0] : (k / seg) * 6.28 * Math.max(r0, r1) / t[5];
        const V0 = reps ? ((h0 - v0) / (v1 - v0)) * reps[1] : h0 / t[6], V1 = reps ? ((h1 - v0) / (v1 - v0)) * reps[1] : (h1 + Math.abs(dr) * 0.5) / t[6];
        this.vert(this.f.p(u + c * r0, h0, w + s * r0), n, U, V0, a0);
        this.vert(this.f.p(u + c * r1, h1, w + s * r1), n, U, V1, a1);
      }
      for (let k = 0; k < seg; k++) { const a = base + k * 2; this.quadI(a, a + 2, a + 3, a + 1); }
    }
  }

  /** Grid of nu x nv cells; `at` returns position, normal, tile coords, ao and tone. */
  grid(nu: number, nv: number, at: (i: number, j: number) => [V, V, number, number, number, number?]) {
    const base = this.n;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const [p, n, u, v, ao, k] = at(i, j); this.vert(p, n, u, v, ao, k ?? 1); }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = base + i * (nv + 1) + j; this.quadI(a, a + nv + 1, a + nv + 2, a + 1); }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('cpUv', new THREE.Float32BufferAttribute(this.uv, 3));
    g.setAttribute('cpCol', new THREE.Uint8BufferAttribute(this.col, 4, true));
    g.setAttribute('cpMat', new THREE.Uint8BufferAttribute(this.mat, 4, true));
    g.setIndex(this.idx);
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}
