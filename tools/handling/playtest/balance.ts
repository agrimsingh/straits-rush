// Lap-time balance of racer x kart combinations.
import { kartIds, racerIds, statsFor } from '../../../src/sim/kart/classes';
import type { Tuning } from '../../../src/sim/kart/tuning';
import type { KartStats } from '../../../src/sim/kart/types';
import { DRIVERS, type DriverModel } from './driver';
import type { RunOpts } from './run';
import type { Course } from './worlds';

export interface Condition {
  name: string;
  course: string;
  driver: DriverModel;
  hitsAt: number[];
}
/** Two clean runs and two races with hits, all from a standing start. */
export const CONDITIONS: Condition[] = [
  { name: 'fast-clean', course: 'fast', driver: DRIVERS.reference, hitsAt: [] },
  { name: 'long-corners', course: 'carousel', driver: DRIVERS.reference, hitsAt: [] },
  { name: 'balanced', course: 'balanced', driver: DRIVERS.reference, hitsAt: [0.3, 0.7] },
  { name: 'technical-hits', course: 'technical', driver: DRIVERS.reference, hitsAt: [0.2, 0.5, 0.8] },
];

export function combos(t?: Tuning): { racer: string; kart: string; stats: KartStats }[] {
  return racerIds(t).flatMap((racer) => kartIds(t).map((kart) => ({ racer, kart, stats: statsFor(racer, kart, t) })));
}

export function conditionRun(c: Condition, course: Course, stats: KartStats, tuning?: Tuning): Omit<RunOpts, 'seed'> {
  return { course, driver: c.driver, hitsAt: c.hitsAt, stats, tuning, standing: true, startJitter: true };
}

export interface BalanceReport {
  /** Relative time per combo per condition (1 = mean of all combos). */
  rel: number[][];
  avg: number[];
  best: number;
  spread: number;
  winners: number[];
  /** One combo wins every condition. */
  sweep: boolean;
}

export function analyse(times: number[][]): BalanceReport {
  const nc = times[0].length;
  const mu = Array.from({ length: nc }, (_, j) => times.reduce((a, r) => a + r[j], 0) / times.length);
  const rel = times.map((r) => r.map((x, j) => x / mu[j]));
  const avg = rel.map((r) => r.reduce((a, b) => a + b, 0) / nc);
  const argmin = (v: number[]) => v.reduce((b, x, i) => (x < v[b] ? i : b), 0);
  const winners = mu.map((_, j) => argmin(rel.map((r) => r[j])));
  return { rel, avg, best: argmin(avg), spread: Math.max(...avg) - Math.min(...avg), winners, sweep: winners.every((w) => w === winners[0]) };
}
