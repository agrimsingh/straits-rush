import type { GameSystem, RaceSession, WorldContext } from '../../../core/world-types';
import { budgetTier } from '../../../perf/budgets';
import { trackOf } from '../../../sim/track';
import { liveDriver } from '../dense/gate';
import { CecilFit2 } from './index';
import { PLAN, TRACK } from './plan';
import type { Plan2 } from './types';
import { VERGE } from './verge';

const ID = 'vegetation-cecil-a2';

/** Hand-fitted trees along Cecil Street from Capital Tower. `?cecila2=0` turns them off. */
export default (): GameSystem => {
  let live: CecilFit2 | null = null, gen = 0, wait = 0;
  const win = (typeof window === 'undefined' ? {} : window) as { __cecila2?: unknown };
  const stop = () => { gen++; live?.dispose(); live = null; delete win.__cecila2; };
  return {
    id: ID,
    // After the streetscape, the race dressing and the other planting layers.
    order: 93,
    inSandbox: false,
    onRaceStart(race: RaceSession, ctx: WorldContext) {
      stop();
      const { raw, without, only } = ctx.params, debug = raw.has('vegdebug'), on = raw.get('cecila2') !== '0';
      if (race.track.def.id !== TRACK || !ctx.inCity || budgetTier(ctx.quality) === 'low' || typeof document === 'undefined') return;
      if (only || without.has(ID) || without.has('vegetation') || !ctx.services.get('vegetation')) return;
      const t = trackOf(race.track);
      if ((!on && !debug) || !t) return;
      const my = gen, hold = ctx.params.manual || raw.get('perf') === 'bench';
      const job = liveDriver(hold ? 15000 : 60000).then((d) => {
        if (my !== gen || !d?.view || !race.root.getObjectByName(VERGE)) return;
        const set = (p: Plan2 | null = PLAN) => {
          live?.dispose();
          live = p ? new CecilFit2(d, t, race.root, p) : null;
          return live?.stats ?? null;
        };
        if (on) set();
        if (debug) win.__cecila2 = { set, stats: () => live?.stats ?? null };
      }).catch((e) => console.warn('[cecil-a2] unavailable', e));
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
