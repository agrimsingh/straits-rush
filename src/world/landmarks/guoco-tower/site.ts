// Layout of the podium openings and ground dressing, shared by geometry, planting and lighting.
import type { Vec2, Vec3 } from '../_kit/meta';
import { CANOPY as C, NORTH, PODIUM as P, SLATS } from './plan';

export type Face = 's' | 'n' | 'e' | 'w';
/** Left and right ends of each podium face, seen from outside. */
export const FACES: Record<Face, [Vec2, Vec2]> = {
  s: [[P.x0, P.z1], [P.x1, P.z1]], n: [[P.x1, P.z0], [P.x0, P.z0]], e: [[P.x1, P.z1], [P.x1, P.z0]], w: [[P.x0, P.z0], [P.x0, P.z1]],
};
export function at(f: Face, c: number, y: number, o = 0): Vec3 {
  switch (f) {
    case 's': return [c, y, P.z1 + o];
    case 'n': return [c, y, P.z0 - o];
    case 'e': return [P.x1 + o, y, c];
    case 'w': return [P.x0 - o, y, c];
  }
}
export const NORMAL: Record<Face, Vec3> = { s: [0, 0, 1], n: [0, 0, -1], e: [1, 0, 0], w: [-1, 0, 0] };

export type Kind = 'cafe' | 'shop' | 'entry' | 'hall' | 'drive' | 'through' | 'porch';
/** Ground-floor run between plan coordinates a and c. */
export interface Run { f: Face; a: number; c: number; bays: number; kinds: Kind[]; h?: number; d?: number; set?: number; sign?: string }

export const RUNS: Run[] = [
  // park side: the entrance under the framed atrium, then eateries at their mapped positions
  { f: 's', a: -41, c: -29, bays: 1, kinds: ['hall'], h: 10.4, d: 10, set: 2 },
  { f: 's', a: -27, c: -19, bays: 1, kinds: ['cafe'], sign: 'GRAIN TRADERS' }, // #01-03
  { f: 's', a: -19, c: -10, bays: 1, kinds: ['cafe'], sign: 'BREAKFAST GRILL' }, // #01-06
  { f: 's', a: -10, c: -3, bays: 1, kinds: ['entry'], d: 9 },
  { f: 's', a: -3, c: 8, bays: 1, kinds: ['cafe'], sign: 'CHÂTERAISÉ' }, // #01-05
  { f: 's', a: 10, c: 21, bays: 1, kinds: ['cafe'], sign: 'KURO MAGURO' }, // #01-04
  { f: 's', a: 22, c: 30, bays: 1, kinds: ['cafe'], d: 6 },
  // Wallich Street, east to west
  { f: 'n', a: 31, c: 22.5, bays: 1, kinds: ['drive'], h: NORTH.wall, d: 7.5, set: 0.6, sign: 'CARPARK A' },
  { f: 'n', a: SLATS.x1 - 0.6, c: SLATS.x0 + 0.6, bays: 1, kinds: ['through'], h: SLATS.y0, d: 30, set: 0 },
  { f: 'n', a: -54, c: -60.5, bays: 1, kinds: ['drive'], h: NORTH.wall, d: 12, set: 0.6, sign: 'DELIVERY' },
  { f: 'n', a: -61, c: -71.5, bays: 1, kinds: ['drive'], h: NORTH.wall, d: 12, set: 0.6, sign: 'CARPARK B' },
  // Peck Seah Street: covered hotel drop-off
  { f: 'w', a: -22, c: 14, bays: 1, kinds: ['porch'], h: 7, d: 10, set: 0 },
  // east flanks
  { f: 'e', a: 25, c: 14, bays: 1, kinds: ['entry'], d: 7, set: 2 },
];

export interface Bay { f: Face; a: number; c: number; kind: Kind; h: number; d: number; set: number; i: number; sign?: string }
export const BAYS: Bay[] = RUNS.flatMap((r, k) => Array.from({ length: r.bays }, (_, i) => {
  const w = (r.c - r.a) / r.bays;
  return { f: r.f, a: r.a + w * i, c: r.a + w * (i + 1), kind: r.kinds[i % r.kinds.length], h: r.h ?? 6, d: r.d ?? 7, set: r.set ?? 1.4, i: k * 10 + i, sign: r.sign };
}));
export const isVehicle = (k: Kind) => k === 'drive' || k === 'through' || k === 'porch';

/** Openings cut into the park front: [x0, x1, y0, y1, depth]. */
export type Opening = [number, number, number, number, number];
/** Planted terrace high in the west block. */
export const TERRACES: Opening[] = [[-78.8, -66.8, 18.6, 23.4, 6]];
/** Glazed opening staggered half a storey below the terrace. */
export const WINDOW: Opening = [-61.6, -51.4, 16.2, 21, 1.2];
/** Framed atrium over the park entrance. */
export const ATRIUM: Opening = [-41, -29, 12.2, 27.6, 3.2];
/** Glazed bays in the low rust-clad front: [x0, x1, sign]. */
export const ANNEX_BAYS: [number, number, string][] = [[-78.5, -71, 'STARBUCKS'], [-69.5, -62, "NANA'S GREEN TEA"]];

/** Planters [x0, z0, x1, z1, y, h]. */
export type Planter = [number, number, number, number, number, number];
export const PLANTERS: Planter[] = [
  // City Room, clear of the run at z 43–53
  [-52, 56, -47, 62, 0.08, 0.5], [-40, 56, -24, 62.5, 0.08, 0.5], [-16, 56.5, -2, 62, 0.08, 0.5],
  [-40, 36.5, -24, 40.5, 0.08, 0.45], [-52, 36.5, -47, 40.5, 0.08, 0.45],
  // east forecourt
  [P.x1 + 3, 14.5, P.x1 + 7, 27, 0, 0.9],
  // podium roofs
  [P.x0 + 2, P.z1 - 2.4, -45, P.z1 - 0.6, P.low, 0.6],
  [P.x0 + 5, P.z1 - 8.5, -45, P.z1 - 6.6, P.top, 0.6],
  [P.x0 + 4.5, 9, P.x0 + 6.3, P.z1 - 9, P.top, 0.6],
  [-42, 14, -34, 22, P.top, 0.6],
];

/** Planted beds along Wallich Street [x0, x1]. */
export const BEDS: [number, number][] = [[-30.5, 21.5], [-81.5, -73]];
export const BED = { z0: P.z0 - 3.6, z1: P.z0 - 0.9 };
export const STREET_TREES: number[] = [-27, -20.5, -14, -7.5, -1, 5.5, 12, 18.5, -75, -80];

/** Café tables on the plaza. */
export const TABLES: Vec2[] = [[-25, 31.5], [-15, 31.5], [-8, 31.5], [-3, 31.8], [7.5, 36.5], [8.5, 39.5], [19, 31], [24, 30.5], [-14.5, 38.5], [-74, 35.5], [-66, 35.5]];
/** Bollard lights edging the run. */
export const BOLLARDS: Vec2[] = Array.from({ length: 9 }, (_, i) => C.x0 + 3 + i * 8).flatMap((x): Vec2[] => (x < 12 ? [[x, 42.2], [x, 54.2]] : [[x, 54.2]]));
/** Benches [x, z, alongX]. */
export const BENCHES: [number, number, boolean][] = [[-32, 55.3, true], [-9, 55.8, true], [-32, 41.1, true], [-60, 36, true]];
