// What the photographic streetscape of Bayfront Avenue leaves out: the stretch beside the raised deck
// from s 2600 and gaps in the avenue's rows of trees. Lines are world [x, z] in the direction of travel.
// `side` 1 is left of travel, -1 right.
import type { RoofLook } from './roofs';

export const S0 = 2600, S1 = 3182;
export type XZ = [number, number];

export const VARIANTS = ['full', 'calm'] as const;
export type Variant = (typeof VARIANTS)[number];

/** [species, variant, crown width over height] of the broad oval crowns that stand in for the avenue's trees. */
export type Crown = [string, number, number];
export interface Tune { roof: RoofLook; crowns: Crown[]; tree: number; extra: boolean }

export const TUNES: Record<Variant, Tune> = {
  calm: {
    roof: { base: 0.5, peak: 2.3, reach: 1.05, spread: 1.4, rim: 0.85, arm: 0.35, col: 1.15, pave: 1.1 },
    crowns: [['hero-street-tree', 0, 0.75], ['angsana', 0, 0.72], ['hero-street-tree', 2, 0.75], ['hero-street-tree', 1, 0.75]], tree: 0.2, extra: false,
  },
  full: {
    roof: { base: 0.36, peak: 2.5, reach: 0.95, spread: 1.2, rim: 0.75, arm: 0.25, col: 1.1, pave: 1.05 },
    crowns: [['angsana', 0, 0.78], ['hero-street-tree', 0, 0.8], ['hero-street-tree', 1, 0.8]], tree: 0.22, extra: true,
  },
};

/** [length, depth] of each model in metres. */
export const SIZE: Record<string, [number, number]> = { shelter: [5, 3.2], hoard: [6, 0.4], bed: [6, 2.6], bed6: [6, 1.4] };
export const sizeOf = (m: string): [number, number] => SIZE[m] ?? SIZE[m.replace(/[0-9a-e]$/, '')] ?? [0, 0];

export interface Run {
  /** Models cycled along the line. */
  models: string[];
  line: XZ[];
  side: 1 | -1;
  /** Shift of the front edge away from the road. */
  back?: number;
  /** End pieces at the start and the end. */
  caps?: [string, string];
  /** Roofed: clears trees and gets people beneath. */
  roof?: boolean;
  /** Metres kept clear of the route edge. */
  gap?: number;
}

const SITE: XZ[] = [[666.4, 166.6], [691.12, 126.75], [712.31, 92.84]];

export const RUNS: Run[] = [
  // Long grey shelter in front of station exit A.
  { models: ['shelterc', 'shelter', 'shelterb', 'shelter', 'shelter'], line: [[642.96, 200.67], [656.71, 179.79]], side: -1, caps: ['shelter0', 'shelter1'], roof: true, gap: 1.5 },
  // Verges beside the raised deck and the site hoarding behind the right one.
  { models: ['bed2', 'bed0', 'bed1', 'bed3'], line: [[613.7, 196.7], [636.9, 159.3]], side: 1, back: 0.4 },
  { models: ['bed6'], line: SITE, side: -1, back: 0.3, gap: 3 },
  { models: ['hoard', 'hoardb', 'hoard', 'hoardc'], line: SITE, side: -1, back: 4.4, gap: 5 },
];

export interface Item {
  model: string;
  at: XZ;
  /** Direction the model's +x points. Signs face -x, cabinets face -z. */
  dir: XZ;
}

const NE: XZ = [0.52, -0.854], SW: XZ = [-0.52, 0.854];

export const ITEMS: Item[] = [
  { model: 'stop0', at: [655.6, 180.6], dir: NE },
  { model: 'stop1', at: [663.34, 114.5], dir: NE },
  { model: 'dir0', at: [623.0, 176.4], dir: NE },
  { model: 'dir1', at: [703.6, 109.6], dir: SW },
  { model: 'cabinet', at: [727.75, 89.84], dir: [0.85, 0.52] },
  { model: 'bin', at: [664.2, 113.2], dir: NE },
];

/** Rows of chevron bollards. */
export const BOLLARDS: { a: XZ; b: XZ; step: number }[] = [{ a: [642.6, 200.4], b: [656.3, 179.6], step: 2.4 }];

/** Street trees where the recorded rows have gaps. `extra` rows come only with the fuller look; `upright` rows skip drooping crowns. */
export const TREES: { at: XZ[]; height: number; extra?: boolean; upright?: boolean }[] = [
  // Either side of the raised deck, s 2605–2775.
  { at: [[641.9, 206.9], [663.5, 173.1], [677.0, 152.1], [690.6, 131.1], [707.7, 104.1]], height: 13 },
  { at: [[621.8, 178.2], [635.3, 157.1]], height: 13 },
  { at: [[673.0, 96.9], [679.0, 86.6], [684.8, 77.2], [691.2, 65.9], [698.2, 56.1], [704.1, 46.9]], height: 14, upright: true },
  // The median where the route leaves the avenue, and the verge before the theatre stop.
  { at: [[819.0, -106.7], [824.9, -117.1]], height: 12 },
  { at: [[833.0, -182.1], [836.7, -193.6]], height: 12, upright: true },
  // Behind the bed outside the chicane.
  { at: [[806.5, -40.5], [815.5, -44.5]], height: 12 },
  { at: [[730.3, -0.7], [811.2, -94.5], [863.9, -148.0], [670.7, 162.3], [683.4, 142.0]], height: 12, extra: true },
];

/** Beds carried on in the streetscape's own style: [x, z, width] triples. */
export const BEDS: { style: string; pts: number[] }[] = [
  { style: 'mix', pts: [699.1, 54.3, 3.0, 701.5, 51.1, 3.0, 703.8, 47.9, 3.0, 706.0, 44.7, 3.0, 708.1, 41.5, 3.0, 710.1, 38.2, 3.0, 712.1, 34.9, 3.0, 714.4, 31.0, 3.0] },
  { style: 'mix', pts: [797.0, -37.2, 3.0, 798.0, -40.6, 3.0, 799.2, -43.4, 3.0] },
  { style: 'loose', pts: [850.0, -263.5, 2.2, 850.5, -267.5, 2.2, 851.0, -271.5, 2.2, 851.6, -275.0, 2.2] },
];

/** Splits a polyline into equal bays close to `len`. */
export function bays(line: readonly XZ[], len: number): { a: XZ; b: XZ; len: number }[] {
  const acc = [0];
  for (let i = 1; i < line.length; i++) acc.push(acc[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]));
  const total = acc[acc.length - 1]!, n = Math.max(1, Math.round(total / len));
  const at = (d: number): XZ => {
    let i = 1; while (i < line.length - 1 && acc[i]! < d) i++;
    const t = Math.min(1, Math.max(0, (d - acc[i - 1]!) / (acc[i]! - acc[i - 1]! || 1))), p = line[i - 1]!, q = line[i]!;
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  };
  return Array.from({ length: n }, (_, i) => {
    const a = at((total * i) / n), b = at((total * (i + 1)) / n);
    return { a, b, len: Math.hypot(b[0] - a[0], b[1] - a[1]) };
  });
}
