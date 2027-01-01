import type { GameSystem } from '../../../../core/world-types';
import { trackOf } from '../../../../sim/track';
import type { Live } from './build';
import { TRACK, VARIANTS, type Variant } from './plan';

const ID = 'roads-it-maxwell-photo';

/** Photographic streetscape on chinatown-sprint s 900–1200 and 2175–2300. `?roadsit.maxwell-photo=0` turns it off; `=railed` or `=walled` picks a variant. */
export default (): GameSystem => {
  let live: Live | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: ID, order: 32, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      const flag = ctx.params.raw.get('roadsit.maxwell-photo');
      if (race.track.def.id !== TRACK || !ctx.inCity || flag === '0' || ctx.quality.tier === 'low' || ctx.params.only || typeof document === 'undefined') return;
      const t = trackOf(race.track);
      if (!t) return;
      const my = gen, w = window as unknown as Record<string, unknown>;
      const variant = VARIANTS.includes(flag as Variant) ? (flag as Variant) : VARIANTS[0]!;
      try {
        // Loaded on demand so other routes never pay for it.
        const s = await ctx.track(import('./build').then((m) => m.buildStreetscape(ctx, race, t, variant)));
        if (!s) return;
        if (my !== gen) { s.dispose(); return; }
        live = s; w.__maxwellPhoto = s.stats;
      } catch (e) { console.warn(`[${ID}] disabled:`, e); w.__maxwellPhoto = { failed: String((e as Error)?.stack ?? e) }; }
    },
    lateUpdate(_f, ctx) { live?.update(ctx.camera); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
