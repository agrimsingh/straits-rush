import { describe, expect, it } from 'vitest';
import type { RouteKind } from '../../race/course';
import { fixtureCourse } from '../../race/fixtures';
import { TACTICS_TUNING } from './tuning';
import { branchCourse, createHarness, SOFT_SKILL } from './testing/harness';

const one = (kind: RouteKind, o: object = {}) => branchCourse([{ kind, at: 500, gain: 1.2, risk: 0.1, ...o }]);

describe('route choice', () => {
  for (const kind of ['shortcut', 'rail', 'wall', 'glide', 'hidden'] as RouteKind[])
    it(`takes a worthwhile ${kind} 2-3 s early`, () => {
      const h = createHarness({ course: one(kind), n: 1 });
      const c = h.put(0, 350); h.brain(0);
      h.until(() => c.route === 1, 8);
      expect(c.route).toBe(1);
      expect(h.log.routes[0].lead).toBeGreaterThanOrEqual(2);
      expect(h.log.routes[0].lead).toBeLessThanOrEqual(3.1);
      h.until(() => c.route === 0, 15);
      h.run(0.2);
      expect(c.plan!.route).toBe(0);
    });

  it('decides with enough lead when boosting faster than top speed', () => {
    const h = createHarness({ course: one('shortcut'), n: 1 });
    h.put(0, 300, 0, 1.25); h.brain(0); h.run(6);
    expect(h.log.routes[0].lead).toBeGreaterThan(2.5);
  });

  it('declines routes that are too risky or below this tier', () => {
    let h = createHarness({ course: one('shortcut', { risk: 1 }), n: 1 });
    h.put(0, 350); h.brain(0); h.run(6);
    expect(h.log.routes[0].route).toBe(0);
    h = createHarness({ course: one('hidden', { aiWeight: 0 }), n: 1 });
    h.put(0, 350); h.brain(0); h.run(6);
    expect(h.log.routes[0].route).toBe(0);
    h = createHarness({ course: one('hidden'), n: 1, tier: 'casual' });
    h.put(0, 350); h.brain(0); h.run(6);
    expect(h.log.routes[0].route).toBe(0);
  });

  it('respects capacity caps', () => {
    for (const [kind, cap, want] of [['hidden', 2, 2], ['shortcut', 2, TACTICS_TUNING.routes.capFloor]] as const) {
      const n = 12, h = createHarness({ course: one(kind, { capacity: cap }), n });
      for (let i = 0; i < n; i++) { h.put(i, 400 - (i >> 1) * 6, i % 2 ? 3 : -3); h.brain(i); }
      let peak = 0;
      h.run(9, () => { peak = Math.max(peak, h.cars.filter((c) => c.route === 1).length); });
      expect(peak).toBe(want);
    }
  });

  it('fills both sides of an alternate split, even when one is slightly faster', () => {
    for (const gain of [0, 0.4]) {
      const course = one('alternate', { gain, risk: 0 });
      let taken = 0, total = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const h = createHarness({ course, n: 12, seed });
        for (let i = 0; i < 12; i++) { h.put(i, 400 - i * 6, ((i % 4) - 1.5) * 3, 0.95); h.brain(i); }
        h.run(7);
        taken += h.log.routes.filter((r) => r.route === 1).length;
        total += h.log.routes.length;
      }
      expect(total).toBe(72);
      expect(taken / total).toBeGreaterThan(0.2);
      expect(taken / total).toBeLessThan(0.8);
    }
  });

  it('needs a boost for a boost shortcut and fires it at the trigger', () => {
    const course = one('shortcut', { boosts: 1, gain: 1.8, boostAt: 10 });
    let h = createHarness({ course, n: 1 });
    h.put(0, 350); h.brain(0); h.run(6);
    expect(h.log.routes[0].route).toBe(0);

    h = createHarness({ course, n: 1 });
    const c = h.put(0, 300); h.brain(0); h.give(0, 'kopi_boost');
    expect(h.until(() => h.log.uses.length > 0, 12)).toBe(true);
    expect(h.log.uses[0].reason).toBe('shortcut');
    expect(c.route).toBe(1);
    expect(c.s).toBeGreaterThanOrEqual(10);
    expect(c.s).toBeLessThan(13);
  });

  it('aborts before entry when the boost is lost', () => {
    for (const ack of [true, false]) {
      const h = createHarness({ course: one('shortcut', { boosts: 1 }), n: 1 });
      const c = h.put(0, 380); c.ack = ack; h.brain(0); h.give(0, 'kopi_boost');
      expect(h.until(() => c.plan!.route === 1, 5)).toBe(true);
      h.run(0.5);
      h.items.clear(0);
      h.run(0.05);
      expect(c.plan!.route).toBe(0);
      h.run(4);
      expect(c.route).toBe(0);
    }
  });

  it('accepts a driver that refuses the branch', () => {
    const h = createHarness({ course: one('shortcut'), n: 1 });
    const c = h.put(0, 380); h.brain(0);
    h.until(() => c.view.committed === 1, 5);
    c.ack = false; c.view.committed = 0;
    h.run(0.1);
    expect(c.plan!.route).toBe(0);
  });

  it('works on the fixture loop for lower tiers too', () => {
    const h = createHarness({ course: fixtureCourse('test_loop'), n: 6 });
    for (let i = 0; i < 6; i++) { h.put(i, 200 - i * 8, i % 2 ? 3 : -3); h.brain(i, SOFT_SKILL); }
    h.run(50);
    expect(h.log.routes.length).toBeGreaterThanOrEqual(12);
  });
});
