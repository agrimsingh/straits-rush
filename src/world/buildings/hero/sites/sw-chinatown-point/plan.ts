// Plan of Chinatown Point. `s` runs northeast along the service lane toward Upper Hokien Street, `d` points out to that lane.
// New Bridge Road lies at negative d. The rounded end is drawn about 2.5 m inside the mapped nose to clear the race corridor,
// and the fanned entrance stands at the west corner, where the photographs put it.
import type { Vec2 } from '../../../core/types';
import type { HeroFrame } from '../../api';
import { F } from './kit';

const O: Vec2 = [-883, -210], L = Math.hypot(23.7, 38.3);
export const T: Vec2 = [23.7 / L, -38.3 / L], N: Vec2 = [-T[1], T[0]];
export const P = (s: number, d: number): Vec2 => [O[0] + T[0] * s + N[0] * d, O[1] + T[1] * s + N[1] * d];
export const face = (s0: number, d0: number, s1: number, d1: number): HeroFrame => F(P(s0, d0), P(s1, d1));
export const ring = (pts: [number, number][]): Vec2[] => pts.map(([s, d]) => P(s, d));
export const boxR = (s0: number, d0: number, s1: number, d1: number) => ring([[s0, d1], [s1, d1], [s1, d0], [s0, d0]]);
export const between = (a: [number, number], b: [number, number]) => face(a[0], a[1], b[0], b[1]);

/** Frame centred on a corner, facing along the bisector of the two faces that meet there. */
export function corner(a: HeroFrame, b: HeroFrame): HeroFrame {
  const x = a.n[0] + b.n[0], z = a.n[1] + b.n[1], l = Math.hypot(x, z) || 1;
  return { o: b.o, t: [z / l, -x / l], n: [x / l, z / l], len: 1 };
}

// Levels of the tall podium.
export const SOF = 4.4, FASCIA = 6.0, SILL = 6.8, HEAD = 10.4, CLAD = 11.8, BEAM = 26.0, TOP = 28.4, FIN = 31.6, DECK = 27.6;
// Levels of the lower glazed wing.
export const LOW = 21.5, LOWFIN = 24.5;

/** Piers around the rounded end, from the service lane to New Bridge Road. */
export const ARC: [number, number][] = [[80.5, -3.4], [85.5, -5.2], [94.0, -12.0], [97.3, -20.5], [98.2, -30.0], [97.6, -39.5], [94.0, -47.0], [87.8, -52.6], [80.0, -55.0]];

export const FRONT_END = 24, FRONT_D = -55, WING_D = -61, WING_END = -22, WEST = -47, WEST_D = -36;
export const FRONT = face(80, FRONT_D, FRONT_END, FRONT_D);
export const WING = face(FRONT_END, WING_D, WING_END, WING_D);
export const GATE = face(WING_END, WING_D, WEST, WEST_D);
export const SIDE = face(WEST, WEST_D, WEST, -2.5);

export const REAR: [number, number][] = [[WEST, -2.5], [0, -2.5], [0, 0], [45, 0], [45, -3], [80.5, -3.4]];

/** Outline of the tall block and of the lower wing. */
export const TALL: [number, number][] = [[0, -2.5], [0, 0], [45, 0], [45, -3], ...ARC, [FRONT_END, FRONT_D], [FRONT_END, -50], [0, -50]];
export const LOWER: [number, number][] = [[WEST, -2.5], [0, -2.5], [0, -50], [FRONT_END, -50], [FRONT_END, WING_D], [WING_END, WING_D], [WEST, WEST_D]];
export const OUTLINE: [number, number][] = [...REAR.slice(0, -1), ...ARC, [FRONT_END, FRONT_D], [FRONT_END, WING_D], [WING_END, WING_D], [WEST, WEST_D]];

// Tower, simplified from the mapped part. The glazed northeast face is turned further toward New Bridge Road, as photographed.
export const STOREY = 4.0, TBASE = 36, TFLOORS = 19, TTOP = TBASE + STOREY * TFLOORS + 6;
export const TA: [number, number] = [24.7, -47.4], TB: [number, number] = [-2, -20.6], TC: [number, number] = [-2, -3.4], TD: [number, number] = [16, -3.4];
export const TE: [number, number] = [25.3, -12.7], TK: [number, number] = [34.5, -18.5], TI: [number, number] = [43, -39];
