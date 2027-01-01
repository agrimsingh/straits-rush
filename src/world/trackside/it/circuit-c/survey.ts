// Reads the rest of the lap: its shape, where cars would strike the walls, and what already stands beside it.
import * as THREE from 'three';
import { rampProfile, type Track } from '../../../../sim/track';
import { norm, type V } from './mesh';

export interface Hit { s: number; d: number; e: number; h: number; side: number }

const CELL = 8, PAD = 50;
const key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;

/** One stretch of the main route, sampled every metre. */
export class Course {
  readonly n: number;
  private c: Float64Array;
  private grid = new Map<number, number[]>();
  readonly box = new THREE.Box3();
  readonly hit: Hit = { s: 0, d: 0, e: 0, h: 0, side: 1 };
  private hops: { s0: number; s1: number; h: number }[];

  constructor(readonly t: Track, readonly s0: number, readonly s1: number, reach = 8) {
    this.n = Math.ceil(s1 - s0) + 2 * PAD + 1;
    this.c = new Float64Array(this.n * 7);
    for (let i = 0; i < this.n; i++) {
      const s = s0 - PAD + i, a = t.pointAt(0, s, 0), b = t.pointAt(0, s, 1), l = t.locateOn(0, a.x, a.y, a.z, s);
      this.c.set([a.x, a.y, a.z, b.x - a.x, b.y - a.y, b.z - a.z, l.halfWidth], i * 7);
      if (i % 2 || s < s0 - PAD + 4 || s > s1 + PAD - 4) continue;
      this.box.expandByPoint(new THREE.Vector3(a.x, a.y, a.z));
      const R = l.halfWidth + reach;
      for (let d = -R; d <= R; d += 3) {
        const k = key(Math.floor((a.x + (b.x - a.x) * d) / CELL), Math.floor((a.z + (b.z - a.z) * d) / CELL));
        let list = this.grid.get(k);
        if (!list) this.grid.set(k, (list = []));
        if (list[list.length - 1] !== i) list.push(i);
      }
    }
    this.box.expandByScalar(24);
    this.hops = t.data.ramps.filter((r) => r.path === 0 && !r.glide && r.height > 0 && r.width > 12 && r.s > s0 && r.s - r.length < s1).map((r) => ({ s0: r.s - r.length, s1: r.s, h: r.height }));
  }
  private at(s: number, k: number) { const f = Math.min(this.n - 1.001, Math.max(0, s - this.s0 + PAD)), i = Math.floor(f), u = f - i, o = i * 7 + k; return this.c[o]! + (this.c[o + 7]! - this.c[o]!) * u; }
  hw(s: number) { return this.at(s, 6); }
  p(s: number, d: number, h = 0): V { return [this.at(s, 0) + this.at(s, 3) * d, this.at(s, 1) + this.at(s, 4) * d + h, this.at(s, 2) + this.at(s, 5) * d]; }
  out(s: number, side: number, e: number, h = 0): V { return this.p(s, side * (this.hw(s) + e), h); }
  dir(s: number, side: number): V { return norm([this.at(s, 3) * side, 0, this.at(s, 5) * side]); }
  fwd(s: number): V { const a = this.p(s - 1, 0), b = this.p(s + 1, 0); return norm([b[0] - a[0], 0, b[2] - a[2]]); }
  rise(s: number) { for (const r of this.hops) if (s > r.s0 && s <= r.s1) return rampProfile(r.h, (s - r.s0) / (r.s1 - r.s0)); return 0; }
  onHop(s: number, pad = 0) { return this.hops.some((r) => s > r.s0 - pad && s < r.s1 + pad); }

