/** Replays the simulation's recovery path for exhibits and tests. */
import { tuning } from '../../sim/kart/tuning';
import type { Carry } from './director';

/** Fills `o` and returns the simulated height at `t` seconds into a carry. */
export function scriptCarry(t: number, o: Carry, fromY = 0, toY = 0): number {
  const { duration, carryHeight } = tuning.recovery, cut = tuning.camera.recoverCutFrac;
  const u = Math.min(1, t / duration);
  Object.assign(o, { t, duration, cut, fromY, toY, moved: u >= cut });
  if (u < cut) return fromY + carryHeight * (u / cut);
  return toY + carryHeight * (1 - (u - cut) / (1 - cut)) ** 2;
}
