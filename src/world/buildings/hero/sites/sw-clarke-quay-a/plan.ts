// Plan of Clarke Quay Block A, fitted to the mapped footprints.
import type { Vec2 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame } from '../../api';

const lerp2 = (a: Vec2, b: Vec2, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Storey levels of the three-storey block, in step with Block D across the lane. */
export const F2 = 4.4, F3 = 8.5, EAVE = 12.6, CEIL = 3.9, WALK = 2.3, OVER = 1.1;

// The mapped corners of w172597226. The north end of the west face runs on to meet the 1925 block, as in the photos.
const A1: Vec2 = [-898.1, -733.8], A0: Vec2 = [-903.6, -753.3];
const A2: Vec2 = [-887.9, -724.2], A4: Vec2 = [-881.4, -726.3], A5: Vec2 = [-856.8, -787.8], A6: Vec2 = [-861.9, -790], A7: Vec2 = [-878.1, -782.8], A8: Vec2 = [-887.7, -761.8];
export const MAIN: Vec2[] = [A0, A1, A2, A4, A5, A6, A7, A8];
export const WEST = frameOn(A0, A1), SOUTH = frameOn(A1, A2), END = frameOn(A2, A4), LANE = frameOn(A4, A5);

// w172597225, the 1925 block. Its north end runs on 2.5 m toward the River House.
const B1: Vec2 = [-904, -753.3], B0 = lerp2([-909.1, -770.3], B1, -2.5 / 17.75);
const B3: Vec2 = [-888.8, -763.2], B4: Vec2 = [-886.9, -767.3], B5: Vec2 = [-890.5, -778.6];
export const OLD: Vec2[] = [B0, B1, B3, B4, B5];
export const FRONT = frameOn(B0, B1);

export const on = (f: HeroFrame, s: number, d: number): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