  /** Route coordinates of a world point. The result is reused by the next call. */
  loc(x: number, y: number, z: number, pad = 0): Hit | null {
    const list = this.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!list) return null;
    const c = this.c;
    let best = list[0]!, bd = Infinity;
    for (let q = 0; q < list.length; q++) {
      const o = list[q]! * 7, dx = c[o]! - x, dz = c[o + 2]! - z, dy = (c[o + 1]! - y) * 0.5, dd = dx * dx + dz * dz + dy * dy;
      if (dd < bd) { bd = dd; best = list[q]!; }
    }
    let o = best * 7, fx = -c[o + 5]!, fz = c[o + 3]!;
    const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    // Forward is the direction in which s grows.
    const o2 = (best + 1) * 7;
    if (fx * (c[o2]! - c[o]!) + fz * (c[o2 + 2]! - c[o + 2]!) < 0) { fx = -fx; fz = -fz; }
    const along = (x - c[o]!) * fx + (z - c[o + 2]!) * fz;
    const s = this.s0 - PAD + best + along;
    if (s < this.s0 - pad || s > this.s1 + pad) return null;
    o = Math.max(0, Math.min(this.n - 2, Math.floor(s - this.s0 + PAD))) * 7;
    const u = s - this.s0 + PAD - o / 7, g = (k: number) => c[o + k]! + (c[o + 7 + k]! - c[o + k]!) * u;
    const lx = g(3), lz = g(5), d = ((x - g(0)) * lx + (z - g(2)) * lz) / (lx * lx + lz * lz || 1);
    const H = this.hit;
    H.s = s; H.d = d; H.e = Math.abs(d) - g(6); H.h = y - (g(1) + g(4) * d); H.side = d > 0 ? 1 : -1;
    return H;
  }
}

/** Per-metre record of both edges of the lap. */
export class Strip {
  readonly a: Float32Array;
  constructor(readonly len: number, fill = 0) { this.a = new Float32Array(2 * (Math.ceil(len) + 2)).fill(fill); }
  i(s: number, side: number) { return Math.max(0, Math.min(this.a.length / 2 - 1, Math.round(s))) * 2 + (side > 0 ? 0 : 1); }
  get(s: number, side: number) { return this.a[this.i(s, side)]!; }
  set(s: number, side: number, v: number) { this.a[this.i(s, side)] = v; }
  max(s: number, side: number, v: number) { const i = this.i(s, side); if (v > this.a[i]!) this.a[i] = v; }
  min(s: number, side: number, v: number) { const i = this.i(s, side); if (v < this.a[i]!) this.a[i] = v; }
  /** Largest value within r metres. */
  peak(s: number, side: number, r: number) { let m = -Infinity; for (let k = -r; k <= r; k++) m = Math.max(m, this.get(s + k, side)); return m; }
  low(s: number, side: number, r: number) { let m = Infinity; for (let k = -r; k <= r; k++) m = Math.min(m, this.get(s + k, side)); return m; }
}

/**
 * Energy a car carries into each metre of wall when it fails to turn. Cars leave the racing line every
 * few metres at racing speed and run straight on; the strike is weighed by speed and angle.
 */
export function impacts(t: Track): Strip {
  const P = t.data.paths[0]!, L = P.length, out = new Strip(L), line = t.line(0);
  const S = P.samples, sp = L / S.length;
  const raw = new Float32Array(out.a.length);
  for (let i = 0; i < S.length; i++) {
    const q = S[i]!;
    if (!q.solid || q.mode !== 'road') continue;
    const v = line?.speed[i] ?? 30;
    const a = t.pointAt(0, q.s, t.lineOffset(0, q.s)), b = t.pointAt(0, q.s + 6, t.lineOffset(0, q.s + 6));
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1, fx = (b.x - a.x) / l, fz = (b.z - a.z) / l;
    let s = q.s;
    for (let r = 4; r < 110; r += 2) {
      const x = a.x + fx * r, z = a.z + fz * r, h = t.locateOn(0, x, a.y, z, s);
      s = h.s;
      if (Math.abs(h.offset) < h.halfWidth) continue;
      const w = t.sampleAt(0, s), side = h.offset > 0 ? 1 : -1;
      const inc = Math.abs(fx * w.left.x + fz * w.left.z);
      const e = (v * v * inc * inc) / 400 * (1 - r / 160);
      for (let k = -6; k <= 6; k++) { const j = out.i(s + k, side); raw[j] = raw[j]! + e * (1 - Math.abs(k) / 8) * sp; }
      break;
    }
  }
  out.a.set(raw);
  return out;
}

// ---------------------------------------------------------------- what stands there now

export type Mat = 'conc' | 'metal' | 'paint' | 'pic' | 'glow' | 'keep' | 'soft';
export interface Lamp { p: V; s: number; k: number; dir?: V; cone?: number; inner?: number; range?: number }

/** Reads one vertex of a host mesh. */
export interface Reader { mat(v: number): Mat; glow(v: number): number; red(v: number): boolean }

