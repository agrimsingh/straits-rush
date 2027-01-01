// Plan of 18 Cross. `s` runs east along Cross Street from the joint of the two mapped podium parts, `d` points out to the street.
import type { Vec2 } from '../../../core/types';
import type { HeroFrame } from '../../api';
import { F } from './kit';

const O: Vec2 = [-708.5, -49.6], L = Math.hypot(70.2, 41.3);
export const T: Vec2 = [70.2 / L, 41.3 / L], N: Vec2 = [-T[1], T[0]];
export const P = (s: number, d: number): Vec2 => [O[0] + T[0] * s + N[0] * d, O[1] + T[1] * s + N[1] * d];
export const face = (s0: number, d0: number, s1: number, d1: number): HeroFrame => F(P(s0, d0), P(s1, d1));
export const ring = (pts: [number, number][]): Vec2[] => pts.map(([s, d]) => P(s, d));
export const boxR = (s0: number, d0: number, s1: number, d1: number) => ring([[s0, d1], [s1, d1], [s1, d0], [s0, d0]]);

export const TOP = 23.5, DECK = 22.8;
export const HI: [number, number] = [17.1, 20.2], LO: [number, number] = [7.0, 10.0];
export const SOF = 4.3, SOF_HI = 9.8;

export const W0 = -48.4, W1 = -43.6, E0 = 81.4, E1 = 87.8, BACK = -44.8, CH = 6.4, CHW = 4.8;

/** Cross Street front; frame s equals plan s. */
export const FRONT = face(0, 0, E0, 0);
export const CORNER_E = face(E0, 0, E1, -CH);
export const EAST = face(E1, -CH, E1, BACK);
export const REAR = face(E1, BACK, W0, BACK);
export const WEST = face(W0, BACK, W0, -CHW);
export const CORNER_W = face(W0, -CHW, W1, 0);
export const OUTLINE = ring([[W1, 0], [E0, 0], [E1, -CH], [E1, BACK], [W0, BACK], [W0, -CHW]]);

/** Column grid east of the west tower block: six bays and a half bay, as measured from photos (8.4 m bays in a 53.52 m span). */
export const G0 = 22.6, BAY = (8.4 * (E0 - G0)) / 53.52;
export const gx = (i: number) => G0 + i * BAY;
/** The wide entrance under the west tower block. */
export const GATE: [number, number] = [4.2, G0];

// Tower
export const TW: [number, number] = [4.2, 22.6], TE: [number, number] = [60.6, 74.2];
export const TFRONT = -3.4, TMID = -9.5, TBACK = -29.5, TWBACK = -41;
export const STOREY = 3.9, FLOORS = 13, TTOP = TOP + STOREY * FLOORS;
