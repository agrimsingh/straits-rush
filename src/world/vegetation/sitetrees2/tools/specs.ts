// The twelve models of ../models.ts, in the same order.
import type { V3 } from '../../core/build';
import type { Shape } from './grow';

export interface Spec {
  shape: Shape;
  /** Finished height and crown width. */
  H: number; W: number;
  /** Sprays of `hero-b/leaves` for the two near levels, and clusters of `hero-b/far` for each coarser one. */
  near: string[]; far: string[][];
  tufts: number; bare: number; scale: number; farScale?: number; clear: number;
  tris: number[]; wood: number[]; minR: number[];
  tint: V3; bark: V3; sway: number; voxel: number;
  /** Leaf area in square metres, and the share each level keeps. */
  area: number; cover: number[];
  flat: number; flare: number; gain: number[];
  depth?: number; hang?: number; lift?: number; stray?: number; keep?: number; spread?: number; twigs?: boolean;
  /** Shade as a column around the trunk. */
  column?: boolean;
  /** How strongly each clump is shaded on its own, how much their tones vary, and the upward lean of normals. */
  lump?: number; vary?: number; up?: number;
  vis?: [number, number];
}

const BASE = { bare: -0.6, scale: 1.0, minR: [0.012, 0.022, 0.032, 0.05], bark: [1.25, 1.22, 1.2] as V3, sway: 0.15, voxel: 0.3, cover: [1, 0.9, 0.8, 0.8], flat: 0.15, flare: 0.8, gain: [1, 1.0, 1.05, 1.0], depth: 0.22, hang: 0.1 };
const FINE = { near: ['k2', 'k0', 'k4', 't0', 't2', 'k3'], far: [['ka0', 'ka1', 'ta1', 'ka2'], ['ka1', 'kb2', 'tb1']] };
const MIX = { near: ['t0', 'k2', 't2', 'h0', 'h3'], far: [['ta0', 'ha0', 'ka0'], ['ta1', 'hb1', 'ka1']] };
const MID = { near: ['h0', 'h2', 'h3', 'h4', 't0'], far: [['ha0', 'hb0', 'hb1'], ['hb0', 'hd1', 'hb1']] };

const spire = (H: number, W: number, o: Partial<Shape>): Shape => ({ form: 'spire', H, R: W * 0.34, base: 2.5, fork: 2.3, tr: 0.13, cr: 0.5, step: 0.22, attractors: 1800, lean: [0.1, 0.05], waist: 0.25, taper: 2.0, n: 19, per: 6, irreg: 0.12, gap: 0.05, flat: 0.72, rise: 0.1, core: 0.75, ...o });
const OLD = { ...BASE, ...FINE, column: true, tufts: 1600, scale: 1.25, farScale: 0.8, clear: 2.4, area: 600, tris: [12000, 4200, 1500, 420], wood: [2200, 900, 300, 120], minR: [0.016, 0.028, 0.045, 0.07], lump: 0.35, vary: 0.6, up: 0.4, vis: [0.36, 0.74] as [number, number], depth: 0.2, hang: 0.15, stray: 0.6 };
const SPIRE = { ...BASE, ...FINE, column: true, tufts: 1100, scale: 1.15, farScale: 0.7, clear: 2.2, area: 320, tris: [9000, 3200, 1100, 360], wood: [1400, 600, 240, 100], lump: 0.7, vary: 0.9, up: 0.5, vis: [0.38, 0.95] as [number, number], depth: 0.25, stray: 0.5 };
const GUM = { ...BASE, ...MIX, tufts: 700, scale: 1.1, farScale: 0.7, clear: 2.4, area: 150, spread: 1.0, tris: [7000, 2600, 900, 320], wood: [2400, 1000, 350, 120], minR: [0.01, 0.016, 0.026, 0.045], flat: 0.3, bark: [1.45, 1.1, 0.92] as V3, lump: 0.8, depth: 0.25, stray: 0.6, keep: 0.9 };
const UMB = { ...BASE, ...MIX, tufts: 900, scale: 1.1, farScale: 0.8, clear: 4.8, area: 180, spread: 0.95, vary: 0.7, tris: [8000, 3000, 1000, 360], wood: [2600, 1100, 400, 140], minR: [0.01, 0.016, 0.026, 0.045], flat: 0.4, hang: 0.05, lump: 0.8, up: 0.6, depth: 0.22, stray: 0.5, keep: 0.9 };
const BROAD = { ...BASE, ...MID, tufts: 1300, scale: 1.25, farScale: 1.0, clear: 3.6, area: 380, tris: [12000, 4200, 1500, 420], wood: [3600, 1300, 500, 180], minR: [0.016, 0.028, 0.04, 0.06], voxel: 0.38, flare: 1.1, bare: -0.3, lump: 0.8, vis: [0.36, 0.92] as [number, number], twigs: true };

