// Where the Merchant Road stretch lies. Light enough for the track view to import.
import { assetIO } from '../../../../core/assets-io';
import type { WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';

export const SYSTEM = 'lookdev-stretch-merchant';
export const MERCHANT = { track: 'river-run', s0: 560, s1: 860 };
export const SURVEY = 'lookdev/merchant/survey.json';
/** Share of this stretch's light let through at a point. A neighbouring stretch may hold it back from its own ground. */
export const lightGate = { at: (_x: number, _z: number): number => 1 };

export function enabled(ctx: WorldContext) {
  return typeof document !== 'undefined' && budgetTier(ctx.quality) !== 'low' && !ctx.params.without.has(SYSTEM) && !ctx.params.only && !!ctx.services.get('render');
}

/** True when this stretch replaces the track's barriers and dressing there. */
export const dressesMerchant = async (ctx: WorldContext) => enabled(ctx) && ctx.inCity && (await assetIO.has(SURVEY).catch(() => false));
