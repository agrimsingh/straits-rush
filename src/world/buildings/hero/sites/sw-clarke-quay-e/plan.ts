// Plan and section of Block E in site coordinates (u east along the quay, v toward the river).
import { on, run } from './kit';
import type { P2 } from './kit';

export const A: P2 = [0, 0], B: P2 = [48.95, 0], C: P2 = [50.64, -7.31], D: P2 = [71.73, -3.12], E: P2 = [77.17, -26.52], G: P2 = [73.25, -30.01], H: P2 = [60.84, -17.09], I: P2 = [-0.18, -16.83];
export const ROW = run(A, B);
export const WING = run(C, D);
export const NB = 9, BW = ROW.len / NB;
export const DEPTH = 16.9;

// Low two-storey bays.
export const G1 = 3.3;     // underside of the front beam
export const F2 = 3.95;     // second storey
export const EAVE = 7.6;
export const WALK = 1.9;    // recess of the shopfront
// Three-storey loggia bays.
export const F3 = 7.95;
export const EAVE3 = 11.1;
export const LOG = 2.4;
export const PITCH = 0.46;

/** Roof height `q` metres behind the front of a gabled range. */
export const gable = (eave: number, ridge: number) => (q: number) => eave + PITCH * (q < ridge ? q : 2 * ridge - q);
export const RIDGE = 8.4;

// Set-back wing, measured along WING.
export const W_Y = 7.0, W_D = 17.6; // end of the yellow bay, end of the deco pair
export const WING_DEPTH = 9.6;
export const wingPt = (s: number, d = 0) => on(WING, s, d);
/** The wing front starts where it meets the end of the row. */
export const WING0 = run(on(WING, -1.75, 0), D);
