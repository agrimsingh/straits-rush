// Target times for a Clock Run, derived from the expert run behind the pacer.
import { MODES_TUNING } from '../tuning';
import type { Echo } from './echo';

export type GoalTier = 'gold' | 'silver' | 'bronze';
export interface ClockGoals {
  /** The expert run the pacer replays. */
  expert: number;
  gold: number;
  /** The pacer's own time. */
  silver: number;
  bronze: number;
  /** Pacer lap or sector times. */
  laps: number[];
}

const ms = (v: number) => Math.round(v * 1000) / 1000;

export function goalsOf(pacer: Echo): ClockGoals {
  const h = pacer.header, T = MODES_TUNING.clock.targets;
  return { expert: ms(h.time), gold: ms(h.time * Math.min(T.gold, h.stretch)), silver: ms(h.time * h.stretch), bronze: ms(h.time * Math.max(T.bronze, h.stretch)), laps: h.lapTimes.map((l) => ms(l * h.stretch)) };
}

export const tierFor = (g: ClockGoals, time: number): GoalTier | null => (time < g.gold ? 'gold' : time < g.silver ? 'silver' : time < g.bronze ? 'bronze' : null);
