/** The manifest, budgets and the choice of bodies and levels of detail. Node-safe. */
import { hash, rnd } from '../../../trial/r2/cast';

export { hash, rnd };

export type RGB = [number, number, number];
/** How the people of one track take its light. Levels are in exposed scene units. */
export interface Place {
  /** Skylight from above and light thrown up from the ground. */
  sky: RGB; ground: RGB;
  /** Gain on the lamps around each person, the level at which they roll off, and how much of their colour is kept. */
  lamp: number; knee: number; chroma: number;
  /** Spill from the lit track onto the side facing it. */
  spill: RGB;
  /** Gain on the glow of nearby landmarks. */
  glow: number;
  /** Light that edges the silhouette. */
  rim: number;
  /** How much darker the legs are than the shoulders. */
  fall: number;
  gain: number; saturation: number; contrast: number;
  /** Extra people per spectator. */
  extra: number;
  /** Share of people holding a lit phone or a glow stick, and how bright those are. */
  phones: number; sticks: number; shine: number;
  /** Share of phones filming with the torch on. */
  torch: number;
  /** Share of people who cheer as karts pass. */
  lively: number;
}
export interface LapSet { fit: string; tracks: string[]; place: Partial<Place>; zones?: { zone: string; s: [number, number] }[] }
/** `lap.json` at the root of the pack. */
export interface LapManifest { v?: number; name?: string; sets: LapSet[]; lods?: number[]; limit?: number }

export const PLACE: Place = {
  sky: [0.3, 0.36, 0.48], ground: [0.08, 0.07, 0.06], lamp: 1, knee: 2, chroma: 0.85, spill: [0.12, 0.1, 0.08], glow: 1, rim: 0.5, fall: 0.4,
  gain: 1, saturation: 0.9, contrast: 1, extra: 0.5, phones: 0.15, sticks: 0.05, shine: 1, torch: 0.3, lively: 0.6,
};

/** Most triangles per body at each level. */
export const TRIS = [2000, 800, 300, 100];
/** Distances where the next level starts. */
export const LODS = [18, 40, 90];
export const LIMIT = 200;
/** Triangles the host may draw in a frame at `medium`. */
export const BUDGET = 240000;
/** Bytes of the shared colour atlas. */
export const ATLAS_BYTES = 8 * 1048576;

/** Stretches whose crowd belongs to lookdev. */
export const RESERVED: Record<string, [number, number]> = { 'chinatown-sprint': [1200, 1500] };
export const TRACKS = ['chinatown-sprint', 'supertree-loop'];

/** Whether the hour is dusk or night. */
export const afterDusk = (hour: number) => hour >= 18.5 || hour < 6.5;

/** The set for this race. */
export const setFor = (m: LapManifest, track: string, hour: number) => (afterDusk(hour) ? (m.sets ?? []).find((s) => s.fit && s.tracks?.includes(track)) ?? null : null);

/** The zone of a point on the route. */
export const zoneAt = (S: LapSet, s: number) => S.zones?.find((z) => s >= z.s[0] && s < z.s[1])?.zone ?? '';

/** The finest supplied level within each limit, or -1 where one has to be made. */
export function chooseLevels(tris: number[], limits = TRIS): number[] {
  return limits.map((t) => {
    let best = -1;
    tris.forEach((n, i) => { if (n <= t * 1.1 && (best < 0 || n > tris[best]!)) best = i; });
    // A much cheaper supplied level gives way to one made from a finer level.
    return best >= 0 && tris[best]! < t * 0.7 && tris.some((n) => n > t * 1.1) ? -1 : best;
  });
}

/** Share of the spare triangles each upgrade gets when the budget is short: to level 0, 1 and 2. */
const SHARE = [0.22, 0.3, 0.48];

/** Distance as the allocator sees it under pressure: a fully covered body counts as twice as far. */
export const rankOf = (d: number, covered: number) => d * (1 + covered * covered);

/**
 * Hands out levels of detail. While everything fits, distance alone decides.
 * When it doesn't, the triangles left after drawing everyone at the cheapest level are split between the upgrades,
 * and each upgrade goes to the nearest, least covered bodies. `was` holds last frame's level per body, or -1.
 * Returns the triangles used.
 */
