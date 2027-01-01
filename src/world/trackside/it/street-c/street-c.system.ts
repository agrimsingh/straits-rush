import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { trackOf } from '../../../../sim/track';
import { handover } from '../street-b/plan';
import type { Built } from './build';
import { FLAG, SYSTEM, TRACKS, variantOf, type Variant } from './plan';

/** Layered roadside depth behind the street-race kit: planted verges, linkways, terraces and stalls. */
export default (): GameSystem => {
  let live: Built | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: SYSTEM, order: 38, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      const v = variantOf(ctx.params.raw);
      if (!v || !handover.on || !TRACKS.includes(race.track.def.id) || !ctx.inCity || typeof document === 'undefined') return;
      if (budgetTier(ctx.quality) === 'low' || ctx.params.without.has(SYSTEM) || ctx.params.only || !ctx.services.get('render')) return;
      const t = trackOf(race.track); if (!t) return;
      const w = window as unknown as Record<string, unknown>;
      const start = async (pick: Variant) => {
        const my = gen;
        try {
          // Loaded on demand so other routes never pay for it.
          const s = await ctx.track(import('./build').then((m) => m.buildRoadside(ctx, race, t, pick)));
          if (!s) return null;
          if (my !== gen) { s.dispose(); return null; }
          live = s; w.__itStreetC = s.stats;
          return s.stats;
        } catch (e) {
          console.warn(`[${SYSTEM}] disabled:`, e);
          return (w.__itStreetC = { failed: String((e as Error)?.stack ?? e) });
        }
      };
      if (ctx.params.raw.has(`${FLAG}.dev`)) {
        let cur = '';
        w.__itcSet = async (pick: string) => {
          if (pick === cur) return live?.stats ?? null;
          stop(); cur = pick;
          return pick === 'off' ? null : start(pick as Variant);
        };
        return;
      }
      await start(v);
    },
    lateUpdate(_f, ctx) { live?.update(ctx.camera); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
