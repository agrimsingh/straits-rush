// When the floodlit Bayfront stretch applies.
import type { WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { isNight } from '../fixtures/gate';

export const SYSTEM = 'lookdev-trial-fixtures2';
export const TRACK = 'marina-night';

/** `?fixtures2=0` turns the system off. The low tier keeps the game's own dressing. */
export const enabled = (ctx: Pick<WorldContext, 'params' | 'quality'>) => typeof document !== 'undefined' && ctx.params.raw.get('fixtures2') !== '0' && budgetTier(ctx.quality) !== 'low' && !ctx.params.only;

export const wanted = (ctx: WorldContext) => ctx.inCity && enabled(ctx) && isNight(ctx.env.timeOfDay, ctx.services.get<{ env?: { dayOfYear?: number } }>('render')?.env?.dayOfYear);
