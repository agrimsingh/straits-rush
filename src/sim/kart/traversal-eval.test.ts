import { describe, expect, it } from 'vitest';
import { ORIGIN, ledgeWorld } from '../../../tools/handling/lib/fixtures';
import { findNonFinite } from '../../../tools/handling/lib/fuzz';
import { GAS, Rig, playReplay, rng, type Input } from '../../../tools/handling/lib/rig';
import { Ctx } from '../../../tools/handling/lib/suite';
import { glideWorld, railWorld, rideWallWorld, straightRail, traversalFixtures } from '../../../tools/handling/lib/traversal-fixtures';
import { replays } from '../../../tools/handling/replays';
import { runEvaluation } from '../../../tools/handling/suites';
import { catchesRail, chargedJump, enter, glideRig, RAIL_DROP, railDropWorld, releaseJump, startRide, traversalSuites } from '../../../tools/handling/suites/traversal';
import { cloneKart, knockKart } from './kart';
import { defaultTuning } from './tuning';
import type { KartEventType } from './types';

const t = defaultTuning();
const TOP = t.speed.topSpeed;
const ctx = new Ctx(t, { version: '0', params: {} }, false);
const on = (id: string) => traversalSuites.find((s) => s.id === id)!.enabled!(t);
const TAP: Input = { throttle: 1, drift: true };
const tier = (r: Rig, n = 1) => r.until((q) => (q.k.ext.moveLevel ?? 0) >= n, GAS, 10);

describe('traversal evaluation', () => {
  it('switches off when the moves are disabled', () => {
    const off = defaultTuning();
    off.traversal.enabled = 0;
    const res = runEvaluation({ tuning: off, stage: 'B', record: false });
    expect(res.metrics.filter((m) => m.key.startsWith('glide.')).every((m) => m.status === 'pending')).toBe(true);
  });
});

describe.skipIf(!on('glide'))('glide', () => {
  it('needs a glide pad and ends on landing', () => {
    expect(new Rig(ledgeWorld(20), { speed: TOP, spawns: [{ ...ORIGIN, y: 20 }] }).run(3).find('glideStart')).toBeUndefined();
    const r = glideRig(ctx, 12)!;
    expect(r.until((q) => q.k.mode === 'ground', {}, 20)).not.toBeNull();
    expect(r.find('glideEnd')).toBeDefined();
    expect(r.k.pos.y).toBe(0);
  });
  it('diving covers less ground than climbing', () => {
    const reach = (pitch: number) => {
      const r = glideRig(ctx, 20)!;
      r.until((q) => q.k.mode === 'ground', { throttle: 1, pitch }, 40);
      return -r.k.pos.z;
    };
    expect(reach(1)).toBeLessThan(reach(0));
    expect(reach(0)).toBeLessThan(reach(-1));
  });
  it('turns left on positive steer', () => {
    expect(glideRig(ctx, 60)!.run(1, { throttle: 1, steer: 1 }).k.pos.x).toBeLessThan(-1);
  });
  it('ends on a knock', () => {
    const r = glideRig(ctx, 60)!;
    knockKart(r.k, 1, [], t);
    expect(r.run(0.2).k.mode).toBe('knocked');
    expect(r.run(1.2).k.mode).not.toBe('glide');
  });
});

describe.skipIf(!on('chargeJump'))('charge jump', () => {
  it('pays a boost on landing and shifts the way it was aimed', () => {
    const j = releaseJump(chargedJump(ctx.cruising())!, -1)!;
    expect(j.height).toBeGreaterThan(1);
    expect(j.left).toBeLessThan(-1);
    expect(j.boost).toBeGreaterThan(0);
  });
  it('released too early it is only a hop', () => {
    const r = ctx.cruising().run(0.4, TAP).run(1);
    expect(r.find('boostStart')).toBeUndefined();
  });
});

