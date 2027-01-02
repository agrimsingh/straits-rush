import * as THREE from 'three';
import { listLength, parkGeo } from '../../perf/mem/dressing/park';
import type { Vec3 } from './contract';

export type V3 = [number, number, number];
export const v3 = (p: Vec3): V3 => [p.x, p.y, p.z];
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const UP: V3 = [0, 1, 0];
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function rng(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const colorCache = new Map<number | string, V3>();
export function lin(c: number | string): V3 {
  let v = colorCache.get(c);
  if (!v) { const k = new THREE.Color(c); v = [k.r, k.g, k.b]; colorCache.set(c, v); }
  return v;
}

/** Surface patterns of the shared prop material. */
export const P = {
  plain: 0, concrete: 1, metal: 2, foam: 3, rubber: 4, wood: 5, hazard: 6, grating: 7,
  traverse: 8, boost: 9, glide: 10, foliage: 11, cloth: 12, paint: 13, rideWall: 14,
  stone: 15, leaves: 16, planks: 17, canvas: 18, kerb: 19, lanePaint: 20, hull: 21, ashlar: 22, plate: 23, rust: 24,
} as const;
/** Emissive modes. */
export const E = { none: 0, always: 1, night: 2, pulse: 3, start: 4, boostGlow: 5, blink: 6, paper: 7 } as const;

export interface Mat { c: V3; rough: number; metal: number; pat: number; glow: number; mode: number; ao: number; c2?: V3 }

export function mat(c: number | string | V3, o: Partial<Omit<Mat, 'c' | 'c2'>> & { c2?: number | string } = {}): Mat {
  return {
    c: Array.isArray(c) ? c : lin(c), rough: o.rough ?? 0.6, metal: o.metal ?? 0, pat: o.pat ?? P.plain,
    glow: o.glow ?? 0, mode: o.mode ?? (o.glow ? E.always : E.none), ao: o.ao ?? 1, c2: o.c2 === undefined ? undefined : lin(o.c2),
  };
}
export const shade = (m: Mat, k: number): Mat => ({ ...m, c: mul(m.c, k) });

/** Local frame: x right, y up, z backward (forward is -z). */
export class Frame {
  constructor(public o: V3, public x: V3, public y: V3, public z: V3) {}
  static at(o: V3, heading: number, s = 1): Frame {
    const c = Math.cos(heading) * s, n = Math.sin(heading) * s;
    return new Frame(o, [c, 0, -n], [0, s, 0], [n, 0, c]);
  }
  /** Frame whose -z points along `dir`. */
  static along(o: V3, dir: V3, up: V3 = UP): Frame {
    const z = mul(norm(dir), -1);
    const x = norm(cross(Math.abs(dot(z, up)) > 0.99 ? [1, 0, 0] : up, z));
    return new Frame(o, x, cross(z, x), z);
  }
  p(x: number, y: number, z: number): V3 {
    const { o, x: a, y: b, z: c } = this;
    return [o[0] + a[0] * x + b[0] * y + c[0] * z, o[1] + a[1] * x + b[1] * y + c[1] * z, o[2] + a[2] * x + b[2] * y + c[2] * z];
  }
  d(x: number, y: number, z: number): V3 {
    const { x: a, y: b, z: c } = this;
    return norm([a[0] * x + b[0] * y + c[0] * z, a[1] * x + b[1] * y + c[1] * z, a[2] * x + b[2] * y + c[2] * z]);
  }
  child(x: number, y: number, z: number, yaw = 0): Frame {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return new Frame(this.p(x, y, z), add(mul(this.x, c), this.z, -s), this.y, add(mul(this.z, c), this.x, s));
  }
  pitch(a: number): Frame {
    const c = Math.cos(a), s = Math.sin(a);
    return new Frame(this.o, this.x, add(mul(this.y, c), this.z, s), add(mul(this.z, c), this.y, -s));
  }
}

class Grow {
  a: Float32Array; n = 0;
  constructor(c = 1024) { this.a = new Float32Array(c); }
  room(k: number) {
    if (this.n + k > this.a.length) { const b = new Float32Array(Math.max(this.a.length * 2, this.n + k)); b.set(this.a); this.a = b; }
  }
  out() { return this.a.slice(0, this.n); }
}

/**
 * Growable vertex buffer with one shared layout:
 * aUv (2), color (3), aMat (4), aExt (4), aLit (x = baked fill, y = occlusion).
 */
export class Geo {
  pos = new Grow(3072); nrm = new Grow(3072); uv = new Grow(2048); col = new Grow(3072); m4 = new Grow(4096); e4 = new Grow(4096); lit = new Grow(2048);
  idx: number[] = [];
  count = 0;
  ext: [number, number, number, number] = [0, 0, 0, 0];

  raw(p: V3, n: V3, u: number, v: number, c: V3, a: readonly number[], b: readonly number[], ao = 1): number {
    this.pos.room(3); this.nrm.room(3); this.uv.room(2); this.col.room(3); this.m4.room(4); this.e4.room(4); this.lit.room(2);
    let i = this.pos.n;
    this.pos.a[i] = p[0]; this.pos.a[i + 1] = p[1]; this.pos.a[i + 2] = p[2];
    this.nrm.a[i] = n[0]; this.nrm.a[i + 1] = n[1]; this.nrm.a[i + 2] = n[2];
    this.col.a[i] = c[0]; this.col.a[i + 1] = c[1]; this.col.a[i + 2] = c[2];
    this.pos.n = this.nrm.n = this.col.n = i + 3;
    i = this.uv.n;
    this.uv.a[i] = u; this.uv.a[i + 1] = v; this.lit.a[i] = 0; this.lit.a[i + 1] = ao;
    this.uv.n = this.lit.n = i + 2;
    i = this.m4.n;
    for (let k = 0; k < 4; k++) { this.m4.a[i + k] = a[k]!; this.e4.a[i + k] = b[k]!; }
    this.m4.n = this.e4.n = i + 4;
    return this.count++;
  }
  tri(a: number, b: number, c: number) { this.idx.push(a, b, c); }

  vert(p: V3, n: V3, u: number, v: number, m: Mat, ao = 1): number {
    return this.raw(p, n, u, v, m.c, [m.rough, m.metal, m.pat + 32 * m.mode, m.glow], m.c2 ? [m.c2[0], m.c2[1], m.c2[2], this.ext[3]] : this.ext, m.ao * ao);
  }

  /** Quad a-b-c-d counter-clockwise seen from the front. uvs in metres by default. */
  quad(a: V3, b: V3, c: V3, d: V3, m: Mat, uvs?: readonly number[], aoLow = 1) {
    const n = norm(cross(sub(b, a), sub(d, a)));
    const w = len(sub(b, a)), h = len(sub(d, a));
    const t = uvs ?? [0, 0, w, 0, w, h, 0, h];
    const i = this.vert(a, n, t[0]!, t[1]!, m, aoLow);
    this.vert(b, n, t[2]!, t[3]!, m, aoLow);
    this.vert(c, n, t[4]!, t[5]!, m);
    this.vert(d, n, t[6]!, t[7]!, m);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  quad2(a: V3, b: V3, c: V3, d: V3, m: Mat, uvs?: readonly number[]) {
    this.quad(a, b, c, d, m, uvs);
    this.quad(b, a, d, c, m, uvs && [uvs[2]!, uvs[3]!, uvs[0]!, uvs[1]!, uvs[6]!, uvs[7]!, uvs[4]!, uvs[5]!]);
  }
  tri3(a: V3, b: V3, c: V3, m: Mat) {
    const n = norm(cross(sub(b, a), sub(c, a)));
    const i = this.vert(a, n, 0, 0, m);
    this.vert(b, n, len(sub(b, a)), 0, m);
    this.vert(c, n, 0, len(sub(c, a)), m);
    this.tri(i, i + 1, i + 2);
  }

  /** Box centred at (x,y,z) in frame f. */
  box(f: Frame, x: number, y: number, z: number, sx: number, sy: number, sz: number, m: Mat, bottom = false) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const p = (i: number, j: number, k: number) => f.p(x + i * hx, y + j * hy, z + k * hz);
    const low = 0.85;
    this.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), m, undefined, low);
    this.quad(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1), m, undefined, low);
    this.quad(p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), m, undefined, low);
    this.quad(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1), m, undefined, low);
    this.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1), m);
    if (bottom) this.quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1), m);
  }

  /** Smooth (or faceted) tube between two world points. */
  tube(a: V3, b: V3, r0: number, r1: number, m: Mat, seg = 6, caps = false, flat = false) {
    const ax = sub(b, a); const L = len(ax);
    if (L < 1e-4) return;
    const t = mul(ax, 1 / L);
    const u = norm(cross(t, Math.abs(t[1]) > 0.95 ? [1, 0, 0] : UP)), w = cross(t, u);
    const slope = (r0 - r1) / L;
    const base = this.count;
    if (flat) {
      for (let i = 0; i < seg; i++) {
        const a0 = (i / seg) * Math.PI * 2 + Math.PI / seg, a1 = ((i + 1) / seg) * Math.PI * 2 + Math.PI / seg;
        const d0 = add(mul(u, Math.cos(a0)), w, Math.sin(a0)), d1 = add(mul(u, Math.cos(a1)), w, Math.sin(a1));
        this.quad(add(a, d0, r0), add(a, d1, r0), add(b, d1, r1), add(b, d0, r1), m);
      }
    } else {
      for (let i = 0; i <= seg; i++) {
        const an = (i / seg) * Math.PI * 2;
        const d = add(mul(u, Math.cos(an)), w, Math.sin(an));
        const n = norm(add(d, t, slope));
        this.vert(add(a, d, r0), n, (i / seg) * 6.283 * r0, 0, m, 0.85);
        this.vert(add(b, d, r1), n, (i / seg) * 6.283 * r0, L, m);
      }
      for (let i = 0; i < seg; i++) { const k = base + i * 2; this.idx.push(k, k + 2, k + 3, k, k + 3, k + 1); }
    }
    if (caps) {
      for (const [c, r, s] of [[b, r1, 1], [a, r0, -1]] as [V3, number, number][]) {
        if (r <= 1e-3) continue;
        const n = mul(t, s); const ci = this.vert(c, n, 0, 0, m); const st = this.count;
        for (let i = 0; i < seg; i++) {
          const an = (i / seg) * Math.PI * 2 + (flat ? Math.PI / seg : 0);
          this.vert(add(c, add(mul(u, Math.cos(an)), w, Math.sin(an)), r), n, Math.cos(an) * r, Math.sin(an) * r, m);
        }
        for (let i = 0; i < seg; i++) { const k = st + i, j = st + ((i + 1) % seg); if (s > 0) this.tri(ci, k, j); else this.tri(ci, j, k); }
      }
    }
  }
  post(f: Frame, x: number, y0: number, z: number, y1: number, r: number, m: Mat, seg = 6, r1 = r) {
    this.tube(f.p(x, y0, z), f.p(x, y1, z), r * len(f.y), r1 * len(f.y), m, seg, true);
  }
  beam(f: Frame, a: V3, b: V3, r: number, m: Mat, seg = 4) {
    this.tube(f.p(...a), f.p(...b), r * len(f.y), r * len(f.y), m, seg);
  }

  /** Surface of revolution around frame y. profile [r, y] bottom to top. */
  lathe(f: Frame, x: number, y: number, z: number, prof: [number, number][], m: Mat | Mat[], seg = 10) {
    const mats = Array.isArray(m) ? m : [m];
    const base = this.count; let acc = 0;
    for (let j = 0; j < prof.length; j++) {
      const p0 = prof[Math.max(0, j - 1)]!, p1 = prof[Math.min(prof.length - 1, j + 1)]!;
      if (j > 0) acc += Math.hypot(prof[j]![0] - prof[j - 1]![0], prof[j]![1] - prof[j - 1]![1]);
      const dr = p1[0] - p0[0], dy = p1[1] - p0[1];
      const mm = mats[Math.min(j, mats.length - 1)]!;
      for (let i = 0; i <= seg; i++) {
        const an = (i / seg) * Math.PI * 2, c = Math.cos(an), s = -Math.sin(an);
        this.vert(f.p(x + c * prof[j]![0], y + prof[j]![1], z + s * prof[j]![0]), f.d(c * dy, -dr, s * dy), (i / seg) * 3, acc, mm, j === 0 ? 0.7 : 1);
      }
    }
    const row = seg + 1;
    for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < seg; i++) {
      const k = base + j * row + i; this.idx.push(k, k + 1, k + row + 1, k, k + row + 1, k + row);
    }
  }
  blob(c: V3, rx: number, ry: number, rz: number, m: Mat, seg = 8, rings = 5, jitter?: () => number) {
    const f = Frame.at(c, 0);
    const prof: [number, number][] = [];
    for (let j = 0; j <= rings; j++) { const a = -Math.PI / 2 + (j / rings) * Math.PI; prof.push([Math.max(0.001, Math.cos(a)), Math.sin(a) * ry]); }
    const g = new Frame(f.o, [rx, 0, 0], UP, [0, 0, rz]);
    const start = this.count;
    this.lathe(g, 0, 0, 0, prof, m, seg);
    if (jitter) {
      const ph = jitter() * 6;
      for (let i = start; i < this.count; i++) {
        const k = i * 3, A = this.pos.a;
        const dx = A[k]! - c[0], dy = A[k + 1]! - c[1], dz = A[k + 2]! - c[2];
        const q = 1 + 0.18 * Math.sin(dx * 5 / rx + ph) * Math.sin(dz * 4 / rz + dy * 3 / ry + ph * 2);
        A[k] = c[0] + dx * q; A[k + 1] = c[1] + dy * q; A[k + 2] = c[2] + dz * q;
      }
    }
  }

  /** Tube along a polyline. */
  sweepTube(pts: V3[], r: number, m: Mat, seg = 6, v0 = 0) {
    if (pts.length < 2) return;
    const base = this.count; let acc = v0;
    let u: V3 | null = null;
    for (let j = 0; j < pts.length; j++) {
      if (j) acc += len(sub(pts[j]!, pts[j - 1]!));
      const t = norm(sub(pts[Math.min(pts.length - 1, j + 1)]!, pts[Math.max(0, j - 1)]!));
      u = u ? norm(add(u, t, -dot(u, t))) : norm(cross(t, Math.abs(t[1]) > 0.95 ? [1, 0, 0] : UP));
      const w = cross(t, u);
      for (let i = 0; i <= seg; i++) {
        const an = (i / seg) * Math.PI * 2;
        const d = add(mul(u, Math.cos(an)), w, Math.sin(an));
        this.vert(add(pts[j]!, d, r), d, i / seg, acc, m);
      }
    }
    const row = seg + 1;
    for (let j = 0; j < pts.length - 1; j++) for (let i = 0; i < seg; i++) {
      const k = base + j * row + i; this.idx.push(k, k + 1, k + row + 1, k, k + row + 1, k + row);
    }
  }

  /** Square truss along world axis a->b. */
  truss(a: V3, b: V3, size: number, m: Mat, r = 0.04, upHint: V3 = UP, braces = true) {
    const f = Frame.along(a, sub(b, a), upHint); const L = len(sub(b, a)); const h = size / 2;
    const cs: [number, number][] = [[h, h], [-h, h], [-h, -h], [h, -h]];
    for (const [x, y] of cs) this.tube(f.p(x, y, 0), f.p(x, y, -L), r, r, m, 3);
    if (!braces) return;
    const n = Math.max(1, Math.round(L / (size * 2.4)));
    for (let i = 0; i < n; i++) {
      const z0 = -(i / n) * L, z1 = -((i + 1) / n) * L;
      for (let k = 0; k < 4; k++) {
        if (k === 2) continue;
        const [x0, y0] = cs[k]!, [x1, y1] = cs[(k + 1) % 4]!;
        this.tube(f.p(x0, y0, i % 2 ? z1 : z0), f.p(x1, y1, i % 2 ? z0 : z1), r * 0.55, r * 0.55, m, 3);
      }
    }
  }

  get triangles() { return listLength(this) / 3; }

  /** Move the triangles accepted by `take` (given their centroid and first vertex) into a new buffer. */
  split(take: (x: number, y: number, z: number, v: number) => boolean, out = new Geo()): Geo {
    const P = this.pos.a, keep: number[] = [], map = new Int32Array(this.count).fill(-1);
    const parts: [Grow, Grow, number][] = [[this.pos, out.pos, 3], [this.nrm, out.nrm, 3], [this.uv, out.uv, 2], [this.col, out.col, 3], [this.m4, out.m4, 4], [this.e4, out.e4, 4], [this.lit, out.lit, 2]];
    for (let t = 0; t < this.idx.length; t += 3) {
      const a = this.idx[t]!, b = this.idx[t + 1]!, c = this.idx[t + 2]!;
      const m = (k: number) => (P[a * 3 + k]! + P[b * 3 + k]! + P[c * 3 + k]!) / 3;
      if (!take(m(0), m(1), m(2), a)) { keep.push(a, b, c); continue; }
      for (const v of [a, b, c]) {
        if (map[v]! < 0) {
          map[v] = out.count++;
          for (const [f, o, n] of parts) { o.room(n); for (let k = 0; k < n; k++) o.a[o.n++] = f.a[v * n + k]!; }
        }
        out.idx.push(map[v]!);
      }
    }
    this.idx = keep;
    return out;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.out(), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nrm.out(), 3));
    g.setAttribute('aUv', new THREE.BufferAttribute(this.uv.out(), 2));
    g.setAttribute('color', new THREE.BufferAttribute(this.col.out(), 3));
    g.setAttribute('aMat', new THREE.BufferAttribute(this.m4.out(), 4));
    g.setAttribute('aExt', new THREE.BufferAttribute(this.e4.out(), 4));
    g.setAttribute('aLit', new THREE.BufferAttribute(this.lit.out(), 2));
    g.setIndex(new THREE.BufferAttribute(this.count > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    parkGeo(this, g);
    return g;
  }
}

