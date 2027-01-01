import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ITEMS } from '../../items/catalog';
import type { ItemDef, ItemId, ItemRole, Threat } from '../../items/types';
import { TACTICS_TUNING } from './tuning';
import { createHarness, straightCourse, type Harness } from './testing/harness';

// Single decisions are checked without the pacing of a full field, which balance.test.ts covers.
const live = { ...TACTICS_TUNING.items };
beforeAll(() => { Object.assign(TACTICS_TUNING.items, { staggerMin: 0, staggerMax: 0.3, salvoMin: 0.4, salvoMax: 0.6, packGap: 0, guardMid: 0, guardMidSeeker: 0, guardPlace: 3, trapClose: 1, trapChaser: 1, backGap: 1, shotMinTime: 0.2, blastMin: 0, minGrace: 0, graceScale: 1 }); });
afterAll(() => { Object.assign(TACTICS_TUNING.items, live); });

/** Racer 4 (me) in fifth, with a rival `gap` metres ahead and one `back` behind. */
function mid(gap = 40, back = 300, o: Parameters<typeof createHarness>[0] = {}): Harness {
  const h = createHarness({ n: 6, ...o });
  for (let i = 0; i < 3; i++) h.put(i, 2000 - i * 100, 0, 0.9);
  h.put(3, 600 + gap, 0, 0.9);
  h.put(4, 600, 0, 0.9);
  h.put(5, 600 - back, 0, 0.9);
  h.brain(4);
  return h;
}
const threat = (o: Partial<Threat> = {}): Threat => ({ entity: 99, item: 'homing_kite', kind: 'seeker', from: 5, eta: 0.9, distance: 15, bearing: Math.PI, ...o });
const used = (h: Harness, max: number) => h.until(() => h.log.uses.length > 0, max);
/** Pin item definitions to the v0 table so these tests don't move with catalogue tuning. */
const PIN: Partial<Record<ItemRole, Partial<ItemDef>>> = {
  boost: { aim: 1, guards: false, range: 0, duration: 1.5, value: 0.9 },
  straight_projectile: { aim: 1, guards: true, range: 70, value: 0.5 },
  homing_projectile: { aim: 1, guards: true, range: 150, value: 1 },
  trap: { aim: -1, guards: true, range: 30, value: 0.3 },
  leader_attack: { aim: 1, guards: false, range: 9999, value: 2.5 },
  invincibility: { aim: 1, guards: false, range: 0, duration: 7, value: 1.8 },
  defense: { aim: 1, guards: false, range: 6, duration: 4, value: 0.8, hitTier: null },
  economy: { aim: 1, guards: false, range: 0, value: 0.4 },
  area_blast: { aim: 1, guards: false, range: 35, value: 0.8 },
  tether: { aim: 1, guards: false, range: 60, value: 1 },
};
const defs = new Map<ItemId, ItemDef>(ITEMS.map((d) => [d.id, { ...d, ...PIN[d.role] }]));
const pinned: Parameters<typeof createHarness>[0] = { tactics: { defOf: (id) => defs.get(id)! } };
const M = (gap?: number, back?: number, o = {}) => mid(gap, back, { ...pinned, ...o });

