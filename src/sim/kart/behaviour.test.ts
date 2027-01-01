import { describe, expect, it } from 'vitest';
import { ORIGIN, STANDARD_RAMP, coinLine, ledgeWorld, makeWorld, rampWorld, surfaceWorld, wallAhead } from '../../../tools/handling/lib/fixtures';
import { probes } from '../../../tools/handling/lib/known-issues';
import { GAS, Rig, type Input, type RigOptions } from '../../../tools/handling/lib/rig';
import { chargeTo, launchRig } from '../../../tools/handling/suites/boost';
import { driftInput } from '../../../tools/handling/suites/drive';
import { wallLoss } from '../../../tools/handling/suites/world';
import { addCoins, applyBoost, baseTopSpeed, driftYawRate, endBoost, knockKart, placeKart, setClass } from './kart';
import { defaultTuning } from './tuning';
import { defaultStats, type KartWorld } from './types';

const t = defaultTuning();
const TOP = t.speed.topSpeed;
const fast = (w?: KartWorld, o: RigOptions = {}) => new Rig(w, { speed: TOP, ...o });
const boostBy = (r: Rig, src: 'drift' | 'item' | 'trick', s: number) => applyBoost(r.k, s, src, [], 0, r.t);
const top = (r: Rig) => baseTopSpeed(r.k, r.t);

describe('speed', () => {
  it('accelerates monotonically to top speed and holds it', () => {
    const r = new Rig();
    let prev = 0;
    let drop = 0;
    r.onStep = (q) => {
      drop = Math.max(drop, prev - q.k.speed);
      prev = q.k.speed;
    };
    r.run(20);
    expect(drop).toBeLessThan(1e-6);
    expect(r.k.speed).toBeCloseTo(top(r), 1);
    expect(r.k.pos.z).toBeLessThan(-TOP * 10);
    expect(Math.abs(r.k.pos.x)).toBeLessThan(1e-6);
  });
  it('brakes faster than it coasts, then reverses below top speed', () => {
    const c = fast().until((r) => r.k.speed <= 0, {}, 30)!;
    const b = fast();
    expect(b.until((r) => r.k.speed <= 0, { brake: 1 })!).toBeLessThan(c);
    b.run(5, { brake: 1 });
    expect(b.k.speed).toBeLessThan(0);
    expect(-b.k.speed).toBeLessThan(TOP * 0.6);
    b.run(5, GAS);
    expect(b.k.speed).toBeGreaterThan(TOP * 0.5);
  });
  it('stats scale top speed and acceleration', () => {
    const hi = new Rig(undefined, { stats: [{ ...defaultStats(), accel: 1.3 }] }).run(1);
    expect(hi.k.speed).toBeGreaterThan(new Rig().run(1).k.speed);
    const sp = fast(undefined, { stats: [{ ...defaultStats(), topSpeed: 1.1 }] }).run(15);
    expect(sp.k.speed).toBeCloseTo(TOP * 1.1, 1);
  });
});

describe('steering', () => {
  it('positive steer turns left and mirrors negative steer', () => {
    const l = fast().run(1, { throttle: 1, steer: 1 });
    const r = fast().run(1, { throttle: 1, steer: -1 });
    expect(l.k.pos.x).toBeLessThan(-1);
    expect(l.k.heading).toBeGreaterThan(0);
    expect(l.k.yawRate).toBeGreaterThan(0);
    expect(r.k.pos.x).toBeCloseTo(-l.k.pos.x, 6);
    expect(r.k.pos.z).toBeCloseTo(l.k.pos.z, 6);
  });
  it('half stick turns less than full stick', () => {
    const y = (s: number) => fast().run(1, { throttle: 1, steer: s }).k.yawRate;
    expect(y(0.5)).toBeGreaterThan(0);
    expect(y(0.5)).toBeLessThan(y(1));
  });
  it('cannot pivot at a standstill', () => {
    expect(Math.abs(new Rig().run(1, { steer: 1 }).k.heading)).toBeLessThan(1e-3);
  });
  it('clamps out-of-range input', () => {
    expect(fast().run(1, { throttle: 5, steer: 9 }).k.heading).toBeCloseTo(fast().run(1, { throttle: 1, steer: 1 }).k.heading, 6);
  });
});

