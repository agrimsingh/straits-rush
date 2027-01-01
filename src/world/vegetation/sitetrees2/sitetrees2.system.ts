import type { GameSystem, RaceSession, WorldContext } from '../../../core/world-types';
import { budgetTier } from '../../../perf/budgets';
import { liveDriver } from '../dense/gate';
import type { SiteTrees, Sizing } from './index';
import { sitetrees2Wanted, TRACK } from './models';
import type { Side } from './plan';

const ID = 'vegetation-sitetrees2';

/** Individually modelled and placed street trees on Shenton Way. `?sitetrees2=0` turns them off. */
export default (): GameSystem => {
  let live: SiteTrees | null = null, gen = 0;
  const win = (typeof window === 'undefined' ? {} : window) as { __sitetrees2?: unknown };
  const stop = () => { gen++; live?.dispose(); live = null; delete win.__sitetrees2; };
  return {
    id: ID,
    // After the systems that plant beside the route.
    order: 91,
    inSandbox: false,
    onRaceStart(race: RaceSession, ctx: WorldContext) {
      stop();
      const { raw, without, only } = ctx.params, debug = raw.has('vegdebug');
      if (!ctx.inCity || race.track.def.id !== TRACK || budgetTier(ctx.quality) === 'low' || typeof document === 'undefined') return;
      if (only || without.has(ID) || without.has('vegetation') || !ctx.services.get('vegetation')) return;
      const on = sitetrees2Wanted(raw);
      if (!on && !debug) return;
      const my = gen, hold = ctx.params.manual || raw.get('perf') === 'bench';
      const job = Promise.all([liveDriver(hold ? 15000 : 60000), import('./index')]).then(async ([d, m]) => {
        // Let systems that waited on the same driver plant first.
        await new Promise((ok) => setTimeout(ok, 0));
        if (my !== gen || !d?.view) return;
        const set = (show = true, plan?: Side[], size?: Sizing) => { live?.dispose(); live = show ? m.startSiteTrees(ctx, race, d, plan, size) : null; return live?.stats ?? null; };
        if (on) set();
        if (debug) win.__sitetrees2 = { set, stats: () => live?.stats ?? null };
      }).catch((e) => { console.warn('[sitetrees2] unavailable', e); });
      if (hold) return ctx.track(job);
    },
    onRaceEnd: stop,
    dispose: stop,
  };
};
