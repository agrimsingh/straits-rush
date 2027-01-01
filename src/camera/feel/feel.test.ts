import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '../../app/session';
import type { FrameInfo, WorldContext } from '../../core/world-types';
import { applyBoost, createKart, flatWorld, knockKart, neutralInput, placeKart, resetTuning, stepKart, tuning, type KartEvent, type KartInput, type KartState } from '../../sim/kart';
import { createArena } from '../../sim/registry';
import { emptyInput } from '../../sim/types';
import { applyCameraPose } from '../apply';
import chaseCameraSystem from '../chase.system';
import { setComfort } from '../comfort';
import { createChaseCamera, type CameraPose } from '../index';
import { feelEvent } from './host';
import { FeelCamera, feelEnabled, surgeCurve } from './index';

afterEach(() => resetTuning());

function rig(speed = 28) {
  const world = flatWorld();
  const O = { x: 0, y: 0, z: 0, heading: 0 };
  const k = createKart(0, O);
  placeKart(k, O, speed);
  const cam = new FeelCamera(createChaseCamera());
  cam.reset(k);
  const ev: KartEvent[] = [];
  const run = (sec: number, inp: Partial<KartInput> = { throttle: 1 }, each?: () => void) => {
    for (let i = 0; i < Math.round(sec * 60); i++) {
      for (let n = 0; n < 2; n++) stepKart(k, { ...neutralInput(), ...inp }, world, ev);
      for (const e of ev) cam.onEvent(e);
      ev.length = 0;
      cam.update(k, 1 / 60);
      each?.();
    }
  };
  return { k, cam, ev, run };
}

const gap = (c: FeelCamera) => Math.hypot(c.pose.pos.x - c.base.pose.pos.x, c.pose.pos.y - c.base.pose.pos.y, c.pose.pos.z - c.base.pose.pos.z);
const screen = (p: CameraPose, k: KartState) => {
  const c = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  applyCameraPose(c, p);
  return new THREE.Vector3(k.pos.x, k.pos.y + 0.7, k.pos.z).project(c);
};

