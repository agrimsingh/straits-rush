// Path-traced sun, sky and bounce light on the trees of Bayfront Avenue, skyline-glide. `?daytrace=0` turns it off.
import type { GameSystem } from '../../../core/world-types';
import { budgetTier } from '../../../perf/budgets';
import type { Host } from './host';

export default (): GameSystem => {
  let host: Host | null = null, gen = 0;
  const stop = () => { gen++; host?.dispose(); host = null; };
  return {
    id: 'vegetation-daytrace',
    // After the stretch that plants these trees.
    order: 40, inSandbox: false,
    enabled: (ctx) => typeof document !== 'undefined' && ctx.params.raw.get('daytrace') !== '0' && budgetTier(ctx.quality) !== 'low' && !ctx.params.only,
    onRaceStart(race, ctx) {
      stop();
      if (race.track.def.id !== 'skyline-glide' || !ctx.inCity) return;
      const my = gen;
      // Loaded on demand so other tracks never pay for it.
      const job = import('./host').then((m) => m.build(ctx, race.root, ctx.params.raw.get('daytrace') || 'base')).then((h) => {
        if (my !== gen) h?.dispose(); else host = h;
      }).catch((e) => { console.warn('[daytrace] unavailable', e); });
      if (ctx.params.manual || ctx.params.raw.get('perf') === 'bench') return ctx.track(job);
    },
    lateUpdate() { host?.update(); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
