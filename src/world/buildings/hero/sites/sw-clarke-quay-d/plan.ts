// Plan and section of Block D in site coordinates (u along the river, v toward the river).
import { dist2, lerp2, run, on, dOf, sOf } from './kit';
import type { P2, Run } from './kit';

export const A: P2 = [0, 0], B: P2 = [35.628, 2.537], C: P2 = [97.748, 0], D: P2 = [67.534, -36.87], E: P2 = [42.876, -39.082];
const along = (a: P2, b: P2, m: number) => lerp2(a, b, m / dist2(a, b));
const frontV = (u: number) => (u < B[0] ? (u / B[0]) * B[1] : B[1] * (1 - (u - B[0]) / (C[0] - B[0])));

// Rounded west corner, tangent to both edges.
const CR = 3.0;
const e1 = run(A, B), e4 = run(A, E);
const half = Math.acos(e1.t[0] * e4.t[0] + e1.t[1] * e4.t[1]) / 2, tan = CR / Math.tan(half);
export const W0 = along(A, E, tan), F0 = along(A, B, tan);
const bis: P2 = [e1.t[0] + e4.t[0], e1.t[1] + e4.t[1]], bl = Math.hypot(bis[0], bis[1]), cd = CR / Math.sin(half);
export const CC: P2 = [(bis[0] / bl) * cd, (bis[1] / bl) * cd];
export function cornerArc(n: number): P2[] {
  const a0 = Math.atan2(W0[1] - CC[1], W0[0] - CC[0]); let a1 = Math.atan2(F0[1] - CC[1], F0[0] - CC[0]);
  while (a1 > a0) a1 -= Math.PI * 2;
  return Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [CC[0] + Math.cos(a) * CR, CC[1] + Math.sin(a) * CR] as P2; });
}

/** The 13-bay row runs straight; it stays within 0.9 m of the mapped kink. */
export const R0: P2 = [25, frontV(25) + 0.3], R1: P2 = [93.6, frontV(93.6) + 0.3];
export const ROW: Run = run(R0, R1);
export const NB = 13, BW = ROW.len / NB;
/** Blunted east corner. */
export const E1 = along(C, D, 6.0);

// Section heights of the row.
export const G1 = 3.9;      // five-foot way ceiling
export const F2 = 4.5;      // second storey
export const F3 = 8.9;      // loggia floor
export const EAVE = 12.7;
export const WALK = 2.4;    // five-foot way depth
export const LOG = 2.6;     // loggia depth

/** Roof profile of the tall block: [depth behind the front, height]. */
export const PROFILE: P2[] = [[-0.8, EAVE - 0.36], [0, EAVE], [8, EAVE + 3.6], [16, EAVE], [27, EAVE + 3.0], [44, EAVE - 1.6]];
export function roofAt(q: number) {
  for (let i = 0; i + 1 < PROFILE.length; i++) {
    const [a, ha] = PROFILE[i], [b, hb] = PROFILE[i + 1];
    if (q <= b) return ha + ((hb - ha) * (q - a)) / (b - a);
  }
  return PROFILE[PROFILE.length - 1][1];
}
export const roofH = (p: P2) => roofAt(-dOf(ROW, p));

/** Where the party wall between the classical block and the row meets the west side. */
export const SPLIT: P2 = (() => { const a = sOf(ROW, A), b = sOf(ROW, E); return lerp2(A, E, -a / (b - a)); })();

/** Convex hull of the tall block. */
export const TALL: P2[] = [R0, R1, E1, D, E, SPLIT];
export const rowPt = (s: number, q: number) => on(ROW, s, -q);
