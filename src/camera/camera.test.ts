import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import {
  SIM_DT,
  SIM_HZ,
  applyBoost,
  cloneKart,
  collideKarts,
  createKart,
  flatWorld,
  headingOf,
  knockKart,
  neutralInput,
  placeKart,
  resetTuning,
  startRecovery,
  stepKart,
  tuning,
  wrapAngle,
  type KartEvent,
  type KartInput,
  type KartMode,
  type KartState,
  type KartWorld,
  type Vec3,
} from '../sim/kart';
import { applyCameraPose } from './apply';
import { getComfort, setComfort } from './comfort';
import { createChaseCamera, type CameraPose, type ChaseCamera } from './index';

afterEach(() => resetTuning());

const O = { x: 0, y: 0, z: 0, heading: 0 };
const input = (o: Partial<KartInput> = {}): KartInput => ({ ...neutralInput(), ...o });
const snapPose = (p: CameraPose): CameraPose => JSON.parse(JSON.stringify(p));
const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const viewYaw = (p: CameraPose) => headingOf(p.target.x - p.pos.x, p.target.z - p.pos.z);
const viewPitch = (p: CameraPose) => Math.atan2(p.target.y - p.pos.y, Math.hypot(p.target.x - p.pos.x, p.target.z - p.pos.z));
const values = (p: CameraPose) => [p.pos.x, p.pos.y, p.pos.z, p.target.x, p.target.y, p.target.z, p.up.x, p.up.y, p.up.z, p.fovDeg, p.speedFx];

function project(p: CameraPose, v: Vec3, yOff = 0.7): THREE.Vector3 {
  const cam = new THREE.PerspectiveCamera(p.fovDeg, 16 / 9, 0.1, 1000);
  applyCameraPose(cam, p);
  return new THREE.Vector3(v.x, v.y + yOff, v.z).project(cam);
}

function rig(speed = 0, world: KartWorld = flatWorld(), heading = 0) {
  const k = createKart(1, { ...O, heading });
  placeKart(k, { ...O, heading }, speed);
  const cam = createChaseCamera();
  cam.reset(k);
  const events: KartEvent[] = [];
  const run = (sec: number, inp: Partial<KartInput> = {}, each?: (t: number) => void) => {
    const n = Math.round(sec * 60);
    for (let i = 0; i < n; i++) {
      events.length = 0;
      stepKart(k, input(inp), world, events);
      stepKart(k, input(inp), world, events);
      for (const e of events) cam.onEvent(e);
      cam.update(k, 1 / 60);
      each?.((i + 1) / 60);
    }
    return cam.pose;
  };
  return { k, cam, run, world };
}

/** Heightfield world along -Z. */
function hillWorld(f: (d: number) => number | null, ramp?: (d: number) => boolean): KartWorld {
  const w = flatWorld();
  w.ground = (_x, y, z, maxUp, out) => {
    const h = f(-z);
    if (h === null || h > y + maxUp) return null;
    const s = ((f(-z + 0.1) ?? h) - h) / 0.1;
    const l = Math.hypot(s, 1);
    out.y = h;
    out.normal.x = 0;
    out.normal.y = 1 / l;
    out.normal.z = s / l;
    out.surface = 'road';
    out.ramp = ramp ? ramp(-z) : false;
    out.launch = out.ramp ? 12 : 0;
    return out;
  };
  return w;
}

type Script = (k: KartState, t: number) => Partial<KartInput>;

function record(sec: number, world: KartWorld, script: Script, speed = 20) {
  const k = createKart(0, O);
  placeKart(k, O, speed);
  const states = [cloneKart(k)];
  const evs: KartEvent[][] = [[]];
  for (let i = 0; i < Math.round(sec * SIM_HZ); i++) {
    const e: KartEvent[] = [];
    const inp = input(script(k, i * SIM_DT));
    if (inp.useItem && !k.boostTime) applyBoost(k, 1.2, 'item', e);
    stepKart(k, inp, world, e);
    states.push(cloneKart(k));
    evs.push(e);
  }
  return { states, evs };
}

