// Shared site grid and planting beds, free of imports so the planting declaration can read them at runtime.
type V2 = [number, number];

/** Site grid from the hotel's west corner: s runs south-east along Merchant Road, o runs north-east toward it. */
export const A: V2 = [-975.2, -569.5], T: V2 = [0.78104, 0.62448], N: V2 = [0.62448, -0.78104];
export const P = (s: number, o: number): V2 => [A[0] + T[0] * s + N[0] * o, A[1] + T[1] * s + N[1] * o];
export const GY = 4;

/** Ground beds [s0, s1, o0, o1, kind]. */
export const BEDS: [number, number, number, number, 'ti' | 'mix'][] = [
  [79.6, 106.6, 31.4, 33.0, 'ti'],
  [71.3, 73.8, 29.6, 32.6, 'mix'],
  [49.0, 56.6, 31.4, 32.9, 'mix'],
  [15.0, 42.6, 31.4, 33.0, 'ti'],
  [11.4, 13.5, 31.5, 33.0, 'ti'],
];
/** Raised planter in front of the atrium. */
export const PLANTER = { s0: 61.6, s1: 71.4, o0: 30.2, o1: 32.0, h: 0.8 };
/** Pots between the piers of the porte-cochère [s, o]. */
export const POTS: V2[] = [74.5, 76.5, 81.0, 82.4, 86.6, 88.6, 93.2, 95.2, 100.4, 102.6, 104.4].map((s) => [s, s > 83.4 && s < 98.4 ? 30.3 : 28.4]);
/** Living wall on the south-east end of the core. */
export const GREENWALL = { s: 107.0, o0: 15.0, o1: 19.4, h0: 1.1, h1: 6.0 };
