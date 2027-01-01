import type { GameSystem, RaceSession, WorldContext } from '../../../core/world-types';
import { budgetTier } from '../../../perf/budgets';
import { liveDriver } from '../dense/gate';
import type { ParkTrees, Sizing } from './index';
import { parkbWanted, TRACK } from './models';
import type { Side } from './plan';

const ID = 'vegetation-park-b';

/** Individually modelled and placed street trees beside Straits View. `?parkb=0` turns them off. */
export default (): GameSystem => {
  let live: ParkTrees | null = null, gen = 0;
  const win = (typeof window === 'undefined' ? {} : window) as { __parkb?: unknown };
  const stop = () => { gen++; live?.dispose(); live = null; delete win.__parkb; };
  return {
    id: ID,
    // After the restored avenues, whose trees on this stretch give way.
    order: 92,
    inSandbox: false,
    onRaceStart(race: RaceSession, ctx: WorldContext) {
      stop();
      const { raw, without, only } = ctx.params, debug = raw.has('vegdebug');
      if (!ctx.inCity || race.track.def.id !== TRACK || budgetTier(ctx.quality) === 'low' || typeof document === 'undefined') return;
      if (only || without.has(ID) || without.has('vegetation') || !ctx.services.get('vegetation')) return;
      const on = parkbWanted(raw);
      if (!on && !debug) return;
      const my = gen, hold = ctx.params.manual || raw.get('perf') === 'bench';
      const job = Promise.all([liveDriver(hold ? 15000 : 60000), import('./index')]).then(async ([d, m]) => {
        // Let systems that waited on the same driver plant first.
        await new Promise((ok) => setTimeout(ok, 0));
        if (my !== gen || !d?.view) return;
        const set = (show = true, plan?: Side[], size?: Sizing) => { live?.dispose(); live = show ? m.startParkTrees(ctx, race, d, plan, size) : null; return live?.stats ?? null; };
        const first = on ? (live = m.startParkTrees(ctx, race, d)) : null;
        if (debug) win.__parkb = { set, stats: () => live?.stats ?? null };
        if (hold) await first?.ready;
      }).catch((e) => { console.warn('[parkb] unavailable', e); });
      if (hold) return ctx.track(job);
    },
    update(f) { live?.follow(f.dt); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
