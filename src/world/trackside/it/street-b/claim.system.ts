import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import type { Kit } from './kit';
import { SPANS, SYSTEM, handover, variantOf } from './plan';

/** Runs before the authored stretches, so they hand their barriers over only once the kit has loaded. */
export default (): GameSystem => {
  const drop = () => { handover.kit?.dispose(); handover.kit = null; handover.reset(); };
  return {
    id: `${SYSTEM}-claim`, order: 25, inSandbox: false,
    async onRaceStart(race, ctx) {
      drop();
      if (!variantOf(ctx.params.raw) || !SPANS[race.track.def.id] || !ctx.inCity || typeof document === 'undefined') return;
      if (budgetTier(ctx.quality) === 'low' || ctx.params.without.has(SYSTEM) || ctx.params.only || !ctx.services.get('render')) return;
      try {
        // Loaded on demand so other routes never pay for it.
        const kit: Kit | null = await ctx.track(import('./kit').then((m) => m.loadKit(budgetTier(ctx.quality) === 'medium' ? 4 : 8)));
        if (kit) { handover.reset(true); handover.kit = kit; }
      } catch (e) { console.warn(`[${SYSTEM}] disabled:`, e); }
    },
    onRaceEnd: drop,
    dispose: drop,
  };
};
