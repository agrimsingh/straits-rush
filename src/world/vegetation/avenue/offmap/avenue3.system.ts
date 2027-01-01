import type { GameSystem, RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { liveDriver } from '../../dense/gate';
import { startAvenue, type Avenue } from '../index';
import { MORE } from './plan';

const ID = 'vegetation-avenue3';

/** Restored trees on stretches the corridor survey skips. `?avenue3=0` turns them off. */
export default (): GameSystem => {
  let live: Avenue | null = null, gen = 0;
  const win = (typeof window === 'undefined' ? {} : window) as { __avenue3?: unknown };
  const stop = () => { gen++; live?.dispose(); live = null; delete win.__avenue3; };
  return {
    id: ID,
    // After the race dressing and the authored stretches.
    order: 92,
    inSandbox: false,
    onRaceStart(race: RaceSession, ctx: WorldContext) {
      stop();
      const { raw, without, only } = ctx.params, plan = MORE[race.track.def.id], debug = raw.has('vegdebug');
      if (!ctx.inCity || !plan || budgetTier(ctx.quality) === 'low' || typeof document === 'undefined') return;
      if (only || without.has(ID) || without.has('vegetation') || !ctx.services.get('vegetation')) return;
      const on = raw.get('avenue3') !== '0';
      if (!on && !debug) return;
      const my = gen, hold = ctx.params.manual || raw.get('perf') === 'bench';
      const job = liveDriver(hold ? 15000 : 60000).then((d) => {
        if (my !== gen || !d?.view) return;
        const set = (show = true) => { live?.dispose(); live = show ? startAvenue(ctx, race, d, plan) : null; return live?.stats ?? null; };
        if (on) set();
        if (debug) win.__avenue3 = { set };
      });
      if (hold) return ctx.track(job);
    },
    onRaceEnd: stop,
    dispose: stop,
  };
};
