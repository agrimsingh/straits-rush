import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import type { Built } from './build';

const ID = 'lookdev-sky-maxwell-4';

/** Maxwell Food Centre's hall in races, where the walk-in venue stays unloaded. `?sky.maxwell-4=0` turns it off. */
export default (): GameSystem => {
  let live: Built | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: ID, order: 33, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      const v = ctx.params.raw.get('sky.maxwell-4'), mode: string = race.config.mode ?? '';
      if (v === '0' || !ctx.inCity || typeof document === 'undefined' || ctx.params.without.has(ID) || ctx.params.only || !ctx.services.get('render')) return;
      // Free roam loads the walk-in venue itself, and the dressing material is compiled for this route only.
      if (mode === 'freeroam' || mode === 'lepak_cruise' || race.track.def.id !== 'chinatown-sprint' || budgetTier(ctx.quality) === 'low') return;
      const my = gen;
      try {
        // Loaded on demand so other routes never pay for it.
        const s = await ctx.track(import('./build').then((m) => m.build(ctx, v ?? '')));
        if (!s) return;
        if (my !== gen) { s.dispose(); return; }
        live = s;
        if (ctx.params.manual) (window as unknown as Record<string, unknown>).__maxwell4 = s;
      } catch (e) { console.warn(`[${ID}] disabled:`, e); }
    },
    lateUpdate(_f, ctx) { live?.update(ctx.camera); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
