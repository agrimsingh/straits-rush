import { describe, expect, it } from 'vitest';
import { createKart, driftYawRate, placeKart, stepKart } from '../sim/kart/kart';
import { createInput } from './index';
import { rampAxis } from './shaping';
import { flatWorld } from '../sim/kart/test-world';
import { tuning } from '../sim/kart/tuning';
import { headingOf, neutralInput, SIM_DT, wrapAngle, type KartEvent, type KartInput, type KartState } from '../sim/kart/types';

interface TapResult {
  /** Distance from the circle in metres. */
  rms: number;
  maxErr: number;
  /** RMS yaw-rate error in deg/s. */
  wobble: number;
  tier: number;
  charge: number;
}

interface Keys {
  press(dir: -1 | 0 | 1): void;
  steer(k: KartState): number;
}

function biasFor(w: number): number {
  const n = driftYawRate(0);
  const b = w >= n ? (w - n) / (driftYawRate(1) - n) : (w - n) / (n - driftYawRate(-1));
  return Math.max(-1, Math.min(1, b));
}

/**
 * Drift around a left-hand circle. Without `keys` the driver has an ideal analog stick.
 * With keys it reacts `latency` seconds late and taps in proportion to the steer it wants.
 */
function circleRun(radius: number, keys: Keys | null, o: { latency?: number; seed?: number; seconds?: number } = {}): TapResult {
  const { latency = 0.15, seed = 1, seconds = 5 } = o;
  const world = flatWorld();
  const v = tuning.speed.topSpeed;
  const start = { x: radius, y: 0, z: 0, heading: 0 };
  const k = createKart(0, start);
  placeKart(k, start, v);
  const ev: KartEvent[] = [];
  const inp: KartInput = { ...neutralInput(), throttle: 1, drift: true, steer: 0.6 };
  for (let i = 0; i < 120 && !k.driftDir; i++) {
    stepKart(k, inp, world, ev);
    k.pos.x = radius;
    k.pos.z = 0;
    k.heading = 0;
    k.speed = v;
  }
  let s = (seed * 7919) >>> 0;
  const jitter = () => 0.75 + (0.5 * ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) >>> 8)) / 16777216;
  const lag = Math.round(latency / SIM_DT);
  const seen: number[] = [];
  let sq = 0, maxErr = 0, wob = 0, cnt = 0, left = 0;
  let dir: -1 | 0 | 1 = 0;
  for (let t = 0; t < seconds; t += SIM_DT) {
    const here = Math.atan2(-k.pos.z, k.pos.x);
    const a = here + (0.6 * v) / radius;
    const dx = radius * Math.cos(a) - k.pos.x;
    const dz = -radius * Math.sin(a) - k.pos.z;
    const alpha = wrapAngle(headingOf(dx, dz) - k.heading);
    seen.push(biasFor(((2 * Math.sin(alpha)) / Math.hypot(dx, dz)) * k.speed));
    if (!keys) inp.steer = seen[seen.length - 1];
    else {
      const u = seen[Math.max(0, seen.length - 1 - lag)];
      left -= SIM_DT;
      if (left <= 0) {
        const mag = Math.abs(u);
        const sgn = u >= 0 ? 1 : -1;
        const on = (0.07 + 0.15 * mag) * jitter();
        if (mag > 0.9) [dir, left] = [sgn, 0.08];
        else if (mag < 0.07) [dir, left] = [0, 0.06];
        else if (dir === sgn) [dir, left] = [0, Math.max(0.05, Math.min(0.4, ((0.07 + 0.15 * mag) * (1 - mag)) / mag)) * jitter()];
        else [dir, left] = [sgn, on];
        keys.press(dir);
      }
      inp.steer = keys.steer(k);
    }
    stepKart(k, inp, world, ev);
    if (t < 0.6) continue;
    const e = Math.hypot(k.pos.x, k.pos.z) - radius;
    sq += e * e;
    maxErr = Math.max(maxErr, Math.abs(e));
    wob += (((k.yawRate - v / radius) * 180) / Math.PI) ** 2;
    cnt++;
  }
  return { rms: Math.sqrt(sq / cnt), maxErr, wobble: Math.sqrt(wob / cnt), tier: k.driftLevel, charge: k.charge };
}

/** The first-pass shaping: instant half lock and a fast linear return. */
function abruptKeys(): Keys {
  let d = 0, v = 0;
  return { press: (x) => (d = x), steer: () => (v = rampAxis(v, d, SIM_DT, 25, 12, 30, 0.5)) };
}

