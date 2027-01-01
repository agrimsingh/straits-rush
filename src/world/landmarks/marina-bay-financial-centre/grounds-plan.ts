// Placement of planters, bollards, signs and lamps around the towers, shared by geometry, planting and lighting.
import type { Vec2 } from '../_kit/meta';
import { F1, F2, F3, FP, rect, type TowerFrame } from './layout';

export interface Run { F: TowerFrame; a: Vec2; b: Vec2 }
const run = (F: TowerFrame, a: Vec2, b: Vec2): Run => ({ F, a, b });

/** Paved aprons beyond the main plaza outline. */
export const APRONS: { F: TowerFrame; ring: Vec2[] }[] = [
  { F: F1, ring: rect(8, -12.5, 52, 0.5) }, { F: F1, ring: [[0.5, 8], [0.5, 52], [-12, 52], [-4, 8]] }, { F: F1, ring: rect(50, -6, 62, 20) },
  { F: F3, ring: [[4, 59.5], [60, 59.5], [60, 72], [16, 72], [4, 66]] }, { F: F2, ring: rect(0, 67, 38, 76) }, { F: F2, ring: rect(-3, -18, 20, -11) },
];

/** Raised planting beds with trees. */
export const BEDS: (Run & { w: number; trees: number })[] = [
  { ...run(F1, [14, -9], [46, -9]), w: 2.4, trees: 4 },
  { ...run(F1, [58, 2], [58, 34]), w: 2.4, trees: 4 },
  { ...run(F1, [-8.8, 41], [-9.6, 50]), w: 1.8, trees: 2 },
  { ...run(F1, [-1, 57], [4, 57]), w: 2, trees: 1 },
  { ...run(F2, [45, -8], [45, -16]), w: 2, trees: 1 },
  { ...run(F2, [4, 72.5], [30, 72.5]), w: 2.2, trees: 3 },
  { ...run(F3, [18, 67.5], [54, 67.5]), w: 2.4, trees: 4 },
  { ...run(F3, [67, 0], [67, 17]), w: 2.4, trees: 3 },
  { ...run(FP, [-8, 19], [22, 19]), w: 2.4, trees: 3 },
  { ...run(FP, [56, -4], [62, -44]), w: 2.6, trees: 4 },
];

/** Beds on the clubhouse roof, in the Tower 2 frame. */
export const ROOF_BEDS: Run[] = [run(F2, [14, 64], [70, 63]), run(F2, [14, 48], [36, 47])];

/** Rows of steel bollards; `pots` alternates them with granite planters. `lines` puts painted lines on that side. */
export const BOLLARDS: (Run & { pots?: boolean; lines?: number })[] = [
  { ...run(F2, [4, -14.5], [14, -14.5]), pots: true, lines: -1 },
  { ...run(F2, [24, -14.5], [38, -14.5]), pots: true, lines: -1 },
  { ...run(F1, [8, 64.5], [32, 64.5]), lines: 1 },
  { ...run(F2, [62.5, -10], [62.5, 3]) },
];

/** Orange wayfinding totems. */
export const TOTEMS: { F: TowerFrame; p: Vec2 }[] = [
  { F: F2, p: [41.5, -13.5] }, { F: F2, p: [2.6, -13.4] }, { F: F1, p: [-4, 40] }, { F: F1, p: [36, 60] },
  { F: F3, p: [71, 17.5] }, { F: F2, p: [35, 74] }, { F: F1, p: [10, -6] },
];

/** Leaning sign fins west of Tower 1. */
export const SIGN_FINS = run(F1, [-4.5, 27], [-5, 36]);

export const LAMPS: { F: TowerFrame; p: Vec2 }[] = [
  ...[12, 30, 50].map((s) => ({ F: F1, p: [s, -11.6] as Vec2 })),
  ...[0, 20, 38].map((t) => ({ F: F1, p: [61, t] as Vec2 })),
  ...[34, 57].map((s) => ({ F: F3, p: [s, 70.8] as Vec2 })),
  { F: F2, p: [49, -19] }, { F: F2, p: [1.5, 75] }, { F: FP, p: [26, 20] }, { F: F1, p: [-10.5, 51] },
];

export const BENCHES: { F: TowerFrame; p: Vec2; rot: number }[] = [
  ...[20, 40].map((s) => ({ F: F1, p: [s, -6.5] as Vec2, rot: 0 })),
  ...[12, 28].map((t) => ({ F: F1, p: [55.5, t] as Vec2, rot: Math.PI / 2 })),
  ...[24, 44].map((s) => ({ F: F3, p: [s, 65] as Vec2, rot: 0 })),
  { F: F2, p: [17, 70.2], rot: 0 }, { F: FP, p: [8, 16.6], rot: 0 },
];
