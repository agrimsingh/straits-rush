import type { GameSystem } from '../../../core/world-types';
import { trackOf } from '../../../sim/track';
import type { Stretch } from './build';
import { SYSTEM, covers, enabled } from './plan';

/** Authored planting, dressing and baked light on selected stretches of the routes. */
export default (): GameSystem => {
  let live: Stretch | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: SYSTEM, order: 30, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      if (!covers(race.track.def.id) || !ctx.inCity || !enabled(ctx)) return;
      const t = trackOf(race.track);
      if (!t) return;
      const my = gen;
      try {
        // Loaded on demand so other routes never pay for it.
        const s = await (await import('./build')).buildStretch(ctx, race, t);
        if (my !== gen) { s.dispose(); return; }
        live = s;
        (window as unknown as Record<string, unknown>).__stretch = s.stats;
      } catch (e) { console.warn(`[${SYSTEM}] disabled:`, e); }
    },
    lateUpdate(_f, ctx) { live?.update(ctx.camera); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
