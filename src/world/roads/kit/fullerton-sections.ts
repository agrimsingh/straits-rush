// Photo-fitted kerbside sections of the Fullerton Road stretch. Positions are metres north along the
// corridor frame of kit/fullerton.ts (u = 0 at z -150, u = 237 at the foot of Esplanade Bridge).
import { alongFullerton, isFitted } from './fullerton';
import { frameAt, lerp, smooth } from './geom';
import type { RoadEdge } from './types';

export type Side = 'east' | 'west' | 'slip';

export interface Section {
  /** end of this section along the corridor */
  to: number;
  /** black and white painted kerb */
  striped: boolean;
  /** width of the planted bed behind the kerb, 0 for paving up to the kerb */
  bed: number;
  /** depth of the footway zone from the kerb */
  depth: number;
  /** width of slab-covered drain directly behind the kerb */
  slabs: number;
  /** white edge line along the median */
  medianLine: boolean;
  /** solid bus line with transverse ticks; otherwise broken */
  solidBus: boolean;
}

/** Depth from the kerb of the individually laid granite paving on the hotel forecourt. */
export const LAID = 3.9;

/** Band behind the kerb, in metres, laid with individual slabs; null where the paving stays flat. */
export function laidBand(side: Side, q: Section): [number, number] | null {
  if (q.slabs) return [q.slabs, LAID];
  if (side === 'east' && q.bed && q.to > 74 && q.to <= 140) return [q.bed, q.bed + 1.8];
  return null;
}

const S = (to: number, o: Partial<Section>): Section => ({ to, striped: false, bed: 2.4, depth: 6, slabs: 0, medianLine: true, solidBus: false, ...o });

/** One Fullerton side, southbound. */
const EAST: Section[] = [
  S(74, { bed: 2.6, depth: 6.5, medianLine: false }),
  // paved opening beside the MRT entrance
  S(90, { bed: 0, depth: 9 }),
  S(106, { bed: 2.6, depth: 7 }),
  S(140, { bed: 2.6, depth: 10 }),
  // One Fullerton drop-off
  S(186, { striped: true, bed: 0, depth: 10 }),
  S(219, { striped: true, bed: 2.4, depth: 10 }),
  // signal crossing at the foot of Esplanade Bridge
  S(228, { striped: true, bed: 0, depth: 10 }),
  S(1e9, { striped: true, bed: 2.6, depth: 10 }),
];

/**
 * Grass verge on the east kerb north of z -339, as [u0, u1, width]. It carries on over the approach ramp of
 * Esplanade Bridge, under the guard rail and its raised bed.
 */
export const GUARDED: [number, number, number][] = [[228, 256, 2.6]];
/** The approach edges north of the refitted stretch that carry on its guarded bed. */
export const onApproach = (e: RoadEdge) => e.geo[0] === 'w173779732:1' || e.geo[0] === 'w35037537:2';
export const guardedAt = (x: number, z: number) => { const u = alongFullerton(x, z); return GUARDED.find(([a, b]) => u >= a && u < b) ?? null; };
/** Hotel side, northbound. */
const WEST: Section[] = [
  S(72, { bed: 0, depth: 4 }),
  // granite forecourt with covered drain and tree pits, running past the bus stop
  S(160, { bed: 0, depth: 9, slabs: 0.9, solidBus: true }),
  S(210, { striped: true, bed: 2.6, depth: 7.5 }),
  S(1e9, { striped: true, bed: 0, depth: 7.5 }),
];
const SLIP: Section[] = [S(1e9, { bed: 1.8, depth: 5 })];

const EDGES: Record<string, Side> = {
  'w22919331:0': 'east', 'w22919331:2': 'east', 'w670664313:0': 'east',
  'w635276800:0': 'west', 'w479332225:0': 'west', 'w479332225:1': 'west',
  'w634751407:0': 'west', 'w634751407:1': 'west', 'w634751407:2': 'west', 'w1124074831:0': 'west',
  'w649059109:0': 'slip',
};
const TABLE = { east: EAST, west: WEST, slip: SLIP };

/** Which side of the stretch an edge belongs to. Only refitted edges take part. */
export function stretchSide(e: RoadEdge): Side | null {
  const s = EDGES[e.geo[0]];
  return s && isFitted(e) ? s : null;
}

export const isCrossover = (e: RoadEdge) => e.geo[0] === 'w1083770146:0' && isFitted(e);

export function sectionAt(side: Side, x: number, z: number): Section {
  const u = alongFullerton(x, z), t = TABLE[side];
  for (const s of t) if (u < s.to) return s;
  return t[t.length - 1];
}

/** Footway depth at a point, easing into the width of the footway beyond the north end of the stretch. */
export function depthAt(side: Side, x: number, z: number): number {
  const q = sectionAt(side, x, z);
  return side === 'west' ? lerp(q.depth, 4.7, smooth(216, 238, alongFullerton(x, z))) : q.depth;
}

export function sectionOn(e: RoadEdge, s: number): Section | null {
  const side = stretchSide(e);
  if (!side) return null;
  const f = frameAt(e.pts, e.cum, s);
  return sectionAt(side, f.x, f.z);
}

/** Station on an edge where the corridor coordinate equals u, or -1. */
export function stationOf(e: RoadEdge, u: number): number {
  for (let k = 0; k + 1 < e.cum.length; k++) {
    const a = alongFullerton(e.pts[k * 3], e.pts[k * 3 + 2]), b = alongFullerton(e.pts[k * 3 + 3], e.pts[k * 3 + 5]);
    if ((a - u) * (b - u) <= 0 && a !== b) return e.cum[k] + ((u - a) / (b - a)) * (e.cum[k + 1] - e.cum[k]);
  }
  return -1;
}

/** Stations on an edge where one section gives way to the next. */
export function sectionBreaks(e: RoadEdge): number[] {
  const side = stretchSide(e);
  return side ? TABLE[side].map((s) => stationOf(e, s.to)).filter((s) => s > 0) : [];
}

/** Spans [s0, s1] of an edge whose section satisfies `want`. */
export function sectionSpans(e: RoadEdge, want: (q: Section) => boolean): [number, number][] {
  const cuts = [0, ...sectionBreaks(e).sort((a, b) => a - b), e.length], out: [number, number][] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const q = sectionOn(e, (cuts[i] + cuts[i + 1]) / 2);
    if (!q || !want(q)) continue;
    const l = out[out.length - 1];
    if (l && l[1] === cuts[i]) l[1] = cuts[i + 1]; else out.push([cuts[i], cuts[i + 1]]);
  }
  return out;
}

/** Span of an edge between two corridor positions, clipped to the edge. */
export function spanBetween(e: RoadEdge, u0: number, u1: number): [number, number] | null {
  const a = alongFullerton(e.pts[0], e.pts[2]), k = e.pts.length - 3, b = alongFullerton(e.pts[k], e.pts[k + 2]);
  const lo = Math.max(u0, Math.min(a, b)), hi = Math.min(u1, Math.max(a, b));
  if (hi - lo < 0.1) return null;
  const S = (u: number) => { const s = stationOf(e, u); return s >= 0 ? s : Math.abs(u - a) < Math.abs(u - b) ? 0 : e.length; };
  const s0 = S(lo), s1 = S(hi);
  return s0 < s1 ? [s0, s1] : [s1, s0];
}
