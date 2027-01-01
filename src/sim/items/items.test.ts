import { describe, expect, it } from 'vitest';
import { baseTopSpeed } from '../race/kart';
import { ITEMS } from './catalog';
import { GUARD_LANE, trailOffset } from './geometry';
import { Lab, course, straight } from './testing/harness';
import type { ItemId } from './types';

/** Racer 0 leads at `gap` metres ahead of racer 1. */
function duel(gap = 40, n = 2, cfg: ConstructorParameters<typeof Lab>[1] = {}) {
  const L = new Lab(n, cfg);
  L.at(0, 200 + gap).at(1, 200);
  for (let i = 2; i < n; i++) L.at(i, 60 - i);
  return L.run();
}
const drop = (L: Lab, owner = 0) => L.use(owner, 'durian_trap');

describe('inventory', () => {
  const rows = course({ main: [{ x: 0, z: 0 }, { x: 0, z: -800 }], pickups: [
    { s: 150, offset: 0, row: 0 }, { s: 152, offset: 1, row: 0 }, { s: 400, offset: 0, row: 1, double: true }] });

  it('grants once per row, rolls, gives doubles and moves slots in order', () => {
    const L = new Lab(2, { course: rows, items: { rules: { pickups: true } } });
    L.at(0, 140).at(1, 300, 6).run(0.6);
    expect(L.ev('pickup')).toHaveLength(1);
    expect(L.it(0).slots[0].roll).toBeGreaterThan(0);
    expect(L.it(0).slots[1].id).toBeNull();
    L.use(0);
    expect(L.ev('used')).toHaveLength(0);
    L.run(1.2);
    expect(L.ev('granted')).toHaveLength(1);
    L.sys.clear(0);
    L.at(0, 390).run(2.5);
    const [a, b] = L.it(0).slots.map((s) => s.id);
    expect(a && b).toBeTruthy();
    expect(L.ev('pickup')[1].value).toBe(2);
  });

  it('fires on the press edge only and respects aim', () => {
    const L = duel(300);
    L.sys.give(1, 'takraw_ball'); L.sys.give(1, 'takraw_ball');
    expect(L.sys.give(1, 'kopi_boost')).toBe(false);
    L.inp[1].useItem = true; L.inp[1].itemAim = -1;
    L.run(0.5);
    expect(L.ev('used')).toHaveLength(1);
    expect(L.ev('used')[0].value).toBe(-1);
    expect(L.ev('slotMoved')).toHaveLength(1);
    expect(L.sys.entities[0].vel.z).toBeGreaterThan(0);
  });

  it('has three charges on each variant and trails the guarding ones', () => {
    for (const d of ITEMS.filter((i) => i.charges === 3)) {
      const L = duel(300);
      L.sys.give(1, d.id);
      expect(L.it(1).slots[0].charges).toBe(3);
      expect(L.it(1).heldCount).toBe(d.guards ? 3 : 0);
      for (let i = 0; i < 3; i++) L.use(1).run(0.2);
      expect(L.ev('used')).toHaveLength(3);
      expect(L.it(1).slots[0].id).toBeNull();
    }
    expect(trailOffset('homing_kite', 0, 3).left).not.toBe(0);
  });

  it('stays off when disabled and without pickups', () => {
    const L = new Lab(2, { course: rows, items: { enabled: false } });
    expect(L.sys.give(0, 'kopi_boost')).toBe(false);
    expect(L.sys.pickups).toHaveLength(0);
    expect(new Lab(2, { course: rows }).sys.pickups).toHaveLength(0);
  });
});