describe('item roles', () => {
  it('boost: fires on a straight, waits in bends, recovers after a hit', () => {
    let h = M();
    h.give(4, 'kopi_boost');
    expect(used(h, 3)).toBe(true);
    expect(h.log.uses[0].reason).toBe('straight');
    h = M(40, 300, { nav: (n: object) => ({ ...n, straightAhead: () => 5 }) });
    h.give(4, 'kopi_boost');
    expect(used(h, 4)).toBe(false);
    h.items.clear(4); h.give(4, 'kopi_boost');
    h.cars[4].r.kart.speed = 5;
    h.items.hit(4, 5);
    expect(used(h, 3)).toBe(true);
    expect(h.log.uses[0].reason).toBe('recover');
  });

  it('boost: spaces out multiple charges', () => {
    const h = M();
    h.give(4, 'kopi_x3');
    h.run(6);
    expect(h.log.uses.length).toBe(3);
    expect(h.log.uses[1].time - h.log.uses[0].time).toBeGreaterThan(1.2);
  });

  it('straight projectile: forward at a lined-up rival, backward at a tailgater', () => {
    let h = M(30);
    h.give(4, 'takraw_ball');
    expect(used(h, 3)).toBe(true);
    expect(h.log.uses[0]).toMatchObject({ aim: 1, target: 3 });
    h = M(300, 18);
    h.brain(4, {}, { aggression: 0 });
    h.give(4, 'takraw_ball');
    expect(used(h, 4)).toBe(true);
    expect(h.log.uses[0]).toMatchObject({ aim: -1, target: 5 });
  });

  it('homing projectile: fires at the racer ahead in range only', () => {
    let h = M(50);
    h.give(4, 'homing_kite');
    expect(used(h, 3)).toBe(true);
    expect(h.log.uses[0]).toMatchObject({ aim: 1, target: 3, reason: 'attack' });
    h = M(250);
    h.give(4, 'homing_kite');
    expect(used(h, 5)).toBe(false);
  });

  it('trap: drops behind for a chaser or inside a trap zone', () => {
    let h = M(300, 18);
    h.give(4, 'durian_trap');
    expect(used(h, 3)).toBe(true);
    expect(h.log.uses[0]).toMatchObject({ aim: -1, target: 5 });
    h = M(300, 100, { course: straightCourse({ features: [{ kind: 'trapZone', route: 0, s0: 640, s1: 700, offset: 0, halfWidth: 9 }] }) });
    h.give(4, 'durian_trap');
    expect(used(h, 5)).toBe(true);
    expect(h.log.uses[0].reason).toBe('zone');
  });

  it('leader attack: used after a short delay', () => {
    const h = M(300);
    const t = h.race.time;
    h.give(4, 'sky_toll');
    expect(used(h, 6)).toBe(true);
    expect(h.log.uses[0].time - t).toBeGreaterThanOrEqual(1);
    expect(h.log.uses[0].target).toBe(0);
  });

  it('invincibility: used soon, even alone', () => {
    for (const gap of [40, 400]) {
      const h = M(gap);
      h.give(4, 'showtime');
      expect(used(h, 6)).toBe(true);
      expect(['crowd', 'timed']).toContain(h.log.uses[0].reason);
    }
  });

  it('defense: held until a threat arrives, then counters', () => {
    const h = M(200);
    h.give(4, 'chope_lane');
    expect(used(h, 6)).toBe(false);
    h.items.pinned.set(4, [threat({ eta: 3 })]);
    expect(used(h, 0.5)).toBe(false);
    h.items.pinned.set(4, [threat({ eta: 0.8 })]);
    expect(used(h, 0.5)).toBe(true);
    expect(h.log.uses[0].reason).toBe('counter');
  });

  it('economy: cashes in at once below the cap, holds at the cap', () => {
    let h = M();
    h.give(4, 'guli_tin');
    expect(used(h, 1)).toBe(true);
    h = M();
    h.cars[4].r.kart.coins = 10;
    h.give(4, 'guli_tin');
    expect(used(h, 3)).toBe(false);
  });

  it('area blast: lobbed forward or dropped behind', () => {
    let h = M(20, 300);
    h.give(4, 'ice_kacang');
    expect(used(h, 3)).toBe(true);
    expect(h.log.uses[0]).toMatchObject({ aim: 1, target: 3 });
    h = M(300, 20);
    h.give(4, 'ice_kacang');
    expect(used(h, 3)).toBe(true);
    expect(h.log.uses[0]).toMatchObject({ aim: -1, target: 5 });
  });

  it('tether: hooks a rival ahead and skips shielded ones', () => {
    let h = M(40);
    h.give(4, 'tow_line');
    expect(used(h, 3)).toBe(true);
    expect(h.log.uses[0]).toMatchObject({ target: 3, reason: 'attack' });
    h = M(40);
    h.items.addEffect(3, 'guard', 30);
    h.give(4, 'tow_line');
    expect(used(h, 4)).toBe(false);
  });

  it('covers every role in the live catalogue', () => {
    const roles = new Set(ITEMS.map((d) => d.role));
    expect(roles.size).toBe(Object.keys(PIN).length);
    for (const role of roles) {
      const h = mid(30, 20);
      h.cars[4].skill.maxHold = 3;
      h.give(4, ITEMS.find((d) => d.role === role)!.id);
      expect(used(h, 12), role).toBe(true);
    }
  });

  it('reads guards, aim and range from the definition', () => {
    const custom = (patch: Partial<ItemDef>) => ({ tactics: { defOf: (id: ItemId) => ({ ...defs.get(id)!, ...patch }) } });
    const h = mid(300, 15, custom({ role: 'trap', aim: -1 }));
    h.give(4, 'guli_tin');
    h.cars[4].r.kart.coins = 10;
    expect(used(h, 3)).toBe(true);
    expect(h.log.uses[0]).toMatchObject({ role: 'trap', aim: -1 });
    const g = mid(60, 300, custom({ range: 20 }));
    g.give(4, 'homing_kite');
    expect(used(g, 4)).toBe(false);
  });
});

