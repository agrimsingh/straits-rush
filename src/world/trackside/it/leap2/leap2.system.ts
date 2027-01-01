import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { trackOf } from '../../../../sim/track';
import type { Trackside } from '../../types';
import type { Live } from './build';
import { SYSTEM, TRACKS, held2, leap2Mode } from './flag';

/** Launch and climb structures after dark. `?it.leap2=0` turns them off. */
export default (): GameSystem => {
  let live: Live | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; held2.ctx = null; if (typeof window !== 'undefined') delete (window as unknown as Record<string, unknown>).__itLeap2; };
  return {
    id: SYSTEM, order: 37, inSandbox: false,
    async onRaceStart(race, ctx) {
      const K = held2.ctx;
      stop();
      const mode = leap2Mode(ctx.params.raw), t = trackOf(race.track);
      if (!mode || !K || !t || !TRACKS.includes(race.track.def.id) || !ctx.inCity || typeof document === 'undefined') return;
      if (budgetTier(ctx.quality) === 'low' || ctx.params.only || ctx.params.without.has(SYSTEM) || !ctx.services.get('render')) return;
      const kit = ctx.services.get('trackside') as Trackside | undefined;
      if (!kit?.cut) return;
      const my = gen, w = window as unknown as Record<string, unknown>;
      try {
        // Loaded on demand so other routes never pay for it.
        const { build } = await ctx.track(import('./build'));
        if (my !== gen) return;
        live = build(ctx, race, t, kit, K, mode);
        w.__itLeap2 = live;
      } catch (e) { console.warn(`[${SYSTEM}] disabled:`, e); w.__itLeap2 = { failed: String((e as Error)?.stack ?? e), show: () => ({ failed: String((e as Error)?.stack ?? e) }) }; }
    },
    lateUpdate() { live?.update(); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
