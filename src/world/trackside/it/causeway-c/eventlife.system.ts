import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { trackOf } from '../../../../sim/track';
import { build, type Live } from './build';

/** Event compounds and stands behind the barriers of marina-night. `?it.causeway-c=0` turns them off. */
export default (): GameSystem => {
  let live: Live | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: 'tracks-it-causeway-c', order: 31, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      if (race.track.def.id !== 'marina-night' || !ctx.inCity || typeof document === 'undefined') return;
      if (budgetTier(ctx.quality) === 'low' || ctx.params.only || !ctx.services.get('render')) return;
      const q = ctx.params.raw.get('it.causeway-c');
      const t = trackOf(race.track);
      if (!t) return;
      const my = gen;
      try {
        const c = await build(ctx, race, t, q);
        if (my !== gen) { c.dispose(); return; }
        live = c;
        (window as unknown as Record<string, unknown>).__itCausewayC = c;
      } catch (e) { console.warn('[tracks-it-causeway-c] disabled:', e); }
    },
    lateUpdate() { live?.update(); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
