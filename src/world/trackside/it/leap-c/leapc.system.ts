import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { trackOf } from '../../../../sim/track';
import { handover } from '../street-b/plan';
import type { Built } from './build';
import { SYSTEM, TRACK, modeOf } from './plan';

/** Race kit along skyline-glide's rooftop, glide and landing. `?it.leap-c=0` turns it off. */
export default (): GameSystem => {
  let live: Built | null = null, gen = 0, own: { dispose(): void } | null = null;
  const w = (typeof window === 'undefined' ? {} : window) as unknown as Record<string, unknown>;
  const stop = () => { gen++; live?.dispose(); live = null; own?.dispose(); own = null; delete w.__leapc; };
  return {
    id: SYSTEM, order: 38, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      const mode = modeOf(ctx.params.raw), t = trackOf(race.track);
      if (!mode || !t || race.track.def.id !== TRACK || !ctx.inCity || typeof document === 'undefined') return;
      const tier = budgetTier(ctx.quality);
      if (tier === 'low' || ctx.params.without.has(SYSTEM) || ctx.params.only || !ctx.services.get('render')) return;
      const my = gen;
      try {
        // Loaded on demand so other routes never pay for it.
        const b = await ctx.track((async () => {
          let kit = handover.kit;
          if (!kit) { kit = await (await import('../street-b/kit')).loadKit(tier === 'medium' ? 4 : 8); own = kit; }
          return kit ? (await import('./build')).build(ctx, race, t, mode, kit) : null;
        })());
        if (!b) return;
        if (my !== gen) { b.dispose(); return; }
        live = b; w.__itLeapC = b.stats;
        if (mode === 'dev') w.__leapc = { show: b.show };
      } catch (e) { console.warn(`[${SYSTEM}] disabled:`, e); w.__itLeapC = { failed: String((e as Error)?.stack ?? e) }; }
    },
    lateUpdate(_f, ctx) { live?.update(ctx.camera); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
