import type { GameSystem } from '../../../../core/world-types';
import { trackOf } from '../../../../sim/track';
import type { Stretch } from '../../stretch/build';
import { SPAN, SYSTEM, ready } from './plan';

/** The Esplanade forecourt and Esplanade Drive, rebuilt from photographs of the place. */
export default (): GameSystem => {
  let live: Stretch | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: SYSTEM, order: 30, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      if (race.track.def.id !== SPAN.track) return;
      const t = trackOf(race.track), my = gen;
      if (!t || !(await ready(ctx))) return;
      try {
        // Loaded on demand so other routes never pay for it.
        const s = await (await import('./build')).buildEsplanade(ctx, race, t);
        if (my !== gen) { s.dispose(); return; }
        live = s;
        (window as unknown as Record<string, unknown>).__esplanade = s.stats;
      } catch (e) { console.warn(`[${SYSTEM}] disabled:`, e); }
    },
    lateUpdate(_f, ctx) { live?.update(ctx.camera); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