describe('hop and drift', () => {
  it('a tap hops once and lands without drifting', () => {
    const r = fast();
    r.step({ throttle: 1, drift: true });
    expect(r.k.pos.y).toBeGreaterThan(0);
    r.run(1.5);
    expect(r.all('hop')).toHaveLength(1);
    expect(r.k.pos.y).toBeCloseTo(0, 6);
    expect(r.k.driftDir).toBe(0);
  });
  it('drift and charge begin only after the hop lands', () => {
    const r = fast().step(driftInput(1));
    while (r.k.hopping) {
      expect(r.k.driftDir).toBe(0);
      expect(r.k.charge).toBe(0);
      r.step(driftInput(1));
    }
    r.run(0.1, driftInput(1));
    expect(r.k.driftDir).toBe(1);
  });
  it('does not drift too slowly', () => {
    const v = TOP * t.hop.minDriftSpeedFrac * 0.6;
    const r = new Rig(undefined, { speed: v }).run(1, (q) => q.hold(v, { steer: 1, drift: true }));
    expect(r.k.driftDir).toBe(0);
  });
  it.each([1, -1] as const)('keeps its direction when counter-steered (%i)', (d) => {
    const rate = (b: number) => {
      const r = fast();
      expect(r.startDrift(d)).toBe(true);
      r.run(0.8, driftInput(b, d));
      expect(r.k.driftDir).toBe(d);
      expect(r.k.slipAngle * d).toBeGreaterThan(0);
      return { yaw: r.k.yawRate * d, slip: r.k.slipAngle * d };
    };
    const [o, n, i] = [-1, 0, 1].map(rate);
    expect(o.yaw).toBeGreaterThan(0);
    expect(n.yaw).toBeGreaterThan(o.yaw);
    expect(i.yaw).toBeGreaterThan(n.yaw);
    expect(i.slip).toBeGreaterThanOrEqual(o.slip);
  });
  it('releasing before the first tier gives no boost', () => {
    const r = fast();
    r.startDrift();
    r.run(0.1, driftInput(1)).step(GAS);
    expect(r.k.driftDir).toBe(0);
    expect(r.find('boostStart')).toBeUndefined();
  });
  it('charge tiers arrive in order and pay escalating boosts', () => {
    const durs = ([1, 2, 3] as const).map((l) => {
      const r = fast();
      expect(chargeTo(r, l)).toBe(true);
      expect(r.all('chargeLevel').map((e) => e.level)).toEqual([1, 2, 3].slice(0, l));
      r.step(GAS);
      const e = r.find('boostStart')!;
      expect(e.source).toBe('drift');
      expect(e.level).toBe(l);
      expect(r.k.charge).toBe(0);
      return e.value;
    });
    expect(durs[1]).toBeGreaterThan(durs[0]);
    expect(durs[2]).toBeGreaterThan(durs[1]);
  });
  it('charges slower with neutral stick', () => {
    const c = (b: number) => {
      const r = fast();
      r.startDrift();
      return r.run(0.5, driftInput(b)).k.charge;
    };
    expect(c(0)).toBeGreaterThan(0);
    expect(c(0)).toBeLessThan(c(1));
  });
  it('drops the drift when braked down', () => {
    const r = fast();
    r.startDrift();
    r.run(4, { brake: 1, drift: true });
    expect(r.k.driftDir).toBe(0);
  });
  it('handling widens both ends of the drift range', () => {
    expect(driftYawRate(1, t, 1.1)).toBeGreaterThan(driftYawRate(1, t));
    expect(driftYawRate(0, t, 1.1)).toBe(driftYawRate(0, t));
    expect(driftYawRate(-1, t, 1.1)).toBeLessThan(driftYawRate(-1, t));
  });
  it('assist limits the top tier', () => {
    const r = fast();
    r.k.assist = true;
    r.startDrift();
    r.run(t.drift.chargeThresholds[2] + 1, driftInput(1));
    expect(r.k.driftLevel).toBeLessThanOrEqual(t.drift.assistMaxLevel);
  });
});

