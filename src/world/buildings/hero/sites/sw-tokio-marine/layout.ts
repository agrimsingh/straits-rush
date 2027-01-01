// Site grid and planters, free of imports so the planting declaration can read them at runtime.
export type P2 = [number, number];

export const O: P2 = [-535.4, 369.7];
const L0 = Math.hypot(-574.7 - O[0], 346.7 - O[1]);
export const U: P2 = [(-574.7 - O[0]) / L0, (346.7 - O[1]) / L0], V: P2 = [-U[1], U[0]];
export const P = (u: number, v: number): P2 => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v];
export const GY = 4;

/** Planters in the concourse [u0, u1, v0, v1]. */
export const BEDS: [number, number, number, number][] = [
  [12.5, 19.5, -29.6, -27.2], [25, 32, -29.6, -27.2],
  [7.4, 9.8, -25, -18], [7.4, 9.8, -13.5, -6.5],
];
