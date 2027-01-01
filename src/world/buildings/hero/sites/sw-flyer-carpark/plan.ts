// Plan of the Singapore Flyer car park. u runs north along the east face from the south-east corner, v inward (west).
import type { Vec2 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame } from '../../api';

const O: Vec2 = [1048.6, -748.8], A: Vec2 = [1093.2, -870.3];
export const L = Math.hypot(A[0] - O[0], A[1] - O[1]);
const T: Vec2 = [(A[0] - O[0]) / L, (A[1] - O[1]) / L], N: Vec2 = [T[1], -T[0]];
export const P = (u: number, v: number): Vec2 => [O[0] + T[0] * u + N[0] * v, O[1] + T[1] * u + N[1] * v];
/** Facade frame from (u0, v0) on the left to (u1, v1) on the right, seen from outside. */
export const F = (u0: number, v0: number, u1: number, v1: number): HeroFrame => frameOn(P(u0, v0), P(u1, v1));
export const ring = (pts: [number, number][]): Vec2[] => pts.map(([u, v]) => P(u, v));
export const rectR = (u0: number, v0: number, u1: number, v1: number): Vec2[] => ring([[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
/** Four outward frames of a rectangle: east, north, west, south. */
export const sides = (u0: number, v0: number, u1: number, v1: number): HeroFrame[] => [F(u0, v0, u1, v0), F(u1, v0, u1, v1), F(u1, v1, u0, v1), F(u0, v1, u0, v0)];

/** Working frame: s = u, d = -v. */
export const E = F(0, 0, L, 0);
export const D = 40.8;
export const SW = 5.9; // south end west of the drum

// Levels
export const G0 = 0.12; // lower deck
export const L1 = 3.5; // upper deck
export const C0 = 3.2, C1 = 6.6; // soffits
export const ROOF = 7.15, TOP = 8.05;
export const B0 = 3.08, B1 = 3.93; // mid band
export const R0 = 6.5; // foot of the roof parapet
export const KERB = 0.5;

export const EDGE = 0.6; // deck edge on the east face
export const NEDGE = 2.8; // deck edge north of the tower, behind the escalator

// Stair cores [u0, v0, u1, v1]
export const SE: [number, number, number, number] = [0, 0, 8, 6.5];
export const MIDC: [number, number, number, number] = [57, 0.2, 66, 5.6];
export const NE: [number, number, number, number] = [123.4, 0.4, L, 7];
export const NW: [number, number, number, number] = [122.4, 33.4, L, D];
export const CORE = 11.8;

// Escalator tower
export const TU0 = 70.6, TU1 = 87.6, TTOP = 13.2;

// Services drum
export const DU = -3.4, DV = 23.4, DR = 12.2, DTOP = 9.4;

// Ramp inside the northern half, falling northward
export const RU0 = 90, RU1 = 116, RV0 = 4.2, RV1 = 8.6;

// Vehicle entrances on the west face
export const GATES = [22.3, 110.9];