describe('roles', () => {
  it('boost raises speed in line with boostGain, even off-road', () => {
    const L = duel();
    const v = baseTopSpeed(L.k(1), L.race.session.t);
    L.use(1, 'kopi_boost').run(1);
    expect(Math.abs(L.k(1).speed / v - 1.25)).toBeLessThan(0.06);
    expect(L.sys.effect(1, 'boost')).toBeTruthy();
    const E = duel(40, 2, { classId: 'expert' });
    E.use(1, 'kopi_boost');
    expect(E.sys.effect(1, 'boost')!.mult).toBeCloseTo(1 + 0.25 * E.race.speedClass.boostGain);
    const G = new Lab(1, { course: straight({ surface: 'grass' }) });
    G.run(0.1).use(0, 'kopi_boost').run(0.8);
    expect(G.k(0).speed).toBeGreaterThan(G.race.topSpeed * 1.15);
  });

  it('economy gives two coins', () => {
    const L = duel();
    L.use(1, 'guli_tin');
    expect(L.k(1).coins).toBe(2);
    expect(L.ev('coins')[0].value).toBe(2);
  });

  it('straight shot hits, bounces three times and breaks', () => {
    const L = duel(40).use(1, 'takraw_ball').run(3);
    expect(L.ev('hit', 0)[0]).toMatchObject({ target: 1, tier: 'crash', item: 'takraw_ball' });
    const W = new Lab(1, { course: straight({ edge: 'wall', halfWidth: 6 }) });
    W.follow[0] = false;
    W.at(0, 200, 0, true, 0, 0, 1.2).use(0, 'takraw_ball');
    W.at(0, 150);
    W.run(5);
    expect(W.ev('bounced')).toHaveLength(3);
    expect(W.ev('destroyed')[0].reason).toBe('wall');
  });

  it('a very fast shot cannot tunnel', () => {
    const L = duel(60, 2, { items: { rules: { tuning: { shot: { forward: 25 } } } } });
    L.use(1, 'takraw_ball').run(0.5);
    expect(L.ev('hit', 0)).toHaveLength(1);
  });

  it('seeker tracks then chases; fired backward it flies straight', () => {
    const L = duel(100).use(1, 'homing_kite', 1);
    expect(L.sys.entities[0]).toMatchObject({ kind: 'seeker', phase: 'track', target: 0 });
    expect(L.until(() => L.it(0).threats.length > 0)).toBe(true);
    expect(Math.abs(L.it(0).threats[0].bearing)).toBeGreaterThan(3);
    L.until(() => L.ev('hit', 0).length > 0); L.run(2);
    expect(L.ev('phase').map((e) => e.phase)).toEqual(['chase']);
    expect(L.ev('hit', 0)).toHaveLength(1);
    L.use(0, 'homing_kite', -1);
    expect(L.sys.entities[0].kind).toBe('shot');
  });

  it('seeker passes a bystander on its way to the target', () => {
    const L = duel(120, 3).use(1, 'homing_kite');
    L.at(2, L.race.racers[1].loc.s + 50).run(6);
    expect(L.ev('hit', 2)).toHaveLength(0);
    expect(L.ev('hit', 0)).toHaveLength(1);
  });

  it('seeker waits out a scripted transfer and strikes after landing', () => {
    const L = duel(60).use(1, 'homing_kite');
    const ext = L.race.racers[0].body.ext;
    ext.track = { ...ext.track, tr: 0 };
    L.sys.give(0, 'kopi_boost');
    expect(L.sys.canUse(0)).toBe(false);
    L.run(4);
    expect(L.ev('hit')).toHaveLength(0);
    expect(L.sys.entities).toHaveLength(1);
    ext.track.tr = -1;
    L.run(3);
    expect(L.ev('hit', 0)).toHaveLength(1);
  });

  it('seeker follows a target onto a branch and up a bridge', () => {
    const C = course({
      main: [{ x: 0, z: 0 }, { x: 0, z: -200 }, { x: 0, z: -600 }, { x: 0, z: -1200 }],
      branches: [{ id: 'b', kind: 'alternate', points: [{ x: 0, z: -200 }, { x: 40, y: 8, z: -300, halfWidth: 6 }, { x: 40, y: 8, z: -500, halfWidth: 6 }, { x: 0, z: -600 }] }],
    });
    const L = new Lab(2, { course: C });
    L.at(0, 80, 0, true, 1).at(1, 170).run();
    L.use(1, 'homing_kite');
    expect(L.until(() => L.sys.entities[0]?.route === 1)).toBe(true);
    expect(L.until(() => (L.sys.entities[0]?.pos.y ?? 0) > 7)).toBe(true);
    L.run(4);
    expect(L.ev('hit', 0)).toHaveLength(1);
  });

  it('trap drops behind or lobs ahead and spins whoever touches it', () => {
    const L = drop(duel(45)).run(2.5);
    expect(L.ev('hit', 1)[0].tier).toBe('spin');
    const F = duel(300).use(1, 'durian_trap', 1);
    const e = F.sys.entities[0];
    expect(e.phase).toBe('lob');
    expect(F.k(1).pos.z - e.landing!.z).toBeGreaterThan(25);
    expect(F.k(1).pos.z - e.landing!.z).toBeLessThan(35);
    F.run(2);
    expect(e.phase).toBe('rest');
    expect(F.ev('hit')).toHaveLength(0);
    // A racer on another level passes over it.
    F.at(0, e.s - 5, 0, true, 0, 6).run();
    F.run(0.3);
    expect(F.ev('hit')).toHaveLength(0);
  });

  it('leader attack travels, telegraphs for 2 s, strikes and nudges bystanders', () => {
    const L = new Lab(3);
    L.at(0, 500, -1.5).at(1, 200).at(2, 499, 1.5).run();
    L.use(1, 'sky_toll');
    expect(L.sys.effect(1, 'boost')).toBeTruthy();
    const e = L.sys.entities[0];
    expect(e.target).toBe(0);
    expect(L.until(() => e.phase === 'windup')).toBe(true);
    expect(e.landing).not.toBeNull();
    const t0 = L.race.time;
    L.until(() => e.phase === 'strike');
    expect(L.race.time - t0).toBeCloseTo(2, 1);
    expect(L.ev('hit', 0)[0].tier).toBe('slam');
    expect(L.ev('hit', 2)[0].tier).toBe('nudge');
    expect(L.sys.entities.some((b) => b.kind === 'burst')).toBe(true);
    L.run(2);
    expect(L.sys.entities).toHaveLength(0);
  });

  it('invincibility lasts 7 s, ignores off-road, nudges and destroys traps', () => {
    const L = duel(8).use(1, 'showtime').run(5);
    expect(L.ev('hit', 0)[0]).toMatchObject({ tier: 'nudge', target: 1, item: 'showtime' });
    expect(L.k(1).invulnTime).toBeGreaterThan(1);
    L.run(1);
    expect(L.ev('effectEnding', 1)).toHaveLength(1);
    L.run(1.5);
    expect(L.sys.effect(1, 'invincible')).toBeUndefined();
    expect(L.k(1).speedScale).toBe(1);

    const G = new Lab(1, { course: straight({ surface: 'grass' }) });
    G.run(1.5).use(0, 'showtime').run(4);
    expect(G.k(0).speed / G.race.topSpeed).toBeGreaterThan(1.12);

    const D = drop(duel(30)).run(0.1);
    D.use(1, 'showtime').run(1.5);
    expect(D.ev('blocked', 1)[0].by).toBe('showtime');
    expect(D.sys.entities).toHaveLength(0);
  });

  it('guard absorbs three shots, clears traps and eases rivals out', () => {
    const L = duel(25);
    L.use(0, 'chope_lane');
    L.sys.give(1, 'takraw_x3');
    for (let i = 0; i < 3; i++) L.use(1).run(0.4);
    L.run(1.5);
    expect(L.ev('blocked', 0).map((e) => e.value)).toEqual([2, 1, 0]);
    expect(L.sys.effect(0, 'guard')).toBeUndefined();
    expect(L.ev('hit')).toHaveLength(0);

    const D = drop(duel(30)).run(0.1).use(1, 'chope_lane').run(1.2);
    expect(D.ev('destroyed')[0].item).toBe('durian_trap');

    const P = new Lab(2);
    P.at(0, 200).at(1, 200, 2.2).use(0, 'chope_lane').run(0.5);
    expect(P.k(1).pos.x - P.k(0).pos.x).toBeLessThan(-2.5);
    expect(P.ev('hit')).toHaveLength(0);
    expect(GUARD_LANE.behind).toBeGreaterThan(0);
  });

  it('blast waits 2 s, spins the centre and nudges the edge', () => {
    const L = new Lab(3);
    L.at(0, 400, 0, false).at(1, 420, 0, false).at(2, 297, 0, false);
    L.use(2, 'ice_kacang');
    L.at(2, 200, 10, false);
    const e = L.sys.entities[0];
    L.run(1.5);
    expect(e.phase).toBe('windup');
    expect(e.reach).toBe(6);
    L.at(0, e.s + 2, 0, false).at(1, e.s + 5, 0, false);
    expect(L.until(() => L.ev('hit').length > 0, 2)).toBe(true);
    expect(e.age).toBeCloseTo(2.9, 1);
    expect(L.ev('hit', 0)[0].tier).toBe('spin');
    expect(L.ev('hit', 1)[0].tier).toBe('nudge');
    expect(L.sys.entities[0]).toMatchObject({ kind: 'burst', radius: 6, inner: 3.5 });
  });

  it('tether reels in, slingshots and nudges; with no target it boosts', () => {
    const L = duel(14).use(1, 'tow_line').run(0.4);
    const e = L.sys.entities[0];
    expect(e.phase).toBe('chase');
    expect(e.anchor).not.toBeNull();
    expect(L.sys.effect(1, 'pulling')?.other).toBe(0);
    expect(L.sys.effect(0, 'hooked')?.other).toBe(1);
    L.run(2.5);
    expect(L.ev('hit', 0)[0]).toMatchObject({ tier: 'nudge', item: 'tow_line' });
    expect(L.ev('effectStart', 1).some((x) => x.effect === 'boost')).toBe(true);

    const N = duel(200).use(1, 'tow_line');
    expect(N.sys.entities).toHaveLength(0);
    expect(N.sys.effect(1, 'boost')?.total).toBe(1);
  });
});

