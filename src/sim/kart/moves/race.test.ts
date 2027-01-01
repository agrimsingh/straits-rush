import { describe, expect, it } from 'vitest';
import { applyBoost, createKart, isBoosting, knockKart, placeKart, setClass, startRecovery, stepKart, type KartMove } from '../kart';
import { createSession, stepSession, type KartSession } from '../session';
import { flatWorld } from '../test-world';
import { defaultTuning } from '../tuning';
import {
  SIM_HZ, headingOf, neutralInput, wrapAngle,
  type KartEvent, type KartInput, type KartState, type KartWorld, type SurfaceKind,
} from '../types';
import { raceFieldMoves, raceMoves } from './race';
import { draftDistance } from './race/draft';

const inp = (o: Partial<KartInput> = {}): KartInput => ({ ...neutralInput(), throttle: 1, ...o });

/** Flat world; `at` receives distance travelled north (heading 0). */
function world(at: (fwd: number) => SurfaceKind, bounds = Infinity): KartWorld {
  const w = flatWorld(bounds);
  const base = w.ground;
  w.ground = (x, y, z, up, out) => {
    const g = base(x, y, z, up, out)!;
    g.surface = at(-z);
    return g;
  };
  return w;
}
const all = (s: SurfaceKind) => world(() => s);
const ticks = (s: number) => Math.round(s * SIM_HZ);

function solo(w: KartWorld, speed = 28, moves: KartMove[] = raceMoves) {
  const t = defaultTuning();
  const k = createKart(0, { x: 0, y: 0, z: 0, heading: 0 });
  placeKart(k, { x: 0, y: 0, z: 0, heading: 0 }, speed);
  const events: KartEvent[] = [];
  const run = (sec: number, i: Partial<KartInput> = {}) => {
    const c = inp(i);
    for (let n = 0; n < ticks(sec); n++) stepKart(k, c, w, events, t, moves);
  };
  return { k, t, events, run };
}
const boosts = (ev: KartEvent[], src: string) => ev.filter((e) => e.type === 'boostStart' && e.source === src);

describe('race moves on plain road', () => {
  it('leave a lone kart bit-identical', () => {
    const w = flatWorld(150);
    const a = solo(w), b = solo(w, 28, []);
    const script: [number, Partial<KartInput>][] = [
      [1, { steer: 0.4 }], [2, { steer: 1, drift: true }], [1, {}], [0.2, { drift: true }], [3, { steer: -0.2 }], [1, { throttle: 0, brake: 1 }],
    ];
    for (const [s, i] of script) {
      a.run(s, i);
      b.run(s, i);
      expect(a.k).toStrictEqual(b.k);
    }
    expect(a.events).toStrictEqual(b.events);
  });

  it('leave far-apart karts untouched in the field step', () => {
    const s = createSession(flatWorld(), [{ x: 0, y: 0, z: 0, heading: 0 }, { x: 0, y: 0, z: -80, heading: 0 }]);
    s.karts.forEach((k) => placeKart(k, { ...k.pos, heading: 0 }, 28));
    const before = JSON.stringify(s.karts);
    for (const f of raceFieldMoves) f.step(s);
    expect(JSON.stringify(s.karts)).toBe(before);
    expect(s.events).toHaveLength(0);
  });
});

