import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '../app/session';
import type { FrameInfo, WorldContext } from '../core/world-types';
import { createFallbackController } from '../sim/fallback/controller';
import { applyBoost, createKart, resetTuning, tuning } from '../sim/kart';
import { createArena, createRace } from '../sim/registry';
import type { RaceSim } from '../sim/sim';
import { createKartState, emptyInput } from '../sim/types';
import { KartView, mapEvent, trackQueries } from './bridge';
import chaseCameraSystem from './chase.system';

afterEach(() => resetTuning());

function mount(sim: RaceSim, params: { fov?: number } = {}) {
  const services = new Map<string, any>();
  const race = new Session(sim);
  const ctx = {
    // These cases measure the base chase camera.
    params: { ...params, raw: new URLSearchParams('feel=0') },
    race,
    camera: new THREE.PerspectiveCamera(60, 16 / 9, 0.4, 8000),
    services: { provide: (n: string, s: unknown) => services.set(n, s), get: (n: string) => services.get(n) },
  } as unknown as WorldContext;
  const f = { dt: 1 / 60, time: 0, frame: 0, alpha: 1, focus: new THREE.Vector3(), input: { kart: emptyInput() } } as unknown as FrameInfo;
  const sys = chaseCameraSystem();
  sys.init!(ctx);
  sys.onRaceStart!(race, ctx);
  const frame = (dt = 1 / 60) => {
    for (let i = 0; i < Math.round(dt * 120); i++) race.step();
    race.interpolate(1);
    f.dt = dt;
    f.frame++;
    sys.update!(f, ctx);
  };
  return { sys, ctx, race, f, frame, rig: services.get('cameraRig'), fx: services.get('cameraFx') };
}

const run = (m: ReturnType<typeof mount>, sec: number) => {
  for (let i = 0; i < sec * 60; i++) m.frame();
};

