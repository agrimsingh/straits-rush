// Plan and levels of Far East Square and The Clan Hotel. `s` runs east along Cross Street from the China Street
// corner, `d` points out toward Cross Street. Heights are metres above ground.
// Levels, slopes, pitches and members on the Cross Street faces come from the joint camera solve in the i1 atlas inputs.
import type { Vec2 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame } from '../../api';

export const F = frameOn([-613.3, 9.6], [-549.6, 45.2]);
export const on = (f: HeroFrame, s: number, d: number): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
export const ring = (s0: number, d0: number, s1: number, d1: number): Vec2[] => [on(F, s0, d1), on(F, s1, d1), on(F, s1, d0), on(F, s0, d0)];
export const poly = (p: [number, number][]): Vec2[] => p.map(([s, d]) => on(F, s, d));
/** Outward frame between two plan points. */
export const fr = (s0: number, d0: number, s1: number, d1: number) => frameOn(on(F, s0, d0), on(F, s1, d1));

export const FL = 0.15;
/** Mezzanine slab edge (solved at 3.78 m), colonnade soffit and top of the teal screen. */
export const MEZ = 3.8, SOF = 7.0, TOP = 23.4;
export const ROWS = 12, ROW = (TOP - SOF) / ROWS;

// The teal block. Its east end leans out over the lane.
export const B0 = 0.2, BD = -0.4, BB = -18.6, E0 = 70.2, E1 = 76.3;
export const east = (h: number) => E0 + ((E1 - E0) * (h - SOF)) / (TOP - SOF);
/** Lattice wing on China Street. */
export const W0 = -3.9, W1 = -3.6, WB = -37.8, WTOP = 20.8;
/** Rear wing. */
export const R1 = 62.4, RTOP = 20.8;
export const REAR: [number, number][] = [[R1, BB], [R1, -28.9], [45.1, -34.6], [30.7, -36.9], [18.1, -37.6], [18.2, -45.6], [1.4, -46], [1.4, WB], [W0, WB]];
/** Glazing line behind the colonnade. */
export const GD = -5.2, GE = 65.8;
/** Four glass bays to each structural bay, the last column under the foot of the slope. */
export const BAY = 2.0, PITCH = 8.0, CR = 0.44;
export const COLS = Array.from({ length: 9 }, (_, i) => 69.3 - (8 - i) * PITCH);

// The Clan Hotel.
export const T0 = 78.6, T1 = 99.8, TD = -2.6, TB = -25.0, LEAN = 84.0;
export const west = (h: number) => (h >= TOP ? T0 : LEAN + ((T0 - LEAN) * (h - SOF)) / (TOP - SOF));
export const FH = (TOP - SOF) / 5, NF = 28, TT = TOP + FH * NF;
/** Copper strip on the east face, in plan depth. */
export const K0 = -17.2, K1 = -10.4;
/** Terrace void on the north face and the crown opening. */
export const V0 = TOP - FH, V1 = TOP + FH, VD = 4.2, VS = 82.4;
export const C0 = TT - 3 * FH, C1 = TT - FH, CS = 91.2;
/** Base of the hotel. */
export const HD = -9.0, HW = 84.4, HE = 95.6;
/** Glass link bridge: underside, head, front and back. */
export const LK0 = 11.8, LK1 = 15.6, LF = -9.7, LB = -16.2;
