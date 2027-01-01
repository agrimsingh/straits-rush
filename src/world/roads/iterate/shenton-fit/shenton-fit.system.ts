import type { GameSystem } from '../../../../core/world-types';
import { trackOf } from '../../../../sim/track';
import { enabled } from '../../../lookdev/stretch/plan';
import type { Live } from './build';
import { TRACK, fitOn, variantOf } from './plan';

const ID = 'roads-it-shenton-fit';

/** Streetscape fitted to photos behind the race barriers on skyline-glide s 30–540. `?roadsit.shenton-fit=0` turns it off; `=walk` or `=bays` picks a look. */
export default (): GameSystem => {
  let live: Live | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: ID, order: 32, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      if (race.track.def.id !== TRACK || !ctx.inCity || !fitOn(ctx.params.raw) || !enabled(ctx)) return;
      const t = trackOf(race.track);
      if (!t) return;
      const my = gen, w = window as unknown as Record<string, unknown>;
      try {
        // Loaded on demand so other routes never pay for it.
        const s = await ctx.track(import('./build').then((m) => m.buildShentonFit(ctx, race, t, variantOf(ctx.params.raw))));
        if (!s) return;
        if (my !== gen) { s.dispose(); return; }
        live = s; w.__shentonFit = s.stats;
      } catch (e) { console.warn(`[${ID}] disabled:`, e); w.__shentonFit = { failed: String((e as Error)?.stack ?? e) }; }
    },
    lateUpdate(_f, ctx) { live?.update(ctx.camera); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
