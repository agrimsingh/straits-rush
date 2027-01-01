import type { GameSystem } from '../../../../core/world-types';
import { trackOf } from '../../../../sim/track';
import { enabled } from '../../../lookdev/stretch/plan';
import type { Live } from './build';
import { TRACK, fitOn, variantOf } from './plan';

const ID = 'roads-it-central-fit';

/** Streetscape fitted to photos on skyline-glide s 4129–4582. `?roadsit.central-fit=0` turns it off; `=raised` or `=guarded` picks a look. */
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
        const s = await ctx.track(import('./build').then((m) => m.buildCentralFit(ctx, race, t, variantOf(ctx.params.raw))));
        if (!s) return;
        if (my !== gen) { s.dispose(); return; }
        live = s; w.__centralFit = s.stats;
      } catch (e) { console.warn(`[${ID}] disabled:`, e); w.__centralFit = { failed: String((e as Error)?.stack ?? e) }; }
    },
    lateUpdate(_f, ctx) { live?.update(ctx.camera); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
