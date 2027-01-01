import type { GameSystem, RaceSession, WorldContext } from '../../../core/world-types';
import { budgetTier } from '../../../perf/budgets';
import { liveDriver } from '../dense/gate';
import type { Planted } from './index';
import type { Plan } from './plan';

const ID = 'vegetation-robinson-c';
const TRACK = 'chinatown-sprint';

/** Trees and palms composed together on Maxwell Road. `?robinsonc=0` turns them off. */
export default (): GameSystem => {
  let live: Planted | null = null, gen = 0;
  const win = (typeof window === 'undefined' ? {} : window) as { __robinsonc?: unknown };
  const drop = () => { live?.dispose(); live = null; };
  const stop = () => { gen++; drop(); delete win.__robinsonc; };
  return {
    id: ID,
    // After the race dressing and the streetscape, some of whose young trees give way.
    order: 92,
    inSandbox: false,
    onRaceStart(race: RaceSession, ctx: WorldContext) {
      stop();
      const { raw, without, only } = ctx.params, debug = raw.has('vegdebug');
      if (!ctx.inCity || race.track.def.id !== TRACK || budgetTier(ctx.quality) === 'low' || typeof document === 'undefined') return;
      if (only || without.has(ID) || without.has('vegetation') || !ctx.services.get('vegetation')) return;
      const on = !['0', 'off', 'false'].includes(raw.get('robinsonc') ?? '');
      if (!on && !debug) return;
      const my = gen;
      return ctx.track((async () => {
        try {
          // Loaded on demand so other routes never pay for it.
          const [d, m, { PLAN }] = await Promise.all([liveDriver(30000), import('./index'), import('./plan')]);
          if (my !== gen || !d?.view) return;
          const set = (p: Plan | null) => {
            drop();
            if (p) live = m.replant(ctx, race, d, p);
            return live?.stats ?? null;
          };
          if (on) set(PLAN);
          if (debug) win.__robinsonc = { set, plan: PLAN, stats: () => live?.stats ?? null, veg: () => d.stats() };
        } catch (e) { console.warn(`[${ID}] disabled:`, e); }
      })());
    },
    onRaceEnd: stop,
    dispose: stop,
  };
};
