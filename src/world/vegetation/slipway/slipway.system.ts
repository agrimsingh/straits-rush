import type { GameSystem, RaceSession, WorldContext } from '../../../core/world-types';
import { budgetTier } from '../../../perf/budgets';
import { liveDriver } from '../dense/gate';
import { Slipway, type SlipPlan } from './index';
import plan from './plan.json';

const ID = 'vegetation-slipway';

/** Hand-fitted planting on the banks seen from the slipway of river-run. `?slipway=0` turns it off. */
export default (): GameSystem => {
  let live: Slipway | null = null, gen = 0, wait = 0;
  const win = (typeof window === 'undefined' ? {} : window) as { __slipway?: unknown };
  const stop = () => { gen++; live?.dispose(); live = null; delete win.__slipway; };
  return {
    id: ID,
    // After the race dressing, the authored stretches and the other planting layers.
    order: 96,
    inSandbox: false,
    onRaceStart(race: RaceSession, ctx: WorldContext) {
      stop();
      const { raw, without, only } = ctx.params, debug = raw.has('vegdebug'), on = raw.get('slipway') !== '0';
      if (race.track.def.id !== 'river-run' || !ctx.inCity || budgetTier(ctx.quality) === 'low' || typeof document === 'undefined') return;
      if (only || without.has(ID) || without.has('vegetation') || !ctx.services.get('vegetation') || (!on && !debug)) return;
      const my = gen, hold = ctx.params.manual || raw.get('perf') === 'bench';
      const job = liveDriver(hold ? 15000 : 60000).then((d) => {
        const view = d?.view;
        if (my !== gen || !d || !view) return;
        const set = (p: SlipPlan | null = plan) => {
          live?.dispose();
          live = p ? new Slipway(d.field, p, (id, v, x, z) => view.sizeAt(id, v, x, z), () => view.snap()) : null;
          return live?.stats ?? null;
        };
        if (on) set();
        if (debug) win.__slipway = { set, stats: () => live?.stats ?? null };
      }).catch((e) => console.warn('[slipway] unavailable', e));
      if (hold) return ctx.track(job);
    },
    update(f, ctx) {
      if (!live || ((wait -= f.dt) > 0 && !ctx.params.manual)) return;
      wait = 1;
      live.refresh();
    },
    onRaceEnd: stop,
    dispose: stop,
  };
};
