// What each quality level spends on near buildings. Above medium, figures follow perf's budget table.
import { tierBudget } from '../../../perf/budgets';
import type { BudgetTier } from '../../../perf/budgets';
import { LOD_NEAR, MEDIUM_SCALE } from './lod';

export interface NearTier {
  /** LOD0 distance and close-tier reach in metres */
  lod0: number; reach: number;
  /** the quality distanceScale those distances assume */
  scale: number;
  /** close-tier triangle budget */
  budget: number;
  /** multiplier on automatic relief per building and the height it covers */
  relief: number; reliefHeight: number;
  /** half extent of the widest shadow cascade close geometry casts into */
  castExtent: number;
  /** richer geometry and shading reserved for high and above */
  rich: boolean;
}

/** Index 4 is the cinematic preset. */
export const TIER_NAMES: readonly BudgetTier[] = ['low', 'medium', 'high', 'ultra', 'cinematic'];
const MEDIUM = { lod0: LOD_NEAR * MEDIUM_SCALE, reach: 120 * MEDIUM_SCALE, budget: 450000 };

const above = (name: BudgetTier, scale: number, reliefHeight: number, castExtent: number): NearTier => {
  const t = tierBudget(name);
  return { lod0: MEDIUM.lod0 * t.lodReach, reach: MEDIUM.reach * t.lodReach, scale, budget: Math.round(MEDIUM.budget * t.scale), relief: t.lodTris, reliefHeight, castExtent, rich: true };
};

export const NEAR_TIERS: readonly NearTier[] = [
  { lod0: LOD_NEAR * 0.6, reach: 0, scale: 0.6, budget: 0, relief: 1, reliefHeight: 48, castExtent: 0, rich: false },
  { ...MEDIUM, scale: MEDIUM_SCALE, relief: 1, reliefHeight: 48, castExtent: 110, rich: false },
  above('high', 1, 64, 110),
  above('ultra', 1.4, 80, 130),
  above('cinematic', 1.4 * 1.35, 110, 200),
];

/** Sink.quality for each quality level. Cinematic builds the same base geometry as ultra. */
export const TIER_QUALITY = [0.5, 0.8, 1, 1.2, 1.2];
export const tierQuality = (level = 1) => TIER_QUALITY[level] ?? 1;
export const tierLevel = (name: BudgetTier) => Math.max(0, TIER_NAMES.indexOf(name));

export const nearTier = (level = 1) => NEAR_TIERS[Math.max(0, Math.min(NEAR_TIERS.length - 1, level))];
/** Distances at a given distanceScale, which adaptive quality may lower. */
export const lod0Reach = (level: number, scale: number) => { const t = nearTier(level); return (t.lod0 * scale) / t.scale; };
export const closeReach = (level: number, scale: number) => { const t = nearTier(level); return (t.reach * scale) / t.scale; };
