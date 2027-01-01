import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { trackOf } from '../../../../sim/track';
import type { Stretch } from '../../../lookdev/stretch/build';
import { SYSTEM, modeFor } from './flag';

/** Scaffold towers, gantries, stands and moored craft around ramps and water rails. */
export default (): GameSystem => {
  let live: Stretch | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: SYSTEM, order: 40, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      if (!ctx.inCity || typeof document === 'undefined') return;
      const mode = modeFor(race.track.def.id, ctx.params.raw);
      if (!mode || budgetTier(ctx.quality) === 'low' || ctx.params.without.has(SYSTEM) || ctx.params.only || !ctx.services.get('render')) return;
      const t = trackOf(race.track);
      if (!t) return;
      const my = gen;
      try {
        // Loaded on demand so other tracks never fetch it.
        const s = await (await import('./build')).buildSetPieces(ctx, race, t, mode);
        if (!s) return;
        if (my !== gen) { s.dispose(); return; }
        live = s;
      } catch (e) { console.warn(`[${SYSTEM}] disabled:`, e); }
    },
    lateUpdate(_f, ctx) { live?.update(ctx.camera); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
