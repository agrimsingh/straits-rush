import type { QualitySettings } from '../../core/quality';
import { budgetTier, type BudgetTier } from '../../perf/budgets';

export interface Detail {
  tier: BudgetTier;
  /** Route dressing, foam and contact decals, wall wear decals, finer set pieces and extra lights. */
  heavy: boolean;
  /** Sides on round parts. */
  seg: number;
  /** Metres out to which dressing is drawn. */
  reach: number;
  /** Multiplier on dressing density. */
  density: number;
}

const TABLE: Record<BudgetTier, Omit<Detail, 'tier'>> = {
  low: { heavy: false, seg: 5, reach: 0, density: 0 },
  medium: { heavy: false, seg: 6, reach: 0, density: 0 },
  high: { heavy: true, seg: 10, reach: 140, density: 1 },
  ultra: { heavy: true, seg: 12, reach: 180, density: 1.3 },
  cinematic: { heavy: true, seg: 14, reach: 240, density: 1.6 },
};

export const detailFor = (q: Pick<QualitySettings, 'tier' | 'custom'>): Detail => { const tier = budgetTier(q); return { tier, ...TABLE[tier] }; };
