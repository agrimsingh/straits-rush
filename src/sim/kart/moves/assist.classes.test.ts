import { describe, expect, it } from 'vitest';
import { applyBoost, createKart, placeKart, setClass, stepKart } from '../kart';
import { createSession, kartMoves, stepSession } from '../session';
import { flatWorld } from '../test-world';
import { defaultTuning, type Tuning } from '../tuning';
import { neutralInput, type KartInput, type KartState, type KartWorld } from '../types';
import { assistLevel, assistSteerForYaw, assistMoves, setAssist } from './assist';

const HW = 10;
/** Straight road running north. Offset + = left = -x. */
function road(drop = false): KartWorld {
  const w = flatWorld();
  const g = w.ground;
  w.ground = (x, y, z, m, out) => {
    const r = g(x, y, z, m, out)!;
    if (Math.abs(x) > HW) {
      if (drop) return null;
      r.surface = 'grass';
    }
    return r;
  };
  w.probe = (x, _y, z) => ({ s: 100 - z, length: 5000, offset: -x, halfWidth: HW, heading: 0, centre: { x: 0, y: 0, z } });
  w.poseAt = (s, off) => ({ x: -off, y: 0, z: 100 - s, heading: 0 });
  return w;
}
function kart(off: number, heading = 0, speed = 28): KartState {
  const p = { x: -off, y: 0, z: 0, heading };
  const k = createKart(0, p);
  placeKart(k, p, speed);
  k.assist = true;
  return k;
}
const inp = (o: Partial<KartInput> = {}): KartInput => ({ ...neutralInput(), throttle: 1, ...o });
function run(k: KartState, w: KartWorld, i: KartInput, secs: number, t: Tuning = defaultTuning()) {
  let peak = 0;
  for (let n = 0; n < secs * 120; n++) {
    stepKart(k, i, w, [], t, assistMoves);
    peak = Math.max(peak, k.ext.assistActive ?? 0);
  }
  return peak;
}

describe('steering assist', () => {
  it('inverts the steering of the current kart', () => {
    const t = defaultTuning();
    const w = flatWorld();
    for (const drift of [false, true]) for (const yaw of drift ? [0.5, 0.9] : [0.15]) {
      const k = kart(0);
      k.stats.handling = 1.1;
      setClass(k, 1.35, { yawScale: 1.05 });
      const hold = (secs: number, steer = () => 1) => {
        for (let n = 0; n < secs * 120; n++) {
          k.speed = 24;
          stepKart(k, { ...inp({ drift }), steer: steer() }, w, [], t);
        }
      };
      if (drift) hold(0.8);
      hold(1.5, () => assistSteerForYaw(k, yaw, t));
      expect(k.driftDir).toBe(drift ? 1 : 0);
      expect(Math.abs(k.yawRate / yaw - 1)).toBeLessThan(0.02);
    }
  });

  it('is registered and off by default', () => {
    expect(kartMoves.some((m) => m.name === 'assist')).toBe(true);
    const s = createSession(road(), [{ x: -9, y: 0, z: 0, heading: 0.2 }]);
    placeKart(s.karts[0], { x: -9, y: 0, z: 0, heading: 0.2 }, 28);
    stepSession(s, [inp()]);
    expect(s.karts[0].assist).toBe(false);
    expect(s.karts[0].steer).toBe(0);
  });

  it('leaves mid-road driving untouched', () => {
    const k = kart(0, 0.03);
    expect(run(k, road(), inp({ steer: 0.05 }), 0.5)).toBe(0);
    expect(k.steer).toBeCloseTo(0.05);
  });

  it('pulls inward from either edge', () => {
    for (const side of [1, -1]) {
      const k = kart(side * 8.5, side * 0.15);
      expect(run(k, road(), inp(), 0.4)).toBeGreaterThan(0.1);
      expect(k.steer * side).toBeLessThan(0);
      expect(assistLevel(k)).toBeLessThanOrEqual(1);
    }
  });

  it('pulls harder near a drop and saves the kart', () => {
    const a = run(kart(8, 0.2), road(false), inp(), 0.5);
    const k = kart(8, 0.2);
    const b = run(k, road(true), inp(), 0.5);
    expect(b).toBeGreaterThan(a);
    run(k, road(true), inp(), 3);
    expect(k.mode).toBe('ground');
    expect(Math.abs(k.pos.x)).toBeLessThan(HW);
  });

  it('eases off during an item boost', () => {
    const k = kart(8.5, 0.25);
    applyBoost(k, 1.5, 'item', []);
    expect(run(k, road(), inp(), 0.8)).toBe(0);
    expect(-k.pos.x).toBeGreaterThan(HW + 2);
  });

  it('steers while drifting without choosing the drift for the driver', () => {
    const w = road(true);
    const k = kart(0);
    run(k, w, inp({ drift: true, steer: 0.8 }), 0.4);
    expect(k.driftDir).toBe(1);
    const peak = run(k, w, inp({ drift: true, steer: 1 }), 0.6);
    expect(peak).toBeGreaterThan(0.3);
    expect(k.driftBias).toBeLessThan(0.9);

    const h = kart(8.5, 0.2);
    run(h, w, inp({ drift: true }), 0.45);
    expect(h.driftDir).toBe(0);
  });

  it('honours tuning.drift.assistMaxLevel', () => {
    for (const cap of [2, 3]) {
      const t = defaultTuning();
      t.drift.assistMaxLevel = cap;
      const k = kart(0);
      run(k, flatWorld(), inp({ drift: true, steer: 1 }), 3.6, t);
      expect(k.driftLevel).toBe(cap);
    }
  });

  it('refuses to switch on in mid-air', () => {
    const k = kart(0);
    expect(setAssist(k, false)).toBe(true);
    k.mode = 'air';
    expect(setAssist(k, true)).toBe(false);
    k.mode = 'ground';
    expect(setAssist(k, true)).toBe(true);
  });
});
