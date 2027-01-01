import type { GameSystem, RaceSession, WorldContext } from '../../../core/world-types';
import { budgetTier } from '../../../perf/budgets';
import { trackOf } from '../../../sim/track';
import { liveDriver } from '../dense/gate';
import { CecilFit } from './index';
import { PLAN, TRACK } from './plan';
import type { Plan } from './types';

const ID = 'vegetation-cecil-a';

/** Hand-fitted trees at the end of Cecil Street and on Robinson Road. `?cecila=0` turns them off. */
export default (): GameSystem => {
  let live: CecilFit | null = null, gen = 0, wait = 0;
  const win = (typeof window === 'undefined' ? {} : window) as { __cecila?: unknown };
  const stop = () => { gen++; live?.dispose(); live = null; delete win.__cecila; };
  return {
    id: ID,
    // After the race dressing, the authored stretches and the other planting layers.
    order: 92,
    inSandbox: false,
    onRaceStart(race: RaceSession, ctx: WorldContext) {
      stop();
      const { raw, without, only } = ctx.params, debug = raw.has('vegdebug'), on = raw.get('cecila') !== '0';
      if (race.track.def.id !== TRACK || !ctx.inCity || budgetTier(ctx.quality) === 'low' || typeof document === 'undefined') return;
      if (only || without.has(ID) || without.has('vegetation') || !ctx.services.get('vegetation')) return;
      const t = trackOf(race.track);
      if ((!on && !debug) || !t) return;
      const my = gen, hold = ctx.params.manual || raw.get('perf') === 'bench';
      const job = liveDriver(hold ? 15000 : 60000).then((d) => {
        if (my !== gen || !d?.view) return;
        const set = (p: Plan | null = PLAN) => {
          live?.dispose();
          live = p ? new CecilFit(d, t, p) : null;
          return live?.stats ?? null;
        };
        if (on) set();
        if (debug) win.__cecila = { set, stats: () => live?.stats ?? null };
      }).catch((e) => console.warn('[cecil-a] unavailable', e));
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
