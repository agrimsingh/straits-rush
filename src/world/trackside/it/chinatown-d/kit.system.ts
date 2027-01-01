import type { GameSystem } from '../../../../core/world-types';
import { trackOf } from '../../../../sim/track';
import type { Built } from './build';
import { SYSTEM, handover, modeOf } from './plan';

/** Market stalls along Smith Street on chinatown-sprint. `?it.chinatown-d=0` turns it off. */
export default (): GameSystem => {
  let live: Built | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: SYSTEM, order: 36, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      const v = modeOf(ctx.params.raw), kit = handover.kit, t = trackOf(race.track);
      if (!v || !kit || !t) return;
      const my = gen, w = window as unknown as Record<string, unknown>;
      try {
        // Loaded on demand so other routes never pay for it.
        const b = await ctx.track(import('./build').then((m) => m.buildKit(ctx, race, t, v, kit)));
        if (!b) return;
        if (my !== gen) { b.dispose(); return; }
        live = b; w.__itChinaD = b;
      } catch (e) { console.warn(`[${SYSTEM}] disabled:`, e); w.__itChinaD = { stats: { failed: String((e as Error)?.stack ?? e) } }; }
    },
    lateUpdate(_f, ctx) { live?.update(ctx.camera); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
