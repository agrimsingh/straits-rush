import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { SYSTEM, TRACK, handover, modeOf } from './plan';

/** Runs before the Smith Street dressing, so it hands its barriers over only once the atlas has loaded. */
export default (): GameSystem => {
  const drop = () => { handover.kit?.dispose(); handover.reset(); };
  return {
    id: `${SYSTEM}-claim`, order: 25, inSandbox: false,
    async onRaceStart(race, ctx) {
      drop();
      const mode = modeOf(ctx.params.raw);
      if (!mode || race.track.def.id !== TRACK || !ctx.inCity || typeof document === 'undefined') return;
      if (budgetTier(ctx.quality) === 'low' || ctx.params.without.has(SYSTEM) || ctx.params.only || !ctx.services.get('render')) return;
      try {
        // Loaded on demand so other routes never pay for it.
        const kit = await ctx.track(import('./kit').then((m) => m.loadKit(budgetTier(ctx.quality) === 'medium' ? 4 : 8)));
        if (kit) handover.reset(kit, mode === 'dev');
      } catch (e) { console.warn(`[${SYSTEM}] disabled:`, e); }
    },
    onRaceEnd: drop,
    dispose: drop,
  };
};