describe.skipIf(!on('rail'))('rail', () => {
  const world = (len: number, second?: number) => railWorld([straightRail(1, 0, 0.3, 5, len), ...(second ? [straightRail(2, second, 0.3, 5, len + 50)] : [])]);
  const ride = (len = 400, second?: number) => enter(ctx.cruising(world(len, second)), 'rail')!;
  it('follows the rail and pays out at the end', () => {
    const r = ride(80);
    r.run(1, { throttle: 1, steer: 1 });
    expect(Math.abs(r.k.pos.x)).toBeLessThan(0.05);
    expect(r.untilEvent('railEnd')).not.toBeNull();
    r.run(1.5);
    expect(r.all('boostStart').some((e) => e.source === 'rail')).toBe(true);
    expect(r.k.mode).toBe('ground');
  });
  it('catches a falling kart only nearby', () => {
    expect(catchesRail(ctx.cruising(railDropWorld(0.5), { spawns: [RAIL_DROP] }))).toBe(true);
    expect(catchesRail(ctx.cruising(railDropWorld(6), { spawns: [RAIL_DROP] }))).toBe(false);
  });
  it('works in both directions', () => {
    expect(enter(ctx.cruising(world(100), { spawns: [{ ...ORIGIN, z: -110, heading: Math.PI }] }), 'rail')).not.toBeNull();
  });
  it('hops along the same rail or across to a neighbour', () => {
    const a = ride().run(0.5).step(TAP).run(1.5);
    expect(a.k.mode).toBe('rail');
    expect(a.all('railStart')).toHaveLength(2);
    const b = ride(400, 5).run(0.5).step({ ...TAP, steer: -1 }).run(1.5);
    expect(b.k.mode).toBe('rail');
    expect(b.k.pos.x).toBeCloseTo(5, 1);
  });
});

describe.skipIf(!on('wallRide'))('wall ride', () => {
  it('rejects plain walls and head-on hits', () => {
    expect(enter(ctx.cruising(rideWallWorld(30, 6, 600, false)), 'wall', 2)).toBeNull();
    expect(startRide(ctx, 88)).toBeNull();
  });
  it('a jump off after charging pays a boost', () => {
    const r = startRide(ctx)!;
    expect(tier(r)).not.toBeNull();
    r.step(TAP).run(3);
    expect(r.find('boostStart')?.source).toBe('wall');
    expect(r.k.mode).toBe('ground');
  });
});

describe.skipIf(!traversalSuites.some((s) => s.enabled!(t)))('traversal robustness', () => {
  const moves: [string, string, KartEventType][] = [['glide', 'glide', 'glideEnd'], ['charge-jump', 'chargeJump', 'boostStart'], ['rail', 'rail', 'railEnd'], ['wall-ride', 'wallRide', 'wallRideEnd']];
  it('replays perform their moves', () => {
    for (const [name, id, e] of moves) if (on(id)) expect(playReplay(replays.find((r) => r.name === name)!).find(e), name).toBeDefined();
  });

  const starts = (): Rig[] => [
    ...(on('glide') ? [glideRig(ctx, 50)!] : []),
    ...(on('chargeJump') ? [chargedJump(ctx.cruising(), 2)!] : []),
    ...(on('rail') ? [enter(ctx.cruising(traversalFixtures.rail()), 'rail')!.run(1)] : []),
    ...(on('wallRide') ? [startRide(ctx)!.run(0.6)] : []),
  ];
  it('cloned karts continue identically mid-move', () => {
    for (const r of starts()) {
      const c = new Rig(r.s.world);
      c.s.karts[0] = cloneKart(r.k);
      for (const seg of [0, 1, 2]) for (let i = 0; i < 60; i++) {
        const inp = { throttle: 1, steer: seg === 1 ? 0.8 : 0, pitch: 0.3, drift: seg === 1 && i < 5 };
        r.step(inp);
        c.step(inp);
      }
      expect(c.k).toEqual(r.k);
    }
  });

  it('stays finite and returns to the ground under random input', () => {
    const rand = rng(5);
    for (let round = 0; round < 4; round++) {
      for (const r of starts()) {
        let inp: Input = {};
        for (let i = 0; i < 720; i++) {
          if (i % 40 === 0) inp = { throttle: rand(), brake: rand() < 0.1 ? 1 : 0, steer: rand() * 2 - 1, pitch: rand() * 2 - 1, drift: rand() < 0.5, useItem: rand() < 0.2 };
          r.step(inp);
          if (i === 300 && round % 2) knockKart(r.k, 0.8, [], t);
        }
        expect(findNonFinite(r.k)).toBeNull();
        expect(r.until((q) => q.k.mode === 'ground', GAS, 40)).not.toBeNull();
      }
    }
  });

  it('several karts sharing a glide do not break it', () => {
    if (!on('glide')) return;
    const spawns = [0, 1, 2, 3].map((i) => ({ x: i * 2.2, y: 30, z: i, heading: -0.1 }));
    const r = new Rig(glideWorld(30), { spawns, speed: TOP });
    r.run(5, spawns.map((_, i) => ({ throttle: 1, steer: i % 2 ? -0.5 : 0.5 })));
    expect(findNonFinite(r.s.karts)).toBeNull();
    expect(r.s.karts.every((k) => k.mode === 'glide' || k.mode === 'ground')).toBe(true);
  });
});
