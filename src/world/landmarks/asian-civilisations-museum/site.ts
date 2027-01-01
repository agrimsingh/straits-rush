// Layout of the grounds, shared by geometry, planting and collision.
import type { Vec2 } from '../_kit/meta';
import { EDGE_L, GARDEN, onEdge, R, STEP_CUT, STEPS, Y, type Rect } from './plan';

const F = Y.terrace;

/** Paved apron around the building, kept inside the quay path and the road. */
export const APRON: Vec2[] = [[-68.5, -39.5], [64, -39.5], [65, -22], [76, -14.5], [80, -7], [80, 1], [74.5, 14], [70.5, 41], [72, 42], [72, 55], [63.5, 57], [45.5, 57.5], [8, 47.6], [-30, 36], [-52, 29.5], [-68.5, 22]];
/** Railed runs of the plaza edge, west to east. */
export const RAILS: [Vec2, Vec2][] = [[onEdge(0), STEP_CUT[0]], [STEP_CUT[3], onEdge(EDGE_L)]];
/** Narrow planting strip outside the rail. */
export const STRIPS: [number, number][] = [[0.4, STEPS.s - STEPS.foot - 0.6], [STEPS.s + STEPS.foot + 0.6, EDGE_L - 0.4]];
export const STRIP_W = 1.1, STRIP_H = 0.3;

/** Raised planters: rect and height. */
export const BEDS: [Rect, number][] = [
  [R(47.5, 50.5, 15, 33), 0.45], [R(49, 60, 14, 16.5), 0.45],
  [R(47, 60, -19.5, -17.5), 0.3], [R(4, 26, -19.5, -18), 0.3],
  [R(-56, -52, 14.5, 17), 0.45],
];
export const POTS: Vec2[] = [[70.5, -12.5], [70.5, 9], [63, 14], [63, -17.5], [-52, 27.5]];
export const LAMPS: Vec2[] = [[75.5, -10], [75.5, 6.5], [-64, 18]];
/** Flagpoles in front of the east entrance. */
export const FLAGS: Vec2[] = [[83, -5.6], [83, 2.1]];
/** "24 Hours in Singapore": stainless spheres on the front lawn, [x, z, radius]. */
export const SPHERES: [number, number, number][] = [[83.4, -26.4, 1.0], [89.4, -17.3, 1.1], [92.6, -23.2, 0.95], [98.3, -20.3, 1.05], [100.6, -29.7, 1.0]];

/**
 * South-east garden after the architect's plan: a landing beside the plaza and a ramp that switches back three times
 * down to the promenade. Bands of stepped planting separate the runs, each crossed by short flights.
 */
const X0 = 48, X1 = 66.5, G0 = 0.05, drop = (F - G0) / 3;
/** Height at the k-th turn of the ramp. */
const turn = (k: number) => F - k * drop;
export const PADS: [Rect, number][] = [[R(GARDEN.x0, X0, 41.5, 44.3), F], [R(X1, GARDEN.x1, 42.5, 48.3), turn(1)], [R(GARDEN.x0, X0, 46.3, 52.3), turn(2)]];
/** Ramp runs: rect, height at x0 and at x1. */
export const RUNS: [Rect, number, number][] = [[R(X0, X1, 42.5, 44.3), F, turn(1)], [R(X0, X1, 46.3, 48.3), turn(2), turn(1)], [R(X0, X1, 50.3, 52.3), turn(2), G0]];
/** One piece of a stepped course between runs. */
export interface Course { r: Rect; h: number; planted: boolean }
export const COURSES: Course[] = [{ r: R(X0, X1, 41.5, 42.5), h: F - 0.1, planted: true }];

/** Four courses falling toward the river. `flights` are [centre at the top, centre at the foot, half width]. */
function band(z0: number, hi: (x: number) => number, lo: (x: number) => number, flights: [number, number, number][]) {
  const cuts = [X0, X0 + (X1 - X0) / 3, X0 + ((X1 - X0) * 2) / 3, X1];
  for (let i = 0; i < 4; i++) {
    const z = z0 + i * 0.5, t = (i + 0.5) / 4, h = (x: number) => hi(x) + ((lo(x) - hi(x)) * (i + 1)) / 5;
    let x = X0;
    const bed = (a: number, c: number) => {
      for (let k = 0; k < 3; k++) {
        const p = Math.max(a, cuts[k]), q = Math.min(c, cuts[k + 1]);
        if (q - p > 0.05) COURSES.push({ r: R(p, q, z, z + 0.5), h: h((p + q) / 2), planted: true });
      }
    };
    for (const [f0, f1, w] of flights) {
      const c = f0 + (f1 - f0) * t;
      bed(x, c - w);
      COURSES.push({ r: R(c - w, c + w, z, z + 0.5), h: h(c), planted: false });
      x = c + w;
    }
    bed(x, X1);
  }
}
const along = (a: number, c: number) => (x: number) => a + ((c - a) * (x - X0)) / (X1 - X0);
band(44.3, along(F, turn(1)), along(turn(2), turn(1)), [[53, 54.5, 1.1], [60, 59, 1]]);
band(48.3, along(turn(2), turn(1)), along(turn(2), G0), [[55, 56.5, 1], [62.5, 61, 1.2]]);
band(52.3, along(turn(2), G0), () => G0, [[52, 53.5, 1.2], [59, 58, 1]]);
// flights off the landings
for (const [x0, x1, z, a, c] of [[GARDEN.x0, X0, 44.3, F, turn(2)], [X1, GARDEN.x1, 48.3, turn(1), G0]]) {
  const n = Math.round((a - c) / 0.14);
  for (let i = 0; i < n; i++) COURSES.push({ r: R(x0, x1, z + (i * 2) / n, z + ((i + 1) * 2) / n), h: a + ((c - a) * (i + 1)) / (n + 1), planted: false });
}
/** Walkable approximation of the stepped bands: rect, from, to and the heights there. */
export const BANDS: [Rect, Vec2, Vec2, number, number][] = [
  [R(X0, X1, 41.5, 42.5), [X0, 42], [X1, 42], F, F - 0.01],
  [R(X0, X1, 44.3, 46.3), [X0, 45], [X1, 45], (F + turn(2)) / 2, turn(1)],
  [R(X0, X1, 48.3, 50.3), [X0, 49], [X1, 49], turn(2), (turn(1) + G0) / 2],
  [R(X0, X1, 52.3, 54.3), [X0, 53], [X1, 53], (turn(2) + G0) / 2, G0],
  [R(GARDEN.x0, X0, 44.3, 46.3), [46, 44.3], [46, 46.3], F, turn(2)],
  [R(X1, GARDEN.x1, 48.3, 50.3), [68, 48.3], [68, 50.3], turn(1), G0],
];
