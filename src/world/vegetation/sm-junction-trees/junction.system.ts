import type { GameSystem, RaceSession, WorldContext } from '../../../core/world-types';
import { budgetTier } from '../../../perf/budgets';
import { liveDriver } from '../dense/gate';
import { JunctionFit } from './index';

const ID = 'vegetation-sm-junction-trees';
const FLAG = 'mm.junction-trees';

/**
 * Opens the turn from Straits View into Central Boulevard on skyline-glide. `?mm.junction-trees=0` keeps the trees
 * and `?mm.junction-trees=dev` exposes `__junction.set(on)`.
 */
export default (): GameSystem => {
  let live: JunctionFit | null = null, gen = 0;
  const win = (typeof window === 'undefined' ? {} : window) as { __junction?: unknown };
  const stop = () => { gen++; live?.dispose(); live = null; delete win.__junction; };
  return {
    id: ID,
    // After the race dressing, the authored stretches and the other planting layers.
    order: 97,
    inSandbox: false,
    onRaceStart(race: RaceSession, ctx: WorldContext) {
      stop();
      const { raw, without, only } = ctx.params, mode = raw.get(FLAG);
      const dev = mode === 'dev' || raw.has('vegdebug'), on = mode !== '0';
      if (race.track.def.id !== 'skyline-glide' || !ctx.inCity || budgetTier(ctx.quality) === 'low' || typeof document === 'undefined') return;
      if (only || without.has(ID) || without.has('vegetation') || !ctx.services.get('vegetation') || (!on && !dev)) return;
      const my = gen, hold = ctx.params.manual || mode === 'dev' || raw.get('perf') === 'bench';
      const job = liveDriver(hold ? 20000 : 60000).then((d) => {
        const view = d?.view;
        if (my !== gen || !d || !view) return;
        const set = (show: boolean) => {
          live?.dispose();
          live = show ? new JunctionFit(d.field, () => view.snap()) : null;
          return live?.stats ?? null;
        };
        if (on) set(true);
        if (dev) win.__junction = { set, stats: () => live?.stats ?? null };
      }).catch((e) => console.warn('[junction] unavailable', e));
      if (hold) return ctx.track(job);
    },
    onRaceEnd: stop,
    dispose: stop,
  };
};