export function allot(n: number, dist: ArrayLike<number>, covered: ArrayLike<number>, was: ArrayLike<number>, cuts: number[], cost: (i: number, l: number) => number, out: Uint8Array, budget: number) {
  const last = cuts.length, L = last + 1;
  let used = 0;
  for (let i = 0; i < n; i++) {
    const d = dist[i]!, w = was[i]!;
    let l = 0;
    while (l < last && d > cuts[l]! * (w > l ? 0.92 : w >= 0 ? 1.08 : 1)) l++;
    out[i] = l; used += cost(i, l);
  }
  if (used <= budget) return used;

  const want = out.slice(0, n), C = new Float32Array(n * L), need = new Float64Array(last), give = new Float64Array(last);
  const keys = new Float64Array(n);
  let base = 0, k = 0;
  for (let i = 0; i < n; i++) {
    for (let l = want[i]!; l <= last; l++) C[i * L + l] = cost(i, l);
    base += C[i * L + last]!;
    for (let l = want[i]!; l < last; l++) need[l]! += Math.max(0, C[i * L + l]! - C[i * L + l + 1]!);
    if (want[i]! < last) {
      // Bodies keep a small lead for the detail they already have, so neighbours don't swap every frame.
      const w = was[i]!, lead = w < 0 ? 1 : 1 - 0.06 * (last - w);
      keys[k++] = Math.floor(rankOf(dist[i]!, covered[i]!) * lead * 100) * 4096 + i;
    }
    out[i] = last;
  }
  const order = keys.subarray(0, k).sort();
  const extra = Math.max(0, budget - base), demand = need.reduce((a, b) => a + b, 0);

  let left = extra;
  for (let pass = 0; pass <= last && left > 0; pass++) {
    let sum = 0;
    for (let l = 0; l < last; l++) if (give[l]! < need[l]!) sum += SHARE[l] ?? 0.3;
    if (!sum) break;
    const pot = left;
    for (let l = 0; l < last; l++) if (give[l]! < need[l]!) {
      const a = Math.min(need[l]! - give[l]!, (pot * (SHARE[l] ?? 0.3)) / sum);
      give[l]! += a; left -= a;
    }
  }
  // Just over budget every level gives a little, so crossing the limit doesn't reshuffle the crowd.
  const fit = extra / Math.max(1, demand), mix = Math.min(1, (1 - fit) * 3);
  for (let l = 0; l < last; l++) give[l] = give[l]! * mix + need[l]! * fit * (1 - mix);

  const upgrade = (l: number, pot: number) => {
    for (let o = 0; o < k; o++) {
      const i = order[o]! % 4096;
      if (out[i] !== l + 1 || want[i]! > l) continue;
      const c = Math.max(0, C[i * L + l]! - C[i * L + l + 1]!);
      if (c > pot) break;
      pot -= c; used += c; out[i] = l;
    }
    return pot;
  };
  used = base;
  let carry = 0;
  for (let l = last - 1; l >= 0; l--) carry = upgrade(l, give[l]! + carry);
  for (let l = last - 1; l >= 0 && carry > 0; l--) carry = upgrade(l, carry);
  return used;
}

/** A coarse screen grid that estimates how much of each body nearer bodies cover. */
export class Cover {
  private g: Float32Array;
  constructor(readonly W = 160, readonly H = 90) { this.g = new Float32Array(W * H); }
  clear() { this.g.fill(0); }
  /** Adds a body whose box is given in 0..1 screen units, nearest first, and returns the share of it already covered, 0..1. */
  add(x0: number, y0: number, x1: number, y1: number) {
    const { W, H, g } = this;
    let a = Math.floor(x0 * W), b = Math.ceil(x1 * W), c = Math.floor(y0 * H), d = Math.ceil(y1 * H);
    if (b <= 0 || d <= 0 || a >= W || c >= H) return 1;
    // Bodies smaller than a cell fill only part of it.
    const fill = 0.6 * Math.min(1, ((x1 - x0) * W * (y1 - y0) * H) / Math.max(1, (b - a) * (d - c)));
    a = Math.max(0, a); b = Math.min(W, b); c = Math.max(0, c); d = Math.min(H, d);
    let sum = 0, wsum = 0;
    for (let y = c; y < d; y++) {
      // The head and shoulders count most.
      const w = 0.4 + (1.2 * (y - c + 0.5)) / (d - c);
      wsum += w * (b - a);
      for (let i = y * W + a, e = y * W + b; i < e; i++) { const v = g[i]!; sum += w * v; g[i] = v + (1 - v) * fill; }
    }
    return wsum ? sum / wsum : 1;
  }
}

export interface Castable { senior: boolean; h: number; weight: number; zone: string; pose: string }
export interface Want { senior: boolean; short: boolean; zone: string; film?: boolean }

/** Picks bodies for people, keeping the same body apart from its neighbours. */
export class Caster {
  private grid = new Map<number, { x: number; z: number; k: number }[]>();
  constructor(readonly bodies: Castable[]) {}
  clear() { this.grid.clear(); }
  private key(x: number, z: number) { return (Math.floor(x / 6) + 8192) * 16384 + Math.floor(z / 6) + 8192; }
  pick(id: number, x: number, z: number, w: Want): number {
    const near = new Map<number, number>();
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) for (const q of this.grid.get(this.key(x + a * 6, z + c * 6)) ?? []) {
      const d = Math.hypot(q.x - x, q.z - z);
      if (d < (near.get(q.k) ?? 6)) near.set(q.k, d);
    }
    let best = -1, top = -Infinity;
    this.bodies.forEach((b, k) => {
      if (b.weight <= 0) return;
      let s = -Math.log(-Math.log(Math.max(1e-6, rnd(id, 100 + k)))) + Math.log(b.weight);
      // People dress for the part of town they stand in, with some mixing.
      if (w.zone && b.zone && b.zone !== w.zone) s -= 1.3;
      if (b.senior !== w.senior) s -= w.senior ? 1.2 : 1.5;
      if (w.film && b.pose === 'film') s += 1.5;
      if (w.short) s += (1.65 - b.h) * 8;
      const d = near.get(k);
      if (d !== undefined) s -= 10 - d;
      if (s > top) { top = s; best = k; }
    });
    if (best >= 0) {
      const key = this.key(x, z);
      let l = this.grid.get(key); if (!l) this.grid.set(key, (l = []));
      l.push({ x, z, k: best });
    }
    return best;
  }
}