describe('item policy', () => {
  it('emits single-tick presses', () => {
    const h = M(40);
    h.give(4, 'takraw_x3', 'guli_tin');
    let prev = false, n = 0;
    h.run(14, () => {
      const u = h.cars[4].input.useItem;
      expect(u && prev).toBe(false);
      if (u) { n++; expect([1, -1]).toContain(h.cars[4].input.itemAim); }
      prev = u;
    });
    expect(n).toBeGreaterThan(1);
    expect(h.items.presses.length).toBe(n);
  });

  it('counters with a non-guarding projectile and keeps trailing guards', () => {
    const d = (id: ItemId) => ({ ...defs.get(id)!, guards: false });
    let h = mid(300, 300, { tactics: { defOf: d } });
    h.give(4, 'takraw_ball');
    h.items.pinned.set(4, [threat({ eta: 0.7 })]);
    expect(used(h, 1)).toBe(true);
    expect(h.log.uses[0]).toMatchObject({ aim: -1, reason: 'counter' });
    h = M(50);
    h.give(4, 'homing_kite');
    h.items.pinned.set(4, [threat()]);
    expect(used(h, 4)).toBe(false);
  });

  it('dodges a leader attack with a last-moment boost', () => {
    const h = M(40, 300, { nav: (n: object) => ({ ...n, straightAhead: () => 0 }) });
    h.give(4, 'kopi_boost');
    const th = threat({ kind: 'hunter', item: 'sky_toll', eta: 1.5 });
    h.items.pinned.set(4, [th]);
    h.until(() => { th.eta -= 1 / 120; return h.log.uses.length > 0; }, 2);
    expect(h.log.uses[0].reason).toBe('dodge');
    expect(th.eta).toBeLessThan(0.5);
  });

  const leader = (o = {}) => {
    const h = createHarness({ n: 3, ...pinned, ...o });
    h.put(0, 600, 0, 0.9); h.put(1, 590, 0, 0.9); h.put(2, 300, 0, 0.9);
    h.brain(0);
    return h;
  };

  it('keeps a guard when leading', () => {
    for (const id of ['durian_trap', 'takraw_ball', 'homing_kite', 'chope_lane'] as ItemId[]) {
      const h = leader();
      h.cars[0].skill.maxHold = 5;
      h.give(0, id);
      expect(used(h, 10), id).toBe(false);
    }
  });

  it('dumps a cheap front item before a pickup row', () => {
    const course = straightCourse({ pickups: [{ s: 800, offset: 0, row: 0 }] });
    const h = M(400, 400, { course });
    h.give(4, 'durian_trap', 'homing_kite');
    expect(used(h, 10)).toBe(true);
    expect(h.log.uses[0].reason).toBe('dump');
    expect(h.cars[4].s).toBeLessThan(800);
    expect(h.cars[4].s).toBeGreaterThan(740);
  });

  it('spends everything before the finish', () => {
    for (const id of ['takraw_ball', 'durian_trap', 'homing_kite', 'chope_lane', 'ice_kacang', 'tow_line'] as ItemId[]) {
      const h = createHarness({ n: 1, ...pinned });
      h.put(0, h.race.course.finishP - 150, 0, 0.9);
      h.brain(0);
      h.give(0, id);
      h.until(() => h.cars[0].s >= h.race.course.finishP, 10);
      expect(h.log.uses.length, id).toBe(1);
    }
  });

  it('times out idle items', () => {
    for (const id of ['takraw_ball', 'durian_trap', 'homing_kite', 'chope_lane', 'ice_kacang'] as ItemId[]) {
      const h = M(400, 400);
      h.cars[4].skill.maxHold = 5;
      h.give(4, id);
      expect(used(h, 8), id).toBe(true);
      expect(h.log.uses[0].reason).toBe('timeout');
    }
  });

  it('gives recently hit rivals grace', () => {
    const h = M(50, 300);
    h.cars[4].skill.grace = 4;
    h.run(0.1);
    h.items.hit(3, 2);
    h.items.racers[3].effects = [];
    h.step();
    h.items.addEffect(3, 'stunned', 0.05);
    h.give(4, 'homing_kite');
    expect(used(h, 3.8)).toBe(false);
    h.put(3, h.cars[4].s + 40, 0, 0.9);
    expect(used(h, 2)).toBe(true);
  });

  it('does not stack two attacks on one target', () => {
    const h = M(300, 20);
    h.give(4, 'durian_trap');
    h.brain(3);
    h.put(3, h.cars[5].s + 22, 2, 0.9);
    h.give(3, 'durian_trap');
    h.items.frozen = true;
    h.run(2.2);
    expect(h.log.uses.filter((u) => u.target === 5).length).toBe(1);
  });

  it('treats human and AI targets identically', () => {
    const play = (human: boolean) => {
      const h = M(30, 20);
      if (human) for (const i of [3, 5]) h.cars[i].r.entrant.controller = 'human';
      h.give(4, 'takraw_x3', 'homing_kite');
      h.run(10);
      return JSON.stringify(h.log.uses);
    };
    expect(play(true)).toBe(play(false));
    expect(play(true).length).toBeGreaterThan(2);
  });
});
