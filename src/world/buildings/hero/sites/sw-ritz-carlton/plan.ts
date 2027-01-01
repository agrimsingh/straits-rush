// Plan and levels of The Ritz-Carlton, Millenia Singapore. `s` runs south-east along the slab from its west corner,
// `d` points south-west toward Marina Bay. Heights are metres above ground, measured from the photos.
import type { Vec2 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame } from '../../api';
import { DEP, FH, LEN, LV, NF, RI, RO } from './layout';

export const F = frameOn([736.5, -853.1], [829.8, -799.3]);
export const on = (f: HeroFrame, s: number, d: number): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
export const ring = (s0: number, d0: number, s1: number, d1: number): Vec2[] => [on(F, s0, d1), on(F, s1, d1), on(F, s1, d0), on(F, s0, d0)];
export const poly = (p: [number, number][]): Vec2[] => p.map(([s, d]) => on(F, s, d));
/** Outward frame between two plan points. */
export const fr = (s0: number, d0: number, s1: number, d1: number) => frameOn(on(F, s0, d0), on(F, s1, d1));

export const C = LEN / 2;
/** Front and back planes of the slab. */
export const FD = 1.2, BD = FD - DEP;
export const TOP = LV.TOP;
/** Floor of the lowest guest storey. */
export const B0 = LV.B0;
export const B1 = B0 + NF * FH;
/** Underside of the top storey where it bridges the recesses. */
export const HEAD = LV.HEAD;
/** Sill and head of the three portals. */
export const P0 = LV.P0, P1 = LV.P1;
/** Half width of the middle portal. */
export const PM = LV.PM;
export const PORTALS: [number, number][] = [[C - RO, C - RI], [C - PM, C + PM], [C + RI, C + RO]];
export const LEGS: [number, number][] = [[0, C - RO], [C - RI, C - PM], [C + PM, C + RI], [C + RO, LEN]];

export const SW = fr(0, FD, LEN, FD), SE = fr(LEN, FD, LEN, BD), NE = fr(LEN, BD, 0, BD), NW = fr(0, BD, 0, FD);

/** Podium roof. */
export const POD = 13;
/** Front wall of the entrance hall and the drive that crosses beneath its vault. */
export const HALL = 24, DR0 = 5.2, DR1 = 14.2, DRH = 6.2;
/** Axis height and radius of the entrance vault. */
export const VY = 12.4, VR = 7.3;

/** Podium outline behind the tower, clockwise on the map from the west leg. */
export const PODIUM: Vec2[] = [
  [745.6, -868.7], [745.6, -881.2], [715.4, -882.7], [715.3, -875.9], [701.4, -876.1], [700.9, -842.1], [692.8, -842.2], [686.7, -834.7],
  [640.6, -860.7], [621.7, -871.8], [620.5, -877.9], [634.2, -900.3], [648.5, -892.1], [676.5, -899.3], [677, -918.3], [709.3, -917.7],
  [709, -904.6], [717.3, -904.3], [717.2, -900.2], [785.2, -897.7], [797.7, -890.5], [799.5, -893.5], [807.2, -889], [808.8, -891.5],
  [831.1, -878.5], [829.5, -875.8], [837.3, -871.3], [835.6, -868.4], [841.9, -864.7], [840.2, -861.7], [850.8, -855.6],
];
export const COURT: Vec2[] = [[651.2, -879.2], [685, -888], [683.4, -861]];
