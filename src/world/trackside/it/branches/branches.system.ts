import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { trackOf } from '../../../../sim/track';
import type { Trackside } from '../../types';
import type { Live } from './build';
import { SYSTEM, branchesMode, held } from './flag';

/** Edges and low structures of shortcuts and side branches. `?it.branches=0` turns them off. */
export default (): GameSystem => {
  let live: Live | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; held.ctx = null; if (typeof window !== 'undefined') delete (window as unknown as Record<string, unknown>).__branches; };
  return {
    // After the layers whose geometry this one keeps clear of.
    id: SYSTEM, order: 75, inSandbox: false,
    async onRaceStart(race, ctx) {
      const K = held.ctx;
      stop();
      const mode = branchesMode(race.track.def.id, ctx.params.raw), t = trackOf(race.track);
      if (!mode || !K || !t || K.track.id !== t.data.id || !ctx.inCity || typeof document === 'undefined') return;
      if (budgetTier(ctx.quality) === 'low' || ctx.params.only || ctx.params.without.has(SYSTEM) || !ctx.services.get('render')) return;
      const kit = ctx.services.get('trackside') as Trackside | undefined;
      if (!kit?.cut) return;
      const my = gen, w = window as unknown as Record<string, unknown>;
      try {
        // Loaded on demand so other routes never pay for it.
        const { build } = await ctx.track(import('./build'));
        if (my !== gen) return;
        live = build(ctx, race, t, kit, K, mode);
        w.__branches = live;
      } catch (e) { console.warn(`[${SYSTEM}] disabled:`, e); w.__branches = { failed: String((e as Error)?.stack ?? e), show: () => ({ failed: String((e as Error)?.stack ?? e) }) }; }
    },
    lateUpdate() { live?.update(); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
