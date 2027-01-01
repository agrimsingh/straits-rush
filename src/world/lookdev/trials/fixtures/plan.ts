// Reads a run of the main route and the ground beside it. Nothing here is specific to one place.
import { rampProfile, type Track } from '../../../../sim/track';
import type { V } from '../../stretch/dress/geo';
import type { Side, Span } from './gate';

export type { Side, Span };

export const LIFT = 0.05;
/** Width of the strip kept for spectators and of the median beyond it. */
export const STAND = 2.5, MEDIAN = 4.3;

export interface Ground {
  surface(x: number, z: number, y: number): { y: number; kind: string } | null;
  building(x: number, z: number, r: number): boolean;
  tree(x: number, z: number, r: number): boolean;
  water(x: number, z: number): boolean;
}
/** What the game's kit and the run's author add to the route data. */
export interface Marks {
  /** Side streets the kit closed with a chevron board. */
  closures?: { x: number; z: number }[];
  vistas?: Side[];
  meet?: [number, number];
  /** The game's own road and hops stay. */
  kitRoad?: boolean;
}

const ROAD = new Set(['road', 'junction', 'median']);
const STEP = 2;

/** Cached centreline with continuous interpolation. */
export class Run {
  readonly hops: (Span & { h: number })[];
  /** Partial ramps, pads and rails stay with the kit. */
  readonly keep: (Span & { d0: number; d1: number })[];
  readonly walls: Side[] = [];
  readonly rides: Side[];
  readonly closures: { s: number; side: number }[];
  readonly vistas: Side[];
  readonly meet: [number, number];
  readonly kitRoad: boolean;
  private n: number;
  private c: Float64Array;
  private room = new Map<number, Float32Array>();
  private beside = new Map<number, Uint8Array>();
  private floor = new Map<number, Float32Array>();

  constructor(readonly t: Track, readonly s0: number, readonly s1: number, readonly ground: Ground, marks: Marks = {}) {
    this.n = Math.ceil(s1 - s0) + 41;
    this.c = new Float64Array(this.n * 7);
    for (let i = 0; i < this.n; i++) {
      const s = s0 - 20 + i, a = t.pointAt(0, s, 0), b = t.pointAt(0, s, 1);
      this.c.set([a.x, a.y, a.z, b.x - a.x, b.y - a.y, b.z - a.z, t.sampleAt(0, s).halfWidth], i * 7);
    }
    const D = t.data, mine = (a: number, b: number) => b > s0 && a < s1;
    const ramps = D.ramps.filter((r) => r.path === 0 && mine(r.s - r.length, r.s) && r.height > 0);
    const full = (r: (typeof ramps)[0]) => !r.glide && r.width > this.hw(r.s) * 2 - 1 && r.s - r.length > s0 && r.s < s1;
    this.hops = ramps.filter(full).map((r) => ({ s0: r.s - r.length, s1: r.s, h: r.height }));
    this.keep = [
      ...ramps.filter((r) => !full(r)).map((r) => ({ s0: r.s - r.length - 1, s1: r.s + 1, d0: r.offset - r.width / 2 - 1, d1: r.offset + r.width / 2 + 1 })),
      ...D.pads.filter((p) => p.path === 0 && mine(p.s, p.s)).map((p) => ({ s0: p.s - p.length / 2 - 1, s1: p.s + p.length / 2 + 1, d0: p.offset - p.width / 2 - 0.8, d1: p.offset + p.width / 2 + 0.8 })),
      ...D.rails.filter((r) => r.path === 0 && mine(r.s0, r.s1)).map((r) => ({ s0: r.s0 - 3, s1: r.s1 + 3, d0: r.offset - 1, d1: r.offset + 1 })),
    ];
    this.vistas = marks.vistas ?? []; this.meet = marks.meet ?? [0, 0]; this.kitRoad = !!marks.kitRoad;
    this.closures = (marks.closures ?? []).map((c) => t.locateOn(0, c.x, t.pointAt(0, (s0 + s1) / 2, 0).y, c.z, (s0 + s1) / 2))
      .filter((l) => l.s > s0 + 3 && l.s < s1 - 3 && l.outside < 12).map((l) => ({ s: l.s, side: l.offset > 0 ? 1 : -1 }));
    this.rides = D.wallRides.filter((w) => w.path === 0 && mine(w.s0, w.s1)).map((w) => ({ s0: w.s0 - 5, s1: w.s1 + 3, side: w.side }));
    for (const side of [1, -1]) {
      let a = -1;
      for (let s = s0; s <= s1 + 1; s++) {
        const q = t.sampleAt(0, s), on = s <= s1 && q.solid && (side > 0 ? q.wallL : q.wallR) && !this.ride(s, side);
        if (on && a < 0) a = s;
        if (!on && a >= 0) { if (s - 1 - a > 6) this.walls.push({ side, s0: a, s1: s - 1 }); a = -1; }
      }
      this.survey(side);
    }
  }

