import { describe, expect, it } from 'vitest';
import { canAttack, createCtx } from './context';
import { TACTICS_TUNING as T } from './tuning';
import { branchCourse, createHarness, straightCourse } from './testing/harness';

function duel(seed = 1, gap = 50, course = straightCourse({ pickups: [{ s: 1100, offset: 0, row: 0 }] })) {
  const h = createHarness({ n: 2, seed, course });
  h.put(0, 600 + gap, 0, 0.9);
  h.put(1, 600, 0, 0.9);
  h.brain(1);
  return h;
}
const used = (h: ReturnType<typeof duel>, max: number) => h.until(() => h.log.uses.length > 0, max);

describe('combat pacing', () => {
  it('staggers attacks over several seconds', () => {
    const times = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => {
      const h = duel(seed), t = h.race.time;
      h.give(1, 'homing_kite');
      used(h, 12);
      return h.log.uses[0].time - t;
    });
    expect(Math.max(...times) - Math.min(...times)).toBeGreaterThan(2);
  });

  it('keeps its distance from a rival hit recently, whatever the skill', () => {
    const h = duel();
    h.step();
    h.items.addEffect(0, 'stunned', 0.05);
    const t = h.race.time;
    h.give(1, 'homing_kite');
    h.run(14, () => h.put(0, h.cars[1].s + 40, 0, 0.9));
    expect(h.log.uses[0].time - t).toBeGreaterThanOrEqual(T.items.minGrace - 0.1);
  });

  it('spaces charges of one salvo', () => {
    const h = duel(2, 40);
    h.items.frozen = true;
    h.give(1, 'kite_x3');
    h.run(20);
    expect(h.log.uses.length).toBeGreaterThan(1);
    expect(h.log.uses[1].time - h.log.uses[0].time).toBeGreaterThanOrEqual(T.items.salvoMin - 0.01);
  });

  it('sometimes throws a straight shot wide', () => {
    let wide = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const h = duel(seed, 40);
      h.put(0, 640, 7, 0.9);
      h.put(1, 600, -2, 0.9);
      h.cars[1].skill.accuracy = 0.2;
      h.give(1, 'takraw_ball');
      used(h, 10);
      if (h.log.uses[0]?.reason === 'wide') wide++;
    }
    expect(wide).toBeGreaterThan(1);
  });

  it('raises a guard early against a seeker', () => {
    const h = duel();
    h.give(1, 'chope_lane');
    h.items.pinned.set(1, [{ entity: 9, item: 'homing_kite', kind: 'seeker', from: 0, eta: 1.8, distance: 25, bearing: Math.PI }]);
    expect(used(h, 1)).toBe(true);
  });

  it('starts avoiding a trap well ahead', () => {
    const h = duel(1, 900);
    const c = h.cars[1];
    h.items.spawn('trap', 'durian_trap', 0, c.s + h.race.topSpeed * 0.9 * 2.1, 0);
    h.run(0.15);
    expect(Math.abs(c.plan!.offset)).toBeGreaterThan(1);
  });
});

describe('shortcut boosts', () => {
  const course = (aiWeight = 1) => branchCourse([{ kind: 'shortcut', at: 900, gain: 1.2, risk: 0.05, boosts: 1, aiWeight }]);

  it('saves a single boost from far out', () => {
    const h = createHarness({ course: course(), n: 1 });
    const c = h.put(0, 900 - h.race.topSpeed * 15); h.brain(0);
    h.give(0, 'kopi_boost');
    h.until(() => h.log.uses.length > 0, 25);
    expect(h.log.uses[0].reason).toBe('shortcut');
    expect(c.route).toBe(1);
  });

  it('clears the front item to free a reserve boost', () => {
    const h = createHarness({ course: course(), n: 1 });
    h.put(0, 900 - h.race.topSpeed * 9); h.brain(0);
    h.give(0, 'chope_lane', 'kopi_boost');
    h.until(() => h.log.uses.length > 1, 20);
    expect(h.log.uses.map((u) => u.reason)).toEqual(['dump', 'shortcut']);
  });

  it('counts a boost whose roll ends before the split', () => {
    const h = createHarness({ course: course(), n: 1 });
    h.put(0, 900 - h.race.topSpeed * 3.2); h.brain(0);
    h.give(0, 'kopi_boost');
    const slot = h.race.items.racers[0].slots[0];
    slot.roll = slot.rollTotal = 1.2;
    h.until(() => h.log.routes.length > 0, 2);
    expect(slot.roll).toBeGreaterThan(0);
    h.run(3);
    expect(h.log.routes.map((q) => [q.route, q.abort])).toEqual([[1, false]]);
  });

  it('considers a second split soon after declining the first', () => {
    const two = branchCourse([{ kind: 'shortcut', at: 900, gain: 1.2, risk: 0.05, boosts: 1, aiWeight: 1 }, { kind: 'shortcut', at: 1010, gain: 1.2, risk: 0.05, boosts: 1, aiWeight: 1, side: -1 }]);
    const h = createHarness({ course: two, n: 1 });
    h.put(0, 900 - h.race.topSpeed * 3.2); h.brain(0);
    h.until(() => h.log.routes.length > 0, 2);
    h.give(0, 'kopi_boost');
    h.until(() => h.log.routes.length > 1, 6);
    expect(h.log.routes.map((q) => q.route)).toEqual([0, 2]);
  });

  it('takes lightly weighted shortcuts', () => {
    let n = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const h = createHarness({ course: course(0.2), n: 1, seed });
      h.put(0, 760); h.brain(0); h.give(0, 'kopi_boost'); h.run(7);
      if (h.log.routes[0].route === 1) n++;
    }
    expect(n).toBeGreaterThan(3);
  });
});

describe('fair finishes and skill', () => {
  it('holds deliberate attacks on a rival about to finish', () => {
    const h = duel();
    h.step();
    const r = h.race.racers[0], ctx = createCtx(h.race, { course: h.race.course } as never);
    r.dist = h.race.totalDist - h.race.topSpeed * 20;
    expect(canAttack(ctx, r, 1)).toBe(true);
    r.dist = h.race.totalDist - h.race.topSpeed;
    expect(canAttack(ctx, r, 1, true)).toBe(false);
  });

  it('weaker racers save fewer boosts for a shortcut', () => {
    const course = branchCourse([{ kind: 'shortcut', at: 900, gain: 1.2, risk: 0.05, boosts: 1, aiWeight: 1 }]);
    const saved = (p: number) => {
      let n = 0;
      for (let seed = 1; seed <= 8; seed++) {
        const h = createHarness({ course, n: 1, seed });
        h.put(0, 900 - h.race.topSpeed * 15); h.brain(0);
        h.cars[0].skill.boostShortcut = p;
        h.give(0, 'kopi_boost');
        h.until(() => h.log.uses.length > 0, 25);
        if (h.log.uses[0]?.reason === 'shortcut') n++;
      }
      return n;
    };
    expect(saved(0.3)).toBeLessThan(saved(1));
  });
});
