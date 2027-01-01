import type { GameSystem } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { handover } from '../chinatown-d/plan';
import { SQUARE, SYSTEM, TRACK, modeOf } from './plan';

/** Runs before the Smith Street dressing, so it hands over the barriers across Kreta Ayer Square. */
export default (): GameSystem => {
  const drop = () => { handover.next = null; };
  return {
    id: `${SYSTEM}-claim`, order: 26, inSandbox: false,
    onRaceStart(race, ctx) {
      drop();
      const mode = modeOf(ctx.params.raw);
      if (!mode || !handover.kit || race.track.def.id !== TRACK || budgetTier(ctx.quality) === 'low' || ctx.params.without.has(SYSTEM)) return;
      handover.next = { end: SQUARE[1], dev: mode === 'dev', stock: [], bufs: [] };
    },
    onRaceEnd: drop,
    dispose: drop,
  };
};
