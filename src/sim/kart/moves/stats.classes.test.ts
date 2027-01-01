import { afterEach, describe, expect, it } from 'vitest';
import { CONDITIONS, analyse, combos, conditionRun } from '../../../../tools/handling/playtest/balance';
import { runOne } from '../../../../tools/handling/playtest/run';
import { buildLoop, type Mix } from '../../../../tools/handling/playtest/worlds';
import {
  STAT_KEYS, assignKart, assignRacer, clearAssignments, combinedPoints, kartIds, kartProfile,
  racerIds, racerProfile, statBars, statsFor, statsFromPoints, type StatPoints,
} from '../classes';
import { defaultTuning } from '../tuning';

afterEach(clearAssignments);
const corr = (a: number[], b: number[]) => {
  const ma = a.reduce((x, y) => x + y) / a.length, mb = b.reduce((x, y) => x + y) / b.length;
  let ab = 0, aa = 0, bb = 0;
  a.forEach((x, i) => { ab += (x - ma) * (b[i] - mb); aa += (x - ma) ** 2; bb += (b[i] - mb) ** 2; });
  return ab / Math.sqrt(aa * bb);
};
const col = (k: 'topSpeed' | 'accel' | 'handling' | 'mass' | 'charge' | 'boostDuration') => combos().map((c) => c.stats[k] ?? 1);
const span = (v: number[]) => Math.max(...v) - Math.min(...v);

describe('stat classes', () => {
  it('covers the roster across three weights', () => {
    expect(racerIds().length).toBeGreaterThanOrEqual(8);
    expect(kartIds().length).toBeGreaterThanOrEqual(5);
    expect(new Set(racerIds().map((r) => racerProfile(r)!.weight)).size).toBe(3);
    expect(new Set(kartIds().map((r) => kartProfile(r)!.weight)).size).toBe(3);
  });

  it('matches the target spreads and trade-offs', () => {
    const at = (n: number) => statsFromPoints(Object.fromEntries(STAT_KEYS.map((k) => [k, n])) as StatPoints);
    const lo = at(1), hi = at(10), mid = at(5.5);
    expect([lo.topSpeed, hi.topSpeed, lo.accel, hi.accel, lo.handling, hi.handling]).toEqual([0.98, 1.02, 0.75, 1.25, 0.9, 1.1]);
    expect(hi.mass / lo.mass).toBeCloseTo(2);
    expect(lo.charge).toBeCloseTo(1 / 1.08);
    expect(hi.charge).toBeCloseTo(1 / 0.92);
    expect([lo.boostDuration, hi.boostDuration]).toEqual([0.94, 1.06]);
    for (const x of Object.values(mid)) expect(x).toBeCloseTo(1);
    expect(span(col('topSpeed'))).toBeGreaterThan(0.03);
    const m = col('mass');
    const v = col('topSpeed');
    expect(corr(v, m)).toBeGreaterThan(0.5);
    for (const k of ['accel', 'handling', 'charge'] as const) expect(corr(v, col(k))).toBeLessThan(-0.3);
  });

  it('gives UI bars in 0..1', () => {
    for (const c of combos()) for (const v of Object.values(statBars(c.racer, c.kart))) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('is neutral for unknown ids and accepts assignments', () => {
    const n = statsFor('nobody', 'toString');
    for (const v of Object.values(n)) expect(v).toBeCloseTo(1);
    assignRacer('newcomer', 'heavy');
    assignKart('sled', 'light');
    expect(racerProfile('newcomer')!.weight).toBe('heavy');
    expect(kartProfile('sled')!.weight).toBe('light');
    expect(statsFor('newcomer', '').mass).toBeGreaterThan(1.1);
    assignRacer('clone', 'mika');
    expect(statsFor('clone', '')).toEqual(statsFor('mika', ''));
    assignRacer('custom', { weight: 'light', stats: { speed: 6 } });
    expect(combinedPoints('custom', '').speed).toBe(6);
    assignKart('modded', { speed: 9, acceleration: -9 });
    expect(kartProfile('modded')!.stats.speed).toBe(2);
  });

  it('reads live tuning', () => {
    const t = defaultTuning();
    t.classes.stats.speedScale = [1, 1];
    expect(statsFor('boro', 'channel-gt', t).topSpeed).toBe(1);
  });

  it('lets no combo dominate lap times', () => {
    // Extremes of each stat plus a spread sample keep this quick; the full sweep runs in the playtest tool.
    const all = combos();
    const pick = new Set<number>();
    for (const k of ['topSpeed', 'accel', 'charge', 'handling', 'mass'] as const) {
      const o = all.map((_, i) => i).sort((a, b) => all[a].stats[k] - all[b].stats[k]);
      pick.add(o[0]); pick.add(o[1]); pick.add(o[o.length - 1]); pick.add(o[o.length - 2]);
    }
    // Combos that led the full sweep.
    all.forEach((c, i) => { if (['boro/channel-gt', 'mika/channel-gt', 'boro/breezeblock', 'mika/breezeblock'].includes(`${c.racer}/${c.kart}`)) pick.add(i); });
    const conds = CONDITIONS;
    const cs = conds.map((c) => buildLoop(c.course as Mix));
    const times = [...pick].map((i) => conds.map((c, j) => runOne({ ...conditionRun(c, cs[j], all[i].stats), seed: 1 }).time));
    const r = analyse(times);
    expect(r.sweep).toBe(false);
    expect(r.winners[0]).not.toBe(r.winners[3]);
    expect(r.avg[r.best]).toBeGreaterThan(0.985);
    expect(r.spread).toBeLessThan(0.02);
  }, 30000);
});