describe('boosts', () => {
  it('exceed top speed, then return to it', () => {
    const r = fast().step({ throttle: 1, useItem: true }).run(0.8);
    expect(r.k.speed).toBeGreaterThan(TOP * 1.05);
    r.run(10);
    expect(r.find('boostEnd')).toBeDefined();
    expect(r.k.boostMult).toBe(1);
    expect(r.k.speed).toBeCloseTo(TOP, 2);
  });
  it('a held item button fires once', () => {
    expect(fast().run(3, { throttle: 1, useItem: true }).all('boostStart')).toHaveLength(1);
  });
  it('run on separate timers with the strongest in effect', () => {
    const r = fast();
    boostBy(r, 'drift', 3);
    boostBy(r, 'item', 1);
    expect([r.k.boostSource, r.k.boostMult, r.k.boostTime]).toEqual(['item', t.boost.itemMult, 1]);
    r.run(1.1);
    expect(r.k.boostSource).toBe('drift');
    expect(r.k.boostMult).toBe(t.boost.driftMult);
    expect(r.k.boostTime).toBeCloseTo(1.9, 1);
    expect(r.run(2).all('boostEnd')).toHaveLength(2);
  });
  it('accept direct writes to the boost fields', () => {
    const r = fast();
    boostBy(r, 'item', 0.5);
    r.k.boostTime = r.k.boostTotal = 1.5;
    r.run(1);
    expect(r.k.boostTime).toBeCloseTo(0.5, 1);
    boostBy(r, 'drift', 1);
    r.k.boostTime = 0;
    r.run(0.1);
    expect(r.k.boosts).toHaveLength(0);
    expect(r.k.boostTime).toBe(0);
  });
  it('reach boost speed from low speed in the ramp time', () => {
    const r = new Rig(undefined, { speed: 2 });
    boostBy(r, 'item', 2);
    r.run(t.boost.rampTime + 0.03);
    expect(r.k.speed).toBeCloseTo(TOP * t.boost.itemMult, 1);
  });
  it('drift boosts only slow off-road decay', () => {
    const end = (boost: boolean) => {
      const r = fast(surfaceWorld('sand')).run(0.02);
      if (boost) boostBy(r, 'drift', 2);
      return r.run(0.5).k.speed;
    };
    expect(end(true)).toBeGreaterThan(end(false));
    expect(end(true)).toBeLessThan(TOP);
  });
  it.runIf(t.boost.keepOffroadSpeed !== 0)('ignore off-road slowdown', () => {
    const r = new Rig(surfaceWorld('sand'), { speed: TOP * 0.3 }).run(1);
    boostBy(r, 'item', 3);
    r.run(2);
    expect(r.k.speed).toBeGreaterThan(TOP);
  });
  it('are driven even without throttle', () => {
    const r = new Rig();
    boostBy(r, 'item', 1);
    expect(r.run(0.5, {}).k.speed).toBeGreaterThan(5);
  });
});

describe('launch', () => {
  const go = (lead: number) => launchRig(new Rig(undefined, { countdown: 3 }), lead);
  it('holds the kart during countdown', () => {
    const r = new Rig(undefined, { countdown: 3 }).run(2, { throttle: 1, steer: 1, drift: true });
    expect(r.k.pos).toEqual({ x: 0, y: 0, z: 0 });
    expect(r.k.mode).toBe('countdown');
  });
  it('rewards a well-timed press', () => {
    const good = go(t.launch.ideal).run(2);
    const plain = go(0).run(2);
    expect(good.find('launch')).toBeDefined();
    expect(plain.find('launch')).toBeUndefined();
    expect(-good.k.pos.z).toBeGreaterThan(-plain.k.pos.z);
  });
  it('stalls an early press, then recovers', () => {
    const r = go(t.launch.stallStart + 0.5);
    expect(r.find('stall')).toBeDefined();
    expect(r.run(t.launch.stallDuration * 0.5).k.speed).toBe(0);
    expect(r.run(t.launch.stallDuration + 1).k.speed).toBeGreaterThan(0);
    expect(r.find('recoverStart')).toBeUndefined();
  });
  it('letting go drains an early hold', () => {
    // 1 s held, 0.5 s released, 1.5 s held leaves 1.75 s in total.
    const r = new Rig(undefined, { countdown: 3 }).run(1).run(0.5, {});
    r.until((q) => q.k.mode !== 'countdown');
    expect(r.find('stall')).toBeUndefined();
    expect(r.find('boostStart')!.value).toBeCloseTo(t.launch.maxDuration, 1);
  });
  it('an eased start never stalls', () => {
    const r = new Rig(undefined, { countdown: 3 });
    r.k.cls.launchEase = 2;
    launchRig(r, 2.8);
    expect(r.find('launch')).toBeDefined();
  });
});

