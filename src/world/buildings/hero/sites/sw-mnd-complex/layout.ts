// Shared dimensions of MND Complex, free of imports so the planting declaration can read them at runtime.
// u runs south-east along Maxwell Road from the north-west corner; v points out to the road. Heights are above GY.
export type UV = [number, number];
export const GY = 6.4;
const O: UV = [-835, 430.9];
const L0 = Math.hypot(-776.2 - O[0], 504.5 - O[1]);
const U: UV = [(-776.2 - O[0]) / L0, (504.5 - O[1]) / L0], V: UV = [-U[1], U[0]];
export const P = (u: number, v: number): UV => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v];

/** Fifteen structural bays. */
export const NB = 15, BAY = 6.28, LEN = NB * BAY, BACK = -22.7;

// Heights
export const FL = 2.6, SOF = 5.7, TOP = 12.1, MID = 8.9, DECK = 11.2;
/** Soffit of the entrance porch. */
export const PORCH = 8.5;

// Depths
/** Foot of the terraces, their top edge, the podium face, the canopy edge, colonnade glazing and lobby glazing. */
export const FOOT = 2.4, EDGE = -2.2, FACE = -2.5, CAN = 3.2, GLZ = -6.0, LOBBY = -7.6;
/** Clear opening of the porch. */
export const E0 = 6 * BAY + 0.3, E1 = 9 * BAY - 0.3;
/** Stair cheeks. */
export const S0 = E0 - 0.2, S1 = E1 + 0.2, STAIR0 = 3.0, STAIR1 = -2.2;

// Tower
export const T0 = 0.5, T1 = LEN - 0.5, TF = -5.3, TB = -22.4;
export const TY = 11.0, TS = 3.3, NT = 18, TTOP = TY + TS * NT;

export interface Bed { u0: number; u1: number; v0: number; v1: number; h: number; kind: 'hedge' | 'flower' }

/** Staggered planter terraces on both wings, laid out after the street photos. */
function terraces(): Bed[] {
  const out: Bed[] = [];
  // [u0, u1, front v, back v, height, kind]
  const add = (u0: number, u1: number, v1: number, v0: number, h: number, k: 'h' | 'f') => out.push({ u0, u1, v0, v1, h, kind: k === 'f' ? 'flower' : 'hedge' });
  const F = FOOT, E = EDGE, b = S0 - 0.7, c = S1 + 0.7, d = LEN - 0.4;
  // North-west wing.
  add(0.4, 8.4, F, 1.2, 0.6, 'h');
  add(8.4, 13.6, F, 1.3, 0.6, 'f');
  add(13.6, 20.5, F, 1.4, 0.55, 'h');
  add(20.5, 27.5, F, 1.0, 1.25, 'f');
  add(27.5, 33.5, F, 1.5, 0.6, 'h');
  add(33.5, b, F, 0.6, 0.75, 'f');
  add(8.4, 14.5, 1.2, -0.4, 1.5, 'f');
  add(14.5, 20.5, 1.4, 0.3, 1.15, 'h');
  add(14.5, 20.5, 0.3, -0.9, 1.75, 'h');
  add(20.5, 27.5, 1.0, -0.6, 1.9, 'f');
  add(27.5, 33.5, 1.5, 0.6, 1.1, 'h');
  add(27.5, b, 0.6, -0.4, 1.6, 'h');
  add(27.5, b, -0.4, -1.3, 2.1, 'h');
  add(8.4, 14.5, -0.4, E, 2.3, 'f');
  add(14.5, 20.5, -0.9, E, 2.4, 'f');
  add(20.5, 27.5, -0.6, E, 2.5, 'f');
  add(27.5, b, -1.3, E, 2.55, 'f');
  // South-east wing.
  add(c, 63.5, F, 1.5, 0.6, 'h');
  add(c, 63.5, 1.5, 0.6, 1.1, 'h');
  add(c, 63.5, 0.6, -0.4, 1.6, 'h');
  add(c, 63.5, -0.4, -1.3, 2.1, 'h');
  add(63.5, 68.5, F, 0.8, 0.85, 'f');
  add(68.5, 74.5, F, 1.2, 1.3, 'h');
  add(74.5, 81, F, 1.5, 0.6, 'h');
  add(81, 86, F, 1.4, 0.65, 'f');
  add(86, d, F, 1.3, 0.7, 'h');
  add(63.5, 68.5, 0.8, -0.8, 1.7, 'f');
  add(68.5, 74.5, 1.2, 0.0, 1.8, 'h');
  add(74.5, 81, 1.5, 0.2, 1.4, 'h');
  add(81, 87, 1.4, -0.6, 1.75, 'f');
  add(87, d, 1.3, -0.6, 2.0, 'h');
  add(68.5, 81, 0.2, -1.2, 2.2, 'h');
  add(c, 63.5, -1.3, E, 2.55, 'f');
  add(63.5, 68.5, -0.8, E, 2.5, 'f');
  add(68.5, 81, -1.2, E, 2.6, 'f');
  add(81, d, -0.6, E, 2.6, 'h');
  return out;
}
export const BEDS = terraces();

/** Palms on the podium roof in front of the tower: [u, v, height]. */
export const PALMS: [number, number, number][] = [
  [2.2, -4.1, 4.2], [6.6, -4.0, 5.2], [8.0, -4.3, 4.0], [13.5, -4.1, 4.6], [20.5, -4.2, 3.8],
  [70.5, -4.1, 4.0], [79.5, -4.2, 4.4], [86.8, -4.0, 5.0], [88.2, -4.3, 3.8], [91.8, -4.1, 4.3],
];
