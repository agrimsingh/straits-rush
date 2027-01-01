import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import type { Live } from './build';
import { DEFAULT, SYSTEM, VARIANTS } from './plan';

/** Race edges of the first kilometre of skyline-glide, fitted to photographs. `?it.edgeday=0` turns them off. */
export default (): GameSystem => {
  let live: Live | null = null, gen = 0;
  const end = () => { gen++; live?.dispose(); live = null; };
  return {
    id: SYSTEM, order: 60, inSandbox: false,
    enabled: (ctx) => typeof document !== 'undefined' && ctx.params.raw.get('it.edgeday') !== '0' && budgetTier(ctx.quality) !== 'low' && !ctx.params.only,
    async onRaceStart(race, ctx) {
      end();
      if (race.track.def.id !== 'skyline-glide' || !ctx.inCity) return;
      const q = ctx.params.raw.get('it.edgeday') ?? '', mine = gen;
      try {
        // Loaded on demand so other routes never pay for it.
        const b = await ctx.track(import('./build').then((m) => m.build(ctx, race, (VARIANTS as readonly string[]).includes(q) ? q : DEFAULT)));
        if (mine !== gen) { b?.dispose(); return; }
        live = b;
        (window as unknown as Record<string, unknown>).__edgeday = b;
      } catch (e) { console.warn(`[${SYSTEM}] unavailable`, e); }
    },
    lateUpdate() { live?.update(); },
    onRaceEnd: end,
    dispose: end,
  };
};