const gum = (H: number, W: number, o: Partial<Shape>): Shape => ({ form: 'gum', H, R: W * 0.42, base: 2.6, fork: 2.1, tr: 0.1, cr: 0.55, step: 0.2, attractors: 1200, lean: [0.25, 0.1], waist: 0.35, taper: 1.8, n: 22, per: 2, irreg: 0.16, gap: 0.1, flat: 0.7, rise: 0.5, ...o });
const umb = (H: number, W: number, o: Partial<Shape>): Shape => ({ form: 'umbrella', H, R: W * 0.46, base: 5.9, fork: 4.5, tr: 0.11, cr: 0.55, step: 0.22, attractors: 1400, lean: [0.3, 0.1], waist: 0.3, taper: 1.5, n: 4, per: 9, irreg: 0.2, gap: 0.12, flat: 0.55, rise: 0.5, core: 1, ...o });
const broad = (H: number, W: number, o: Partial<Shape>): Shape => ({ form: 'broad', H, R: W * 0.42, base: 3.8, fork: 3.2, tr: 0.22, cr: 0.85, step: 0.28, attractors: 2000, lean: [0.2, 0.1], waist: 0.45, taper: 1.5, n: 16, per: 4, irreg: 0.15, gap: 0, flat: 0.85, rise: 1, ...o });

export const SPECS: Spec[] = [
  { ...OLD, H: 17, W: 4.2, tint: [0.68, 0.8, 0.8], shape: spire(17, 4.2, { base: 2.7, fork: 2.5, tr: 0.22, cr: 0.6, step: 0.25, attractors: 3000, waist: 0.2, taper: 2.8, n: 34, irreg: 0.13, gap: 0.08, open: 0.6, rise: 0.0, flat: 0.75, core: 0.8 }) },
  { ...OLD, H: 15, W: 3.9, area: 510, clear: 2.3, tint: [0.72, 0.84, 0.82], shape: spire(15, 3.9, { base: 2.6, fork: 2.4, tr: 0.2, cr: 0.58, step: 0.25, attractors: 2600, waist: 0.25, taper: 2.5, R: 1.2, n: 30, irreg: 0.12, gap: 0.07, open: 0.7, rise: 0.05, flat: 0.75, core: 0.8, lean: [0.15, -0.05] }) },
  { ...SPIRE, H: 11, W: 3.6, tint: [1.04, 1.16, 1.08], shape: spire(11, 3.6, { base: 2.4 }) },
  { ...SPIRE, H: 9.5, W: 3.3, area: 250, clear: 2.1, tint: [1.12, 1.22, 1.08], shape: spire(9.5, 3.3, { base: 2.3, fork: 2.1, n: 17, waist: 0.28, taper: 1.8, irreg: 0.13, gap: 0.06, lean: [0.15, -0.05] }) },
  { ...SPIRE, ...MIX, H: 6.5, W: 2.7, tufts: 300, scale: 0.9, farScale: 0.5, clear: 1.9, area: 52, tris: [4000, 1600, 600, 240], wood: [1800, 800, 300, 100], minR: [0.006, 0.01, 0.018, 0.03], voxel: 0.25, flat: 0.45, hang: 0.05, stray: 0.7, keep: 0.95, vis: [0.45, 1.0], tint: [1.25, 1.28, 1.08],
    shape: spire(6.5, 2.7, { R: 1.0, base: 2.1, fork: 1.9, tr: 0.07, cr: 0.32, step: 0.16, attractors: 800, waist: 0.3, taper: 1.6, n: 10, per: 5, irreg: 0.18, gap: 0.15, flat: 0.5, rise: 0.1, core: 0 }) },
  { ...GUM, H: 8.2, W: 4.8, tint: [1.42, 1.45, 1.05], shape: gum(8.2, 4.8, {}) },
  { ...GUM, H: 7.2, W: 4.2, area: 118, clear: 2.2, tint: [1.36, 1.42, 1.05], shape: gum(7.2, 4.2, { base: 2.4, fork: 2.0, cr: 0.5, n: 20, lean: [0.2, -0.15] }) },
  { ...UMB, H: 8.6, W: 7.4, area: 210, flat: 0.75, lump: 0.5, tint: [1.12, 1.24, 1.1], shape: umb(8.6, 7.4, { base: 6.6, fork: 4.8, cr: 0.65, n: 5, per: 9, flat: 0.35, irreg: 0.22, gap: 0.12, lop: 0.2 }) },
  { ...UMB, H: 7.8, W: 6.6, area: 170, clear: 4.2, flat: 0.75, lump: 0.55, tint: [1.16, 1.28, 1.1], shape: umb(7.8, 6.6, { base: 5.9, fork: 4.2, cr: 0.6, n: 8, per: 5, layers: 2, flat: 0.38, rise: 0.5, irreg: 0.25, gap: 0.1, lop: 0.28, lean: [0.35, -0.1] }) },
  { ...BROAD, H: 13.5, W: 6.8, tint: [0.92, 1.04, 1.04], shape: broad(13.5, 6.8, {}) },
  { ...BROAD, H: 12, W: 6.0, area: 310, clear: 3.4, tint: [0.98, 1.08, 1.06], shape: broad(12, 6.0, { base: 3.6, fork: 3.0, tr: 0.2, cr: 0.8, n: 14 }) },
  // A narrower umbrella tree in three loose layers.
  { ...UMB, H: 8.2, W: 5.6, area: 160, clear: 3.8, flat: 0.7, lump: 0.6, tint: [1.22, 1.32, 1.1], shape: umb(8.2, 5.6, { base: 5.2, fork: 3.8, tr: 0.1, cr: 0.58, n: 10, per: 4, layers: 3, flat: 0.42, rise: 0.6, irreg: 0.22, gap: 0.05, lop: 0.18, lean: [0.2, 0.15] }) },
];
