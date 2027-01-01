import { describe, expect, it } from 'vitest';
import { SPEED_CLASSES, applyClass, classSpec, isSpeedClass } from '../classes';
import { applyBoost, baseTopSpeed, createKart, holdForCountdown, launchKart, placeKart, releaseFromCountdown, stepKart } from '../kart';
import { createSession } from '../session';
import { flatWorld } from '../test-world';
import { defaultTuning } from '../tuning';
import { neutralInput, type KartEvent, type KartWorld } from '../types';

const O = { x: 0, y: 0, z: 0, heading: 0 };
const go = { ...neutralInput(), throttle: 1 };

/** Flat road ending in a ramp at z = -20, landing `drop` metres lower. */
function rampWorld(drop = 1, launch = 10): KartWorld {
  const w = flatWorld();
  w.ground = (_x, _y, z, _m, out) => {
    const on = z > -20;
    out.y = on ? drop : 0;
    // Without a fixed launch the lip slopes up.
    out.normal = launch || !on ? { x: 0, y: 1, z: 0 } : { x: 0, y: Math.sqrt(1 - 0.09), z: 0.3 };
    out.surface = 'road';
    out.ramp = on;
    out.launch = on ? launch : 0;
    return out;
  };
  return w;
}

type Id = (typeof SPEED_CLASSES)[number];
const inClass = (id: Id) => {
  const k = createKart(0, O);
  applyClass(k, id);
  placeKart(k, O, baseTopSpeed(k));
  return k;
};

describe('speed classes', () => {
  it('orders the four classes by speed', () => {
    expect(SPEED_CLASSES).toEqual(['relaxed', 'casual', 'standard', 'expert']);
    const v = SPEED_CLASSES.map((id) => classSpec(id).topSpeed);
    expect([...v].sort((a, b) => a - b)).toEqual(v);
    expect(isSpeedClass('expert')).toBe(true);
    expect(isSpeedClass('turbo')).toBe(false);
  });

  it('applies tuning through setClass', () => {
    const t = defaultTuning();
    const k = createKart(0, O);
    applyClass(k, 'expert', t);
    const e = t.classes.speed.expert;
    expect(k.speedScale).toBe(e.speed);
    expect(k.cls).toEqual({ boostGain: e.boostGain, launchScale: e.launchScale, yawScale: e.yawScale, driftMinFrac: e.driftMinFrac,
      gravityScale: e.gravityScale, chargeScale: e.chargeScale, launchEase: e.launchEase });
    applyBoost(k, 1, 'item', [], 0, t);
    expect(k.boostMult).toBeCloseTo(1 + (t.boost.itemMult - 1) * e.boostGain);
    t.classes.speed.expert.speed = 2;
    applyClass(k, 'expert', t);
    expect(k.speedScale).toBe(2);
    t.classes.enabled = 0;
    applyClass(k, 'expert', t);
    expect(k.speedScale).toBe(1);
  });

  it('keeps standard neutral and reaches class top speed', () => {
    expect(classSpec('standard').mods).toEqual(createKart(0, O).cls);
    const k = createKart(0, O);
    applyClass(k, 'relaxed');
    for (let i = 0; i < 120 * 12; i++) stepKart(k, go, flatWorld(), []);
    expect(k.speed).toBeCloseTo(classSpec('relaxed').topSpeed, 0);
  });

  it('lands ramp jumps in the same zone in every class', () => {
    for (const [drop, launch] of [[0.5, 10], [1, 10], [3, 9], [6, 9], [3, 0]]) {
      const land = (id: Id) => {
        const k = inClass(id);
        placeKart(k, { ...O, y: drop }, baseTopSpeed(k));
        const ev: KartEvent[] = [];
        const w = rampWorld(drop, launch);
        for (let i = 0; i < 600 && !ev.some((e) => e.type === 'land'); i++) {
          stepKart(k, go, w, ev);
          if (k.mode === 'air') expect(k.flightGravity).toBe(classSpec(id).mods.gravityScale);
        }
        return -ev.find((e) => e.type === 'land')!.pos.z - 20;
      };
      const base = land('standard');
      expect(base).toBeGreaterThan(15);
      for (const id of SPEED_CLASSES) expect(Math.abs(land(id) - base) / base).toBeLessThan(0.04);
    }
  });

  it('allows for the drop when a ramp is fired by launchKart', () => {
    const land = (id: Id, below = true) => {
      const k = inClass(id);
      const w = rampWorld(4);
      k.pos = { x: 0, y: 4, z: -20.1 };
      const ev: KartEvent[] = [];
      launchKart(k, 9, ev, undefined, true, go, below ? w : undefined);
      for (let i = 0; i < 600 && k.mode !== 'ground'; i++) stepKart(k, go, w, ev);
      return -k.pos.z - 20;
    };
    expect(Math.abs(land('expert') - land('standard'))).toBeLessThan(1);
    expect(land('expert', false) - land('standard')).toBeGreaterThan(2);
  });

  it('charges drifts faster in expert and forgives early starts in relaxed', () => {
    const charged = (id: Id) => {
      const k = inClass(id);
      for (let i = 0; i < 100; i++) stepKart(k, { ...go, steer: 1, drift: true }, flatWorld(), []);
      return k.charge / k.driftTime;
    };
    expect(charged('expert') / charged('standard')).toBeCloseTo(classSpec('expert').mods.chargeScale!, 1);
    expect(classSpec('expert').mods.chargeScale).toBeGreaterThan(1);
    const start = (id: Id) => {
      const k = inClass(id);
      const ev: KartEvent[] = [];
      holdForCountdown(k, 1);
      k.launchCharge = 2.8;
      releaseFromCountdown(k, ev);
      return ev.map((e) => e.type);
    };
    expect(start('standard')).toContain('stall');
    expect(start('relaxed')).toContain('launch');
  });

  it('is selectable in a session', () => {
    const s = createSession(flatWorld(), [O, { ...O, x: 10 }], { speedClass: 'casual', assist: [true] });
    expect(s.karts[1].speedScale).toBe(classSpec('casual').speedScale);
    expect(s.karts.map((k) => k.assist)).toEqual([true, false]);
  });
});
