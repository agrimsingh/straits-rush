import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { trackOf } from '../../../../sim/track';
import type { Live } from './build';
import { SYSTEM, TRACK, fitOn } from './plan';

/** Covered walkways, a bus shelter, planted beds and railings fitted by hand along Cross Street. */
export default (): GameSystem => {
  let live: Live | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: SYSTEM, order: 34, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      if (!fitOn || race.track.def.id !== TRACK || !ctx.inCity || typeof document === 'undefined') return;
      if (budgetTier(ctx.quality) === 'low' || ctx.params.without.has(SYSTEM) || ctx.params.only || !ctx.services.get('render')) return;
      const t = trackOf(race.track);
      if (!t) return;
      const my = gen;
      try {
        // Loaded on demand so other routes never pay for it.
        const s = await (await import('./build')).build(ctx, race, t);
        if (my !== gen) { s.dispose(); return; }
        live = s;
        (window as unknown as Record<string, unknown>).__roadsFit = s.stats;
      } catch (e) { console.warn(`[${SYSTEM}] disabled:`, e); }
    },
    lateUpdate() { live?.update(); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
