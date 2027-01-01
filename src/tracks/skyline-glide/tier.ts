// Detail level for the bespoke dressing, taken from the performance budget tier.
import type { QualitySettings } from '../../core/quality';
import { budgetTier } from '../../perf/budgets';

const RANK: Record<string, number> = { low: 0, medium: 1, high: 2, ultra: 3, cinematic: 4 };
/** 0 low, 1 medium, 2 high, 3 ultra, 4 cinematic. */
export const detailTier = (q: Pick<QualitySettings, 'tier' | 'custom'>): number => RANK[budgetTier(q)] ?? 1;