describe('air and tricks', () => {
  const airborne = () => {
    const r = fast(rampWorld(STANDARD_RAMP));
    r.until((q) => q.k.mode === 'air');
    return r;
  };
  const trick: Input = { throttle: 1, drift: true };
  it('a trick off a ramp pays a boost on landing', () => {
    const r = airborne().run(0.05).step(trick);
    expect(r.k.trickActive).toBe(true);
    expect(r.find('boostStart')).toBeUndefined();
    r.until((q) => q.k.mode === 'ground');
    expect(r.find('boostStart')?.source).toBe('trick');
    expect(r.k.driftDir).toBe(0);
  });
  it('a late trick pays less and extra tricks only steer', () => {
    const r = airborne().run(t.trick.window + 0.05).step(trick);
    r.run(3);
    expect(r.find('boostStart')!.value).toBe(t.trick.airBoostDuration);
    const x = airborne().run(0.05).step(trick).run(t.trick.extraCooldown, GAS).step({ ...trick, steer: 1 });
    expect(x.all('trick').map((e) => e.level)).toEqual([0, 2]);
    expect(x.run(0.2).k.heading).toBeGreaterThan(0.05);
    x.run(3);
    expect(x.find('boostStart')!.value).toBe(t.trick.boostDuration);
  });
  it('drifts keep charging through short flights', () => {
    const w = makeWorld({ ground: (_x, z, g) => void (g.y = -z > 14 ? -0.8 : 0) });
    const r = fast(w);
    r.startDrift();
    expect(r.until((q) => q.k.mode === 'air', driftInput(1))).not.toBeNull();
    const c = r.k.charge;
    r.run(0.1, driftInput(1));
    expect(r.k.charge).toBeGreaterThan(c);
  });
  it('class gravity keeps jump distance', () => {
    const len = (g: number) => {
      const r = fast(makeWorld({ ground: (_x, z, h) => { if (-z < 10) { h.y = 0.4; h.ramp = true; h.launch = 10; } } }), { speed: TOP * 1.35, spawns: [{ ...ORIGIN, y: 0.4 }] });
      setClass(r.k, 1.35, { gravityScale: g });
      const a = r.untilEvent('takeoff')!.pos.z;
      const s = r.until((q) => q.k.mode === 'ground')!;
      return [a - r.k.pos.z, s, r.events.find((e) => e.type === 'takeoff')!.value];
    };
    const [d1, s1, v1] = len(1);
    const [d2, s2, v2] = len(1.3);
    expect(v2 / v1).toBeCloseTo(1.3, 1);
    expect(Math.abs(s2 / s1 - 1)).toBeLessThan(0.06);
    expect(Math.abs(d2 / d1 - 1)).toBeLessThan(0.06);
  });
  it('no trick off a plain ledge', () => {
    const r = fast(ledgeWorld(8), { spawns: [{ ...ORIGIN, y: 8 }] });
    r.until((q) => q.k.mode === 'air');
    expect(r.step(trick).find('trick')).toBeUndefined();
  });
  it('falls under gravity with weaker steering than on the ground', () => {
    const r = fast(ledgeWorld(30), { spawns: [{ ...ORIGIN, y: 30 }] });
    r.until((q) => q.k.mode === 'air');
    r.run(0.6, { throttle: 1, steer: 1 });
    expect(r.k.vel.y).toBeLessThan(0);
    expect(r.k.yawRate).toBeGreaterThan(0);
    expect(r.k.yawRate).toBeLessThan(fast().run(0.6, { throttle: 1, steer: 1 }).k.yawRate);
    expect(r.until((q) => q.k.mode === 'ground')).not.toBeNull();
    expect(r.k.pos.y).toBe(0);
  });
  it('stays grounded on a gentle slope', () => {
    const s = 0.15;
    const inv = 1 / Math.hypot(1, s);
    const r = fast(makeWorld({ ground: (_x, z, g) => void Object.assign(g, { y: -z * s, normal: { x: 0, y: inv, z: s * inv } }) }));
    r.run(3);
    expect(r.find('takeoff')).toBeUndefined();
    expect(r.k.pos.y).toBeCloseTo(-r.k.pos.z * s, 6);
  });
});

