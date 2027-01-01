// The planted colonnade around Supertree Grove and its food hall. The grove stretch builds it
// (`stretches/grove/build.ts`); this system fits the dense planting around it beforehand.
// `?sky.grove-1=0` turns it off.
import type { GameSystem } from '../../../../core/world-types';
import { rearrangeDense, rearrangeStands } from '../../../vegetation/dense/zones';
import { enabled } from '../../stretches/grove/span';
import { rearrange, rearrangeStand } from './canopy';
import { SYSTEM, TRACK, grove1On } from './plan';

export default (): GameSystem => {
  let undo: (() => void) | null = null;
  const stop = () => { undo?.(); undo = null; };
  return {
    // Ahead of the vegetation layer, so the kit is built once.
    id: SYSTEM, order: -20, inSandbox: false,
    onRaceStart(race, ctx) {
      stop();
      if (race.track.def.id !== TRACK || !grove1On(ctx.params.raw) || !enabled(ctx)) return;
      const a = rearrangeDense(rearrange), b = rearrangeStands(rearrangeStand);
      undo = () => { b(); a(); };
    },
    onRaceEnd: stop,
    dispose: stop,
  };
};
