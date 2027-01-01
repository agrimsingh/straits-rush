import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Exclusions } from '../../core/masks';
import { env, reflections } from '../../render/lighting/shared';
import { createWaterSystem } from '../../render/water';
import { U } from '../../render/water/material';
import { GATE, WaterGate } from './gate';
import { WaterGateDriver, gateBlock } from './index';
import type { MeterLike, WaterLike } from './index';
import { shareOf } from './meter';

const params = (q = '', manual = false) => ({ raw: new URLSearchParams(q), manual }) as unknown as Parameters<typeof gateBlock>[0];

describe('water gate', () => {
  it('rests after a run of low readings and wakes on the first high one', () => {
    const g = new WaterGate();
    for (let i = 0; i < GATE.restAfter - 1; i++) g.record(0, i);
    expect(g.rests(20)).toBe(false);
    g.record(GATE.wakeAbove, 20); g.record(0, 21);
    expect(g.rests(21)).toBe(false);
    for (let i = 0; i < GATE.restAfter; i++) g.record(GATE.restBelow / 2, 30 + i);
    expect(g.rests(50)).toBe(true);
    g.record(GATE.restBelow / 2, 51);
    expect(g.rests(51)).toBe(true);
    g.record(GATE.wakeAbove * 2, 52);
    expect(g.rests(52)).toBe(false);
  });

  it('wakes early when water surges into view', () => {
    const g = new WaterGate();
    for (let i = 0; i < GATE.restAfter; i++) g.record(0, i);
    expect(g.interval).toBe(1);
    g.record(GATE.surgeAbove / 2, 20);
    expect(g.rests(20)).toBe(true);
    g.record(GATE.surgeAbove * 1.2, 21);
    expect(g.rests(21)).toBe(false);
    expect(g.interval).toBe(GATE.every);
  });

  it('lets go when readings stop or are invalid', () => {
    const g = new WaterGate();
    for (let i = 0; i < GATE.restAfter; i++) g.record(0, i);
    expect(g.rests(GATE.restAfter + GATE.maxAge + 1)).toBe(false);
    for (let i = 0; i < GATE.restAfter; i++) g.record(0, i);
    g.record(-1, 20);
    expect(g.rests(20)).toBe(false);
  });

  it('stays off by default and for captures', () => {
    expect(gateBlock(params())).toBe('watergate=0');
    expect(gateBlock(params('watergate=0'))).toBe('watergate=0');
    expect(gateBlock(params('watergate=1'))).toBeNull();
    expect(gateBlock(params('watergate=1', true))).toBe('capture');
    expect(gateBlock(params('watergate=1&capture=1'))).toBe('capture');
    expect(gateBlock(params('cam=1,2,3&watergate=1'))).toBeNull();
  });

  it('sums the meter', () => {
    expect(shareOf(new Uint8Array([64, 0, 0, 255, 0, 0, 0, 255]))).toBe(0.5);
  });

  it('drives the water hook and forgets readings across a cut', () => {
    let share = 0, busy = false, fail = false;
    const meter: MeterLike = {
      get busy() { return busy; },
      start() { if (fail) throw new Error('x'); busy = true; return true; },
      poll() { if (!busy) return null; busy = false; return share; },
      dispose() {},
    };
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), water: WaterLike = {};
    const rt = new THREE.WebGLRenderTarget(8, 8, { depthTexture: new THREE.DepthTexture(8, 8) }); rt.texture.name = 'post.scene';
    const r = { getRenderTarget: () => rt } as unknown as THREE.WebGLRenderer;
    const d = new WaterGateDriver({ renderer: r, scene, water, camera: () => cam, meter });
    const frame = (level = 1) => {
      cam.updateMatrixWorld();
      const v = water.reflectionRest?.(level) ?? false;
      (scene.onBeforeRender as (...a: unknown[]) => void)(r, scene, cam);
      return v;
    };
    const run = (n: number, level = 1) => { let v = false; for (let i = 0; i < n; i++) v = frame(level); return v; };
    expect(run(60)).toBe(true);
    cam.position.x += 100;
    expect(frame()).toBe(false);
    expect(run(60)).toBe(true);
    expect(frame(3)).toBe(false);
    expect(run(60, 3)).toBe(true);
    for (let i = 0; i < 5; i++) (scene.onBeforeRender as (...a: unknown[]) => void)(r, scene, cam);
    expect(frame(3)).toBe(false);
    expect(run(60, 3)).toBe(true);
    share = 0.2;
    expect(run(4, 3)).toBe(false);
    share = 0; expect(run(60, 3)).toBe(true);
    d.enabled = false; expect(frame(3)).toBe(false);
    d.enabled = true; fail = true;
    const warn = console.warn; console.warn = () => {};
    try { expect(run(4, 3)).toBe(false); } finally { console.warn = warn; }
    expect(water.reflectionRest).toBeNull();
    expect(d.stats.reason).toBe('error');
  });
});

it('rests the city reflection without withdrawing the shared one, and resumes at once', () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.7, 0.4, 6000);
  camera.position.set(0, 10, 0); camera.lookAt(0, 0, -50);
  let draws = 0;
  const renderer = {
    capabilities: { getMaxAnisotropy: () => 4 }, getDrawingBufferSize: (s: { set(x: number, y: number): unknown }) => s.set(800, 600),
    info: { render: { calls: 0 } }, shadowMap: {}, xr: {}, state: { buffers: { depth: { setMask() {} } } }, autoClear: true,
    getRenderTarget: () => null, setRenderTarget() {}, clear() {}, render() { draws++; }, getClearColor: () => new THREE.Color(), getClearAlpha: () => 1, setClearColor() {},
  } as unknown as THREE.WebGLRenderer;
  const ctx = { renderer, scene, camera, env, game: { world: { masks: new Exclusions() } } } as never;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(20000, 20000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial());
  scene.add(mesh);
  const sys = createWaterSystem();
  sys.init(ctx); sys.setQuality!('medium', ctx);
  const off = sys.backend.addBody({ kind: 'bay', mesh, level: 1 });
  let rest = true;
  sys.reflectionRest = () => rest;
  sys.preRender!(ctx); // the first frame always draws
  expect(sys.stats.reflectionActive).toBe(true);
  const shared = reflections.planar;
  draws = 0; sys.preRender!(ctx);
  expect(sys.stats.reflectionActive).toBe(false);
  expect(draws).toBe(0);
  expect(reflections.planar).toBe(shared);
  expect(U.uWReflInfo.value.x).toBe(0);
  rest = false; sys.preRender!(ctx);
  expect(sys.stats.reflectionActive).toBe(true);
  expect(draws).toBeGreaterThan(0);
  expect(U.uWReflInfo.value.x).toBe(1);
  off(); sys.dispose!();
});