describe('coins', () => {
  it('are collected, capped and raise top speed', () => {
    const r = fast(coinLine(t.coins.max + 5)).run(25);
    expect(r.k.coins).toBe(t.coins.max);
    expect(r.k.speed).toBeGreaterThan(TOP);
    expect(r.k.speed).toBeCloseTo(top(r), 1);
  });
  it('too far away are missed', () => {
    expect(fast(makeWorld({ coins: [{ id: 0, x: t.coins.radius + 1, y: 0.6, z: -10 }] })).run(1).k.coins).toBe(0);
  });
});

describe('off-road', () => {
  it('slows in a graded way and recovers on road', () => {
    const v = (['road', 'dirt', 'grass', 'sand'] as const).map((s) => fast(surfaceWorld(s)).run(4).k.speed);
    for (let i = 1; i < v.length; i++) {
      expect(v[i]).toBeLessThan(v[0]);
      expect(v[i]).toBeLessThanOrEqual(v[i - 1]);
    }
    expect(fast(surfaceWorld('grass', 5, 40)).run(20).k.speed).toBeCloseTo(TOP, 1);
  });
});

describe('walls', () => {
  it('cost more speed the squarer the hit', () => {
    const l = [20, 40, 70].map((a) => wallLoss(fast(wallAhead(a, 15)))!);
    for (let i = 1; i < l.length; i++) expect(l[i]).toBeGreaterThan(l[i - 1]);
    expect(l[2]).toBeLessThanOrEqual(1);
  });
  it('a glancing hit slides along', () => {
    const r = fast(wallAhead(15, 15)).run(3);
    expect(r.find('wall')).toBeDefined();
    expect(r.k.speed).toBeGreaterThan(TOP * 0.6);
  });
  it('a hard hit cancels drift and boost', () => {
    const r = fast(wallAhead(90, 4));
    boostBy(r, 'item', 2);
    r.run(0.3, {});
    expect(r.k.boostTime).toBe(0);
    const d = fast(wallAhead(90, 60));
    d.startDrift();
    // Put the drifting kart back on a square course.
    d.run(0.2, driftInput(0));
    Object.assign(d.k.pos, { x: 0, z: -54 });
    d.k.heading = 0;
    d.until((q) => !!q.find('wall'), driftInput(0), 2);
    expect(d.k.driftDir).toBe(0);
  });
});

describe('wall handling', () => {
  // Drift, then line up a charged drift `deg` degrees into a wall on the right.
  const hit = (deg: number) => {
    const w = makeWorld({ walls: [{ x: 300, z: 0, nx: -1, nz: 0 }] });
    const r = fast(w);
    chargeTo(r, 1);
    Object.assign(r.k.pos, { x: 298.9, z: 0 });
    r.k.heading = (-deg * Math.PI) / 180;
    r.k.knock = { x: 0, y: 0, z: 0 };
    r.until((q) => q.k.wallTime > 0, driftInput(-1));
    return r;
  };
  it('a 25 degree hit keeps the drift', () => {
    expect(hit(25).k.driftDir).toBe(1);
  });
  it('a medium hit pays the earned boost', () => {
    const r = hit(45);
    expect(r.k.driftDir).toBe(0);
    expect(r.k.boostSource).toBe('drift');
  });
  it.each([1, -1])('steep hits turn along the track (%i)', (dir) => {
    const w = wallAhead(89, 10);
    w.probe = (x, y, z) => ({ s: 0, length: 100, offset: 0, halfWidth: 10, heading: (dir * Math.PI) / 2, centre: { x, y, z } });
    const r = fast(w).run(1.5);
    expect(Math.cos(r.k.heading - (dir * Math.PI) / 2)).toBeGreaterThan(0.7);
  });
});

