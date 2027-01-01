import type { GameSystem, RaceSession, WorldContext } from '../../../core/world-types';
import { budgetTier } from '../../../perf/budgets';
import { liveDriver } from '../dense/gate';
import { startRiverside, type BankPlan, type Riverside } from './index';

const ID = 'vegetation-riverside';
const plans = import.meta.glob<BankPlan>('./plans/*.json', { import: 'default' });

/** Planting on the river banks beside river-run's water course. `?riverside=0` turns it off. */
export default (): GameSystem => {
  let live: Riverside | null = null, gen = 0;
  const win = (typeof window === 'undefined' ? {} : window) as { __riverside?: unknown };
  const stop = () => { gen++; live?.dispose(); live = null; delete win.__riverside; };
  return {
    id: ID,
    order: 91,
    inSandbox: false,
    onRaceStart(race: RaceSession, ctx: WorldContext) {
      stop();
      const { raw, without, only } = ctx.params, debug = raw.has('vegdebug');
      const load = plans[`./plans/${race.track.def.id}.json`];
      if (!load || !ctx.inCity || budgetTier(ctx.quality) === 'low' || typeof document === 'undefined') return;
      if (only || without.has(ID) || without.has('vegetation') || !ctx.services.get('vegetation')) return;
      const on = raw.get('riverside') !== '0';
      if (!on && !debug) return;
      const my = gen, hold = ctx.params.manual || raw.get('perf') === 'bench';
      const job = Promise.all([liveDriver(hold ? 15000 : 60000), on ? load() : null]).then(([d, plan]) => {
        if (my !== gen || !d?.view) return;
        const set = (p: BankPlan | null) => { live?.dispose(); live = p ? startRiverside(d, p) : null; return live?.stats ?? null; };
        if (plan) set(plan);
        if (debug) win.__riverside = { set };
      }).catch((e) => console.warn('[riverside] unavailable', e));
      if (hold) return ctx.track(job);
    },
    onRaceEnd: stop,
    dispose: stop,
  };
};