  private at(s: number, k: number) { const f = Math.min(this.n - 1.001, Math.max(0, s - this.s0 + 20)), i = Math.floor(f), u = f - i; return this.c[i * 7 + k] * (1 - u) + this.c[i * 7 + 7 + k] * u; }
  hw(s: number) { return this.at(s, 6); }
  p(s: number, d: number, h = 0): V { return [this.at(s, 0) + this.at(s, 3) * d, this.at(s, 1) + this.at(s, 4) * d + h, this.at(s, 2) + this.at(s, 5) * d]; }
  out(s: number, side: number, e: number, h = 0): V { return this.p(s, side * (this.hw(s) + e), h); }
  rise(s: number) { for (const r of this.hops) if (s > r.s0 && s <= r.s1) return rampProfile(r.h, (s - r.s0) / (r.s1 - r.s0)); return 0; }
  ride(s: number, side: number) { return this.rides.some((r) => r.side === side && s > r.s0 && s < r.s1); }
  vista(s: number, side: number) { return this.vistas.some((r) => r.side === side && s > r.s0 && s < r.s1); }
  walled(s: number, side: number) { return this.walls.some((r) => r.side === side && s >= r.s0 && s <= r.s1); }
  kept(s: number, d: number, pad = 0) { return this.keep.some((k) => s > k.s0 - pad && s < k.s1 + pad && d > k.d0 - pad && d < k.d1 + pad); }

  private survey(side: number) {
    const n = Math.ceil((this.s1 - this.s0) / STEP) + 1, room = new Float32Array(n), beside = new Uint8Array(n), floor = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const s = this.s0 + i * STEP;
      let free = 0, y = this.out(s, side, 0)[1], road = 0;
      for (let e = 1; e <= 14; e++) {
        const p = this.out(s, side, e), g = this.ground.surface(p[0], p[2], p[1]);
        if (!g || g.kind === 'water' || g.kind === 'footbridge' || Math.abs(g.y - p[1]) > 1.3 || this.ground.building(p[0], p[2], 0.2)) break;
        if (e === 2) y = g.y;
        if (e >= 7 && e <= 12 && ROAD.has(g.kind)) road++;
        free = e;
      }
      room[i] = free; floor[i] = y; beside[i] = road >= 5 && free >= 12 && !this.over(s) ? 1 : 0;
    }
    // Narrowest room nearby, so strips end cleanly.
    const lo = room.map((_, i) => Math.min(room[Math.max(0, i - 1)], room[i], room[Math.min(n - 1, i + 1)]));
    this.room.set(side, lo); this.beside.set(side, beside); this.floor.set(side, floor);
  }
  /** True where the route crosses water. */
  over(s: number) { const p = this.p(s, 0); return this.ground.water(p[0], p[2]); }
  private idx(s: number) { return Math.min(this.room.get(1)!.length - 1, Math.max(0, Math.round((s - this.s0) / STEP))); }
  /** Free metres outside the barrier. */
  free(s: number, side: number) { return this.room.get(side)![this.idx(s)]; }
  /** Ground height beside the barrier. */
  footY(s: number, side: number) { return this.floor.get(side)![this.idx(s)]; }
  /** Spans where another carriageway runs alongside. */
  medians(side: number): Side[] {
    const b = this.beside.get(side)!, out: Side[] = [];
    let a = -1, gap = 0;
    for (let i = 0; i <= b.length; i++) {
      const s = this.s0 + i * STEP, on = i < b.length && b[i] === 1 && this.walled(s, side);
      if (on) { if (a < 0) a = s; gap = 0; } else if (a >= 0 && (++gap > 4 || i === b.length)) { const e = s - gap * STEP; if (e - a > 30) out.push({ side, s0: a, s1: e }); a = -1; }
    }
    return out;
  }
  /** Side carrying the lighting truss: the one with fewer wall rides. */
  trussSide() { const len = (sd: number) => this.rides.filter((r) => r.side === sd).reduce((m, r) => m + r.s1 - r.s0, 0); return len(1) <= len(-1) ? 1 : -1; }
  corners() { return this.t.data.corners.filter((c) => c.path === 0 && c.turnDeg > 35 && c.s1 > this.s0 && c.s0 - 60 < this.s1); }
  /** One gantry per ~200 m on a straight, clear spot. */
  gantries(): number[] {
    const out: number[] = [], D = this.t.data;
    const busy = (s: number) => D.ramps.some((r) => r.path === 0 && s > r.s - r.length - 8 && s < r.s + 40) || D.corners.some((c) => c.path === 0 && c.turnDeg > 35 && s > c.s0 - 30 && s < c.s1 + 10)
      || this.ride(s, 1) || this.ride(s, -1) || !this.walled(s, 1) || !this.walled(s, -1) || Math.abs(this.t.sampleAt(0, s).curvature) > 0.004;
    for (let a = this.s0 + 40; a < this.s1 - 60; a += 170) {
      let best = -1;
      for (let s = a; s < Math.min(a + 170, this.s1 - 40); s += 5) if (!busy(s) && (best < 0 || Math.abs(s - (a + 50)) < Math.abs(best - (a + 50)))) best = s;
      if (best > 0) out.push(best);
    }
    return out;
  }
}