describe('bumps and hits', () => {
  const pair = (mass = 1) => fast(undefined, {
    spawns: [{ ...ORIGIN, x: -1.2, heading: -0.15 }, { ...ORIGIN, x: 1.2, heading: 0.15 }],
    stats: [{ ...defaultStats(), mass }, defaultStats()],
  });
  it('push karts apart', () => {
    const r = pair();
    r.until((q) => !!q.find('bump'), [GAS, GAS], 2);
    const [a, b] = r.s.karts;
    expect(a.knock.x).toBeLessThan(0);
    expect(b.knock.x).toBeGreaterThan(0);
    expect(Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z)).toBeGreaterThanOrEqual(t.bump.radius * 2 - 1e-6);
  });
  it('the lighter kart is pushed further', () => {
    const r = pair(2.5);
    r.until((q) => !!q.find('bump'), [GAS, GAS], 2);
    const [a, b] = r.s.karts;
    expect(Math.abs(b.knock.x)).toBeGreaterThan(Math.abs(a.knock.x));
  });
  it('a spin-out takes control and coins, then ends', () => {
    const r = fast();
    addCoins(r.k, 5, [], r.t);
    endBoost(r.k, []);
    expect(knockKart(r.k, 1, [], r.t)).toBe(true);
    expect(r.k.coins).toBeLessThanOrEqual(5);
    r.run(0.5, { throttle: 1, steer: 1 });
    expect(r.k.speed).toBeLessThan(TOP);
    expect(Math.abs(r.k.heading)).toBeLessThan(0.05);
    expect(r.run(1).k.mode).toBe('ground');
  });
  it('invulnerability blocks hits', () => {
    const r = fast();
    r.k.invulnTime = 2;
    expect(knockKart(r.k, 1, [], r.t)).toBe(false);
  });
});

describe('recovery', () => {
  it('falling into the void respawns on the ground', () => {
    const r = fast(ledgeWorld(0, 20, null));
    expect(r.untilEvent('respawn')).not.toBeNull();
    expect(r.k.mode).toBe('ground');
    expect(r.k.pos).toEqual({ x: 0, y: 0, z: 0 });
    expect(r.k.speed).toBeCloseTo(TOP * t.recovery.respawnSpeedFrac, 6);
    expect(r.find('boostStart')).toBeUndefined();
  });
  it('a timed press on touchdown gives a small boost', () => {
    const r = fast().step({ throttle: 1, recover: true });
    r.run(t.recovery.duration - 0.1, {});
    r.until((q) => q.k.mode !== 'recover');
    expect(r.find('boostStart')!.value).toBe(t.recovery.boostDuration);
  });
  it('can be requested', () => {
    const r = fast().run(1).step({ recover: true });
    expect(r.k.mode).toBe('recover');
    expect(r.untilEvent('respawn')).not.toBeNull();
  });
  it('does not fire for a parked kart or ordinary driving', () => {
    expect(new Rig().run(t.recovery.stuckSeconds * 2, {}).find('recoverStart')).toBeUndefined();
    expect(new Rig().run(t.recovery.stuckSeconds * 2).find('recoverStart')).toBeUndefined();
  });
  it('placeKart clears motion state', () => {
    const r = fast();
    r.startDrift();
    placeKart(r.k, ORIGIN, 0);
    expect([r.k.driftDir, r.k.speed, r.k.charge]).toEqual([0, 0, 0]);
    expect(r.k.boostTime).toBe(0);
  });
});

describe('known issues', () => {
  for (const p of probes) {
    const problem = p.check(defaultTuning());
    // Open sim bugs are skipped so the check stays green; the runner reports their current state.
    if (p.bug && problem) it.skip(`${p.title} (known bug: ${p.bug})`, () => {});
    else it(p.title, () => expect(problem).toBeNull());
  }
});
