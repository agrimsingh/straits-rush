import type { GameSystem } from '../../../core/world-types';
import type { CrowdsService } from '../../crowds/api';
import { denseHolds, liveDriver } from '../dense/gate';
import { levelOf } from '../runtime/driver';
import type { HandFit, HandPlan } from './index';

const ID = 'vegetation-handfit';
const plans = import.meta.glob<HandPlan>('./plans/*.json', { import: 'default' });

/** Hand-fitted planting beside the loaded race route, at medium quality and above. `?handfit=0` turns it off. */
export default (): GameSystem => {
  let live: HandFit | null = null, gen = 0;
  const win = (typeof window === 'undefined' ? {} : window) as { __handfit?: unknown };
  const clear = () => { live?.dispose(); live = null; };
  const stop = () => { gen++; clear(); delete win.__handfit; };
  return {
    id: ID,
    // After the race dressing and the authored stretches.
    order: 95,
    inSandbox: false,
    onRaceStart(race, ctx) {
      stop();
      const { raw, only, without } = ctx.params, load = plans[`./plans/${race.track.def.id}.json`];
      const off = raw.get('handfit') === '0', debug = raw.has('vegdebug');
      if (!ctx.inCity || !load || (off && !debug) || levelOf(ctx.quality) < 1 || typeof document === 'undefined') return;
      if (only || without.has(ID) || without.has('vegetation') || !ctx.services.get('vegetation')) return;
      const my = gen, hold = denseHolds(ctx.params);
      const job = Promise.all([liveDriver(hold ? 20000 : 60000), load(), import('./index')]).then(([d, plan, m]) => {
        const view = d?.view;
        if (my !== gen || !d || !view) return;
        const crowds = ctx.services.get<CrowdsService>('crowds');
        const apply = (p: HandPlan | null) => {
          clear();
          if (p) live = new m.HandFit(d.field, p, (id, v, x, z) => view.sizeAt(id, v, x, z), () => view.snap(),
            crowds && ((id, ring, y) => crowds.suppress(id, { ring, minY: y - 2, maxY: y + 3 })));
          return live?.shown ?? 0;
        };
        if (!off) apply(plan);
        if (debug) win.__handfit = { apply, shown: () => live?.shown ?? 0 };
      }).catch((e) => console.warn(`[${ID}] unavailable`, e));
      if (hold) return ctx.track(job);
    },
    onRaceEnd: stop,
    dispose: stop,
  };
};
