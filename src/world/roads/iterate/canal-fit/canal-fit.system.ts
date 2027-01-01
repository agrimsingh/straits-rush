import type { GameSystem } from '../../../../core/world-types';
import { trackOf } from '../../../../sim/track';
import { enabled } from '../../../lookdev/stretch/plan';
import type { Live } from './build';
import { SYSTEM, TRACK, variantOf } from './plan';

/** Streetscape fitted to photos behind the race barriers on river-run s 0–540 and 1880–2086. `?roadsit.canal-fit=0` turns it off. */
export default (): GameSystem => {
  let live: Live | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    // After the race kit and the roadside layer, before the roadside planting it re-lays.
    id: SYSTEM, order: 42, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      if (race.track.def.id !== TRACK || !ctx.inCity || !variantOf(ctx.params.raw) || !enabled(ctx)) return;
      const t = trackOf(race.track);
      if (!t) return;
      const my = gen, w = window as unknown as Record<string, unknown>;
      try {
        // Loaded on demand so other routes never pay for it.
        const s = await ctx.track(import('./build').then((m) => m.buildCanalFit(ctx, race, t)));
        if (!s) return;
        if (my !== gen) { s.dispose(); return; }
        live = s; w.__canalFit = s.stats;
      } catch (e) { console.warn(`[${SYSTEM}] disabled:`, e); w.__canalFit = { failed: String((e as Error)?.stack ?? e) }; }
    },
    lateUpdate(_f, ctx) { live?.update(ctx.camera); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