describe('counters', () => {
  const guarded: ItemId[] = ['durian_trap', 'takraw_ball', 'kite_x3'];
  for (const shot of ['takraw_ball', 'homing_kite'] as ItemId[])
    for (const g of guarded)
      it(`${g} trailed blocks ${shot}`, () => {
        const L = duel(30);
        L.sys.give(0, g);
        L.use(1, shot).run(3);
        expect(L.ev('hit')).toHaveLength(0);
        expect(L.ev('blocked', 0)[0].item).toBe(shot);
      });

  it('a trailed item does not cover the front', () => {
    const L = duel(20);
    L.sys.give(1, 'durian_trap');
    L.use(0, 'takraw_ball', -1).run(1);
    expect(L.ev('hit', 1)).toHaveLength(1);
  });

  it('sidestepping and clearing with a shot beat a trap', () => {
    const A = drop(duel(40));
    A.lane[1] = 5;
    A.run(3);
    expect(A.ev('hit')).toHaveLength(0);
    const B = drop(duel(30, 2, { items: { rules: { tuning: { shot: { scatterDeg: 0 } } } } })).run(0.3).use(1, 'takraw_ball').run(1.5);
    expect(B.ev('destroyed').map((e) => e.reason)).toEqual(['clash', 'clash']);
  });

  it('a last-moment jump clears the seeker', () => {
    const L = duel(30).use(1, 'homing_kite');
    L.until(() => Math.abs(L.sys.entities[0].pos.z - L.k(0).pos.z) < 8 * L.race.speedClass.scale);
    L.at(0, L.race.racers[0].loc.s, 0, true, 0, 5);
    L.run(2);
    expect(L.ev('hit')).toHaveLength(0);
  });

  it('a sharp walled corner breaks the seeker', () => {
    const w = { edge: 'wall' as const, halfWidth: 5 };
    const arc = [0, 1, 2, 3, 4, 5, 6].map((i) => { const a = (i / 6) * (Math.PI / 2); return { x: -15 + 15 * Math.cos(a), z: -200 - 15 * Math.sin(a), ...w }; });
    const C = course({ main: [{ x: 0, z: 0, ...w }, { x: 0, z: -150, ...w }, ...arc, { x: -75, z: -215, ...w }, { x: -500, z: -215, ...w }] });
    const L = new Lab(2, { course: C });
    L.at(0, 210, 3).at(1, 185).run().use(1, 'homing_kite').run(4);
    expect(L.ev('destroyed')[0]?.reason).toBe('wall');
  });

  const hunted = () => {
    const L = new Lab(3);
    L.at(0, 500).at(1, 495, 8).at(2, 200).run().use(2, 'sky_toll');
    return { L, e: L.sys.entities[0] };
  };
  for (const id of ['chope_lane', 'showtime'] as ItemId[])
    it(`${id} cancels the leader attack`, () => {
      const { L, e } = hunted();
      L.until(() => e.phase === 'windup');
      L.use(0, id).run(3);
      expect(L.ev('hit')).toHaveLength(0);
      expect(L.ev('blocked', 0)[0].by).toBe(id);
      if (id === 'chope_lane') expect(L.sys.effect(0, 'guard')).toBeUndefined();
    });

  it('only a boost in the final 0.25 s escapes the leader attack', () => {
    for (const [lead, escapes] of [[0.15, true], [0.9, false]] as const) {
      const { L, e } = hunted();
      L.until(() => e.phase === 'windup' && e.phaseT >= 1 - lead / 2);
      L.use(0, 'kopi_boost').run(2);
      expect(L.ev('hit', 0).length === 0).toBe(escapes);
    }
  });

  it('ceding the lead before lock-on passes the leader attack on', () => {
    const { L, e } = hunted();
    const first = e.target;
    const other = first === 0 ? 1 : 0;
    L.run(0.5);
    L.inp[first].throttle = 0; L.inp[first].brake = 1;
    L.run(1.5);
    expect(e.target).toBe(other);
  });

  it('leaving the frost ring avoids the blast', () => {
    const L = new Lab(2);
    L.at(0, 300, 0, false).at(1, 200, 0, false).use(1, 'ice_kacang').run(2);
    L.at(0, L.sys.entities[0].s - 12, 0, false).run(2);
    expect(L.ev('spawned')).toHaveLength(2);
    expect(L.ev('hit')).toHaveLength(0);
  });

  for (const id of ['durian_trap', 'chope_lane', 'showtime'] as ItemId[])
    it(`${id} snaps the tether`, () => {
      const L = duel(18).use(1, 'tow_line').run(0.4);
      if (id === 'durian_trap') L.sys.give(0, id); else L.use(0, id);
      L.run(1);
      expect(L.ev('blocked', 0)[0].by).toBe(id);
      expect(L.sys.effect(1, 'pulling')).toBeUndefined();
      expect(L.ev('hit')).toHaveLength(0);
    });
});
