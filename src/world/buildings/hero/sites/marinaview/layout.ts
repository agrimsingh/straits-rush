// Footprints from the mapped building parts and the bay rhythm read from photographs.
import type { Vec2 } from '../../../core/types';

/**
 * P wide concrete pier, p slim fin, B recessed balcony, b narrow balcony, G glazed stack, g narrow glazing,
 * S glazed stack with a pale service slot, W blank concrete wall, L louvre strip, C core wall,
 * F and f hotel glazing behind deep projecting fins.
 */
export type BayKind = 'F' | 'f' | 'P' | 'p' | 'B' | 'b' | 'G' | 'g' | 'S' | 'W' | 'L' | 'C';
const WIDTH: Record<BayKind, number> = { F: 12, f: 6,  P: 2.2, p: 1.0, B: 7, b: 4.6, G: 7, g: 3.8, S: 9, W: 4.4, L: 2.4, C: 8 };
const FIXED = new Set<BayKind>(['P', 'p', 'L']);

export interface Bay { kind: BayKind; s0: number; s1: number; i: number }

export function bays(code: string, len: number): Bay[] {
  const ks = [...code] as BayKind[];
  let fixed = 0, flex = 0;
  for (const k of ks) if (FIXED.has(k)) fixed += WIDTH[k]; else flex += WIDTH[k];
  const sc = flex > 0 ? (len - fixed) / flex : 1, fx = flex > 0 ? 1 : len / fixed;
  let s = 0;
  return ks.map((kind, i) => { const w = WIDTH[kind] * (FIXED.has(kind) ? fx : sc), b = { kind, s0: s, s1: i === ks.length - 1 ? len : s + w, i }; s += w; return b; });
}

export interface Edge {
  a: Vec2; b: Vec2; code: string;
  /** Which pour this edge belongs to; sets the deck height and how the top is dressed. */
  zone: 0 | 1 | 2;
  /** Faces inside the courtyard get less detail. */
  inner?: boolean;
  /** Bay index carrying cantilevered loading platforms. */
  load?: number;
}

const E = (a: Vec2, b: Vec2, code: string, zone: 0 | 1 | 2, o: Partial<Edge> = {}): Edge => ({ a, b, code, zone, ...o });

/** Residential floor plate, levels 16 to 50, counter-clockwise seen from above. */
export const TOWER: Edge[] = [
  // south-west, Union Street
  E([0, 0], [23, 0], 'PGbPBGpG', 0),
  E([23, 0], [46, 0], 'PBbPGbPB', 1),
  E([46, 0], [72, 0], 'PGSGBp', 1),
  E([72, 0], [75, 3], 'W', 1),
  // south-east, Marina View
  E([75, 3], [75, 56.7], 'pBSGBbLGBP', 2, { load: 1 }),
  // north-east end of the east wing
  E([75, 56.7], [67.7, 56.7], 'pb', 2),
  E([67.7, 56.7], [67.7, 58.6], 'p', 2),
  E([67.7, 58.6], [54.6, 58.6], 'gBP', 2, { load: 1 }),
  // courtyard
  E([54.6, 58.6], [54.6, 40], 'PBbB', 2),
  E([54.6, 40], [62.4, 40], 'C', 2, { inner: true }),
  E([62.4, 40], [62.4, 21.5], 'CC', 2, { inner: true }),
  E([62.4, 21.5], [54.4, 21.5], 'C', 2, { inner: true }),
  E([54.4, 21.5], [54.4, 13.3], 'bP', 1, { inner: true }),
  E([54.4, 13.3], [45.8, 13.3], 'GP', 1, { inner: true }),
  E([45.8, 13.3], [45.8, 27.1], 'PBb', 1, { inner: true }),
  E([45.8, 27.1], [28, 27.1], 'PGBG', 1, { inner: true }),
  // east side of the north wing
  E([28, 27.1], [28, 59.7], 'BBpBBP', 0),
  // north-east end of the north wing
  E([28, 59.7], [17.4, 59.7], 'PBW', 0, { load: 1 }),
  E([17.4, 59.7], [17.4, 50.8], 'gP', 0, { inner: true }),
  E([17.4, 50.8], [10.8, 50.8], 'G', 0, { inner: true }),
  E([10.8, 50.8], [10.8, 59.7], 'Pg', 0, { inner: true }),
  E([10.8, 59.7], [0, 59.7], 'PBp', 0),
  // north-west, Shenton Lane
  E([0, 59.7], [0, 30], 'PBbGPB', 0, { load: 2 }),
  E([0, 30], [0, 0], 'PGbBPBb', 0, { load: 3 }),
];

export const TOWER_RING: Vec2[] = TOWER.map((e) => e.a);

/** Hotel floors 6 to 14. */
export const HOTEL: Edge[] = [
  E([0, 0], [72, 0], 'PGGGPGGGPGG', 1),
  E([72, 0], [75, 3], 'W', 2),
  E([75, 3], [75, 56.7], 'FFfP', 2),
  E([75, 56.7], [67.7, 56.7], 'G', 2),
  E([67.7, 56.7], [67.7, 58.6], 'p', 2),
  E([67.7, 58.6], [54.6, 58.6], 'GP', 2),
  E([54.6, 58.6], [54.6, 41.2], 'GG', 2, { inner: true }),
  E([54.6, 41.2], [28, 41.2], 'PGGP', 1, { inner: true }),
  E([28, 41.2], [28, 59.7], 'GG', 0, { inner: true }),
  E([28, 59.7], [0, 59.7], 'PGGP', 0),
  E([0, 59.7], [0, 0], 'PGGGPGG', 0),
];
export const HOTEL_RING: Vec2[] = HOTEL.map((e) => e.a);

export const PODIUM_RING: Vec2[] = [[-29, 6], [-23.2, 0], [72, 0], [75, 3], [75, 73.9], [-29, 73.9]];

/** Lift cores, which climb ahead of the slabs. */
export const CORES: [number, number, number, number, number][] = [
  [14, 11, 30, 18, 3],
  [55, 22, 62, 39, 2],
  [9, 32, 17, 43, 2],
];

/** Per pour: top deck level, floors of netting above 34, and whether a climbing screen wraps it. */
export const ZONES = [
  { deck: 40, net: 3, screen: true, lift: 0 },
  { deck: 40, net: 2, screen: true, lift: 1.6 },
  { deck: 39, net: 2, screen: true, lift: 0.6 },
] as const;
