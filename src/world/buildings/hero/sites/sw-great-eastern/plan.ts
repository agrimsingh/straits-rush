// Plan of Great Eastern Centre. u runs along Pickering Street from South Bridge Road toward China Street, v inward to Hokien Street.
import type { Vec2 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame } from '../../api';

const O: Vec2 = [-642.8, -253.3], A: Vec2 = [-521.4, -182.8];
const L = Math.hypot(A[0] - O[0], A[1] - O[1]), T: Vec2 = [(A[0] - O[0]) / L, (A[1] - O[1]) / L], N: Vec2 = [-T[1], T[0]];
export const P = (u: number, v: number): Vec2 => [O[0] + T[0] * u + N[0] * v, O[1] + T[1] * u + N[1] * v];
/** Facade frame from (u0, v0) on the left to (u1, v1) on the right, seen from outside. */
export const F = (u0: number, v0: number, u1: number, v1: number): HeroFrame => frameOn(P(u0, v0), P(u1, v1));
export const ring = (pts: [number, number][]): Vec2[] => pts.map(([u, v]) => P(u, v));

// Podium
export const U0 = 1, U1 = 139, V0 = 0.5, V1 = 36.5, CH = 9;
export const MID = 70, NOTCH = 20; // half width of the portico recess
export const BACKV = 12.5; // back wall of the portico

export const OPEN = 4.1; // head of the ground-floor openings
export const S0 = 6.0, S1 = 15.0; // window slots
export const COURSE = 15.6; // string course over the slots
export const A0 = 17.6; // top of the upper course
export const TOP = 20.6;
export const DECK = 17.6; // podium roof

export const PODIUM: [number, number][] = [[U1 - CH, V0], [MID + NOTCH, V0], [MID + NOTCH, BACKV], [MID - NOTCH, BACKV], [MID - NOTCH, V0], [U0 + CH, V0], [U0, V0 + CH], [U0, V1], [U1, V1], [U1, V0 + CH]];
export const OUTLINE: [number, number][] = [[U1 - CH, V0], [U0 + CH, V0], [U0, V0 + CH], [U0, V1], [U1, V1], [U1, V0 + CH]];

export const EASTWING = F(U1 - CH, V0, MID + NOTCH, V0);
export const WESTWING = F(MID - NOTCH, V0, U0 + CH, V0);
export const CHAMFER = F(U0 + CH, V0, U0, V0 + CH);
export const WEST = F(U0, V0 + CH, U0, V1);
export const REAR = F(U0, V1, U1, V1);
export const EAST = F(U1, V1, U1, V0 + CH);
export const CHAMFER2 = F(U1, V0 + CH, U1 - CH, V0);
export const FRONT = F(MID + NOTCH, V0, MID - NOTCH, V0);

// Tower
export const TU0 = 27, TU1 = 113, TV0 = 3, TV1 = 27.5, TW = 22, TN = 13;
export const FL = 4.2, FLOORS = 11;
export const C0 = 63; // lower crown cornice
export const F0 = C0 - 0.8 - FL * FLOORS;
export const C1 = 68.4; // upper crown cornice
export const ROOF = 73.6;
export const TOWER: [number, number][] = [[TU1, TV0], [TU1 - TW, TV0], [TU1 - TW, TN], [TU0 + TW, TN], [TU0 + TW, TV0], [TU0, TV0], [TU0, TV1], [TU1, TV1]];
