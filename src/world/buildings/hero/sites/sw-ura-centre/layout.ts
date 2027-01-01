// Plan and levels of the URA Centre. `s` runs southeast along Maxwell Road from the tower's west corner; `d` points out to the road.
// Heights are metres above `G`.
export type XY = [number, number];
export const G = 5;
const O: XY = [-878.5, 344.7], LEN = Math.hypot(54.6, 68.1);
export const T: XY = [54.6 / LEN, 68.1 / LEN], N: XY = [-T[1], T[0]];
export const P = (s: number, d: number): XY => [O[0] + T[0] * s + N[0] * d, O[1] + T[1] * s + N[1] * d];
export const boxR = (s0: number, d0: number, s1: number, d1: number): XY[] => [P(s0, d1), P(s1, d1), P(s1, d0), P(s0, d0)];

/** Terrain above `G`, fitted to the ground under the site. */
export function terrain(s: number, d: number) {
  const k = Math.max(0, s);
  return 0.5 + 0.0195 * k - 0.021 * Math.min(d, 30) * (1 + k / 90);
}

// Tower.
export const TL = 87.3, TD = 24.2, T0 = 5.6, STOREY = 3.7, ROWS = 14, TTOP = T0 + STOREY * ROWS + 1.0, CROWN = TTOP + 2.3;
export const LOUVRED = 17.6;

// Podium front runs from (S0, F0) to (S1, F1).
export const S0 = -1, S1 = 83, F0 = 23.0, F1 = 26.6, BACK = 5.5;
export const frontD = (s: number) => F0 + ((F1 - F0) * (s - S0)) / (S1 - S0);
export const PLEN = Math.hypot(S1 - S0, F1 - F0);
export const BAYS = 7, BAY = 8.6, SPLIT = BAYS * BAY, DRIVE0 = SPLIT + 3.6, DRIVE1 = DRIVE0 + 16;
export const DEPTH = 4.2, PIERW = 1.7, CORNER = 2.2, NWD = 4.0;
/** Depth of the granite piers; white return cheeks carry on behind them to the back wall. */
export const PIERD = 1.2;
export const SOF = 4.9, TIER0 = 7.2;
/** [bottom, top, blades] of each louvred tier. */
export const TIERS: [number, number, number][] = [[7.2, 10.3, 6], [10.7, 14.4, 7], [14.8, 17.1, 5]];
export const TIER1 = 17.1, TOP = 19.3, CANOPY = 22.3;
/** Colonnade floor along the front, `u` metres from its northwest corner. */
export const floorAt = (u: number) => 0.45 + 0.012 * Math.max(0, u);
/** Plan point at `u` along the front and `v` outward from it. */
export function frontP(u: number, v: number): XY {
  const c = (S1 - S0) / PLEN, n = (F1 - F0) / PLEN;
  return [S0 + c * u - n * v, F0 + n * u + c * v];
}
/** Ground height at `u` along the front and `v` outward. */
export const groundAt = (u: number, v: number) => { const [s, d] = frontP(u, v); return terrain(s, d); };
/** Planting beds before the colonnade: [u0, u1, kind]. */
export const BEDS: [number, number, 'red' | 'green' | 'bloom'][] = [[19.5, 29, 'red'], [29.8, 39.5, 'bloom'], [40.3, 50, 'red'], [50.8, 57.5, 'green']];
export const BED_IN = 1.6, BED_OUT = 4.0;
export const bedAt = (u: number) => floorAt(u) - 0.05;
/** Low plinth carrying the name letters before the drive-through. */
export const SIGN = { u0: SPLIT - 1.0, u1: SPLIT + 6.2, v: 2.4, h: 1.1 };
