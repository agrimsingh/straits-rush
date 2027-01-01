import type { GameSystem } from '../../../../core/world-types';
import { trackOf } from '../../../../sim/track';
import type { Live } from './install';
import { SYSTEM, TRACK, enabled } from './plan';

/** Floodlit circuit dressing, generated surfaces and planting on the Flyer loop after dark. */
export default (): GameSystem => {
  let live: Live | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: SYSTEM, order: 31, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      if (race.track.def.id !== TRACK || !enabled(ctx)) return;
      const h = ctx.env.timeOfDay;
      if (h > 6.5 && h < 19) return;
      const t = trackOf(race.track);
      if (!t) return;
      const my = gen;
      try {
        // Loaded on demand so other routes never pay for it.
        const s = await (await import('./install')).buildFlyer(ctx, race, t);
        if (my !== gen) s?.dispose(); else live = s;
      } catch (e) { console.warn(`[${SYSTEM}] disabled:`, e); }
    },
    lateUpdate() { live?.update(); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