describe('boost pads', () => {
  const pad = world((f) => (f > 5 && f < 25 ? 'boostPad' : 'road'));

  it('ignores crossings against the pad direction', () => {
    const count = (heading: number) => {
      const w = all('boostPad');
      const base = w.ground;
      w.ground = (...a) => Object.assign(base(...a)!, { heading });
      const d = solo(w);
      d.run(0.3);
      return boosts(d.events, 'pad').length;
    };
    expect(count(Math.PI)).toBe(0);
    expect(count(1)).toBe(1);
  });

  it('boosts once and holds for the full duration after leaving', () => {
    const r = solo(pad);
    while (r.k.surface !== 'boostPad') r.run(1 / SIM_HZ);
    expect(r.k.boostSource).toBe('pad');
    expect(r.k.boostMult).toBeCloseTo(r.t.boost.padMult);
    while (r.k.surface === 'boostPad') {
      expect(r.k.boostTime).toBeCloseTo(r.t.boost.padDuration);
      r.run(1 / SIM_HZ);
    }
    r.run(r.t.boost.padDuration - 0.1);
    expect(isBoosting(r.k)).toBe(true);
    expect(r.k.speed).toBeGreaterThanOrEqual(r.t.speed.topSpeed * r.t.boost.padMult - 0.1);
    r.run(0.2);
    expect(isBoosting(r.k)).toBe(false);
    expect(boosts(r.events, 'pad')).toHaveLength(1);
    expect(r.k.ext).toStrictEqual({});
  });

  it('fires again on the next pad and keeps a longer boost', () => {
    const r = solo(world((f) => ((f > 5 && f < 10) || (f > 100 && f < 105) ? 'boostPad' : 'road')));
    applyBoost(r.k, 2.5, 'drift', r.events, 3, r.t);
    r.run(0.3);
    expect(r.k.boostSource).toBe('pad');
    expect(Math.max(...(r.k.boosts ?? []).map((b) => b.time), r.k.boostTime)).toBeGreaterThan(2);
    r.run(4);
    expect(boosts(r.events, 'pad')).toHaveLength(2);
  });

  it('ignores karts flying over it', () => {
    const r = solo(all('boostPad'));
    r.k.mode = 'air';
    r.k.pos.y = 10;
    r.run(0.3);
    expect(boosts(r.events, 'pad')).toHaveLength(0);
    r.run(1);
    expect(boosts(r.events, 'pad')).toHaveLength(1);
  });

  it('eases toward an authored pad heading and ignores stale or absent ones', () => {
    const w = all('boostPad');
    const base = w.ground;
    w.probe = (x, y, z) => ({ s: 0, length: 100, offset: 0, halfWidth: 8, heading: 0, centre: { x, y, z } });
    w.ground = (x, y, z, up, out) => {
      const g = base(x, y, z, up, out)!;
      if (x > -50) g.heading = 0.3;
      return g;
    };
    const r = solo(w);
    r.run(0.6);
    expect(r.k.heading).toBeCloseTo(0.3);
    const q = solo(w);
    q.k.heading = 1.5;
    q.k.pos.x = 100;
    q.run(0.3);
    expect(q.k.heading).toBe(1.5);
    // This region leaves `heading` unset on the reused hit, and the centre line is not a fallback.
    const n = solo(w);
    n.k.pos.x = -100;
    n.k.heading = 0.1;
    n.run(0.5);
    expect(n.k.heading).toBeCloseTo(0.1, 9);
  });
});

describe('slipstream', () => {
  function pair(gap = 7, side = 0, speed = 28) {
    const spawns = [{ x: side, y: 0, z: 0, heading: 0 }, { x: 0, y: 0, z: -gap, heading: 0 }];
    const s = createSession(flatWorld(), spawns, { tuning: defaultTuning() });
    s.karts.forEach((k, i) => placeKart(k, spawns[i], speed));
    const events: KartEvent[] = [];
    return { s, f: s.karts[0], l: s.karts[1], events, run: (sec: number) => drive(s, sec, events) };
  }
  function drive(s: KartSession, sec: number, events: KartEvent[]) {
    for (let n = 0; n < ticks(sec); n++) {
      stepSession(s, [inp(), inp()]);
      events.push(...s.events);
    }
  }

  it('charges, boosts the follower and then cools down', () => {
    const { s, f, l, events, run } = pair();
    const d = s.t.race.draft;
    run(1);
    expect(f.drafting).toBe(true);
    expect(f.ext.draftLead).toBe(l.id);
    expect(f.draftCharge).toBeCloseTo(0.5, 1);
    expect(l.drafting).toBe(false);
    const start = events.filter((e) => e.type === 'draftStart');
    expect(start).toHaveLength(1);
    expect(start[0].level).toBe(l.id);
    run(1.1);
    expect(boosts(events, 'draft')).toHaveLength(1);
    expect(f.boostSource).toBe('draft');
    expect(f.boostMult).toBeCloseTo(d.boostMult);
    expect(f.draftCharge).toBe(0);
    expect(f.ext.draftCooldown).toBeGreaterThan(0);

    // Hold station in the wake through the cooldown.
    const hold = (sec: number) => {
      for (let n = 0; n < ticks(sec); n++) {
        l.pos.z = f.pos.z - 7;
        l.pos.x = f.pos.x;
        l.speed = 28;
        drive(s, 1 / SIM_HZ, events);
      }
    };
    hold(d.cooldown - 0.3);
    expect(f.draftCharge).toBe(0);
    hold(0.6);
    expect(f.draftCharge).toBeGreaterThan(0);
  });

  it('rides out flicker and decays outside the cone', () => {
    const { f, l, events, run } = pair();
    run(1);
    const c = f.draftCharge;
    f.pos.x = l.pos.x + 5;
    run(0.1);
    expect(f.drafting).toBe(true);
    f.pos.x = l.pos.x;
    run(0.05);
    expect(events.filter((e) => e.type === 'draftStart')).toHaveLength(1);
    f.pos.x = l.pos.x + 5;
    run(0.7);
    expect(f.drafting).toBe(false);
    expect(f.draftCharge).toBeGreaterThan(0);
    expect(f.draftCharge).toBeLessThan(c);
    run(1);
    expect(f.draftCharge).toBe(0);
    expect(f.ext).toStrictEqual({});
  });

  it('needs both karts fast, close and aligned', () => {
    const slow = pair(7, 0, 8);
    slow.run(0.2);
    expect(slow.f.drafting).toBe(false);
    for (const p of [pair(20), pair(7, 3)]) {
      p.run(0.2);
      expect(p.f.drafting).toBe(false);
    }
    const { s, f, l } = pair();
    l.heading = 1.2;
    expect(draftDistance(f, l, s.t)).toBe(-1);
    l.heading = 0;
    l.pos.y = 6;
    expect(draftDistance(f, l, s.t)).toBe(-1);
  });

  it('follows a bend', () => {
    const { s, f, l } = pair();
    const R = 40, a = 10 / R;
    l.pos.x = -R * (1 - Math.cos(a));
    l.pos.z = -R * Math.sin(a);
    l.heading = a;
    expect(draftDistance(f, l, s.t)).toBeGreaterThan(9);
  });

  it('respects class boost gain and clears on a knock-out', () => {
    const { s, f, l, run } = pair();
    for (const k of [f, l]) setClass(k, 1, { boostGain: 0.5 });
    f.draftCharge = 0.999;
    run(0.02);
    expect(f.boostMult).toBeCloseTo(1 + (s.t.race.draft.boostMult - 1) / 2);
    const o = pair();
    o.run(0.5);
    knockKart(o.f, 1, [], o.s.t);
    o.run(0.02);
    expect(o.f.draftCharge).toBe(0);
    expect(o.f.drafting).toBe(false);
  });
});