/**
 * Extrude a cross-section along a list of stations.
 * profile: [out, up] pairs traversed from the inner bottom, over the top, to the outer bottom.
 */
export function extrude(g: Geo, stations: { o: V3; out: V3; v: number; m?: Mat }[], prof: [number, number][], m: Mat, opts: { caps?: boolean; flip?: boolean; ao?: number[] } = {}) {
  if (stations.length < 2) return;
  const at = (j: number, k: number): V3 => { const s = stations[j]!; const p = prof[k]!; return [s.o[0] + s.out[0] * p[0], s.o[1] + s.out[1] * p[0] + p[1], s.o[2] + s.out[2] * p[0]]; };
  // Determine winding: profile traversed from inner-bottom over the top to outer-bottom.
  const s0 = stations[0]!;
  const fwd = norm(sub(stations[1]!.o, s0.o));
  const flip = (cross(fwd, UP)[0] * s0.out[0] + cross(fwd, UP)[2] * s0.out[2]) > 0 !== !!opts.flip;
  let acc = 0;
  for (let k = 0; k < prof.length - 1; k++) {
    const el = Math.hypot(prof[k + 1]![0] - prof[k]![0], prof[k + 1]![1] - prof[k]![1]);
    const base = g.count;
    for (let j = 0; j < stations.length; j++) {
      const s = stations[j]!;
      const f = norm(sub(stations[Math.min(stations.length - 1, j + 1)]!.o, stations[Math.max(0, j - 1)]!.o));
      let nn = norm(cross(f, sub(at(j, k + 1), at(j, k))));
      if (flip) nn = mul(nn, -1);
      const mm = s.m ?? m;
      g.vert(at(j, k), nn, s.v, acc, mm, opts.ao?.[k] ?? 1);
      g.vert(at(j, k + 1), nn, s.v, acc + el, mm, opts.ao?.[k + 1] ?? 1);
    }
    for (let j = 0; j < stations.length - 1; j++) {
      const i = base + j * 2;
      if (flip) g.idx.push(i, i + 1, i + 3, i, i + 3, i + 2); else g.idx.push(i, i + 2, i + 3, i, i + 3, i + 1);
    }
    acc += el;
  }
  if (opts.caps) {
    for (const j of [0, stations.length - 1]) {
      for (let k = 1; k < prof.length - 1; k++) {
        const a = at(j, 0), b = at(j, k), c = at(j, k + 1);
        // Unflipped: out' x up = fwd, so (a,b,c) faces forward.
        const rev = (j === 0) !== flip;
        if (rev) g.tri3(a, c, b, m); else g.tri3(a, b, c, m);
      }
    }
  }
}
