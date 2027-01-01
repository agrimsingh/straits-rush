import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBot, createSession, placeKart, startRecovery, stepSession, type KartEvent, type KartInput, type KartState, type Pose } from '../sim/kart';
import { createMoveBot } from '../sim/kart/bot-moves';
import { resetTuning, tuning } from '../sim/kart/tuning';
import { buildGreybox } from '../tracks/greybox/layout';
import { cameraWorldQueries } from '../tracks/greybox/stage/camera-world';
import { KartInterp } from '../tracks/greybox/stage/interp';
import { applyCameraPose } from './apply';
import { createChaseCamera, obstacleQueries } from './index';

const { world, layout } = buildGreybox();
const approach = (id: string) => layout.features.find((f) => f.id === id)!.approach;

interface Drive {
  start: Pose;
  speed: number;
  seconds?: number;
  recoverAt?: number;
  walls?: boolean;
  control?: (k: KartState, i: KartInput, t: number) => void;
}

/** Drives the greybox at 60 Hz and records the largest per-frame camera movements outside intended cuts. */
function drive({ start, speed, seconds = 6, recoverAt, control, walls }: Drive) {
  const session = createSession(world, [start]);
  const k = session.karts[0];
  placeKart(k, start, speed);
  const cam = createChaseCamera(cameraWorldQueries(world));
  const interp = new KartInterp(k);
  cam.reset(interp.view);
  const bot = walls ? createMoveBot({ walls: true }) : createBot();
  const proj = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  const v = new THREE.Vector3();
  const out = { jump: 0, jolt: 0, cuts: 0, minDist: 99, hits: 0, fell: false, offscreen: 0, pitch: [99, -99], y: [9, -9], standoff: 0 };
  let rel: number[] | null = null;
  let last: number[] | null = null;
  let step: number[] | null = null;
  let recovered = false;
  const feed = (e: KartEvent) => {
    cam.onEvent(e);
    if (e.type === 'wall') out.hits++;
  };
  for (let f = 0; f < seconds * 60; f++) {
    for (let n = 0; n < 2; n++) {
      const t = session.tick / 120;
      interp.capture();
      if (recoverAt !== undefined && !recovered && t >= recoverAt) {
        recovered = true;
        const ev: KartEvent[] = [];
        startRecovery(k, world, ev);
        ev.forEach(feed);
      }
      const inp = bot.drive(k, world);
      if (k.mode === 'recover') recovered = true;
      if (!recovered) control?.(k, inp, t);
      stepSession(session, [inp]);
      session.events.forEach(feed);
    }
    const s = interp.blend(0.5);
    const p = cam.update(s, 1 / 60);
    if (s.mode === 'air') out.fell = true;
    const now = [p.pos.x, p.pos.y, p.pos.z];
    const base = s.pos.y - (s.mode === 'ground' ? s.hopHeight : 0);
    const r = [p.pos.x - s.pos.x, p.pos.y - base, p.pos.z - s.pos.z];
    if (p.cut) {
      out.cuts++;
      last = rel = step = null;
    }
    // While recovering the kart is no longer a reference for relative motion.
    const holding = s.mode === 'recover';
    if (rel && !holding) out.jump = Math.max(out.jump, Math.hypot(r[0] - rel[0], r[1] - rel[1], r[2] - rel[2]));
    if (last) {
      const d = [now[0] - last[0], now[1] - last[1], now[2] - last[2]];
      if (step && holding) out.jolt = Math.max(out.jolt, Math.hypot(d[0] - step[0], d[1] - step[1], d[2] - step[2]));
      step = d;
    }
    if (!holding) {
      out.minDist = Math.min(out.minDist, Math.hypot(r[0], r[2]));
      applyCameraPose(proj, p);
      v.set(s.pos.x, base + 0.7, s.pos.z).project(proj);
      if (Math.abs(v.x) > 0.5 || Math.abs(v.y) > 0.9) out.offscreen++;
      const pitch = (Math.atan2(p.target.y - p.pos.y, Math.hypot(p.target.x - p.pos.x, p.target.z - p.pos.z)) * 180) / Math.PI;
      out.pitch = [Math.min(out.pitch[0], pitch), Math.max(out.pitch[1], pitch)];
      out.y = [Math.min(out.y[0], v.y), Math.max(out.y[1], v.y)];
      if (s.mode === 'wall') out.standoff = Math.max(out.standoff, -(r[0] * -Math.cos(s.heading) + r[2] * Math.sin(s.heading)) * (s.ext.wallSide ?? 0));
    }
    last = now;
    rel = r;
  }
  return out;
}