function playerKeys(): Keys {
  const on: Record<string, (e: Event) => void> = {};
  const input = createInput(0, { target: { addEventListener: (t, f) => void (on[t] = f), removeEventListener() {} }, getGamepads: () => [] });
  const key = (type: string, code: string) => on[type]({ code, preventDefault() {} } as unknown as Event);
  const code = (d: number) => (d > 0 ? 'KeyA' : 'KeyD');
  key('keydown', 'Space');
  let cur = 0;
  return {
    press(d) {
      if (d === cur) return;
      if (cur) key('keyup', code(cur));
      if (d) key('keydown', code(d));
      cur = d;
    },
    steer(k) {
      input.syncKart?.(k);
      return input.sample(SIM_DT).steer;
    },
  };
}

function average(radii: number[], keys: () => Keys) {
  let wobble = 0, charge = 0, maxErr = 0, n = 0;
  for (const radius of radii) {
    for (const latency of [0.1, 0.15, 0.2]) {
      const r = circleRun(radius, keys(), { latency });
      wobble += r.wobble;
      charge += r.charge;
      maxErr = Math.max(maxErr, r.maxErr);
      n++;
    }
  }
  return { wobble: wobble / n, charge: charge / n, maxErr };
}

describe('keyboard drift shaping', () => {
  // The shaping is balanced for the core whose charge ramps up below the fast threshold.
  const ramped = ((tuning.drift as { chargeRamp?: number }).chargeRamp ?? 0) > 0;
  it.each([[[35, 40, 45]], [[24, 27, 30]]])('a tapping player is steadier than with abrupt steering (%o m)', (radii) => {
    const now = average(radii, playerKeys);
    const before = average(radii, abruptKeys);
    expect(now.wobble).toBeLessThan(before.wobble * 0.8);
    expect(now.maxErr).toBeLessThan(3);
    if (ramped) expect(now.charge).toBeGreaterThan(before.charge * 0.9);
  });
});

/** Drive at top speed with real keys sampled at 60 fps. */
function keyRig() {
  const on: Record<string, (e: Event) => void> = {};
  const input = createInput(0, { target: { addEventListener: (t, f) => void (on[t] = f), removeEventListener() {} }, getGamepads: () => [] });
  const world = flatWorld(), start = { x: 0, y: 0, z: 0, heading: 0 };
  const k = createKart(0, start);
  placeKart(k, start, tuning.speed.topSpeed);
  const ev: KartEvent[] = [];
  const key = (down: boolean, ...codes: string[]) => { for (const code of codes) on[down ? 'keydown' : 'keyup']({ code, preventDefault() {} } as unknown as Event); };
  const run = (seconds: number) => {
    for (let f = 0; f < Math.round(seconds * 60); f++) {
      input.syncKart?.(k);
      const inp = { ...input.sample(1 / 60), throttle: 1 };
      stepKart(k, inp, world, ev);
      stepKart(k, inp, world, ev);
    }
    return k;
  };
  return { k, down: (...c: string[]) => key(true, ...c), up: (...c: string[]) => key(false, ...c), run };
}

describe('drift direction on a quick reversal', () => {
  it.each([['KeyA', 'KeyD', -1], ['KeyD', 'KeyA', 1]] as const)('follows the new key when %s gives way to %s as the hop starts', (from, to, dir) => {
    for (const held of [0.1, 0.5]) for (const lag of [0, 1 / 60, 0.05, 0.1]) {
      const r = keyRig();
      r.down(from); r.run(held);
      r.up(from); r.down(to); r.run(lag);
      r.down('Space');
      expect(r.run(0.4).driftDir).toBe(dir);
    }
  });
  it('follows a key pressed just after the hop, and with soft steering', () => {
    const r = keyRig();
    r.down('KeyQ', 'KeyA'); r.run(0.5);
    r.up('KeyA'); r.down('Space'); r.run(0.05);
    r.down('KeyD');
    expect(r.run(0.4).driftDir).toBe(-1);
  });
  it('chains opposite drifts', () => {
    const r = keyRig();
    r.down('KeyA', 'Space');
    expect(r.run(1).driftDir).toBe(1);
    r.up('KeyA', 'Space'); r.run(1 / 60);
    r.down('KeyD', 'Space');
    expect(r.run(0.4).driftDir).toBe(-1);
  });
  it('keeps the chosen direction through the rest of the hop', () => {
    const r = keyRig();
    r.down('KeyA', 'Space'); r.run(0.1);
    r.up('KeyA');
    expect(r.run(0.3).driftDir).toBe(1);
    const q = keyRig();
    q.down('KeyA'); q.run(0.5); q.down('Space'); q.run(0.05);
    q.up('KeyA'); q.down('KeyD'); q.run(0.05);
    q.up('KeyD');
    expect(q.run(0.3).driftDir).toBe(1);
  });
});
