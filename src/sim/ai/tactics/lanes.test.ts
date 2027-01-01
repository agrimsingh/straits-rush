import { describe, expect, it } from 'vitest';
import type { TacticsHazard } from './hazards';
import { TACTICS_TUNING } from './tuning';
import { createHarness, straightCourse, type Harness } from './testing/harness';

const solo = (o: Parameters<typeof createHarness>[0] = {}) => {
  const h = createHarness({ n: 3, ...o });
  h.put(1, 2500, 0); h.put(2, 2600, 0);
  return h;
};
const minDist = (h: Harness, a: number, b: number, sec: number) => {
  let m = Infinity;
  h.run(sec, () => { m = Math.min(m, Math.hypot(h.cars[a].s - h.cars[b].s, h.cars[a].off - h.cars[b].off)); });
  return m;
};

describe('lane chooser', () => {
  it('follows the preferred offset when alone', () => {
    const h = solo();
    const c = h.put(0, 200, 2); h.brain(0);
    h.run(1);
    expect(c.plan!.offset).toBe(2);
    expect(c.plan!.urgency).toBe(0);
    expect(c.plan!.maxSpeed).toBe(Infinity);
  });

  it('clamps inside the corridor', () => {
    const h = solo();
    const c = h.put(0, 200, 0); c.view.preferred = 50; h.brain(0);
    h.run(0.5);
    expect(c.plan!.offset).toBeLessThanOrEqual(9 - TACTICS_TUNING.lane.inset.wall + 1e-6);
  });

  it('overtakes a slower kart without contact', () => {
    const h = solo();
    h.put(0, 200, 0, 1); h.put(1, 230, 0, 0.8); h.brain(0);
    let mode = '';
    let m = Infinity;
    h.run(8, () => { if (h.cars[0].tactics!.debug!().mode === 'pass') mode = 'pass'; m = Math.min(m, Math.hypot(h.cars[0].s - h.cars[1].s, h.cars[0].off - h.cars[1].off)); });
    expect(mode).toBe('pass');
    expect(h.cars[0].s).toBeGreaterThan(h.cars[1].s + 5);
    expect(m).toBeGreaterThan(1.9);
  });

  it('passes on the open side', () => {
    const h = solo();
    h.put(0, 200, 6.5, 1); h.put(1, 225, 6.5, 0.85); h.brain(0);
    h.run(1.2);
    expect(h.cars[0].plan!.offset).toBeLessThan(4.5);
  });

  it('follows when the road is too narrow to pass', () => {
    const h = solo({ course: straightCourse({}, 2.5) });
    h.put(0, 200, 0, 1); h.put(1, 215, 0, 0.8); h.brain(0);
    expect(minDist(h, 0, 1, 5)).toBeGreaterThan(1.9);
    expect(h.cars[0].s).toBeLessThan(h.cars[1].s);
  });

  for (const kind of ['trap', 'burst', 'blast'] as const)
    it(`steers around a ${kind}`, () => {
      const h = solo();
      h.put(0, 200, 0); h.brain(0);
      h.items.frozen = true;
      h.items.spawn(kind, kind === 'trap' ? 'durian_trap' : 'ice_kacang', 2, 260, 0.3, { radius: kind === 'burst' ? 3 : 0.8, phase: kind === 'burst' ? 'strike' : kind === 'blast' ? 'windup' : 'rest', life: 100 });
      h.until(() => h.cars[0].s >= 260, 5);
      expect(Math.abs(h.cars[0].off - 0.3)).toBeGreaterThan(kind === 'trap' ? 2 : 3.2);
    });

  it('dodges an oncoming shot and external hazards', () => {
    const hz: TacticsHazard[] = [{ id: 1, route: 0, s: 400, offset: 0, radius: 1.5 }];
    const h = solo({ tactics: { hazards: hz } });
    h.put(0, 200, 0); h.brain(0);
    h.items.spawn('shot', 'takraw_ball', 2, 280, 0, { vs: -20 });
    let hit = false;
    h.run(4, () => { if (h.race.items.events.some((e) => e.type === 'hit')) hit = true; });
    expect(hit).toBe(false);
    h.until(() => h.cars[0].s >= 400, 6);
    expect(Math.abs(h.cars[0].off)).toBeGreaterThan(2.4);
  });

  it('avoids authored hazard zones but not full-width ones', () => {
    const course = straightCourse({ features: [
      { kind: 'hazard', route: 0, s0: 260, s1: 270, offset: 0, halfWidth: 1.5 },
      { kind: 'hazard', route: 0, s0: 450, s1: 470, offset: 0, halfWidth: 9 },
    ] });
    const h = solo({ course });
    h.put(0, 200, 0); h.brain(0, { awareness: 0 });
    h.until(() => h.cars[0].s >= 265, 5);
    expect(Math.abs(h.cars[0].off)).toBeGreaterThan(2.3);
    h.until(() => h.cars[0].s >= 440, 10);
    expect(h.cars[0].plan!.urgency).toBe(0);
  });

  it('expresses spots in the line frame', () => {
    const course = straightCourse({ pickups: [{ s: 240, offset: 3, row: 0 }] });
    const h = solo({ course, nav: (n) => ({ ...n, lineOffset: (_r, s) => (s - 200) * 0.02 }) });
    const c = h.put(0, 200, 0); h.brain(0, { lineBlend: 1 });
    h.step();
    expect(c.plan!.offset).toBeCloseTo(3 - 0.8, 1);
  });

  it('ignores traps while invincible', () => {
    const h = solo();
    h.put(0, 200, 0); h.brain(0);
    h.items.addEffect(0, 'invincible', 7);
    h.items.spawn('trap', 'durian_trap', 2, 240, 0);
    h.run(1);
    expect(h.cars[0].plan!.offset).toBe(0);
  });

  it('defers to a busy driver', () => {
    const h = solo();
    const c = h.put(0, 200, 1); h.brain(0); c.view.busy = true;
    h.items.spawn('trap', 'durian_trap', 2, 220, 1);
    h.run(0.3);
    expect(c.plan!.offset).toBe(1); expect(c.plan!.urgency).toBe(0);
  });

  it('goes for pickups only with a free slot', () => {
    const course = straightCourse({ pickups: [{ s: 260, offset: 4, row: 0 }] });
    let h = solo({ course });
    h.items.autoRoll = true;
    h.put(0, 200); h.brain(0);
    h.run(3);
    expect(h.items.racers[0].slots[0].id ?? h.items.presses[0]?.id).toBeTruthy();
    h = solo({ course });
    h.put(0, 200); h.brain(0); h.give(0, 'chope_lane', 'chope_lane');
    h.run(2);
    expect(h.cars[0].off).toBe(0);
  });

  it('collects coins below the cap and takes boost pads', () => {
    const course = straightCourse({ features: [{ kind: 'boostPad', route: 0, s0: 450, s1: 455, offset: -3, halfWidth: 2 }] });
    course.world.coins = [0, 1, 2].map((i) => { const q = course.poseAt(0, 260 + i * 4, 3); return { id: i, x: q.x, y: q.y + 0.7, z: q.z }; });
    const h = solo({ course });
    h.put(0, 200); h.brain(0, {}, { greed: 0.8 });
    h.until(() => h.cars[0].s > 264, 5);
    expect(h.cars[0].off).toBeGreaterThan(2);
    h.until(() => h.cars[0].s > 452, 10);
    expect(h.cars[0].off).toBeLessThan(-1.5);
    const g = solo({ course });
    g.put(0, 200).r.kart.coins = 10; g.brain(0);
    g.run(2.5);
    expect(g.cars[0].off).toBe(0);
  });

  it('tucks into a slipstream and pulls out when it pays off', () => {
    const h = solo();
    h.put(0, 200, 0); h.put(1, 212, 2.5); const c = h.brain(0, { slipstream: 1 });
    h.run(1.5);
    expect(c.tactics!.debug!().mode).toBe('draft');
    expect(c.off).toBeCloseTo(2.5, 0);
    Object.assign(c.r.kart, { boostTime: 1.3, boostMult: 1.15, boostSource: 'draft' });
    h.run(0.3);
    expect(c.tactics!.debug!().mode).toBe('pass');
  });

  it('does not zig-zag around a symmetric obstacle', () => {
    const h = solo();
    const c = h.put(0, 200, 0); h.brain(0);
    h.items.spawn('trap', 'durian_trap', 2, 260, 0);
    h.items.spawn('trap', 'durian_trap', 2, 275, 0);
    let side = 0, flips = 0;
    h.until(() => { const d = c.plan!.offset; if (Math.abs(d) > 0.5) { if (side && Math.sign(d) !== side) flips++; side = Math.sign(d); } return c.s > 280; }, 5);
    expect(side).not.toBe(0);
    expect(flips).toBe(0);
  });
});