describe('chase camera system', () => {
  it('claims the camera slot and follows a synthesised kart', () => {
    const m = mount(createArena({ controller: createFallbackController() }));
    expect(m.sys.slot).toBe('camera');
    expect(m.sys.inSandbox).toBe(false);
    const k = m.race.sim.karts[0];
    expect(m.ctx.camera.position.z - k.pos.z).toBeCloseTo(tuning.camera.distance, 1);
    const start = m.ctx.camera.position.clone();
    m.frame(0);
    expect(m.ctx.camera.position.distanceTo(start)).toBeLessThan(1e-6);

    m.race.sim.forced.set(0, { throttle: 1 });
    run(m, 5);
    expect(m.fx.speedFx).toBeGreaterThan(0.1);
    m.race.sim.controller.applyBoost(k, { duration: 1, source: 'item' }, m.race.sim);
    run(m, 0.4);
    expect(m.fx.speedFx).toBeGreaterThan(0.8);
    expect(m.rig.pose().fov).toBeGreaterThan(tuning.camera.fovDeg + 5);
    expect(m.fx.setComfort({ fovDeg: 90, blur: 0 }).fovDeg).toBe(70);
    m.frame();
    expect(m.fx.speedFx).toBe(0);

    m.f.input.kart.lookBack = true;
    m.frame();
    expect(m.fx.cut).toBe(true);
    expect(m.ctx.camera.position.z).toBeLessThan(k.pos.z);
    m.f.input.kart.lookBack = false;
    m.frame();

    m.race.sim.controller.applyHit(k, { kind: 'spinout', source: 'test' }, m.race.sim);
    run(m, 0.5);
    m.rig.shake(0.5);
    m.race.sim.teleport(0, { pos: { x: 5, y: 0, z: 0 }, heading: 1 });
    m.race.snap();
    m.frame(0);
    const p = m.rig.pose();
    expect(Math.atan2(-(p.target.x - p.pos.x), -(p.target.z - p.pos.z))).toBeCloseTo(1, 2);
  });

  it('respects the fov parameter', () => {
    tuning.camera.shakeScale = 0;
    const m = mount(createArena(), { fov: 70 });
    m.frame(0);
    expect(m.ctx.camera.fov).toBeCloseTo(70 - tuning.camera.fovSpeedAddDeg, 3);
  });

  it('reads ext.handling and overlays the interpolated pose without mutating it', () => {
    const k = createKartState(2);
    const h = createKart(0, { x: 0, y: 0, z: 0, heading: 0.5 });
    applyBoost(h, 1, 'pad', []);
    h.mode = 'rail';
    k.ext.handling = h;
    k.heading = 0.5;
    const v = new KartView();
    const s = v.read(k, { pos: { x: 1, y: 2, z: 3 }, heading: 0.4, up: { x: 0, y: 1, z: 0 } }, 9);
    expect(s.mode).toBe('rail');
    expect(s.boostSource).toBe('pad');
    expect(s.id).toBe(2);
    expect(s.pos).toEqual({ x: 1, y: 2, z: 3 });
    expect(s.heading).toBeCloseTo(0.4, 6);
    expect(h.pos).toEqual({ x: 0, y: 0, z: 0 });
    delete k.ext.handling;
    expect(v.read(k, { pos: k.pos, heading: 0, up: k.up }, 10).mode).toBe('ground');
  });

  it('maps sim events', () => {
    const got: string[] = [];
    const o = (e: { type: string; source: string }) => got.push(`${e.type}:${e.source}`);
    const at = { tick: 1, time: 0 };
    const p = { x: 0, y: 0, z: 0 };
    mapEvent({ ...at, type: 'boost', kart: 0, source: 'coins', duration: 1, power: 1 }, 0, p, o);
    mapEvent({ ...at, type: 'bump', kart: 3, other: 0, impact: 5 }, 0, p, o);
    mapEvent({ ...at, type: 'hit', kart: 0, kind: 'spinout', source: 'x', blocked: true }, 0, p, o);
    mapEvent({ ...at, type: 'hit', kart: 0, kind: 'spinout', source: 'x' }, 0, p, o);
    mapEvent({ ...at, type: 'wallHit', kart: 1, impact: 9, normal: p }, 0, p, o);
    expect(got).toEqual(['boostStart:coin', 'bump:none', 'knocked:none']);
  });

  it('finds walls along the boom', () => {
    const q = trackQueries({
      groundAt: () => null,
      wallAt: (p, r) => (p.z + r > 3 ? { point: p, normal: { x: 0, y: 0, z: -1 }, depth: p.z + r - 3 } : null),
    });
    expect(q.clearance!({ x: 0, y: 1, z: 0 }, { x: 0, y: 2, z: 5 }) * 5).toBeCloseTo(3 - tuning.camera.probeRadius, 1);
    expect(q.clearance!({ x: 0, y: 1, z: 0 }, { x: 0, y: 2, z: -5 })).toBe(1);
    expect(q.groundAt!(0, 0, 0)).toBeNull();
  });

  it('keeps the eye off a wall alongside', () => {
    const q = trackQueries({
      groundAt: () => null,
      wallAt: (p, r) => (p.x - r < -1 ? { point: p, normal: { x: 1, y: 0, z: 0 }, depth: r - 1 - p.x } : null),
    });
    const push = q.keepOut!({ x: -0.5, y: 2, z: 0 }, 1.3)!;
    expect(push.x).toBeCloseTo(0.8, 5);
    expect(q.keepOut!({ x: 2, y: 2, z: 0 }, 1.3)).toBeNull();
  });

  it('follows a default race with the registered controller', () => {
    const sim = createRace({ config: { kartCount: 4, skipCountdown: true } });
    for (const k of sim.karts) k.kind = 'ai';
    const m = mount(sim);
    run(m, 8);
    const k = sim.karts[m.race.focus];
    const d = Math.hypot(m.ctx.camera.position.x - k.pos.x, m.ctx.camera.position.z - k.pos.z);
    expect(d).toBeGreaterThan(0.5);
    expect(d).toBeLessThan(10);
    expect(Number.isFinite(m.ctx.camera.position.y)).toBe(true);
    m.sys.onRaceEnd!(m.race, m.ctx);
    expect(m.fx.speedFx).toBe(0);
  });
});
