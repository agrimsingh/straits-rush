import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { trackOf } from '../../../../sim/track';
import { STRETCHES, photoSwitches } from './api';
import type { PhotoRuntime } from './runtime';

export const SYSTEM = 'lookdev-photo';
const mods = import.meta.glob('../../../../**/*.photo.ts');

/** Photographic layers built on stretches of a route. */
export default (): GameSystem => {
  let live: PhotoRuntime | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: SYSTEM, order: 70, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      const loaders = Object.entries(mods);
      if (!loaders.length || !photoSwitches(ctx.params.raw).on || typeof document === 'undefined' || budgetTier(ctx.quality) === 'low' || ctx.params.without.has(SYSTEM)) return;
      const t = trackOf(race.track);
      if (!t || !STRETCHES.some((s) => s.track === race.track.def.id)) return;
      const my = gen;
      try {
        await Promise.all(loaders.map(async ([k, f]) => {
          try { await f(); } catch (e) { console.warn(`[${SYSTEM}] ${k} failed:`, e); }
        }));
        const { startPhoto } = await import('./runtime');
        if (my !== gen) return;
        const r = await startPhoto(ctx, race, t);
        if (my !== gen) { r?.dispose(); return; }
        live = r;
      } catch (e) { console.warn(`[${SYSTEM}] disabled:`, e); }
    },
    lateUpdate(f) { live?.update(f); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
