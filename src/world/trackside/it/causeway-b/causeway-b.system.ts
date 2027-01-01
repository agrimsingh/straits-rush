import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { trackOf } from '../../../../sim/track';
import { lookOf } from '../viaduct-venues/flag';
import type { Rig } from './build';

const ID = 'tracks-it-causeway-b';
const DEFAULT = 'open';

/** Engineered bridge and event infrastructure on marina-night. `?it.causeway-b=0` turns it off; `=venue` restores the earlier stands beside the Flyer. */
export default (): GameSystem => {
  let live: Rig | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: ID, order: 40, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      if (race.track.def.id !== 'marina-night' || !ctx.inCity || typeof document === 'undefined') return;
      const v = ctx.params.raw.get('it.causeway-b') ?? DEFAULT;
      if (v === '0' || budgetTier(ctx.quality) === 'low' || ctx.params.only || !ctx.services.get('render')) return;
      const t = trackOf(race.track);
      if (!t) return;
      const my = gen;
      try {
        // Loaded on demand so other routes never pay for it.
        const { buildRig } = await import('./build'), look = lookOf(ctx.params.raw);
        const r = look === 'dev' ? await (await import('../viaduct-venues/live')).switchable((l) => buildRig(ctx, race, t, v, l)) : await buildRig(ctx, race, t, v, look);
        if (!r) return;
        if (my !== gen) { r.dispose(); return; }
        live = r;
      } catch (e) { console.warn(`[${ID}] disabled:`, e); }
    },
    lateUpdate() { live?.update(); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
