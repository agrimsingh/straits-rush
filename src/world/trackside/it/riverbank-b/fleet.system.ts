import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { trackOf } from '../../../../sim/track';
import type { Live } from './build';
import { SYSTEM, modeOf } from './plan';

/** Moored bumboats and low floating landings beside river-run's water course. `?it.riverbank-b=0` turns them off. */
export default (): GameSystem => {
  let live: Live | null = null, gen = 0;
  const w = (typeof window === 'undefined' ? {} : window) as unknown as Record<string, unknown>;
  const stop = () => { gen++; live?.dispose(); live = null; delete w.__riverbankB; };
  return {
    id: SYSTEM, order: 60, inSandbox: false,
    enabled: (ctx) => typeof document !== 'undefined' && !!modeOf(ctx.params.raw) && budgetTier(ctx.quality) !== 'low' && !ctx.params.only && !ctx.params.without.has(SYSTEM),
    async onRaceStart(race, ctx) {
      stop();
      const mode = modeOf(ctx.params.raw), t = trackOf(race.track);
      if (!mode || !t || race.track.def.id !== 'river-run' || !ctx.inCity) return;
      const mine = gen;
      try {
        // Loaded on demand so other routes never pay for it.
        const b = await ctx.track(import('./build').then((m) => m.build(ctx, race, t, mode)));
        if (mine !== gen) { b?.dispose(); return; }
        live = b; w.__riverbankB = b ?? { missing: true };
        // In dev mode a capture session can rebuild from edited sources.
        if (mode === 'dev') w.__riverbankBReload = async (url: string) => { live?.dispose(); live = await (await import(/* @vite-ignore */ url)).build(ctx, race, t, mode); w.__riverbankB = live; };
      } catch (e) { console.warn(`[${SYSTEM}] disabled:`, e); w.__riverbankB = { failed: String((e as Error)?.stack ?? e) }; }
    },
    lateUpdate() { live?.update(); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
