import * as THREE from 'three';
import { rampHeight, type Track } from '../../../../sim/track';
import type { V3 } from './api';

const PAD = 60, FAR = 160, CELL = 16;
export interface Loc { s: number; lateral: number; y: number; edge: number }

/** A stretch of the main route, sampled every metre, with lookups that ignore the rest of the lap. */
export class Route {
  readonly a: number; readonly n: number;
  /** x, y, z, left x, rise per metre left, left z, half width, left edge, right edge. */
  private c: Float64Array;
  private grid = new Map<number, number[]>();
  private ramps: Track['data']['ramps'];
  private pads: Track['data']['pads'];
  readonly box = new THREE.Box3();

  constructor(readonly t: Track, readonly s0: number, readonly s1: number) {
    const len = t.data.paths[0].length;
    this.a = t.data.closed ? Math.floor(s0) - PAD : Math.max(0, Math.floor(s0) - PAD);
    const b = t.data.closed ? Math.ceil(s1) + PAD : Math.min(Math.floor(len), Math.ceil(s1) + PAD);
    this.n = Math.max(2, b - this.a + 1);
    this.c = new Float64Array(this.n * 9);
    for (let i = 0; i < this.n; i++) {
      const s = this.wrap(this.a + i), p = t.pointAt(0, s, 0), q = t.pointAt(0, s, 1), m = t.sampleAt(0, s);
      this.c.set([p.x, p.y, p.z, q.x - p.x, q.y - p.y, q.z - p.z, m.halfWidth, m.halfWidth + m.shoulderL, m.halfWidth + m.shoulderR], i * 9);
      if (this.a + i >= s0 && this.a + i <= s1) this.box.expandByPoint(new THREE.Vector3(p.x, p.y, p.z));
      if (i % 4 === 0 || i === this.n - 1) {
        const k = this.key(Math.floor(p.x / CELL), Math.floor(p.z / CELL));
        let l = this.grid.get(k); if (!l) this.grid.set(k, (l = [])); l.push(i);
      }
    }
    this.ramps = t.data.ramps.filter((r) => r.path === 0 && r.height > 0 && r.s > s0 - PAD && r.s - r.length < s1 + PAD);
    this.pads = t.data.pads.filter((p) => p.path === 0 && p.s > s0 - PAD && p.s < s1 + PAD);
  }

  private wrap(s: number) { const L = this.t.data.paths[0].length; return this.t.data.closed ? ((s % L) + L) % L : s; }
  private key(i: number, j: number) { return (i + 8192) * 16384 + j + 8192; }
  private at(s: number, k: number) {
    const f = Math.min(this.n - 1.0001, Math.max(0, s - this.a)), i = Math.floor(f), u = f - i;
    return this.c[i * 9 + k] * (1 - u) + this.c[i * 9 + 9 + k] * u;
  }

  point(s: number, d = 0, h = 0): V3 {
    if (s < this.a || s > this.a + this.n - 1) { const q = this.t.pointAt(0, this.wrap(s), d, h); return [q.x, q.y, q.z]; }
    return [this.at(s, 0) + this.at(s, 3) * d, this.at(s, 1) + this.at(s, 4) * d + h, this.at(s, 2) + this.at(s, 5) * d];
  }
  half(s: number) { return this.at(s, 6); }
  edge(s: number, side: number) {
    if (s < this.a || s > this.a + this.n - 1) { const m = this.t.sampleAt(0, this.wrap(s)); return m.halfWidth + (side > 0 ? m.shoulderL : m.shoulderR); }
    return this.at(s, side > 0 ? 7 : 8);
  }
  /** Height a ramp adds at s, d. */
  rise(s: number, d: number) {
    for (const r of this.ramps) if (s > r.s - r.length && s <= r.s) { const h = rampHeight(r, (s - (r.s - r.length)) / r.length, d - r.offset); if (h > 0) return h; }
    return 0;
  }
  rampSpans() { return this.ramps.map((r) => [r.s - r.length, r.s] as [number, number]); }
  /** True on a boost pad, which stays drawn by the game. */
  onPad(s: number, d: number, pad = 0) {
    return this.pads.some((p) => Math.abs(s - p.s) < p.length / 2 + pad && Math.abs(d - p.offset) < p.width / 2 + pad);
  }

  locate(x: number, z: number): Loc | null {
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL), R = Math.ceil(FAR / CELL), c = this.c;
    let best = -1, bd = Infinity;
    for (let r = 0; r <= R; r++) {
      if (best >= 0 && (r - 1) * CELL > Math.sqrt(bd)) break;
      for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j += Math.abs(i - ci) === r ? 1 : 2 * r) {
        const l = this.grid.get(this.key(i, j)); if (!l) continue;
        for (const k of l) { const d = (c[k * 9] - x) ** 2 + (c[k * 9 + 2] - z) ** 2; if (d < bd) { bd = d; best = k; } }
      }
    }
    if (best < 0 || bd > FAR * FAR) return null;
    let bi = best;
    for (let k = Math.max(0, best - 4); k <= Math.min(this.n - 1, best + 4); k++) { const d = (c[k * 9] - x) ** 2 + (c[k * 9 + 2] - z) ** 2; if (d <= bd) { bd = d; bi = k; } }
    // Refine along the segment.
    let s = this.a + bi;
    for (let it = 0; it < 2; it++) {
      const i = Math.min(this.n - 2, Math.max(0, Math.floor(s - this.a))), o = i * 9;
      const fx = c[o + 9] - c[o], fz = c[o + 11] - c[o + 2], l2 = fx * fx + fz * fz || 1;
      s += ((x - this.at(s, 0)) * fx + (z - this.at(s, 2)) * fz) / l2;
      s = Math.min(this.a + this.n - 1, Math.max(this.a, s));
    }
    const lx = this.at(s, 3), lz = this.at(s, 5), d = ((x - this.at(s, 0)) * lx + (z - this.at(s, 2)) * lz) / (lx * lx + lz * lz || 1);
    return { s, lateral: d, y: this.at(s, 1) + this.at(s, 4) * d, edge: this.edge(s, d >= 0 ? 1 : -1) };
  }

  /** Outline between two lateral offsets given per s. */
  ring(a: number, b: number, lo: (s: number) => number, hi: (s: number) => number, step = 6): [number, number][] {
    const L: [number, number][] = [], R: [number, number][] = [], n = Math.max(1, Math.ceil((b - a) / step));
    for (let i = 0; i <= n; i++) {
      const s = a + ((b - a) * i) / n, p = this.point(s, hi(s)), q = this.point(s, lo(s));
      L.push([p[0], p[2]]); R.unshift([q[0], q[2]]);
    }
    return [...L, ...R];
  }
}
