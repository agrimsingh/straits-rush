// Thins out repetitive race events. Physics and raw handling events are unaffected.
import type { Tuning } from '../tuning';
import { SIM_DT, type KartState } from '../types';

/**
 * Whether the reported slipstream state should now be on. Waits for a little charge before
 * announcing a wake and holds on until that charge has drained, so brief dips end quietly and
 * short gaps are bridged. A payout, knock or reset clears the charge and ends it at once.
 */
export function draftShown(k: KartState, shown: boolean, t: Tuning): boolean {
  if (shown) return k.drafting || k.draftCharge > 0;
  return k.drafting && k.draftCharge >= t.eventFilter.draftMinCharge - 1e-9;
}

/** Last reported bump with each other kart. */
export type BumpLog = Record<number, { tick: number; impact: number }>;

/** Whether to report a bump. Repeat light contacts with the same kart are held back. */
export function bumpShown(log: BumpLog, other: number, impact: number, tick: number, t: Tuning): boolean {
  const f = t.eventFilter;
  const p = log[other];
  if (p && impact < f.bumpHard && (tick - p.tick) * SIM_DT < f.bumpRepeat && impact < 2 * p.impact + 1) return false;
  log[other] = { tick, impact };
  return true;
}
