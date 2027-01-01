// Layout of the causeway stretch, in metres along the main route of marina-night.
import { rampProfile, type Track } from '../../../../sim/track';
import type { V } from '../../stretch/dress/geo';

export const SYSTEM = 'lookdev-stretch-causeway';
export const TRACK = 'marina-night';
/** Where the rebuilt surface starts and where it hands back to the glide ramp. */
export const S0 = 1294, S1 = 1580;
export const LIFT = 0.05;
/** Lighting truss: height above the deck and distance outside the left barrier line. */
export const TRUSS_H = 9.5, TRUSS_OUT = 2.6;
/** Width of the footway and planter behind each barrier. */
export const WALK = 4.2;
/** The right-hand bend before the launch. */
export const BEND: [number, number] = [1518, 1580];

export interface Run { side: number; s0: number; s1: number }

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Cached centreline with continuous interpolation. */
export class Deck {
  readonly hop: { s0: number; s1: number; h: number } | null;
  readonly pads: { s0: number; s1: number; d: number; hw: number }[];
  readonly runs: Run[] = [];
  readonly ledge: number;
  private cache = new Map<number, { x: number; y: number; z: number; lx: number; ly: number; lz: number; hw: number }>();

  constructor(readonly t: Track) {
    const r = t.data.ramps.find((q) => q.path === 0 && !q.glide && q.s > S0 && q.s < S1 && q.height > 0);
    this.hop = r ? { s0: r.s - r.length, s1: r.s, h: r.height } : null;
    this.pads = t.data.pads.filter((p) => p.path === 0 && p.s > S0 && p.s < S1).map((p) => ({ s0: p.s - p.length / 2 - 0.6, s1: p.s + p.length / 2 + 0.6, d: p.offset, hw: p.width / 2 }));
    this.ledge = t.data.paths.findIndex((p) => p.id === 'sky-ledge');
    for (const side of [1, -1]) {
      let a = -1;
      for (let s = S0; s <= S1 + 1; s++) {
        const q = t.sampleAt(0, s), on = s <= S1 && (side > 0 ? q.wallL : q.wallR) && q.solid;
        if (on && a < 0) a = s;
        if (!on && a >= 0) { if (s - 1 - a > 4) this.runs.push({ side, s0: a, s1: s - 1 }); a = -1; }
      }
    }
  }

  private at(i: number) {
    let c = this.cache.get(i);
    if (!c) {
      const a = this.t.pointAt(0, i, 0), b = this.t.pointAt(0, i, 1);
      const q = this.t.sampleAt(0, i), n = this.t.sampleAt(0, i + 2.5);
      const k = Math.min(1, Math.max(0, (i - q.s) / Math.max(0.1, n.s - q.s)));
      c = { x: a.x, y: a.y, z: a.z, lx: b.x - a.x, ly: b.y - a.y, lz: b.z - a.z, hw: q.halfWidth + (n.halfWidth - q.halfWidth) * k };
      this.cache.set(i, c);
    }
    return c;
  }
  hw(s: number) { const i = Math.floor(s), f = s - i; return this.at(i).hw * (1 - f) + this.at(i + 1).hw * f; }
  p(s: number, d: number, h = 0): V {
    const i = Math.floor(s), f = s - i, a = this.at(i), b = this.at(i + 1);
    return [a.x + (b.x - a.x) * f + (a.lx + (b.lx - a.lx) * f) * d, a.y + (b.y - a.y) * f + (a.ly + (b.ly - a.ly) * f) * d + h, a.z + (b.z - a.z) * f + (a.lz + (b.lz - a.lz) * f) * d];
  }
  /** Point `e` metres outside the barrier line. */
  out(s: number, side: number, e: number, h = 0): V { return this.p(s, side * (this.hw(s) + e), h); }
  rise(s: number) { const r = this.hop; return r && s > r.s0 && s <= r.s1 ? rampProfile(r.h, (s - r.s0) / (r.s1 - r.s0)) : 0; }
  walled(s: number, side: number) { return this.runs.some((r) => r.side === side && s >= r.s0 && s <= r.s1); }
  private room = new Map<number, Float32Array>();
  /** Limit footways to where `free` allows them, easing in and out. */
  survey(free: (x: number, z: number) => boolean) {
    for (const side of [1, -1]) {
      const n = S1 - S0 + 1, ok = new Float32Array(n), w = new Float32Array(n);
      for (let i = 0; i < n; i++) { const p = this.out(S0 + i, side, WALK + 0.5); ok[i] = this.walled(S0 + i, side) && free(p[0], p[2]) ? 1 : 0; }
      for (let i = 0; i < n; i++) {
        let gap = 12;
        for (let k = 0; k < 12; k++) if (!ok[i - k] || !ok[i + k]) { gap = k; break; }
        w[i] = smooth(0, 12, gap);
      }
      this.room.set(side, w);
    }
  }
  /** Share of the full footway width at s. */
  walk(r: Run, s: number) {
    const w = this.room.get(r.side);
    if (w) return w[Math.min(w.length - 1, Math.max(0, Math.round(s - S0)))];
    return Math.min(smooth(r.s0, r.s0 + 12, s), smooth(r.s1, r.s1 - 12, s));
  }
}

/** Truss posts along the left side. Spans shorten through the bends. */
export function trussPosts(): number[] {
  const out = [S0 + 4];
  let s = out[0];
  while (s < S1 - 12) { s += s < 1316 || s > 1500 ? 16 : 32; out.push(Math.min(s, S1 - 6)); }
  return out;
}
