import type { BudgetTier } from '../../perf/budgets';
import type { LodName } from '../shared/format';

export interface TierPlan {
  /** Levels loaded, richest first. */
  lods: LodName[];
  /** Outer distance and figure cap per entry of `lods`. */
  dist: number[]; max: number[];
  /** Share of the crowd's triangle allowance, and extra triangles on richer tiers. */
  share: number; extra: number;
  /** Whether figures the crowd renderer put at its third level may be taken. */
  reach: boolean;
  chars: number; size: number; surf: number; layers: number; verts: number; rich: boolean; aniso: number;
}

export const TIERS: Record<BudgetTier, TierPlan> = {
  low: { lods: ['mid'], dist: [10], max: [8], share: 0.4, extra: 0, reach: false, chars: 4, size: 512, surf: 256, layers: 4, verts: 20000, rich: false, aniso: 2 },
  medium: { lods: ['near', 'mid'], dist: [6, 14], max: [3, 8], share: 0.35, extra: 0, reach: false, chars: 8, size: 512, surf: 512, layers: 5, verts: 90000, rich: false, aniso: 4 },
  high: { lods: ['hero', 'near', 'mid'], dist: [3.5, 11, 24], max: [1, 7, 20], share: 0.6, extra: 40000, reach: false, chars: 12, size: 1024, surf: 512, layers: 8, verts: 200000, rich: true, aniso: 8 },
  ultra: { lods: ['hero', 'near', 'mid'], dist: [5, 15, 34], max: [2, 10, 30], share: 0.65, extra: 120000, reach: true, chars: 16, size: 1024, surf: 1024, layers: 12, verts: 320000, rich: true, aniso: 8 },
  cinematic: { lods: ['hero', 'near', 'mid', 'far'], dist: [8, 22, 48, 70], max: [4, 16, 48, 60], share: 0.7, extra: 300000, reach: true, chars: 24, size: 2048, surf: 1024, layers: 8, verts: 600000, rich: true, aniso: 16 },
};

/** Fixed pools for streamed sets. `scale` (per level) and `shared` are texture footprints as a fraction of `size`. */
export interface StreamPlan { size: number; surf: number; layers: number; verts: number; scale: number[]; shared: number }
export const STREAM: Record<BudgetTier, StreamPlan> = {
  low: { size: 512, surf: 256, layers: 3, verts: 24000, scale: [0.5], shared: 1 },
  medium: { size: 1024, surf: 512, layers: 2, verts: 110000, scale: [0.5, 0.25], shared: 0.5 },
  high: { size: 1024, surf: 512, layers: 6, verts: 220000, scale: [1, 0.5, 0.25], shared: 1 },
  ultra: { size: 1024, surf: 1024, layers: 8, verts: 340000, scale: [1, 1, 0.5], shared: 1 },
  cinematic: { size: 2048, surf: 1024, layers: 6, verts: 600000, scale: [0.5, 0.5, 0.25, 0.25], shared: 0.5 },
};
