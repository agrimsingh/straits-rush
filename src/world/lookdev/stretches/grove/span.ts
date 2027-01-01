// Where the Supertree Grove stretch lies and whether it runs. Light enough for the track view to import.
import { assetIO } from '../../../../core/assets-io';
import type { WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { NATURE_ASSETS } from '../../stretch/plan';

export const SYSTEM = 'lookdev-stretch-grove';
export const TRACK = 'supertree-loop';
/** Metres along the main route. */
export const SPAN: [number, number] = [520, 820];
/** From here the outside of the banked carousel keeps the kit's foam blocks in front of its onlookers. */
export const FOAM_FROM = 800;

export function enabled(ctx: WorldContext) {
  return typeof document !== 'undefined' && ctx.inCity && budgetTier(ctx.quality) !== 'low' && !ctx.params.without.has(SYSTEM) && !ctx.params.only && !!ctx.services.get('render');
}

/** True when this stretch will dress the grove in place of the track's own edges and lights. */
export const dressesGrove = async (ctx: WorldContext) => enabled(ctx) && (await assetIO.has(NATURE_ASSETS + 'ground-albedo.jpg').catch(() => false));
