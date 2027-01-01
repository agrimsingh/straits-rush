import type { GameSystem } from '../../../../core/world-types';
import { trackOf } from '../../../../sim/track';
import type { Live } from './build';
import { TRACK, VARIANTS, type Variant } from './layout';

const ID = 'roads-it-cecil-bake';

/** Baked streetscape on chinatown-sprint s 1500–1860. `?roadsit.cecil-bake=0` turns it off; `=grove` or `=garden` picks a look. */
export default (): GameSystem => {
  let live: Live | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: ID, order: 34, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      const flag = ctx.params.raw.get('roadsit.cecil-bake');
      if (race.track.def.id !== TRACK || !ctx.inCity || flag === '0' || ctx.quality.tier === 'low' || ctx.params.only || typeof document === 'undefined') return;
      const t = trackOf(race.track);
      if (!t) return;
      const my = gen, w = window as unknown as Record<string, unknown>;
      const variant = VARIANTS.includes(flag as Variant) ? (flag as Variant) : VARIANTS[0];
      try {
        // Loaded on demand so other routes never pay for it.
        const s = await ctx.track(import('./build').then((m) => m.buildCecil(ctx, race, t, variant)));
        if (!s) return;
        if (my !== gen) { s.dispose(); return; }
        live = s; w.__cecilBake = s.stats;
      } catch (e) { console.warn(`[${ID}] disabled:`, e); w.__cecilBake = { failed: String((e as Error)?.stack ?? e) }; }
    },
    lateUpdate(_f, ctx) { live?.update(ctx.camera); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
