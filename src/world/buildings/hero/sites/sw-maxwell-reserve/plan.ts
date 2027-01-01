// Plan and levels of Murray Terrace. `u` runs south from the north-east corner along Cook Street, `v` runs west into the block.
import type { Vec2 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame } from '../../api';

const O: Vec2 = [-937.8, 380], L = Math.hypot(-13.8, 78), T: Vec2 = [-13.8 / L, 78 / L], N: Vec2 = [-T[1], T[0]];
export const W = (u: number, v: number): Vec2 => [O[0] + T[0] * u + N[0] * v, O[1] + T[1] * u + N[1] * v];
export const ring = (...p: [number, number][]): Vec2[] => p.map(([u, v]) => W(u, v));
/** Facade frame from the left end to the right end, seen from outside. */
export const fr = (u0: number, v0: number, u1: number, v1: number): HeroFrame => frameOn(W(u0, v0), W(u1, v1));

export const LEN = 79.2, SOUTH = 82.1, NORTH = -4.7, ANNEX = 15.75, STEP = 76.2;
/** Depth of the main block; the one-storey annex and pool deck lie behind it. */
export const DEEP = 17.5;

/** East face on Cook Street. s = LEN - u. */
export const E = fr(LEN, 0, 0, 0);
export const NE = fr(0, 0, NORTH, 4.9);
export const NF = fr(NORTH, 4.9, NORTH, 28.9);
export const SE = fr(SOUTH, 3.1, LEN, 0);
export const SF = fr(SOUTH, ANNEX, SOUTH, 3.1);
/** East-face frame of the stretch from u0 (north) to u1 (south). */
export const east = (u0: number, u1: number, v = 0) => fr(u1, v, u0, v);
/** West edge of the footprint. */
export const west = (u: number) => (u < 41.6 ? 28.9 + ((28.1 - 28.9) * (u - NORTH)) / (41.6 - NORTH) : 28.1 + ((24.8 - 28.1) * (u - 41.6)) / (STEP - 41.6));

export const FL = 0.1, SOFFIT = 3.95, REC = 2.3;
/** Underside of the arcade beam. */
export const BEAM = SOFFIT - 0.2;
/** Top of the canopy slab around the brick corner. */
export const CAN = 4.6;
export const PARA = 13.0, TOP = 16.4;
/** Levels of the balcony bays. */
export const F1 = 4.4, F2 = 8.3, EAVE = 12.5, RIDGE = 17.6;

export const RET = 3.0, BAY = 5.86;
/** Bay i (0 = no. 4 ... 12 = no. 28). */
export const bayU = (i: number) => RET + i * BAY;
