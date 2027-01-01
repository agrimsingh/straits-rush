// Chooses a resolution for every streamed texture from its distance and the memory budget. Pure.
import type { LayerId } from '../core/api';

export interface TierPlan {
  /** GPU megabytes for all photo textures. */
  mb: number;
  /** Multiplier on detail distances. */
  reach: number;
  /** Metres within which a stretch is loaded, and beyond which it is dropped. */
  enter: number; leave: number;
  anisotropy: number;
}

export const TIERS: Record<string, TierPlan> = {
  low: { mb: 48, reach: 0.6, enter: 160, leave: 220, anisotropy: 2 },
  medium: { mb: 128, reach: 1, enter: 260, leave: 340, anisotropy: 8 },
  high: { mb: 224, reach: 1.3, enter: 340, leave: 430, anisotropy: 8 },
  ultra: { mb: 384, reach: 1.6, enter: 420, leave: 520, anisotropy: 16 },
  cinematic: { mb: 768, reach: 2.2, enter: 500, leave: 600, anisotropy: 16 },
};
export const tierPlan = (tier: string): TierPlan => TIERS[tier] ?? TIERS.medium!;

/** Weight on distance per layer: below 1 keeps detail further out. */
const WEIGHT: Record<LayerId, number> = { road: 0.8, edge: 0.9, crowd: 0.9, verge: 1.1, fronts: 1.1, trees: 1.1, light: 1.5 };

/**
 * Distance at which the finest level stops paying. At 720p and a 60° view one screen pixel covers
 * d / 620 metres, so `density` texels per metre are fully used out to 620 / density. The margin
 * covers higher screens and the time a load takes.
 */
export const fullReach = (density: number) => Math.min(160, Math.max(24, (620 * 2.2) / Math.max(density, 1)));

export interface Item {
  layer: LayerId;
  /** GPU bytes per level, finest first. */
  cost: number[];
  density: number;
  /** Metres from the viewer. */
  dist: number;
  /** Level held now, or -1. */
  held: number;
  /** Data maps give way before colour. */
  minor?: boolean;
}

/** Level wanted at `dist` with no budget. A held level is kept a little past its boundary. */
export function wanted(it: Item, reach = 1, hold = true): number {
  const r = fullReach(it.density) * reach, d = it.dist * (WEIGHT[it.layer] ?? 1) * (it.minor ? 1.6 : 1);
  let l = 0;
  while (l < it.cost.length - 1 && d > r * 2 ** l * (hold && it.held >= 0 && it.held <= l ? 1.2 : 1)) l++;
  return l;
}

/**
 * Levels for all items inside `budget` bytes. Every item starts at its coarsest level; upgrades go
 * nearest band first, one step per round inside a band, so far tiles cannot starve the near ones.
 * Without `hold` the result ignores what is held, which keeps captures repeatable.
 */
export function plan(items: Item[], budget: number, reach = 1, hold = true): number[] {
  const want = items.map((it) => wanted(it, reach, hold));
  const out = items.map((it) => it.cost.length - 1);
  let used = items.reduce((s, it, i) => s + it.cost[out[i]!]!, 0);
  const key = (i: number) => items[i]!.dist * (WEIGHT[items[i]!.layer] ?? 1) * (items[i]!.minor ? 1.6 : 1) * (hold && items[i]!.held >= 0 && items[i]!.held < out[i]! ? 0.85 : 1);
  const order = items.map((_, i) => i).sort((a, b) => key(a) - key(b));
  // Work outward in bands, finishing each band before the next.
  for (const band of [40, 100, 200, Infinity]) {
    for (let moved = true; moved;) {
      moved = false;
      for (const i of order) {
        const it = items[i]!, l = out[i]!;
        if (key(i) > band || l <= want[i]!) continue;
        const extra = it.cost[l - 1]! - it.cost[l]!;
        if (used + extra > budget) continue;
        used += extra; out[i] = l - 1; moved = true;
      }
    }
  }
  return out;
}

/** Whether a stretch stays loaded. `share` below 1 pulls the range in when memory is short. */
export function resident(t: TierPlan, dist: number, was: boolean, share = 1): boolean {
  return dist <= (was ? t.leave : t.enter) * share;
}