describe('water driving', () => {
  const lag = (k: KartState) => wrapAngle(k.heading - headingOf(k.vel.x, k.vel.z));

  it('lowers top speed a little, keeps boosts relative and turns quicker', () => {
    const r = solo(all('water')), road = solo(all('road'));
    r.run(2);
    expect(r.k.onWater).toBe(true);
    expect(r.k.speed).toBeCloseTo(28 * r.t.race.water.speedScale, 1);
    const same = solo(all('road'), r.k.speed);
    same.run(0.5, { steer: 1 });
    r.run(0.5, { steer: 1 });
    road.run(0.5, { steer: 1 });
    expect(r.k.yawRate).toBeGreaterThan(same.k.yawRate * 1.05);
    expect(r.k.yawRate).toBeLessThan(road.k.yawRate * 1.25);
    const b = solo(all('water'));
    b.run(0.2);
    applyBoost(b.k, 3, 'item', b.events, 0, b.t);
    b.run(2);
    expect(b.k.speed).toBeCloseTo(28 * b.t.race.water.speedScale * b.t.boost.itemMult, 1);
  });

  it('slides outward while carrying momentum and recovers', () => {
    const r = solo(all('water'), 26);
    r.run(0.2);
    r.run(1, { steer: 1 });
    expect(lag(r.k)).toBeGreaterThan(0.05);
    expect(lag(r.k)).toBeLessThan(0.4);
    expect(Math.hypot(r.k.vel.x, r.k.vel.z)).toBeCloseTo(r.k.speed, 0);
    // Slide component points to the outside of the left turn.
    expect(r.k.ext.waterSlipSpeed).toBeLessThan(0);
    expect(r.k.slipAngle).toBeGreaterThan(0.04);
    r.run(2);
    expect(Math.abs(lag(r.k))).toBeLessThan(0.005);
    expect(Math.abs(r.k.slipAngle)).toBeLessThan(0.005);
  });

  it('drifts livelier but stays bounded', () => {
    const r = solo(all('water'), 26), road = solo(all('road'), 26);
    for (const x of [r, road]) x.run(1, { steer: 1, drift: true });
    expect(r.k.driftDir).toBe(1);
    expect(r.k.yawRate).toBeGreaterThan(road.k.yawRate);
    expect(r.k.slipAngle).toBeGreaterThan(road.k.slipAngle + 0.1);
    expect(r.k.slipAngle).toBeLessThan(1.3);
    expect(r.k.charge).toBeGreaterThanOrEqual(road.k.charge - 1e-9);
    expect(lag(r.k)).toBeLessThanOrEqual((r.t.race.water.maxDriftSlipDeg * Math.PI) / 180 + 0.02);
    r.run(0.1);
    expect(r.k.driftDir).toBe(0);
  });

  it('splashes on entry, harder when falling in', () => {
    const r = solo(world((f) => (f > 5 ? 'water' : 'road')));
    r.run(0.1);
    expect(r.k.ext.waterSplashMag).toBeUndefined();
    r.run(0.15);
    const m = r.k.ext.waterSplashMag;
    expect(r.events.filter((e) => e.type === 'splash')).toMatchObject([{ value: m, level: 0 }]);
    expect(m).toBeGreaterThan(0.3);
    expect(m).toBeLessThan(0.8);
    r.run(0.5);
    expect(r.k.ext.waterSplash).toBeLessThan(m * 0.5);
    expect(r.k.ext.waterDip).toBeGreaterThan(-0.5);

    const d = solo(all('water'));
    d.k.mode = 'air';
    d.k.pos.y = 4;
    d.run(0.65);
    expect(d.k.ext.waterSplashMag).toBeGreaterThan(m);
    expect(d.k.ext.waterSplashMag).toBeLessThanOrEqual(1);
    expect(d.events.filter((e) => e.type === 'splash')).toMatchObject([{ level: 1 }]);
  });

  it('rebounds once after a tall drop and opens a trick window', () => {
    const d = solo(all('water'));
    d.k.mode = 'air';
    d.k.pos.y = 3;
    d.k.groundDist = 3;
    d.k.airTime = 0.5;
    while (!d.events.some((e) => e.type === 'splash')) d.run(1 / SIM_HZ);
    expect(d.k.mode).toBe('air');
    expect(d.k.trickWindow).toBeGreaterThan(0);
    d.run(3);
    expect(d.k.mode).toBe('ground');
    expect(d.events.filter((e) => e.type === 'takeoff')).toHaveLength(1);
  });

  it('measures the rebound drop the same under class gravity', () => {
    for (const gs of [0.8, 1, 1.35]) for (const [h, bounces] of [[1.4, 0], [1.8, 1]]) {
      const d = solo(all('water'));
      Object.assign(d.k, { mode: 'air', groundDist: h, airTime: 0.5, flightGravity: gs });
      d.k.pos.y = h;
      d.run(3);
      expect(d.events.filter((e) => e.type === 'takeoff'), `${gs} ${h}`).toHaveLength(bounces);
    }
  });

  it('treats tall crests as trick ramps and ignores ripples', () => {
    const swell = (h: number) => {
      const w = all('water');
      const base = w.ground;
      w.ground = (x, y, z, up, out) => {
        const g = base(x, y, z, up, out)!;
        const u = (-z - 20) / 16;
        if (u > 0 && u < 1) g.y = h * Math.sin(Math.PI * u);
        return g;
      };
      return solo(w);
    };
    const big = swell(1), small = swell(0.2);
    for (let i = 0; i < 240 && big.k.mode !== 'air'; i++) big.run(1 / SIM_HZ);
    expect(big.k.mode).toBe('air');
    expect(big.k.trickWindow).toBeGreaterThan(0);
    big.run(3);
    expect(big.k.mode).toBe('ground');
    small.run(4);
    expect(small.events.some((e) => e.type === 'takeoff')).toBe(false);
  });

  it('publishes gentle bob and pitch and clears them on land', () => {
    const r = solo(world((f) => (f < 60 ? 'water' : 'road')), 26);
    let lo = 1, hi = -1;
    r.run(0.5);
    for (let n = 0; n < 15; n++) {
      r.run(0.1);
      lo = Math.min(lo, r.k.ext.waterBob);
      hi = Math.max(hi, r.k.ext.waterBob);
      expect(r.k.pos.y).toBe(0);
    }
    expect(hi - lo).toBeGreaterThan(0.01);
    expect(Math.max(Math.abs(lo), Math.abs(hi))).toBeLessThan(0.15);
    expect(r.k.ext.waterPitch).toBeGreaterThan(0);
    expect(r.k.ext.waterWake).toBeGreaterThan(0.5);
    r.run(2);
    expect(r.k.ext).toStrictEqual({});
    expect(r.k.speed).toBeGreaterThan(27);
  });

  it('stays inside walls while sliding and survives a knock-out', () => {
    const r = solo(world(() => 'water', 12));
    r.run(3, { steer: 0.8 });
    expect(Math.max(Math.abs(r.k.pos.x), Math.abs(r.k.pos.z))).toBeLessThanOrEqual(12);
    knockKart(r.k, 0.5, r.events, r.t);
    r.run(1.5);
    expect(r.k.mode).toBe('ground');
    for (const v of Object.values(r.k.ext)) expect(Number.isFinite(v)).toBe(true);
    expect(r.events.filter((e) => e.type === 'splash')).toHaveLength(1);
    startRecovery(r.k, all('road'), r.events, r.t);
    expect(r.k.onWater).toBe(false);
  });

  it('does not double visual offsets when another move owns the tick', () => {
    let own = false;
    const other: KartMove = { name: 'other', step: () => own };
    for (const moves of [[...raceMoves, other], [other, ...raceMoves]]) {
      own = false;
      const r = solo(all('water'), 26, moves);
      r.run(1, { steer: 1 });
      own = true;
      r.run(1, { steer: 1 });
      expect(r.k.slipAngle - r.k.ext.waterYaw).toBeCloseTo(0, 6);
    }
  });
});
