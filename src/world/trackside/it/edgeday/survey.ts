// Reads the route: its shape, where cars that fail to turn would strike, and what stands beside it.
import * as THREE from 'three';
import type { Track } from '../../../../sim/track';
import { makeFrame } from '../../../../sim/track/surface';
import { norm, type V } from './mesh';

export interface Hit { s: number; e: number; h: number; side: number }
const CELL = 8, PAD = 40, W = 8;
const key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;

/** The main route sampled every metre. */
export class Course {
  readonly n: number;
  private c: Float64Array;
  private grid = new Map<number, number[]>();
  readonly box = new THREE.Box3();
  private hit: Hit = { s: 0, e: 0, h: 0, side: 1 };

  constructor(readonly t: Track, readonly s0: number, readonly s1: number, reach = 8) {
    this.n = Math.ceil(s1 - s0) + 2 * PAD + 1;
    this.c = new Float64Array(this.n * W);
    const F = makeFrame();
    for (let i = 0; i < this.n; i++) {
      const s = s0 - PAD + i, q = Math.max(0, s), a = t.pointAt(0, q, 0), b = t.pointAt(0, q, 1), f = t.frameAt(0, q, F);
      let x = a.x, z = a.z;
      if (s < 0) { const c = t.pointAt(0, 1, 0); x += (c.x - a.x) * s; z += (c.z - a.z) * s; }
      const L = Math.max(f.hw, f.L), R = Math.max(f.hw, f.R);
      this.c.set([x, a.y, z, b.x - a.x, b.y - a.y, b.z - a.z, L, R], i * W);
      if (i % 2 || s < s0 - 10 || s > s1 + 10) continue;
      this.box.expandByPoint(new THREE.Vector3(x, a.y, z));
      for (let d = -R - reach; d <= L + reach; d += 3) {
        const k = key(Math.floor((x + (b.x - a.x) * d) / CELL), Math.floor((z + (b.z - a.z) * d) / CELL));
        let list = this.grid.get(k);
        if (!list) this.grid.set(k, (list = []));
        if (list[list.length - 1] !== i) list.push(i);
      }
    }
    this.box.expandByScalar(24);
  }
  private at(s: number, k: number) { const f = Math.min(this.n - 1.001, Math.max(0, s - this.s0 + PAD)), i = Math.floor(f), u = f - i, o = i * W + k; return this.c[o]! + (this.c[o + W]! - this.c[o]!) * u; }
  hw(s: number, side: number) { return this.at(s, side > 0 ? 6 : 7); }
  p(s: number, d: number, h = 0): V { return [this.at(s, 0) + this.at(s, 3) * d, this.at(s, 1) + this.at(s, 4) * d + h, this.at(s, 2) + this.at(s, 5) * d]; }
  out(s: number, side: number, e: number, h = 0): V { return this.p(s, side * (this.hw(s, side) + e), h); }
  dir(s: number, side: number): V { return norm([this.at(s, 3) * side, 0, this.at(s, 5) * side]); }
  fwd(s: number): V { const a = this.p(s - 1, 0), b = this.p(s + 1, 0); return norm([b[0] - a[0], 0, b[2] - a[2]]); }

  /** Route coordinates of a world point. The result is reused by the next call. */
  loc(x: number, y: number, z: number, pad = 0): Hit | null {
    const list = this.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!list) return null;
    const c = this.c;
    let best = list[0]!, bd = Infinity;
    for (const q of list) { const o = q * W, dd = (c[o]! - x) ** 2 + (c[o + 2]! - z) ** 2; if (dd < bd) { bd = dd; best = q; } }
    const o = best * W, fx = c[o + W]! - c[o]!, fz = c[o + W + 2]! - c[o + 2]!, fl = Math.hypot(fx, fz) || 1;
    const s = this.s0 - PAD + best + ((x - c[o]!) * fx + (z - c[o + 2]!) * fz) / fl;
    if (s < this.s0 - pad || s > this.s1 + pad) return null;
    const lx = this.at(s, 3), lz = this.at(s, 5), d = ((x - this.at(s, 0)) * lx + (z - this.at(s, 2)) * lz) / (lx * lx + lz * lz || 1);
    const H = this.hit;
    H.s = s; H.side = d > 0 ? 1 : -1; H.e = Math.abs(d) - this.hw(s, H.side); H.h = y - this.at(s, 1);
    return H;
  }
}

/** Per-metre record of both edges. */
export class Strip {
  readonly a: Float32Array;
  constructor(len: number, fill = 0) { this.a = new Float32Array(2 * (Math.ceil(len) + 2)).fill(fill); }
  i(s: number, side: number) { return Math.max(0, Math.min(this.a.length / 2 - 1, Math.round(s))) * 2 + (side > 0 ? 0 : 1); }
  get(s: number, side: number) { return this.a[this.i(s, side)]!; }
  set(s: number, side: number, v: number) { this.a[this.i(s, side)] = v; }
  max(s: number, side: number, v: number) { const i = this.i(s, side); if (v > this.a[i]!) this.a[i] = v; }
  min(s: number, side: number, v: number) { const i = this.i(s, side); if (v < this.a[i]!) this.a[i] = v; }
  peak(s: number, side: number, r: number) { let m = -Infinity; for (let k = -r; k <= r; k++) m = Math.max(m, this.get(s + k, side)); return m; }
  low(s: number, side: number, r: number) { let m = Infinity; for (let k = -r; k <= r; k++) m = Math.min(m, this.get(s + k, side)); return m; }
}

/** Energy a car carries into each metre of wall when it fails to turn, weighed by speed and angle. */
export function impacts(t: Track, C: Course): Strip {
  const out = new Strip(C.s1 + 20), line = t.line(0), S = t.data.paths[0]!.samples;
  for (let i = 0; i < S.length; i++) {
    const q = S[i]!;
    if (q.s > C.s1) break;
    if (q.s < C.s0 - 100) continue;
    const v = line?.speed[i] ?? 30;
    const a = t.pointAt(0, q.s, t.lineOffset(0, q.s)), b = t.pointAt(0, q.s + 6, t.lineOffset(0, q.s + 6));
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1, fx = (b.x - a.x) / l, fz = (b.z - a.z) / l;
    for (let r = 6; r < 110; r += 2) {
      const h = C.loc(a.x + fx * r, a.y, a.z + fz * r, 10);
      if (!h) break;
      if (h.e < 0) continue;
      const d = C.dir(h.s, h.side), inc = Math.abs(fx * d[0] + fz * d[2]), e = ((v * v * inc * inc) / 400) * (1 - r / 160);
      for (let k = -6; k <= 6; k++) { const j = out.i(h.s + k, h.side); out.a[j] = out.a[j]! + e * (1 - Math.abs(k) / 8); }
      break;
    }
  }
  return out;
}
