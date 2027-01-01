import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import type { Live } from './build';
import { SYSTEM, TRACK, modeOf } from './flag';

/** Open race edges from Marina Meadows to the launch ramp of skyline-glide. `?it.edgeday2=0` turns them off. */
export default (): GameSystem => {
  let live: Live | null = null, gen = 0;
  const w = () => window as unknown as Record<string, unknown>;
  const end = () => { gen++; if (live) { live.dispose(); delete w().__edgeday2; } live = null; };
  return {
    id: SYSTEM, order: 61, inSandbox: false,
    enabled: (ctx) => typeof document !== 'undefined' && !!modeOf(ctx.params.raw) && budgetTier(ctx.quality) !== 'low' && !ctx.params.only && !ctx.params.without.has(SYSTEM),
    async onRaceStart(race, ctx) {
      end();
      const v = modeOf(ctx.params.raw);
      if (!v || race.track.def.id !== TRACK || !ctx.inCity || !ctx.services.get('render')) return;
      const mine = gen;
      try {
        // Loaded on demand so other routes never pay for it.
        const b = await ctx.track(import('./build').then((m) => m.build(ctx, race, v)));
        if (mine !== gen) { b?.dispose(); return; }
        live = b;
        w().__edgeday2 = b;
      } catch (e) { console.warn(`[${SYSTEM}] unavailable`, e); }
    },
    lateUpdate() { live?.update(); },
    onRaceEnd: end,
    dispose: end,
  };
};
