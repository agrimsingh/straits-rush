import type { GameSystem } from '../../../../core/world-types';
import { handover } from '../street-b/plan';
import { SYSTEM, fixOn, streetfix } from './plan';

/** Asks the street-race kit for open railings and low edges. Runs between the kit's claim and its build. */
export default (): GameSystem => {
  const end = () => { streetfix.on = false; };
  return {
    id: SYSTEM, order: 30, inSandbox: false,
    onRaceStart(_race, ctx) { streetfix.on = handover.on && !ctx.params.without.has(SYSTEM) && fixOn(ctx.params.raw); },
    onRaceEnd: end,
    dispose: end,
  };
};
