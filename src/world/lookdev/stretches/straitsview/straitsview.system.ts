import type { GameSystem } from '../../../../core/world-types';
import { trackOf } from '../../../../sim/track';
import type { Stretch } from '../../stretch/build';
import { enabled } from '../../stretch/plan';

const ID = 'lookdev-stretch-straitsview';

/** Straits View on skyline-glide, s 3890–4150. */
export default (): GameSystem => {
  let live: Stretch | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: ID, order: 31, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      if (race.track.def.id !== 'skyline-glide' || !ctx.inCity || !enabled(ctx) || ctx.params.without.has(ID)) return;
      const t = trackOf(race.track);
      if (!t) return;
      const my = gen;
      try {
        // Loaded on demand so other routes never pay for it.
        const s = await ctx.track(import('./build').then((m) => m.buildStraitsView(ctx, race, t)));
        if (!s) return;
        if (my !== gen) { s.dispose(); return; }
        live = s;
        (window as unknown as Record<string, unknown>).__straitsview = s.stats;
      } catch (e) { console.warn(`[${ID}] disabled:`, e); (window as unknown as Record<string, unknown>).__straitsview = { failed: String((e as Error)?.stack ?? e) }; }
    },
    lateUpdate(_f, ctx) { live?.update(ctx.camera); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
