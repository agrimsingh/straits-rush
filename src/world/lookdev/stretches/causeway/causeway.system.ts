import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { trackOf } from '../../../../sim/track';
import type { Causeway } from './build';

const ID = 'lookdev-stretch-causeway';

/** The causeway of marina-night rebuilt as a floodlit race bridge. */
export default (): GameSystem => {
  let live: Causeway | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: ID, order: 30, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      if (race.track.def.id !== 'marina-night' || !ctx.inCity || typeof document === 'undefined') return;
      if (budgetTier(ctx.quality) === 'low' || ctx.params.only || !ctx.services.get('render')) return;
      const t = trackOf(race.track);
      if (!t) return;
      const my = gen;
      try {
        // Loaded on demand so other routes never pay for it.
        const c = await (await import('./build')).buildCauseway(ctx, race, t);
        if (!c) return;
        if (my !== gen) { c.dispose(); return; }
        live = c;
        (window as unknown as Record<string, unknown>).__causeway = c.stats;
      } catch (e) { console.warn(`[${ID}] disabled:`, e); }
    },
    lateUpdate() { live?.update(); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