describe('feel camera', () => {
  it('is on by default and follows the feel switch', () => {
    const on = (q: string) => feelEnabled(new URLSearchParams(q));
    expect([on(''), on('feel=0'), on('feel=fx,hud'), feelEnabled(undefined)]).toEqual([true, false, false, true]);
    expect([on('feel=1'), on('feel=cam'), on('feel=fx,cam')]).toEqual([true, true, true]);
  });

  it('adds its signals to cameraFx only when enabled', () => {
    const mount = (q: string) => {
      const services = new Map<string, any>();
      const race = new Session(createArena());
      const ctx = { params: { raw: new URLSearchParams(q) }, race, camera: new THREE.PerspectiveCamera(60, 16 / 9, 0.4, 8000), services: { provide: (n: string, s: unknown) => services.set(n, s), get: (n: string) => services.get(n) } } as unknown as WorldContext;
      const f = { dt: 1 / 60, time: 0, frame: 0, alpha: 1, focus: new THREE.Vector3(), input: { kart: emptyInput() } } as unknown as FrameInfo;
      const sys = chaseCameraSystem();
      sys.init!(ctx);
      sys.onRaceStart!(race, ctx);
      race.sim.emit('wallHit', { kart: race.focus, impact: 20, normal: { x: 1, y: 0, z: 0 } });
      for (let i = 0; i < 20; i++) {
        race.step();
        race.step();
        race.interpolate(1);
        f.frame++;
        sys.update!(f, ctx);
      }
      return services.get('cameraFx');
    };
    expect('feel' in mount('feel=0')).toBe(false);
    const fx = mount('feel=cam');
    expect(fx.feel.impactKind).toBe('wall');
    expect(fx.feel.crash).toBeGreaterThan(0.5);
  });

  it('sits lower and wider and vibrates with speed', () => {
    const still = rig(0);
    still.run(1, {});
    expect(still.cam.pose.pos.y).toBeLessThan(still.cam.base.pose.pos.y - 0.1);
    expect(still.cam.pose.fovDeg).toBeGreaterThan(still.cam.base.pose.fovDeg + 1.5);
    expect(still.cam.fx.vibration).toBe(0);
    const fast = rig();
    fast.run(2);
    expect(fast.cam.fx.vibration).toBeGreaterThan(0.2);
    expect(Math.abs(screen(fast.cam.pose, fast.k).y - screen(fast.cam.base.pose, fast.k).y)).toBeLessThan(0.1);
  });

  it('lags on boost and then catches up', () => {
    const f = tuning.feelCam;
    expect(surgeCurve(f.surgePeakTime, f.surgePeakTime, f.surgeCatchTime)).toBeCloseTo(1);
    expect(surgeCurve(0.9, f.surgePeakTime, f.surgeCatchTime)).toBeGreaterThan(0);
    const { k, cam, ev, run } = rig();
    run(1);
    applyBoost(k, 1.5, 'drift', ev, 2);
    let lo = 9;
    let hi = -9;
    run(1.3, { throttle: 1 }, () => {
      const d = cam.pose.pos.z - cam.base.pose.pos.z;
      hi = Math.max(hi, d);
      lo = Math.min(lo, d);
    });
    expect(hi).toBeGreaterThan(0.25);
    expect(lo).toBeGreaterThan(f.stanceBack - 0.05);
    // A weaker boost soon after adds no surge; a stronger one breaks through.
    applyBoost(k, 1.5, 'drift', ev, 1);
    run(0.3);
    expect(cam.fx.surge).toBe(0);
    applyBoost(k, 1.5, 'item', ev);
    run(0.25);
    expect(cam.fx.surge).toBeGreaterThan(0.9);
  });

  it('surges on the race-start launch only', () => {
    const { k, cam, ev, run } = rig(0);
    applyBoost(k, 0.5, 'launch', ev);
    run(0.25);
    expect(cam.fx.surge).toBe(0);
    const karts = [{ pos: k.pos }] as unknown as Parameters<typeof feelEvent>[3];
    const start = (quality: string) => feelEvent(cam, { type: 'rocketStart', kart: 0, quality, tick: 0, time: 0 } as Parameters<typeof feelEvent>[1], 0, karts);
    start('burnout');
    run(0.25);
    expect(cam.fx.surge).toBe(0);
    start('perfect');
    run(0.25);
    expect(cam.fx.surge).toBeGreaterThan(0.9);
  });

  it('swings and rolls in a drift while keeping the kart framed', () => {
    const { k, cam, run } = rig();
    run(0.5);
    let drift = 0;
    run(1.5, { throttle: 1, steer: 1, drift: true }, () => {
      drift = Math.max(drift, cam.fx.drift);
      expect(Math.abs(screen(cam.pose, k).x)).toBeLessThan(0.5);
    });
    expect(drift).toBeGreaterThan(0.6);
    expect(Math.hypot(cam.pose.up.x, cam.pose.up.z)).toBeGreaterThan(Math.hypot(cam.base.pose.up.x, cam.base.pose.up.z) + 0.02);
  });

  it('jolts along the impact, ignores light bumps and only signals heavy crashes', () => {
    const { k, cam, ev, run } = rig();
    run(1);
    cam.impact('bump', 3, 1, 0);
    run(0.1);
    expect(cam.fx.impactCount).toBe(0);
    const x0 = cam.pose.pos.x - cam.base.pose.pos.x;
    cam.impact('wall', 10, 1, 0); // pushed right, so the wall is on the left
    run(0.05);
    expect(cam.pose.pos.x - cam.base.pose.pos.x).toBeLessThan(x0 - 0.05);
    expect(cam.fx.impactX).toBeLessThan(-0.5);
    expect(cam.fx.crash).toBe(0);
    run(1);
    knockKart(k, 1.2, ev);
    let peak = 0;
    run(0.4, {}, () => {
      peak = Math.max(peak, cam.fx.crash);
      expect(gap(cam)).toBeLessThan(0.6);
      const s = screen(cam.pose, k);
      expect(Math.max(Math.abs(s.x), Math.abs(s.y))).toBeLessThan(0.8);
    });
    expect(peak).toBeGreaterThan(0.9);
    run(1, {});
    expect(cam.fx.crash).toBe(0);
  });

  it('caps stacked widening, blends repeated jolts and softens them on carries', () => {
    const { k, cam, ev, run } = rig();
    run(1);
    applyBoost(k, 1.5, 'item', ev);
    run(1, { throttle: 1 }, () => expect(cam.pose.fovDeg).toBeLessThanOrEqual(Math.max(tuning.feelCam.fovCeilingDeg, cam.base.pose.fovDeg)));
    cam.impact('wall', 8, 1, 0);
    run(0.07);
    const x0 = cam.pose.pos.x - cam.base.pose.pos.x;
    cam.impact('wall', 12, -1, 0);
    cam.update(k, 0);
    expect(cam.pose.pos.x - cam.base.pose.pos.x).toBeCloseTo(x0, 3);
    run(1.5);
    cam.carried = true;
    cam.impact('hit', 1);
    run(1 / 60);
    expect(cam.fx.impact).toBeLessThan(0.5);
  });

  it('obeys the comfort settings', () => {
    const play = (ui?: { reducedMotion: boolean }) => {
      const { k, cam, ev, run } = rig();
      cam.settings = ui;
      run(1, { throttle: 1, steer: 1, drift: true });
      applyBoost(k, 1, 'item', ev);
      cam.impact('hit', 1);
      let most = 0;
      let roll = 0;
      let crash = 0;
      run(1, { throttle: 1 }, () => {
        most = Math.max(most, gap(cam), Math.abs(cam.pose.fovDeg - cam.base.pose.fovDeg) / 10);
        roll = Math.max(roll, Math.abs(cam.pose.up.x - cam.base.pose.up.x));
        crash = Math.max(crash, cam.fx.crash);
      });
      return { most, roll, crash };
    };
    const full = play();
    const calm = play({ reducedMotion: true });
    expect(calm.most).toBeLessThan(full.most * 0.4);
    expect(calm.roll).toBe(0);
    expect(calm.crash).toBe(0);
    setComfort({ fovKick: 0, shake: 0, roll: 0, blur: 0 });
    expect(play().most).toBeLessThan(1e-6);
  });
});
