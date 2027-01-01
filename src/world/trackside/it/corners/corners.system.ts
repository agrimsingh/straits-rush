import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { trackOf } from '../../../../sim/track';
import { lookOf } from '../straits-corner/flag';
import type { Built } from './build';
import { SYSTEM, TRACKS, variantOf } from './plan';

/** Set pieces on two sharp corners of skyline-glide. `?it.corners=0` turns them off. */
export default (): GameSystem => {
  let live: Built | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: SYSTEM, order: 39, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      const v = variantOf(ctx.params.raw);
      if (!v || !TRACKS.includes(race.track.def.id) || !ctx.inCity || typeof document === 'undefined') return;
      if (budgetTier(ctx.quality) === 'low' || ctx.params.without.has(SYSTEM) || ctx.params.only || !ctx.services.get('render')) return;
      const t = trackOf(race.track); if (!t) return;
      const my = gen, w = window as unknown as Record<string, unknown>;
      try {
        // Loaded on demand so other routes never pay for it.
        const open = lookOf(ctx.params.raw);
        const s = await ctx.track(open === 'dev'
          ? Promise.all([import('./build'), import('../straits-corner/live')]).then(([m, l]) => l.switchable((o) => m.buildCorners(ctx, race, t, v, o)))
          : import('./build').then((m) => m.buildCorners(ctx, race, t, v, open)));
        if (!s) return;
        if (my !== gen) { s.dispose(); return; }
        live = s; w.__itCorners = s.stats;
      } catch (e) { console.warn(`[${SYSTEM}] disabled:`, e); w.__itCorners = { failed: String((e as Error)?.stack ?? e) }; }
    },
    lateUpdate(_f, ctx) { live?.update(ctx.camera); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
