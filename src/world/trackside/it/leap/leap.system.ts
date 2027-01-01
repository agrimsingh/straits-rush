import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { trackOf } from '../../../../sim/track';
import type { Trackside } from '../../types';
import type { Live } from './build';
import { SYSTEM, TRACK, held, leapMode } from './flag';

/** Engineered launch infrastructure on skyline-glide. `?it.leap=0` turns it off. */
export default (): GameSystem => {
  let live: Live | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; held.ctx = null; if (typeof window !== 'undefined') delete (window as unknown as Record<string, unknown>).__itLeap; };
  return {
    id: SYSTEM, order: 37, inSandbox: false,
    async onRaceStart(race, ctx) {
      const K = held.ctx;
      stop();
      const mode = leapMode(ctx.params.raw), t = trackOf(race.track);
      if (!mode || !K || !t || race.track.def.id !== TRACK || !ctx.inCity || typeof document === 'undefined') return;
      if (budgetTier(ctx.quality) === 'low' || ctx.params.only || ctx.params.without.has(SYSTEM) || !ctx.services.get('render')) return;
      const kit = ctx.services.get('trackside') as Trackside | undefined;
      if (!kit?.cut) return;
      const my = gen, w = window as unknown as Record<string, unknown>;
      try {
        // Loaded on demand so other routes never pay for it.
        const { build } = await ctx.track(import('./build'));
        if (my !== gen) return;
        live = build(ctx, race, t, kit, K, mode);
        w.__itLeap = live;
      } catch (e) { console.warn(`[${SYSTEM}] disabled:`, e); w.__itLeap = { failed: String((e as Error)?.stack ?? e), show: () => ({ failed: String((e as Error)?.stack ?? e) }) }; }
    },
    lateUpdate() { live?.update(); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
