import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { trackOf } from '../../../../sim/track';
import { comboFlag } from '../rivercombo/flag';
import type { Built } from './build';

/** Quay walls, stairs, landings and terraces beside the water course of river-run. `?it.riverbank=0` turns them off. */
export default (): GameSystem => {
  let live: Built | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: 'it-riverbank', order: 42, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      const q = comboFlag('it.riverbank', ctx.params.raw);
      if (q === '0' || race.track.def.id !== 'river-run' || !ctx.inCity || typeof document === 'undefined') return;
      if (budgetTier(ctx.quality) === 'low' || ctx.params.only || !ctx.services.get('render')) return;
      const t = trackOf(race.track);
      if (!t) return;
      const my = gen, w = window as unknown as Record<string, unknown>;
      try {
        // Loaded on demand so other routes never pay for it.
        const b = await ctx.track(import('./build').then((m) => m.build(ctx, race, t, q)));
        if (!b) return;
        if (my !== gen) { b.dispose(); return; }
        live = b; w.__riverbank = b;
      } catch (e) { console.warn('[it-riverbank] disabled:', e); w.__riverbank = { failed: String((e as Error)?.stack ?? e) }; }
    },
    lateUpdate() { live?.update(); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