const cruise =
  (speed: number, steer = 0) =>
  (k: KartState, i: KartInput) => {
    i.throttle = speed / tuning.speed.topSpeed;
    i.drift = false;
    if (steer) i.steer = steer;
  };

beforeEach(() => {
  tuning.camera.shakeScale = 0;
});
afterEach(() => resetTuning());

describe('camera smoothness on the greybox', () => {
  it('rises over low barriers, retracts from tall walls and ignores drop-off faces', () => {
    const a = { x: 0, y: 1, z: 0 };
    const b = { x: 0, y: 2, z: 5 };
    const make = (top: number, deck = 0) =>
      obstacleQueries({
        radius: () => 0.3,
        ground: (_x, _y, z) => (z > 2.5 ? deck : 0),
        wall: (_x, y, z, r) => (z + r > 2.5 && y < top ? { nx: 0, nz: -1 } : null),
      });
    const low = make(2);
    expect(low.clearance!(a, b)).toBe(1);
    expect(low.riseOver!(a, b)).toBeGreaterThan(0.5);
    expect(make(8).clearance!(a, b)).toBeLessThan(0.5);
    expect(make(1.2, 1.6).clearance!(a, b)).toBe(1);
  });

  it.each(['kicker', 'ledge', 'gap', 'crest', 'banked', 'hairpin'])('stays continuous through %s', (id) => {
    const r = drive({ start: approach(id), speed: 22 });
    expect(r.cuts).toBe(0);
    expect(r.jump).toBeLessThan(0.4);
    expect(r.offscreen).toBe(0);
  });

  it.each(['kicker', 'gap'])('keeps pitch and the kart steady over %s', (id) => {
    const r = drive({ start: approach(id), speed: 26, seconds: 4.5 });
    expect(r.fell).toBe(true);
    expect(r.pitch[1] - r.pitch[0]).toBeLessThan(10);
    expect(r.y[1] - r.y[0]).toBeLessThan(0.15);
  });

  it('stands well off a ridden wall', () => {
    const f = layout.features.find((x) => x.id === 'wall-ride')!;
    const r = drive({ start: world.poseAt(f.s0 - 130, 0), speed: 28, seconds: 10, walls: true });
    expect(r.standoff).toBeGreaterThan(2.8);
    expect(r.offscreen).toBe(0);
  });

  it('does not snap in on wall hits and scrapes', () => {
    for (const id of ['start', 'chute', 'sweeper']) {
    for (const [speed, steer] of [[12, 0.5], [12, -0.5], [14, 0.3], [22, -0.4]]) {
        const r = drive({ start: approach(id), speed, seconds: 5, control: cruise(speed, steer) });
        expect(r.hits).toBeGreaterThan(0);
        expect(r.jump, `${id} ${speed} ${steer}`).toBeLessThan(0.4);
        expect(r.minDist, `${id} ${speed} ${steer}`).toBeGreaterThan(3.5);
        expect(r.offscreen).toBe(0);
      }
    }
  });

  it('does not snap in when creeping off the ledge', () => {
    const r = drive({ start: approach('ledge'), speed: 5, seconds: 15, control: cruise(5) });
    expect(r.fell).toBe(true);
    expect(r.jump).toBeLessThan(0.4);
    expect(r.minDist).toBeGreaterThan(3.5);
  });

  it('holds a wide, still shot through recovery', () => {
    const r = drive({ start: approach('start'), speed: 26, recoverAt: 1.5, seconds: 4.5 });
    expect(r.cuts).toBeGreaterThanOrEqual(1);
    expect(r.cuts).toBeLessThanOrEqual(2);
    expect(r.jolt).toBeLessThan(0.3);
    const fall = drive({ start: approach('open-edge'), speed: 22, seconds: 7, control: cruise(22, 0.6) });
    expect(fall.cuts).toBe(2);
    expect(fall.jolt).toBeLessThan(0.1);
  });
});
