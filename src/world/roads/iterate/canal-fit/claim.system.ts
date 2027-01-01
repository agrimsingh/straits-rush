import type { GameSystem } from '../../../../core/world-types';
import { trackOf } from '../../../../sim/track';
import { enabled } from '../../../lookdev/stretch/plan';
import { SYSTEM, TRACK, variantOf } from './plan';

/** Runs before the authored stretches, so they hand over what the fitted streetscape rebuilds. */
export default (): GameSystem => {
  let drop: (() => void) | null = null;
  const stop = () => { drop?.(); drop = null; };
  return {
    id: `${SYSTEM}-claim`, order: 26, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      const v = variantOf(ctx.params.raw);
      if (!v || race.track.def.id !== TRACK || !ctx.inCity || !enabled(ctx) || ctx.params.without.has(SYSTEM)) return;
      const t = trackOf(race.track);
      if (!t) return;
      try {
        // Loaded on demand so other routes never pay for it.
        const m = await ctx.track(import('./build'));
        drop = m.release;
        await ctx.track(m.prepare(ctx, t, v));
      } catch (e) { stop(); console.warn(`[${SYSTEM}] disabled:`, e); }
    },
    onRaceEnd: stop,
    dispose: stop,
  };
};
