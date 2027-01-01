import type { GameSystem } from '../../../../core/world-types';
import { bakedSystem } from './index';

/** Check build of the core, only with `?bakedcore=1`. */
export default (): GameSystem => {
  const sys = bakedSystem('baked-core', () => import('./sample'), ['skyline-glide'])();
  const start = sys.onRaceStart!;
  return { ...sys, onRaceStart(race, ctx) { if (ctx.params.raw.has('bakedcore')) return start.call(sys, race, ctx); } };
};
