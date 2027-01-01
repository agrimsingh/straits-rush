import { assetIO } from '../../../../core/assets-io';
import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { trackOf } from '../../../../sim/track';
import type { Live } from './build';

const ID = 'lookdev-stretch-southbridge';

/** Authored street, light and frontages on South Bridge Road. */
export default (): GameSystem => {
  let live: Live | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: ID, order: 31, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      if (race.track.def.id !== 'chinatown-sprint' || !ctx.inCity || typeof document === 'undefined') return;
      if (budgetTier(ctx.quality) === 'low' || ctx.params.without.has(ID) || ctx.params.only || !ctx.services.get('render')) return;
      const t = trackOf(race.track);
      if (!t) return;
      const my = gen;
      try {
        if (!(await assetIO.has('lookdev/southbridge/signs.json')) || !(await assetIO.has('lookdev/dress/atlas.json'))) return;
        // Loaded on demand so other routes never pay for it.
        const s = await (await import('./build')).build(ctx, race, t);
        if (!s) return;
        if (my !== gen) { s.dispose(); return; }
        live = s;
        (window as unknown as Record<string, unknown>).__southbridge = s.stats;
      } catch (e) { console.warn(`[${ID}] disabled:`, e); }
    },
    lateUpdate() { live?.update(); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
