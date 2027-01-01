// Plan of TMW Maxwell. The origin is the north-east corner of the site; u runs west along the north end
// (left to right seen from Maxwell Road) and v runs south.
import type { Vec2 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame } from '../../api';

const O: Vec2 = [-905.7, 406.5], A: Vec2 = [-921.4, 496.1];
export const LEN = Math.hypot(A[0] - O[0], A[1] - O[1]);
const V: Vec2 = [(A[0] - O[0]) / LEN, (A[1] - O[1]) / LEN], U: Vec2 = [-V[1], V[0]];
export const P = (u: number, v: number): Vec2 => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v];
/** Facade frame from (u0, v0) on the left to (u1, v1) on the right, seen from outside. */
export const F = (u0: number, v0: number, u1: number, v1: number): HeroFrame => frameOn(P(u0, v0), P(u1, v1));
export const ring = (pts: [number, number][]): Vec2[] => pts.map(([u, v]) => P(u, v));
export const rectR = (u0: number, v0: number, u1: number, v1: number): Vec2[] => ring([[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
/** Outward frames of a rectangle: north, west, south, east. */
export const sides = (u0: number, v0: number, u1: number, v1: number): HeroFrame[] => [F(u0, v0, u1, v0), F(u1, v0, u1, v1), F(u1, v1, u0, v1), F(u0, v1, u0, v0)];

/** Working frame: s = u, d = -v. */
export const N = F(0, 0, 28, 0);

export const OUTLINE: [number, number][] = [[0, 0], [28.4, 0.2], [28.4, 32], [27.6, 37.5], [27.6, 65.5], [23.7, 69.5], [23.6, 91], [0, 91]];

// Levels. Published floor-to-floor height is 3.15 m and the overall height about 73 m.
export const FH = 3.15;
export const LV = (n: number) => (n >= 4 ? 14.5 + (n - 4) * FH : [0, 0, 5, 9.8][n]);
export const L2 = 5, L3 = 9.8, L4 = 14.5;
/** Roof over the eastern half (level 20) and over the north-western stacks (level 19). */
export const ROOF = LV(21), DECK = LV(20);
export const CROWN = LV(20) + 8.4;
/** Raised deck with young trees beside the sky lounge. */
export const TREEDECK = DECK + 2.0;

// Tower
export const UE = 0.8, UW = 23.4, UM = 13.5;
export const VE = 23.3, VW = 28; // north walls of the two halves
export const SE = 85.9, SW = 87.7; // south walls
export const PU = 20.2, PV = 22.6; // plain pier at the north-west corner
export const CU = 11.4, CV0 = 46.4, CV1 = 52.2; // courtyard notch on the east side
export const SPLIT = 57; // where the western half rises from level 19 to level 20

export const TOWER: [number, number][] = [[UE, VE], [UM, VE], [UM, VW], [PU, VW], [PU, PV], [UW, PV], [UW, SW], [UM, SW], [UM, SE], [UE, SE], [UE, CV1], [CU, CV1], [CU, CV0], [UE, CV0]];

// Podium
export const POD_E = 0.4, POD_W = 27.4, POD_S = 90.4;
