// What stands beside Cecil Street on chinatown-sprint, from the corridor survey and street photos. Pure data.

export const TRACK = 'chinatown-sprint';
export const S0 = 1500, S1 = 1860;
/** The authored Robinson stretch owns the ground from here on. */
export const GROUND_END = 1740;
export const VARIANTS = ['grove', 'garden'] as const;
export type Variant = (typeof VARIANTS)[number];

/** Spans of the kit's balustrade that give way: [s0, s1, side]. The left side breaks where the park cut rejoins. */
export const CUTS: [number, number, 1 | -1][] = [[1500, 1601, 1], [1619.5, GROUND_END, 1], [1500, GROUND_END, -1]];

/** Bed width and crown height of each verge model, in metres. */
export const BED: Record<string, [number, number]> = { mound: [2.4, 0.62], mid: [1.8, 0.5], narrow: [1.1, 0.38] };

export interface Run {
  s0: number; s1: number; side: 1 | -1;
  /** Verge model. */
  bed: 'mound' | 'mid' | 'narrow' | 'lawn' | 'walk' | 'walkb';
  /** Stretch across the verge. */
  k?: number;
  plants?: 'hedge' | 'strap' | 'shrub' | 'layered';
  /** Row of trees: species, spacing, height, crown, metres out from the edge. */
  trees?: { species: string; gap: number; h: number; w: number; out: number; stakes?: boolean; until?: number };
  /** Model used where spectators stand behind the edge. */
  busy?: 'narrow' | 'walk' | 'walkb' | 'lawn';
  /** Kept low along the whole run, in front of a spectator line. */
  low?: boolean;
}

const GNEMON = { species: 'gnetum', gap: 7, h: 8.5, w: 3.6, out: 1.6 };
const KERUNTUM = { species: 'keruntum', gap: 7, h: 6.3, w: 3.0, out: 1.3 };

export const RUNS: Run[] = [
  // Slip road from Maxwell Road: clipped hedges either side of the crossing.
  { s0: 1501, s1: 1515, side: 1, bed: 'mid', plants: 'hedge' },
  { s0: 1523, s1: 1541, side: 1, bed: 'mid', plants: 'hedge' },
  { s0: 1501, s1: 1551, side: -1, bed: 'narrow', k: 1.1, plants: 'hedge', busy: 'narrow', low: true },
  // Past the MRT exit and the Telok Ayer junction.
  { s0: 1544, s1: 1591, side: 1, bed: 'narrow', k: 1.1, plants: 'strap', busy: 'narrow', low: true },
  // Capital Tower frontage.
  { s0: 1553, s1: 1620, side: -1, bed: 'mound', plants: 'layered', busy: 'narrow', trees: { ...KERUNTUM, gap: 8, h: 8, w: 3.8, out: 1.8 } },
  // Frasers Tower garden and frontage.
  { s0: 1630, s1: 1672, side: 1, bed: 'mound', plants: 'strap', busy: 'narrow', trees: { ...GNEMON, until: 1664 } },
  { s0: 1672, s1: 1712, side: 1, bed: 'walk', k: 0.9 },
  // SBF Center.
  { s0: 1621, s1: 1676, side: -1, bed: 'mid', plants: 'shrub', trees: KERUNTUM },
  // GB Building lawn.
  { s0: 1676, s1: 1711, side: -1, bed: 'lawn', busy: 'lawn', trees: { ...KERUNTUM, gap: 6, h: 6, w: 2.8, out: 2.4, stakes: true } },
  { s0: 1711, s1: 1724, side: -1, bed: 'walkb', k: 1.6 },
  { s0: 1724, s1: 1739, side: -1, bed: 'narrow', plants: 'shrub', busy: 'narrow' },
  // Bangkok Bank.
  { s0: 1719, s1: 1738, side: 1, bed: 'narrow', plants: 'shrub', busy: 'narrow' },
];

/** Single trees: [species, s, side, out, height]. */
export const TREES: [string, number, 1 | -1, number, number][] = [
  ['royal-palm', 1681, -1, 4.0, 15], ['royal-palm', 1686, -1, 4.1, 16], ['royal-palm', 1698, -1, 4.1, 14.5],
];

/** Furniture: [model, s, side, out]. */
export const PROPS: [string, number, 1 | -1, number][] = [
  ['beacon', 1516.5, 1, 0.8], ['beacon', 1522, -1, 2.0],
  ['bollard', 1518.5, 1, 0.9], ['bollard', 1521, 1, 0.9],
  ['giveway', 1542.5, 1, 1.0],
  ['cabinet', 1552, -1, 4.2], ['cabinet', 1556, -1, 6.4],
  ['streetsign', 1543.5, -1, 2.1],
  ['bin', 1674, 1, 2.6],
  ['bollard', 1677, 1, 0.7], ['bollard', 1679.5, 1, 0.7], ['bollard', 1682, 1, 0.7], ['bollard', 1684.5, 1, 0.7],
  ['handrail', 1679, 1, 3.0],
  ['taxi', 1714.5, -1, 1.1],
  ['bin', 1712.2, -1, 3.2],
];

/** Plan of 120 Robinson, in which the bridge is modelled. */
export const BRIDGE = { x: -500.5, y: 4, z: 429.0, ax: 0.5196299, az: -0.8543915, ox: 0.8543915, oz: 0.5196299 };
/** Spans of crossing 58 that the model replaces. */
export const SPANS = ['w424896146:0', 'w1567018850:0'];

/** Front of Frasers Tower: origin of its Cecil Street frame, along and outward. */
const OL = Math.hypot(42.7, 25.2), FU: [number, number] = [42.7 / OL, 25.2 / OL], FV: [number, number] = [-FU[1], FU[0]];
export const frasers = (s: number, d: number): [number, number] => [-653.9 + FU[0] * (44.6 + d) + FV[0] * (-1.6 - s), 477.6 + FU[1] * (44.6 + d) + FV[1] * (-1.6 - s)];
export const FRASERS_ALONG: [number, number] = [-FV[0], -FV[1]];
