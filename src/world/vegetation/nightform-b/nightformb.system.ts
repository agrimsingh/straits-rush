import type { GameSystem } from '../../../core/world-types';
import { liveDriver } from '../dense/gate';
import { SYSTEM, TRACK, nightformBOn } from './gate';
import type { Replanted } from './index';

/** Pruned mahogany and floodlit street trees on marina-night: the Flyer loop and the verge beside War Memorial Park. */
export default (): GameSystem => {
  let live: Replanted | null = null, gen = 0;
  const stop = () => { gen++; live?.dispose(); live = null; };
  return {
    id: SYSTEM, order: 32, inSandbox: false,
    enabled: nightformBOn,
    onRaceStart(race, ctx) {
      stop();
      const h = ctx.env.timeOfDay;
      if (race.track.def.id !== TRACK || !ctx.inCity || (h > 6.5 && h < 19)) return;
      const my = gen;
      const hold = ctx.params.manual || ctx.params.raw.get('perf') === 'bench';
      const job = Promise.all([liveDriver(hold ? 20000 : 60000), import('./index')])
        .then(([d, m]) => (d?.view && my === gen ? m.replant(d, race, hold) : null))
        .then((r) => { if (my !== gen) r?.dispose(); else live = r; })
        .catch((e) => { console.warn(`[${SYSTEM}] unavailable`, e); });
      if (hold) return ctx.track(job);
    },
    onRaceEnd: stop,
    dispose: stop,
  };
}
