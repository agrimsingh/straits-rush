import { describe, expect, it } from 'vitest';
import { Rng } from '../../core/rng';
import { classifyDevice, initialScale, TIER_THRESHOLDS } from './classify';
import { DynResController, dynResForTier } from './controller';
import { shedKnobs } from './shed';

const V = 1000 / 60;
function run(c: DynResController, gpu: number, fixed: number, timer: boolean, seconds: number) {
  const r = new Rng(5); let t = 0, debt = 0;
  while (t < seconds) {
    const g = (fixed + gpu * c.scale ** 2) * (0.97 + r.next() * 0.06);
    debt += Math.max(g, V); const ms = Math.max(1, Math.round(debt / V)) * V; debt = g <= V ? 0 : debt - ms;
    t += ms / 1000;
    c.push({ frameMs: ms, cpuMs: 5, submitMs: 3, gpuMs: timer ? g : null });
  }
}

describe('first race', () => {
  it('keeps M1-class machines on medium with a reduced starting scale', () => {
    expect(TIER_THRESHOLDS.medium).toBe(0.8);
    const d = classifyDevice({ renderer: 'Apple M1', width: 1440, height: 900, dpr: 2, cores: 8 });
    expect(d.tier).toBe('medium');
    expect(initialScale(d.score, 'medium')).toBeLessThan(0.9);
    expect(initialScale(d.score, 'medium')).toBeGreaterThanOrEqual(0.7);
    expect(initialScale(1.2, 'medium')).toBe(1);
    expect(initialScale(null, 'high')).toBe(1);
    expect(initialScale(0.1, 'ultra')).toBe(0.7);
  });
  for (const timer of [true, false]) it(`settles within a countdown (timer ${timer})`, () => {
    const c = new DynResController(dynResForTier('medium'));
    c.beginRace();
    run(c, 18, 6, timer, 2.5);
    expect(c.scale).toBeLessThanOrEqual(0.8);
  });
  it('sheds nothing on a healthy machine', () => {
    for (const timer of [true, false]) {
      const c = new DynResController(dynResForTier('medium'));
      c.beginRace(); run(c, 6, 4, timer, 60);
      expect([c.changes, c.shed]).toEqual([0, 0]);
    }
  });
  it('recovers promptly from a cautious estimate', () => {
    const c = new DynResController(dynResForTier('medium'));
    c.seed(0.75, 0, true); c.beginRace();
    run(c, 5, 3, true, 5);
    expect(c.scale).toBe(1);
  });
  it('keeps a reduction that worked through a later hitch without a timer', () => {
    const c = new DynResController(dynResForTier('medium'));
    c.beginRace();
    run(c, 32, 0, false, 4);
    const s = c.scale;
    expect(s).toBe(0.7);
    for (let i = 0; i < 70; i++) c.push({ frameMs: i % 2 ? 50 : 40, cpuMs: 30, submitMs: 25 });
    expect(c.scale).toBeLessThanOrEqual(s);
  });
  it('keeps ambient occlusion and reflections at the first shed level', () => {
    expect(shedKnobs(1)).toMatchObject({ ambientOcclusion: true, reflections: true });
    expect(shedKnobs(2).reflections).toBe(false);
  });
});
