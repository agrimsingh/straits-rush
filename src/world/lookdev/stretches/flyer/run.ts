// Reads a run of the main route and the ground beside it.
import type { Track } from '../../../../sim/track';
import type { V } from '../../stretch/dress/geo';
import { DECKS } from './lanes';

export const LIFT = 0.05;

export interface Ground {
  surface(x: number, z: number, y: number): { y: number; kind: string } | null;
  building(x: number, z: number, r: number): boolean;
}
export interface Side { side: number; s0: number; s1: number }

const STEP = 2;

/** Cached centreline with continuous interpolation. */
export class Run {
  /** Pads and rails stay with the kit. */
  readonly keep: { s0: number; s1: number; d0: number; d1: number }[];
  readonly pads: { s0: number; s1: number; d0: number; d1: number }[];
  readonly walls: Side[] = [];
  /** Overhead decks: route position and clearance above the road. */
  readonly decks: { s: number; h: number }[] = [];
  private n: number;
  private c: Float64Array;
  private room = new Map<number, Float32Array>();
  private floor = new Map<number, Float32Array>();

  constructor(readonly t: Track, readonly s0: number, readonly s1: number, readonly ground: Ground) {
    this.n = Math.ceil(s1 - s0) + 81;
    this.c = new Float64Array(this.n * 7);
    for (let i = 0; i < this.n; i++) {
      const s = s0 - 40 + i, a = t.pointAt(0, s, 0), b = t.pointAt(0, s, 1);
      this.c.set([a.x, a.y, a.z, b.x - a.x, b.y - a.y, b.z - a.z, t.sampleAt(0, s).halfWidth], i * 7);
    }
    const D = t.data, mine = (a: number, b: number) => b > s0 && a < s1;
    this.pads = D.pads.filter((p) => p.path === 0 && mine(p.s, p.s)).map((p) => ({ s0: p.s - p.length / 2 + 0.05, s1: p.s + p.length / 2 - 0.05, d0: p.offset - p.width / 2 + 0.05, d1: p.offset + p.width / 2 - 0.05 })).sort((a, b) => a.s0 - b.s0);
    this.keep = [
      ...D.pads.filter((p) => p.path === 0 && mine(p.s, p.s)).map((p) => ({ s0: p.s - p.length / 2 - 1, s1: p.s + p.length / 2 + 1, d0: p.offset - p.width / 2 - 0.8, d1: p.offset + p.width / 2 + 0.8 })),
      ...D.rails.filter((r) => r.path === 0 && mine(r.s0, r.s1)).map((r) => ({ s0: r.s0 - 3, s1: r.s1 + 3, d0: r.offset - 1, d1: r.offset + 1 })),
    ];
    this.decks = DECKS.map(([s, h]) => ({ s, h }));
    for (const side of [1, -1]) {
      let a = -1;
      for (let s = s0; s <= s1 + 1; s++) {
        const q = t.sampleAt(0, s), on = s <= s1 && q.solid && (side > 0 ? q.wallL : q.wallR);
        if (on && a < 0) a = s;
        if (!on && a >= 0) { if (s - 1 - a > 6) this.walls.push({ side, s0: a, s1: s - 1 }); a = -1; }
      }
      this.survey(side);
    }
  }

  private at(s: number, k: number) { const f = Math.min(this.n - 1.001, Math.max(0, s - this.s0 + 40)), i = Math.floor(f), u = f - i; return this.c[i * 7 + k] * (1 - u) + this.c[i * 7 + 7 + k] * u; }
  hw(s: number) { return this.at(s, 6); }
  p(s: number, d: number, h = 0): V { return [this.at(s, 0) + this.at(s, 3) * d, this.at(s, 1) + this.at(s, 4) * d + h, this.at(s, 2) + this.at(s, 5) * d]; }
  out(s: number, side: number, e: number, h = 0): V { return this.p(s, side * (this.hw(s) + e), h); }
  walled(s: number, side: number) { return this.walls.some((r) => r.side === side && s >= r.s0 && s <= r.s1); }
  kept(s: number, d: number, pad = 0) { return this.keep.some((k) => s > k.s0 - pad && s < k.s1 + pad && d > k.d0 - pad && d < k.d1 + pad); }
  /** Clear height under any deck near [a, b]. */
  headroom(a: number, b: number, pad = 6) { let h = Infinity; for (const k of this.decks) if (k.s > a - pad && k.s < b + pad) h = Math.min(h, k.h); return h; }

  private survey(side: number) {
    const n = Math.ceil((this.s1 - this.s0) / STEP) + 1, room = new Float32Array(n), floor = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const s = this.s0 + i * STEP;
      let free = 0, y = this.out(s, side, 0)[1];
      for (let e = 1; e <= 12; e++) {
        const p = this.out(s, side, e), g = this.ground.surface(p[0], p[2], p[1]);
        if (!g || g.kind === 'water' || Math.abs(g.y - p[1]) > 1.3 || this.ground.building(p[0], p[2], 0.2)) break;
        if (e <= 5) y = Math.max(y, g.y);
        free = e;
      }
      room[i] = free; floor[i] = y;
    }
    const near = (a: Float32Array, i: number) => Array.from(a.subarray(Math.max(0, i - 2), i + 3));
    this.room.set(side, room.map((_, i) => Math.min(...near(room, i))));
    this.floor.set(side, floor.map((_, i) => Math.max(...near(floor, i))));
  }
  private idx(s: number) { return Math.min(this.room.get(1)!.length - 1, Math.max(0, Math.round((s - this.s0) / STEP))); }
  /** Free metres outside the barrier. */
  free(s: number, side: number) { return this.room.get(side)![this.idx(s)]; }
  /** Height of the footway beside the barrier. */
  footY(s: number, side: number) { return this.floor.get(side)![this.idx(s)] + 0.12; }
  corners() { return this.t.data.corners.filter((c) => c.path === 0 && c.turnDeg > 35 && c.s1 > this.s0 && c.s0 - 60 < this.s1); }
}
