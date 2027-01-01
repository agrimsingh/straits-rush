import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import type { Trackside } from '../../types';
import type { Live } from './build';
import { SYSTEM, modeOf } from './flag';

/** A slim rail along the kerbs and a slimmer grind rail on Upper Hokien Street. `?it.hokien-edges=0` turns them off. */
export default (): GameSystem => {
  let live: Live | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; if (typeof window !== 'undefined') delete (window as unknown as Record<string, unknown>).__hokienEdges; };
  return {
    // After the stretch and the layers that move spectators.
    id: SYSTEM, order: 82, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      const mode = modeOf(race.track.def.id, ctx.params.raw);
      if (!mode || !ctx.inCity || typeof document === 'undefined') return;
      if (budgetTier(ctx.quality) === 'low' || ctx.params.only || ctx.params.without.has(SYSTEM)) return;
      const kit = ctx.services.get('trackside') as Trackside | undefined;
      if (!kit) return;
      const my = gen, w = window as unknown as Record<string, unknown>;
      try {
        // Loaded on demand so other routes never pay for it.
        const { build } = await ctx.track(import('./build'));
        if (my !== gen) return;
        const made = await ctx.track(build(ctx, race, kit));
        if (my !== gen) { made?.dispose(); return; }
        if (!made) return;
        live = made;
        w.__hokienEdges = mode === 'dev' ? live : live.stats;
      } catch (e) { console.warn(`[${SYSTEM}] disabled:`, e); w.__hokienEdges = { failed: String((e as Error)?.stack ?? e) }; }
    },
    lateUpdate(_f, ctx) { live?.update(ctx.camera); },
    onRaceEnd: stop,
    dispose: stop,
  };
}