function sample(states: KartState[], t: number): KartState {
  const x = t * SIM_HZ;
  const i = Math.min(states.length - 1, Math.floor(x + 1e-9));
  const a = states[i];
  const b = states[Math.min(states.length - 1, i + 1)];
  const f = clamp01(x - i);
  const l = (p: number, q: number) => p + (q - p) * f;
  return { ...a, pos: { x: l(a.pos.x, b.pos.x), y: l(a.pos.y, b.pos.y), z: l(a.pos.z, b.pos.z) }, heading: a.heading + wrapAngle(b.heading - a.heading) * f, speed: l(a.speed, b.speed), hopHeight: l(a.hopHeight, b.hopHeight) };
}
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function play(rec: ReturnType<typeof record>, hz: number, cam: ChaseCamera, at: number[]) {
  cam.reset(rec.states[0]);
  const out: CameraPose[] = [];
  let fed = 0;
  let t = 0;
  let n = 0;
  for (const stop of at) {
    while (t < stop - 1e-9) {
      const next = Math.min(stop, ++n / hz);
      const upto = Math.floor(next * SIM_HZ + 1e-9);
      while (fed < upto) for (const e of rec.evs[++fed]) cam.onEvent(e);
      cam.update(sample(rec.states, next), next - t);
      t = next;
    }
    out.push(snapPose(cam.pose));
  }
  return out;
}

const course: Script = (_k, t) => ({
  throttle: 1,
  steer: t > 1 && t < 2.5 ? 0.8 : t > 3 && t < 4 ? -1 : 0,
  drift: t > 1 && t < 2.5,
  useItem: t > 4.2 && t < 4.3,
});

