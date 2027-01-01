import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import type { Trackside } from '../../types';
import type { Live } from './build';
import { SYSTEM, held, modeOf } from './flag';

/** Fitted edges, rail and footbridge on Eu Tong Sen Street. `?it.eutongsen-edges=0` turns them off. */
export default (): GameSystem => {
  let live: Live | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; if (typeof window !== 'undefined') delete (window as unknown as Record<string, unknown>).__eutongsen; };
  return {
    // After the street-race kit and the layers that move spectators.
    id: SYSTEM, order: 80, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      const mode = modeOf(race.track.def.id, ctx.params.raw), street = held.street;
      if (!mode || !street || !ctx.inCity || typeof document === 'undefined') return;
      if (budgetTier(ctx.quality) === 'low' || ctx.params.only || ctx.params.without.has(SYSTEM)) return;
      const kit = ctx.services.get('trackside') as Trackside | undefined;
      if (!kit) return;
      const my = gen, w = window as unknown as Record<string, unknown>;
      try {
        // Loaded on demand so other routes never pay for it.
        const { build } = await ctx.track(import('./build'));
        if (my !== gen) return;
        live = build(ctx, kit, street, held.rail);
        w.__eutongsen = mode === 'dev' ? live : live.stats;
      } catch (e) { console.warn(`[${SYSTEM}] disabled:`, e); w.__eutongsen = { failed: String((e as Error)?.stack ?? e) }; }
    },
    lateUpdate(_f, ctx) { live?.update(ctx.camera); },
    onRaceEnd: stop,
    dispose: stop,
  };
}
