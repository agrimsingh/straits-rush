import type { Vec3 } from '../../../core/types';
import type { HeroFrame } from '../../api';
import { F, ring } from './kit';
import type { Kit } from './kit';

export const HALF = (22.794 * Math.PI) / 180, SN = Math.sin(HALF), CS = Math.cos(HALF);
/** Half width of the corner front. */
export const CW = 2.9;
/** Distance from the apex to the corner front, along the axis and along each side. */
export const U0 = (CW / SN) * CS, L0 = CW / SN;
export const MITRE = Math.tan((Math.PI / 2 - HALF) / 2);
export const LEN_N = 34.52, LEN_E = 47.61;
/** Point `l` along a side from the apex and `i` inward from it. side 1 is Neil Road, -1 Tanjong Pagar Road. */
export const side = (sd: 1 | -1, l: number, i = 0): [number, number] => [l * CS + i * SN, sd * (l * SN - i * CS)];
/** Length along a side at which inset `i` meets the axis. */
export const meet = (i: number) => (i * CS) / SN;

export const CORNER: HeroFrame = F(U0, -CW, U0, CW);
export const NORTH: HeroFrame = F(...side(1, L0), ...side(1, LEN_N));
export const EAST: HeroFrame = F(...side(-1, LEN_E), ...side(-1, L0));
/** Mapped footprint behind the two fronts. */
export const P1: [number, number] = [40.19, -7.58], P2: [number, number] = [47.62, -11.64];
export const OUTLINE: [number, number][] = [[U0, -CW], [U0, CW], side(1, LEN_N), P1, P2, side(-1, LEN_E)];
export const outline = () => ring(OUTLINE);

export const sp = (k: Kit, sd: 1 | -1, l: number, i: number, h: number): Vec3 => k.wp(...side(sd, l, i), h);