describe('chase camera', () => {
  it('stays still at rest and hits the framing targets at speed', () => {
    const still = rig(0);
    const first = snapPose(still.cam.pose);
    still.run(2);
    values(still.cam.pose).forEach((v, i) => expect(v).toBeCloseTo(values(first)[i], 6));
    expect(still.cam.pose.fovDeg).toBeCloseTo(57, 3);

    tuning.camera.shakeScale = 0;
    const { k, cam, run } = rig(28);
    run(8, { throttle: 1 });
    const p = cam.pose;
    expect(p.fovDeg).toBeCloseTo(60, 1);
    expect((-viewPitch(p) * 180) / Math.PI).toBeCloseTo(10, 0);
    expect(Math.hypot(p.pos.x - k.pos.x, p.pos.z - k.pos.z)).toBeCloseTo(tuning.camera.distance, 1);
    const fromTop = (v: Vec3, y: number) => (1 - project(p, v, y).y) / 2;
    const rear = { x: 0.75, y: 0, z: k.pos.z + 0.8 };
    const tyres = fromTop(rear, 0);
    const top = fromTop(k.pos, 1.4);
    expect(Math.abs(tyres - 0.86)).toBeLessThan(0.03);
    expect(Math.abs(tyres - top - 0.3)).toBeLessThan(0.03);
    expect(Math.abs(fromTop({ x: 0, y: p.pos.y, z: k.pos.z - 900 }, 0) - 0.35)).toBeLessThan(0.03);
    expect(Math.abs(project(p, { ...rear, y: 0.3 }, 0).x - 0.165)).toBeLessThan(0.02);
  });

  it('lags a left turn with the expected sign and leads into drifts', () => {
    const { k, cam, run } = rig(25);
    run(0.8, { throttle: 1, steer: 1 });
    const orbit = headingOf(k.pos.x - cam.pose.pos.x, k.pos.z - cam.pose.pos.z);
    const lag = wrapAngle(k.heading - orbit);
    expect(lag).toBeGreaterThan(0.03);
    expect(lag).toBeLessThan(0.25);
    // The road the kart is heading for appears left of centre.
    const ahead = { x: k.pos.x - Math.sin(k.heading) * 30, y: 0, z: k.pos.z - Math.cos(k.heading) * 30 };
    expect(project(cam.pose, ahead).x).toBeLessThan(-0.02);

    const d = rig(26);
    d.run(0.4, { throttle: 1, steer: 0.5, drift: true });
    d.run(0.8, { throttle: 1, steer: 0.3, drift: true });
    expect(d.k.driftDir).toBe(1);
    const lagging = wrapAngle(d.k.heading - headingOf(d.k.pos.x - d.cam.pose.pos.x, d.k.pos.z - d.cam.pose.pos.z));
    // The lead cancels most of the steady lag a 0.18 s follower would have.
    expect(lagging).toBeLessThan(d.k.yawRate * tuning.camera.yawLagDrift * 0.6);
    expect(Math.abs(project(d.cam.pose, d.k.pos).x / 2)).toBeLessThan(0.08);
  });

  it('settles without overshoot after a heading step', () => {
    tuning.camera.shakeScale = 0;
    const k = createKart(0, O);
    k.speed = 20;
    const cam = createChaseCamera();
    cam.reset(k);
    k.heading = 0.15;
    let last = 0;
    for (let i = 0; i < 120; i++) {
      cam.update(k, 1 / 60);
      const y = headingOf(-cam.pose.pos.x, -cam.pose.pos.z);
      expect(y).toBeGreaterThanOrEqual(last - 1e-9);
      expect(y).toBeLessThanOrEqual(0.15 + 1e-9);
      last = y;
    }
    expect(last).toBeCloseTo(0.15, 3);
  });

  it('handles yaw wrapping across +-pi', () => {
    const { k, cam, run } = rig(25, flatWorld(), Math.PI - 0.1);
    let prev = viewYaw(cam.pose);
    run(1, { throttle: 1, steer: 1 }, () => {
      const y = viewYaw(cam.pose);
      const d = wrapAngle(y - prev);
      expect(d).toBeGreaterThan(-1e-6);
      expect(d).toBeLessThan(0.05);
      prev = y;
    });
    expect(k.heading).toBeLessThan(0);
  });

  it('passes only a fifth of the hop', () => {
    tuning.camera.shakeScale = 0;
    const { cam, run, k } = rig(20);
    let maxHop = 0;
    let moved = 0;
    const y0 = cam.pose.pos.y;
    run(0.5, { throttle: 1, drift: true }, () => {
      maxHop = Math.max(maxHop, k.hopHeight);
      moved = Math.max(moved, cam.pose.pos.y - y0);
    });
    expect(maxHop).toBeGreaterThan(0.2);
    expect(moved).toBeLessThan(maxHop * 0.25);
  });

  it('is frame-rate independent between 30 and 144 Hz', () => {
    tuning.camera.shakeScale = 0;
    const world = hillWorld(
      (d) => (d > 150 && d < 160 ? (d - 150) * 0.25 : d >= 160 && d < 175 ? -6 : 0),
      (d) => d > 150 && d < 160,
    );
    const rec = record(8, world, (_k, t) => ({ throttle: 1, steer: t < 4 ? Math.sin(t * 1.5) * 0.5 : 0 }));
    expect(rec.states.some((s) => s.mode === 'air' && s.airTime > 0.5)).toBe(true);
    const rec2 = record(6, flatWorld(), course, 10);
    const times = [0.5, 1.5, 2.2, 2.8, 3.5, 4.4, 5, 5.9];
    for (const r of [rec, rec2]) {
      const ref = play(r, 120, createChaseCamera(), times);
      for (const hz of [30, 60, 144]) {
        const got = play(r, hz, createChaseCamera(), times);
        got.forEach((p, i) => {
          expect(dist(p.pos, ref[i].pos)).toBeLessThan(0.08);
          expect(Math.abs(wrapAngle(viewYaw(p) - viewYaw(ref[i])))).toBeLessThan(0.01);
          expect(Math.abs(p.fovDeg - ref[i].fovDeg)).toBeLessThan(0.8);
          expect(Math.abs(p.speedFx - ref[i].speedFx)).toBeLessThan(0.1);
        });
      }
    }
  });

  it('eases FOV with speed, kicks by boost tier and releases more slowly', () => {
    tuning.camera.shakeScale = 0;
    const c = tuning.camera;
    const scale = (p: CameraPose, k: KartState) => project(p, { x: 0.75, y: 0, z: k.pos.z }).x;
    const { k, cam, run } = rig(28);
    run(5, { throttle: 1 });
    const size = scale(cam.pose, k);
    let last = cam.pose.fovDeg;
    let maxStep = 0;
    const watch = () => {
      maxStep = Math.max(maxStep, Math.abs(cam.pose.fovDeg - last));
      last = cam.pose.fovDeg;
    };
    applyBoost(k, 1.2, 'item', []);
    run(1.2, { throttle: 1 }, watch);
    expect(cam.pose.fovDeg).toBeCloseTo(c.fovBoostDeg, 0);
    expect(cam.pose.speedFx).toBeGreaterThan(0.9);
    expect(scale(cam.pose, k) / size).toBeGreaterThan(0.74);
    expect(scale(cam.pose, k) / size).toBeLessThan(0.92);
    run(0.05, { throttle: 1 }, watch);
    run(0.25, { throttle: 1 }, watch);
    expect(cam.pose.fovDeg).toBeGreaterThan(63);
    expect(maxStep).toBeLessThan(1);
    run(5, { throttle: 1 }, watch);
    expect(Math.abs(cam.pose.fovDeg - 60)).toBeLessThan(0.3);
    expect(cam.pose.speedFx).toBeLessThanOrEqual(c.speedFxCruise + 1e-3);

    c.boostTierFovDeg.forEach((deg, i) => {
      const t = rig(28);
      applyBoost(t.k, 3, 'drift', [], (i + 1) as 1 | 2 | 3);
      t.run(3, { throttle: 1 });
      expect(Math.abs(t.cam.pose.fovDeg - (60 + deg))).toBeLessThan(0.3);
    });
  });

  it('punches on a short drift boost and obeys the comfort settings', () => {
    const peak = (comfort: Parameters<typeof setComfort>[0]) => {
      resetTuning();
      setComfort({ shake: 0, ...comfort });
      const { k, cam, run } = rig(28);
      run(4, { throttle: 1 });
      const e: KartEvent[] = [];
      applyBoost(k, 0.6, 'drift', e, 1);
      e.forEach((ev) => cam.onEvent(ev));
      const out = { fov: 0, pull: 0, fx: 0 };
      run(0.6, { throttle: 1 }, () => {
        out.fov = Math.max(out.fov, cam.pose.fovDeg - 60);
        out.pull = Math.max(out.pull, cam.pose.pos.z - k.pos.z - tuning.camera.distance);
        out.fx = Math.max(out.fx, cam.pose.speedFx);
      });
      return out;
    };
    const full = peak({});
    expect(full.fov).toBeGreaterThan(4.5);
    expect(full.fov).toBeLessThan(6.5);
    expect(full.fx).toBeGreaterThan(0.8);
    const half = peak({ fovKick: 0.5, blur: 0.5 });
    expect(half.fov).toBeCloseTo(full.fov / 2, 1);
    expect(half.pull).toBeLessThan(full.pull * 0.75);
    expect(half.fx).toBeCloseTo(full.fx / 2, 2);
    expect(peak({ fovKick: 0 }).fov).toBeLessThan(1e-6);
    const calm = peak({ reducedMotion: true });
    expect(calm.fov).toBeLessThan(full.fov * 0.6);
    expect(calm.fx).toBe(0);
  });

  it('shakes briefly from trauma for the followed kart only', () => {
    tuning.camera.boostSurge = 0;
    const mk = (id: number, type: KartEvent['type']) => {
      const k = createKart(3, O);
      const cam = createChaseCamera();
      cam.reset(k);
      const base = snapPose(cam.pose);
      cam.onEvent({ type, kart: id, tick: 0, value: 25, level: 0, source: 'item', pos: { ...O } });
      let peak = 0;
      let low = 0;
      let tail = 0;
      let rot = 0;
      for (let i = 1; i <= 150; i++) {
        cam.update(k, 1 / 60);
        const d = dist(base.pos, cam.pose.pos);
        peak = Math.max(peak, d);
        low = Math.min(low, cam.pose.pos.y - base.pos.y);
        rot = Math.max(rot, Math.abs(viewPitch(cam.pose) - viewPitch(base)));
        if (i > 120) tail = Math.max(tail, d);
        expect(cam.pose.up).toEqual({ x: 0, y: 1, z: 0 });
      }
      return { peak, tail, low, rot };
    };
    for (const t of ['boostStart', 'land', 'wall', 'bump'] as const) {
      const r = mk(3, t);
      expect(r.peak).toBeGreaterThan(0.002);
      expect(r.peak).toBeLessThan(t === 'land' ? 0.25 : 0.08);
      expect((r.rot * 180) / Math.PI).toBeLessThan(0.5);
      expect(r.tail).toBe(0);
      expect(mk(3, t).peak).toBe(r.peak);
      expect(mk(4, t).peak).toBe(0);
    }
    expect(mk(3, 'land').low).toBeLessThan(-0.85 * tuning.camera.landDip);
    tuning.camera.shakeScale = 0;
    expect(mk(3, 'land').peak).toBe(0);
  });

  it('moves smoothly through drifts, boosts, jumps and collisions', () => {
    tuning.camera.shakeScale = 0;
    const world = hillWorld(
      (d) => (d < 60 ? 0 : d < 70 ? (d - 60) * 0.3 : d < 90 ? -8 : d < 130 ? 0 : -(d - 130) * 0.15),
      (d) => d >= 60 && d < 70,
    );
    const { k, cam, run } = rig(26, world);
    let rel = { x: cam.pose.pos.x - k.pos.x, y: cam.pose.pos.y - k.pos.y, z: cam.pose.pos.z - k.pos.z };
    let worst = 0;
    let airborne = false;
    let maxLag = 0;
    run(6, { throttle: 1 }, () => {
      const r = { x: cam.pose.pos.x - k.pos.x, y: cam.pose.pos.y - k.pos.y, z: cam.pose.pos.z - k.pos.z };
      if (k.mode === 'air' && k.airTime > 0.2) {
        airborne = true;
        maxLag = Math.max(maxLag, Math.abs(r.y - tuning.camera.height));
      }
      worst = Math.max(worst, dist(r, rel));
      const s = project(cam.pose, k.pos);
      expect(Math.abs(s.y)).toBeLessThan(0.9);
      expect(cam.pose.cut).toBe(false);
      rel = r;
    });
    expect(airborne).toBe(true);
    expect(maxLag).toBeLessThan(1);
    expect(worst).toBeLessThan(0.3);
  });

  it('does not pop on drift entry, wall hits or bumps', () => {
    tuning.camera.shakeScale = 0;
    const world = flatWorld(60);
    const { k, cam, run } = rig(26, world, 0.5);
    let prevYaw = viewYaw(cam.pose);
    let worst = 0;
    const other = createKart(2, O);
    run(6, { throttle: 1, steer: 0.3, drift: true }, (t) => {
      if (Math.abs(t - 1) < 1e-6) {
        placeKart(other, { x: k.pos.x + 1, y: 0, z: k.pos.z, heading: k.heading }, 20);
        collideKarts([k, other], []);
      }
      const y = viewYaw(cam.pose);
      worst = Math.max(worst, Math.abs(wrapAngle(y - prevYaw)));
      prevYaw = y;
    });
    expect(worst).toBeLessThan(0.1);
  });

  it('stays above ground and pitches with slopes', () => {
    for (const s of [0.3, -0.3]) {
      const { k, cam, run } = rig(25, hillWorld((d) => d * s));
      run(3, { throttle: 1 });
      const g = -cam.pose.pos.z * s;
      expect(cam.pose.pos.y - g).toBeGreaterThan(0.6);
      const flat = Math.atan2(tuning.camera.lookHeight - tuning.camera.height, tuning.camera.distance + tuning.camera.lookAhead);
      expect((viewPitch(cam.pose) - flat) * Math.sign(s)).toBeGreaterThan(0.08);
      expect(Math.abs(project(cam.pose, k.pos).y)).toBeLessThan(0.8);
    }
  });

  it('honours clearance and groundAt', () => {
    const k = createKart(0, O);
    let free = 1;
    const cam = createChaseCamera({ clearance: () => free, groundAt: (_x, _y, z) => (z > 2 ? 1.8 : 0) });
    cam.reset(k);
    expect(cam.pose.pos.y).toBeGreaterThanOrEqual(1.8 + tuning.camera.groundClearance - 1e-6);
    const far = Math.hypot(cam.pose.pos.x, cam.pose.pos.z);
    free = 0.5;
    for (let i = 0; i < 30; i++) cam.update(k, 1 / 60);
    const near = Math.hypot(cam.pose.pos.x, cam.pose.pos.z);
    expect(near).toBeLessThan(far * 0.55);
    free = 1;
    cam.update(k, 1 / 60);
    expect(Math.hypot(cam.pose.pos.x, cam.pose.pos.z)).toBeLessThan(near + 0.3);
    for (let i = 0; i < 300; i++) cam.update(k, 1 / 60);
    expect(Math.hypot(cam.pose.pos.x, cam.pose.pos.z)).toBeCloseTo(far, 1);
  });

  it('stays behind the kart in reverse', () => {
    const { k, cam, run } = rig(0);
    run(3, { brake: 1, steer: 0.5 });
    expect(k.speed).toBeLessThan(-3);
    expect(Math.abs(wrapAngle(viewYaw(cam.pose) - k.heading))).toBeLessThan(0.4);
    expect(cam.pose.fovDeg).toBeCloseTo(tuning.camera.fovDeg, 5);
  });

  it('cuts to a rear view and back', () => {
    const { k, cam, run } = rig(20, flatWorld(), 1);
    run(0.5, { throttle: 1 });
    const back = cam.update(k, 1 / 60, true);
    expect(back.cut).toBe(true);
    expect(Math.abs(wrapAngle(viewYaw(back) - k.heading))).toBeCloseTo(Math.PI, 2);
    expect(cam.update(k, 1 / 60, true).cut).toBe(false);
    expect(cam.update(k, 1 / 60, false).cut).toBe(true);
    expect(Math.abs(wrapAngle(viewYaw(cam.pose) - k.heading))).toBeLessThan(0.01);
  });

  it('cuts to a wide recovery shot at once and keeps kart and carrier framed', () => {
    for (const [to, speed] of [[{ x: 6, y: 0, z: 3, heading: 2 }, 0], [{ x: 0, y: 0, z: -60, heading: 0 }, 26], [{ x: 200, y: 0, z: 0, heading: 1 }, 12]] as const) {
      const world = flatWorld(Infinity, to);
      const { k, cam, run } = rig(speed, world);
      run(0.5, { throttle: 1 });
      const e: KartEvent[] = [];
      startRecovery(k, world, e);
      e.forEach((ev) => cam.onEvent(ev));
      let cuts = 0;
      let cutAt = 0;
      let shot: CameraPose | null = null;
      run(2.6, {}, (t) => {
        if (k.mode === 'ground') { k.pos = { x: to.x, y: to.y, z: to.z }; k.speed = 0; k.vel = { x: 0, y: 0, z: 0 }; return; }
        if (cam.pose.cut) {
          cuts++;
          cutAt = t;
          shot = snapPose(cam.pose);
          if (cuts === 1) expect(t).toBeLessThan(0.05);
        } else expect(dist(cam.pose.pos, shot!.pos)).toBeLessThan(1e-6);
        const base = cuts === 1 ? k.recoverFrom : to;
        expect(Math.hypot(cam.pose.pos.x - k.pos.x, cam.pose.pos.z - k.pos.z)).toBeGreaterThan(6);
        const inFrame = (y: number) => {
          const v = project(cam.pose, { x: k.pos.x, y: base.y + y, z: k.pos.z }, 0);
          expect(Math.abs(v.x)).toBeLessThan(0.5);
          expect(Math.abs(v.y)).toBeLessThan(0.95);
        };
        inFrame(0);
        inFrame(k.pos.y - base.y + 2.5);
      });
      expect(cuts).toBe(2);
      expect(cutAt).toBeGreaterThan(0.8);
      expect(cutAt).toBeLessThan(1.1);
      expect(Math.abs(wrapAngle(viewYaw(cam.pose) - to.heading))).toBeLessThan(1e-3);
      for (let i = 0; i < 240; i++) cam.update(k, 1 / 60);
      expect(Math.hypot(cam.pose.pos.x - to.x, cam.pose.pos.z - to.z)).toBeCloseTo(tuning.camera.distance, 1);
    }
  });

  it('eases a short recovery move and turns away from a wall behind', () => {
    const world = flatWorld(Infinity, { x: 0, y: 0, z: -2, heading: 0 });
    const { k, cam, run } = rig(0, world);
    run(0.2);
    startRecovery(k, world, []);
    run(0.1);
    let worst = 0;
    let last = cam.pose.pos.z;
    run(1.5, {}, () => {
      expect(cam.pose.cut).toBe(false);
      worst = Math.max(worst, Math.abs(cam.pose.pos.z - last));
      last = cam.pose.pos.z;
    });
    expect(worst).toBeLessThan(0.3);
    expect(cam.pose.pos.z + 2).toBeGreaterThanOrEqual(tuning.camera.distance + tuning.camera.recoverDistance - 0.01);

    const walled = createChaseCamera({ clearance: (a, b) => (b.z > 3 ? clamp01((3 - a.z) / (b.z - a.z)) : 1) });
    const k2 = createKart(0, O);
    walled.reset(k2);
    startRecovery(k2, flatWorld(), []);
    walled.update(k2, 1 / 60);
    expect(Math.hypot(walled.pose.pos.x, walled.pose.pos.z)).toBeGreaterThan(6);
  });

  it('snaps on teleports', () => {
    const { k, cam, run } = rig(20);
    run(0.5, { throttle: 1, steer: 1 });
    placeKart(k, { x: 40, y: 0, z: 10, heading: 2.5 });
    cam.update(k, 1 / 60);
    expect(cam.pose.cut).toBe(true);
    expect(Math.abs(wrapAngle(viewYaw(cam.pose) - 2.5))).toBeLessThan(1e-6);
  });

  it('reads tuning live', () => {
    const { cam, run } = rig(0);
    tuning.camera.distance = 8;
    tuning.camera.fovDeg = 50;
    run(0.05);
    expect(cam.pose.pos.z).toBeCloseTo(8, 5);
    expect(cam.pose.fovDeg).toBeCloseTo(50, 5);
  });

  it('rolls with road bank and honours comfort settings', () => {
    const k = createKart(0, O);
    k.up = { x: -0.6, y: 0.8, z: 0 };
    const cam = createChaseCamera();
    cam.reset(k);
    // up leans left: the camera rolls left, capped at 12 degrees.
    expect(Math.asin(-cam.pose.up.x) * (180 / Math.PI)).toBeCloseTo(12, 3);
    setComfort({ roll: 0.5 });
    for (let i = 0; i < 300; i++) cam.update(k, 1 / 60);
    expect(Math.asin(-cam.pose.up.x) * (180 / Math.PI)).toBeCloseTo(6, 1);
    setComfort({ reducedMotion: true, fovDeg: 20 });
    expect(getComfort().fovDeg).toBe(45);
    for (let i = 0; i < 300; i++) cam.update(k, 1 / 60);
    expect(cam.pose.up.x).toBeCloseTo(0, 3);
    expect(project(cam.pose, { x: 0, y: 0, z: 0.8 }, 0).y).toBeGreaterThan(-0.95);
    resetTuning();
    const narrow = createChaseCamera({ aspect: 1 });
    expect(narrow.reset(createKart(0, O)).fovDeg).toBeGreaterThan(65);
  });

  it('eases into later modes and shifts away from a ridden wall', () => {
    tuning.camera.shakeScale = 0;
    const k = createKart(0, O);
    const cam = createChaseCamera();
    cam.reset(k);
    k.mode = 'wall';
    k.ext.wallSide = 1;
    cam.update(k, 1 / 60);
    expect(Math.abs(cam.pose.pos.x)).toBeLessThan(0.1);
    for (let i = 0; i < 180; i++) cam.update(k, 1 / 60);
    // Wall on the left (-X), so the eye moves right.
    expect(cam.pose.pos.x).toBeCloseTo(tuning.camera.wallSideOffset, 2);
    k.mode = 'glide';
    for (let i = 0; i < 180; i++) cam.update(k, 1 / 60);
    expect(cam.pose.pos.z).toBeGreaterThan(tuning.camera.distance + 0.5);
  });

  it('copes with every mode and bad input without NaN', () => {
    const k = createKart(0, O);
    const cam = createChaseCamera({ clearance: () => NaN, groundAt: () => NaN, adjust: (_k, a) => (a.yaw = 0.05) });
    cam.update(k, 0);
    const modes: KartMode[] = ['countdown', 'ground', 'air', 'glide', 'rail', 'wall', 'knocked', 'recover', 'ground'];
    for (const m of modes) {
      if (m === 'knocked') knockKart(k, 1, []);
      k.mode = m;
      k.up = m === 'wall' ? { x: 1, y: 0, z: 0 } : { x: 0, y: 0, z: 0 };
      k.speed = 70;
      k.groundDist = 1e4;
      k.airTime = 2;
      for (let i = 0; i < 60; i++) {
        k.vel = { x: 0, y: -40, z: -70 };
        k.pos.z -= 1;
        k.pos.y -= 0.6;
        k.heading = wrapAngle(k.heading + 0.2);
        cam.update(k, [0, 1 / 30, 1 / 144, -1, NaN, 0.02][i % 6]);
        expect(values(cam.pose).every(Number.isFinite)).toBe(true);
      }
    }
    const bad = cloneKart(k);
    bad.pos.x = NaN;
    cam.update(bad, 0.016);
    Object.assign(k, { speed: NaN, hopHeight: NaN, airTime: NaN, groundDist: NaN, knock: { x: NaN, y: 0, z: 0 }, vel: { x: NaN, y: NaN, z: NaN }, up: { x: NaN, y: NaN, z: NaN } });
    cam.update(k, 0.016);
    expect(values(cam.pose).every(Number.isFinite)).toBe(true);
  });
});
