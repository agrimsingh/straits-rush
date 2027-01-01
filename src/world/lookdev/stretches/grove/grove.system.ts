import type { GameSystem } from '../../../../core/world-types';
import { trackOf } from '../../../../sim/track';
import type { Stretch } from '../../stretch/build';
import { SYSTEM, TRACK, enabled } from './span';

/** Surface, planting and light of the run through the Supertree Grove. */
export default (): GameSystem => {
  let live: Stretch | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: SYSTEM, order: 31, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      if (race.track.def.id !== TRACK || !enabled(ctx)) return;
      const t = trackOf(race.track);
      if (!t) return;
      const my = gen;
      try {
        // Loaded on demand so other routes never pay for it.
        const s = await (await import('./build')).buildGrove(ctx, race, t);
        if (my !== gen) { s?.dispose(); return; }
        live = s;
        (window as unknown as Record<string, unknown>).__groveStats = s?.stats;
      } catch (e) { console.warn(`[${SYSTEM}] disabled:`, e); }
    },
    lateUpdate(_f, ctx) { live?.update(ctx.camera); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
