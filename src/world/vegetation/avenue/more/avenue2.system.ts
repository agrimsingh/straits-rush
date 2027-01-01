import type { GameSystem, RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { liveDriver } from '../../dense/gate';
import { startAvenue, type Avenue } from '../index';
import { MORE } from './plan';

const ID = 'vegetation-avenue2';

/** Further restored avenues beside the race routes. `?avenue2=0` turns them off. */
export default (): GameSystem => {
  let live: Avenue | null = null, gen = 0;
  const win = (typeof window === 'undefined' ? {} : window) as { __avenue2?: unknown };
  const stop = () => { gen++; live?.dispose(); live = null; delete win.__avenue2; };
  return {
    id: ID,
    // After the race dressing and the authored stretches.
    order: 91,
    inSandbox: false,
    onRaceStart(race: RaceSession, ctx: WorldContext) {
      stop();
      const { raw, without, only } = ctx.params, plan = MORE[race.track.def.id], debug = raw.has('vegdebug');
      if (!ctx.inCity || !plan || budgetTier(ctx.quality) === 'low' || typeof document === 'undefined') return;
      if (only || without.has(ID) || without.has('vegetation') || !ctx.services.get('vegetation')) return;
      const on = raw.get('avenue2') !== '0';
      if (!on && !debug) return;
      const my = gen, hold = ctx.params.manual || raw.get('perf') === 'bench';
      const job = liveDriver(hold ? 15000 : 60000).then((d) => {
        if (my !== gen || !d?.view) return;
        const set = (show = true) => { live?.dispose(); live = show ? startAvenue(ctx, race, d, plan) : null; return live?.stats ?? null; };
        if (on) set();
        if (debug) win.__avenue2 = { set };
      });
      if (hold) return ctx.track(job);
    },
    onRaceEnd: stop,
    dispose: stop,
  };
};
