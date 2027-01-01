import type { GameSystem, RaceSession, WorldContext } from '../../../core/world-types';
import { budgetTier } from '../../../perf/budgets';
import { trackOf } from '../../../sim/track';
import { liveDriver } from '../dense/gate';
import type { GardenFit, GardenPlan } from './index';
import { PLAN, TRACK } from './plan';

/**
 * Canopy over the approach to Supertree Grove, laid at race start. `?forest-canopy=0` turns it off. With `?vegdebug`
 * or `?forest-canopy=dev`, `window.__sm['forest-canopy'].set(on)` switches it in the running page.
 */
export default (): GameSystem => {
  const fix = { name: 'forest-canopy', track: TRACK, plan: PLAN };
  const ID = `vegetation-${fix.name}`;
  let live: GardenFit | null = null, gen = 0, wait = 0;
  const win = (typeof window === 'undefined' ? {} : window) as { __sm?: Record<string, unknown> };
  const stop = () => { gen++; live?.dispose(); live = null; if (win.__sm) delete win.__sm[fix.name]; };
  return {
    id: ID,
    // After the race dressing, the authored stretches and the other planting layers.
    order: 94,
    inSandbox: false,
    onRaceStart(race: RaceSession, ctx: WorldContext) {
      stop();
      const { raw, without, only } = ctx.params, flag = raw.get(fix.name), debug = raw.has('vegdebug') || flag === 'dev', on = flag !== '0';
      if (race.track.def.id !== fix.track || !ctx.inCity || budgetTier(ctx.quality) === 'low' || typeof document === 'undefined') return;
      if (only || without.has(ID) || without.has('vegetation') || !ctx.services.get('vegetation')) return;
      const t = trackOf(race.track);
      if ((!on && !debug) || !t) return;
      const my = gen, hold = ctx.params.manual || raw.get('perf') === 'bench';
      // Loaded on demand, so other tracks never fetch the garden kit.
      const job = Promise.all([liveDriver(hold ? 15000 : 60000), import('./index')]).then(([d, { GardenFit }]) => {
        if (my !== gen || !d?.view) return;
        const set = (p: GardenPlan | boolean | null = true) => {
          live?.dispose();
          live = p ? new GardenFit(ctx, d, t, p === true ? fix.plan : p, race) : null;
          return live?.stats ?? null;
        };
        if (on) set();
        if (debug) (win.__sm ??= {})[fix.name] = { set, stats: () => live?.stats ?? null, plan: fix.plan };
      }).catch((e) => console.warn(`[${fix.name}] unavailable`, e));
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
}