export function reader(g: THREE.BufferGeometry, rig: boolean): Reader {
  const A = g.attributes;
  if (A.dSurf) {
    const S = A.dSurf, C = A.dCol!;
    const red = (v: number) => C.getX(v) > C.getY(v) * 3 && C.getX(v) > 0.15;
    if (rig) return {
      mat: (v) => { const id = Math.round(S.getX(v)); return id === 1 ? 'conc' : id === 20 ? 'paint' : id === 21 ? 'metal' : id === 22 ? 'pic' : id === 24 ? 'glow' : 'keep'; },
      glow: (v) => (Math.round(S.getX(v)) === 24 ? S.getY(v) : 0), red,
    };
    return {
      mat: (v) => {
        const id = Math.round(S.getX(v));
        if (id === 0 || id === 1) return 'conc';
        if (id === 42 || id === 8 || id === 9 || id === 10) return 'metal';
        if (id === 40 || id === 41 || id === 12) return 'paint';
        if (id === 43 || id === 57) return 'pic';
        if (id === 44) return 'glow';
        if (id === 20 || id === 59) return 'soft';
        return 'keep';
      },
      glow: (v) => (Math.round(S.getX(v)) === 44 ? S.getY(v) : 0), red,
    };
  }
  const M = A.aMat!, C = A.color!;
  return {
    mat: (v) => {
      const z = Math.round(M.getZ(v)), id = z % 32;
      if (id === 9 || id === 14 || id === 19 || id === 20 || id === 8 || id === 10 || id === 26 || id === 27 || id === 28 || id === 30) return 'keep';
      if (M.getW(v) > 0.9) return 'glow';
      if (id === 1 || id === 31 || id === 15) return 'conc';
      if (id === 2 || id === 25 || id === 29) return 'metal';
      if (id === 3 || id === 4 || id === 12) return 'soft';
      return 'paint';
    },
    glow: (v) => M.getW(v),
    red: (v) => C.getX(v) > C.getY(v) * 3 && C.getX(v) > 0.15,
  };
}

/** Visit every live triangle of a mesh inside a box. */
export function eachTri(g: THREE.BufferGeometry, box: THREE.Box3, f: (x: number, y: number, z: number, a: number, b: number, c: number, P: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => void) {
  const P = g.attributes.position, I = g.index;
  if (!P || !I) return;
  if (!g.boundingBox) g.computeBoundingBox();
  if (!g.boundingBox!.intersectsBox(box)) return;
  const A = I.array;
  for (let i = 0; i < A.length; i += 3) {
    const p = A[i]!, q = A[i + 1]!, r = A[i + 2]!;
    if (p === q) continue;
    const x = (P.getX(p) + P.getX(q) + P.getX(r)) / 3, z = (P.getZ(p) + P.getZ(q) + P.getZ(r)) / 3;
    if (x < box.min.x || x > box.max.x || z < box.min.z || z > box.max.z) continue;
    f(x, (P.getY(p) + P.getY(q) + P.getY(r)) / 3, z, p, q, r, P);
  }
}

/** What the survey found along one stretch. */
export class Found {
  /** Columns that rise past the fence and must stay. */
  mast: Strip;
  /** Outermost reach of the barrier that stood here. */
  deep: Strip;
  /** Lowest clear height over the edge. */
  roof: Strip;
  /** Host cue boards found above the wall. */
  cues: { s: number; side: number; n: number }[] = [];
  constructor(len: number) {
    this.mast = new Strip(len); this.deep = new Strip(len); this.roof = new Strip(len, 99);
  }
  cue(s: number, side: number) {
    const c = this.cues.find((q) => q.side === side && Math.abs(q.s - s) < 3);
    if (c) { c.s = (c.s * c.n + s) / (c.n + 1); c.n++; } else this.cues.push({ s, side, n: 1 });
  }
}

/** Merge nearby lamp heads into banks. */
export function banks(list: Lamp[], r = 3): Lamp[] {
  const out: (Lamp & { n: number })[] = [];
  for (const l of list.sort((a, b) => a.s - b.s)) {
    const o = out.find((q) => Math.abs(q.s - l.s) < r * 1.5 && Math.hypot(q.p[0] - l.p[0], q.p[1] - l.p[1], q.p[2] - l.p[2]) < r);
    if (o) { for (let k = 0; k < 3; k++) o.p[k] = (o.p[k]! * o.n + l.p[k]!) / (o.n + 1); o.n++; o.k += l.k; }
    else out.push({ ...l, p: [...l.p] as V, n: 1 });
  }
  return out;
}
