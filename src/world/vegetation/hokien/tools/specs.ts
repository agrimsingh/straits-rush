// The models of ../models.ts, in the same order.
import type { V3 } from '../../core/build';
import type { Shape } from './grow';

export interface Spec {
  shape: Shape;
  /** Finished height and crown width. */
  H: number; W: number;
  /** Sprays of `hero-b/leaves` for the two near levels, and clusters of `hero-b/far` for each coarser one. */
  near: string[]; far: string[][];
  tufts: number; scale: number; farScale: number; clear: number;
  tris: number[]; wood: number[]; minR: number[];
  tint: V3; bark: V3; sway: number; voxel: number;
  /** Leaf area in square metres, and the share each level keeps. */
  area: number; cover: number[];
  flat: number; flare: number; gain: number[];
  /** `lie`: how far sprays follow the crown's surface. `bent`: share of near sprays that are bent. */
  depth: number; hang: number; lift: number; stray: number; keep: number; spread: number; lie: number; bent: number;
  /** How strongly each bough is shaded on its own, how much tones vary, the upward lean of normals and how much darker the foot of the crown is. */
  lump: number; vary: number; up: number; fall: number;
  vis: [number, number];
}

const FINE = { near: ['t0', 't2', 'y1', 'h2', 't1', 'h4', 'y0', 't0'], far: [['ta0', 'ya0', 'ha0', 'ta1'], ['tb0', 'yb0', 'tb1', 'hb1']] };
const BASE = {
  ...FINE, tufts: 1700, scale: 1.0, farScale: 0.8, clear: 3.2, tris: [12000, 4200, 1300, 380], wood: [1800, 700, 280, 110], minR: [0.018, 0.028, 0.04, 0.06],
  tint: [1.0, 1.1, 1.3] as V3, bark: [0.8, 0.74, 0.7] as V3, sway: 0.14, voxel: 0.3, area: 420, cover: [1, 0.9, 0.8, 0.75], flat: 0.12, flare: 0.5, gain: [1, 1, 1, 1],
  depth: 0.24, hang: 0.12, lift: 0.1, stray: 0.5, keep: 0.8, spread: 1.05, lie: 0.5, bent: 0.5, lump: 0.55, vary: 0.8, up: 0.5, fall: 0.15, vis: [0.45, 0.9] as [number, number],
};
const gutta = (H: number, W: number, o: Partial<Shape> = {}): Shape => {
  const R = W * 0.41;
  return { H, R, back: R * 0.9, along: R * 1.05, base: 3.5, fork: 3.3, tr: 0.14, leaders: 3, waist: 0.42, taper: 2.1, foot: 0.55, n: 28, per: 6, cr: 0.5, span: 1.3, flat: 0.85, rise: 0.9, irreg: 0.16, gap: 0.2, lean: 0.25, lop: 0.05, low: 1, core: 0.7, lobe: 0.8, ...o };
};
const tree = (H: number, W: number, o: Partial<Shape> = {}, s: Partial<Spec> = {}): Spec => {
  const shape = gutta(H, W, o);
  return { ...BASE, H, W, shape, clear: shape.base - 0.4, area: Math.round(BASE.area * (W / 6.8) * ((H - shape.base) / 7.4)), ...s };
};

export const SPECS: Spec[] = [
  // 0-2: the tall oval crowns of the left row.
  tree(11.5, 7, { waist: 0.42, taper: 2.2, lean: 0.4 }),
  tree(11, 6.8, { waist: 0.36, taper: 1.9, leaders: 2, lean: 0.45, lop: 0.1 }),
  tree(12, 7.2, { waist: 0.45, taper: 2.3, base: 3.7, fork: 3.5, tr: 0.15, n: 30 }),
  // 3-5: fuller, rounder crowns of the right row.
  tree(10, 6.8, { waist: 0.4, taper: 2.3, foot: 0.6, base: 3.3, fork: 3.1, tr: 0.13, n: 26 }),
  tree(10.5, 6.4, { waist: 0.45, taper: 2.2, base: 3.4, fork: 3.2, tr: 0.13, leaders: 2 }),
  tree(9.5, 6.6, { waist: 0.38, taper: 2.2, foot: 0.62, base: 3.2, fork: 3.0, tr: 0.12, n: 24, low: 2 }),
  // 6: a looser crown with openings between its leaders.
  tree(11, 7, { gap: 0.35, lobe: 1.1, irreg: 0.19, core: 0.55, base: 3.7, fork: 3.4 }, { keep: 0.75 }),
  // 7: the broad tree before the service apron.
  tree(11.5, 8.4, { waist: 0.42, taper: 2.3, foot: 0.6, tr: 0.17, leaders: 4, n: 34, cr: 0.55, rise: 0.7, base: 3.6, fork: 3.4 }, { tris: [13500, 4800, 1500, 420], wood: [2200, 900, 340, 130] }),
  // 8: a younger, slimmer tree.
  tree(8.5, 5.2, { waist: 0.42, taper: 2.1, base: 3.1, fork: 2.9, tr: 0.1, leaders: 2, n: 20, cr: 0.45, low: 1 }, { tufts: 1000, tris: [8000, 3000, 1000, 320], wood: [1300, 550, 220, 90] }),
];
