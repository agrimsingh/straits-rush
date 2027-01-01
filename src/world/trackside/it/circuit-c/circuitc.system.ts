import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import type { Live } from './build';
import { DEFAULT, LAPS, VARIANTS } from './plan';

/** Edge hardware of marina-night rebuilt from matched photographs. `?it.circuit-c=0` turns it off; `?it.circuit-c=<variant>` picks another layout. */
export default (): GameSystem => {
  let live: Live | null = null, gen = 0;
  const end = () => { gen++; live?.dispose(); live = null; };
  return {
    id: 'it-circuit-c', order: 60, inSandbox: false,
    enabled: (ctx) => typeof document !== 'undefined' && ctx.params.raw.get('it.circuit-c') !== '0' && budgetTier(ctx.quality) !== 'low' && !ctx.params.only,
    async onRaceStart(race, ctx) {
      end();
      const h = ctx.env.timeOfDay;
      if (race.track.def.id !== 'marina-night' || !ctx.inCity || (h > 6.5 && h < 19.3)) return;
      const q = ctx.params.raw.get('it.circuit-c') ?? '', mine = gen;
      // Loaded on demand so other routes never pay for it.
      const { build } = await import('./build');
      const b = await build(ctx, race, VARIANTS[q] || LAPS.includes(q) ? q : DEFAULT).catch((e) => { console.warn('[circuit-c] unavailable', e); return null; });
      if (mine !== gen) { b?.dispose(); return; }
      live = b;
      (window as unknown as Record<string, unknown>).__circuitC = b;
    },
    lateUpdate() { live?.update(); },
    onRaceEnd: end,
    dispose: end,
  };
};
