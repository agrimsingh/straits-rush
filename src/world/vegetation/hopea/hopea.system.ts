// Hand-fitted Hopea rows on Bayfront Avenue, skyline-glide. `?hopea=0` turns them off.
import type { GameSystem } from '../../../core/world-types';
import { budgetTier } from '../../../perf/budgets';
import { trackOf } from '../../../sim/track';
import { liveDriver } from '../dense/gate';
import { sources, TRACK } from './gate';
import type { Host } from './index';

const ID = 'vegetation-hopea';

export default (): GameSystem => {
  let host: Host | null = null, gen = 0;
  const win = (typeof window === 'undefined' ? {} : window) as { __hopea?: unknown };
  const stop = () => { gen++; host?.dispose(); host = null; delete win.__hopea; };
  return {
    id: ID,
    // After the stretch that plants these trees and before its traced daylight.
    order: 35, inSandbox: false,
    onRaceStart(race, ctx) {
      stop();
      const { raw, without, only } = ctx.params, debug = raw.has('vegdebug'), on = raw.get('hopea') !== '0';
      if (race.track.def.id !== TRACK || !ctx.inCity || typeof document === 'undefined' || budgetTier(ctx.quality) === 'low') return;
      if ((!on && !debug) || only || without.has(ID) || without.has('vegetation')) return;
      const t = trackOf(race.track), src = sources(race.root);
      if (!t || !src) return;
      const my = gen, hold = ctx.params.manual || raw.get('perf') === 'bench';
      // Loaded on demand so other tracks never pay for it.
      const job = Promise.all([import('./index'), import('./plan'), liveDriver(hold ? 15000 : 60000)])
        .then(([m, p, d]) => (my === gen ? m.build(ctx, race.root, t, d, p.PLAN, src) : null))
        .then((h) => {
          if (my !== gen) { h?.dispose(); return; }
          if (!h) return;
          host = h;
          if (!on) h.setActive(false);
          if (debug) win.__hopea = { set: (v: boolean) => h.setActive(v), stats: () => h.stats };
        }).catch((e) => { console.warn('[hopea] unavailable', e); });
      if (hold) return ctx.track(job);
    },
    lateUpdate() { host?.update(); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
