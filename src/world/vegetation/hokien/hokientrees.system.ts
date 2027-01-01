import type { GameSystem, RaceSession, WorldContext } from '../../../core/world-types';
import { budgetTier } from '../../../perf/budgets';
import { SYSTEM } from '../../lookdev/stretches/hokien/plan';
import { liveDriver } from '../dense/gate';
import type { HokienTrees, Tuning } from './index';
import { hokienWanted, TRACK } from './models';
import type { Side } from './plan';

const ID = 'vegetation-hokien';

/** Sea gutta trees modelled and fitted for Upper Hokien Street. `?hokientrees=0` turns them off. */
export default (): GameSystem => {
  let live: HokienTrees | null = null, gen = 0;
  const win = (typeof window === 'undefined' ? {} : window) as { __hokientrees?: unknown };
  const stop = () => { gen++; live?.dispose(); live = null; delete win.__hokientrees; };
  return {
    id: ID,
    // After the stretch that plants the stand-ins.
    order: 92,
    inSandbox: false,
    onRaceStart(race: RaceSession, ctx: WorldContext) {
      stop();
      const { raw, without, only } = ctx.params, debug = raw.has('vegdebug');
      if (!ctx.inCity || race.track.def.id !== TRACK || budgetTier(ctx.quality) === 'low' || typeof document === 'undefined') return;
      if (only || without.has(ID) || without.has(SYSTEM) || without.has('vegetation') || !ctx.services.get('vegetation')) return;
      const on = hokienWanted(raw);
      if (!on && !debug) return;
      const my = gen, hold = ctx.params.manual || raw.get('perf') === 'bench';
      const job = Promise.all([liveDriver(hold ? 15000 : 60000), import('./index')]).then(async ([d, m]) => {
        await new Promise((ok) => setTimeout(ok, 0));
        if (my !== gen || !d?.view) return;
        const set = (show = true, plan?: Side[], tune?: Tuning) => { live?.dispose(); live = show ? m.startHokien(race, d, plan ?? undefined, tune) : null; return live?.stats ?? null; };
        if (on) set();
        // A stretch that ran past its start budget plants later.
        for (let i = 0; on && !hold && !live && i < 30; i++) {
          await new Promise((ok) => setTimeout(ok, 1000));
          if (my !== gen) return;
          if (!live) set();
        }
        if (debug) win.__hokientrees = { set, stats: () => live?.stats ?? null };
      }).catch((e) => { console.warn('[hokientrees] unavailable', e); });
      if (hold) return ctx.track(job);
    },
    onRaceEnd: stop,
    dispose: stop,
  };
};
