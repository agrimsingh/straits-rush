import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addShelter, env, onLightning } from '../lighting/shared';
import type { RenderContext } from '../lighting/shared';
import { flash, slotStrike, STRIKE_SLOT } from './lightning';
import { WeatherModel } from './model';
import { MAP_CELL, MAP_N, ShelterIndex, WeatherMap } from './shelter';
import {
  createWeatherSystem, getRainAt, getSurfaceWater, getSurfaceWetness, getWeather, resetWeather, setSurfaceWetness,
  setWeather, setWeatherGround, triggerLightning,
} from './index';
import type { WeatherSystem } from './index';

let sys: WeatherSystem, ctx: RenderContext;
const run = (sec: number, dt = 0.1) => { for (let i = 0; i < Math.round(sec / dt); i++) { env.time += dt; sys.update(dt, ctx); } };
const mean = (f: (x: number, z: number) => number) => {
  let s = 0;
  for (let i = 0; i < 2000; i++) s += f((i * 7.31) % 300 + 100, (i * 13.77) % 300 - 100);
  return s / 2000;
};

beforeEach(() => {
  resetWeather();
  env.time = 0; env.capture = false; env.indoor = 0; env.quality = 'medium';
  ctx = { renderer: {} as THREE.WebGLRenderer, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), env };
  ctx.camera.position.set(0, 6, 0);
  setWeatherGround(() => 4);
  sys = createWeatherSystem();
  void sys.init(ctx);
});
afterEach(() => { sys.dispose!(); setWeatherGround(null); env.capture = false; });

describe('weather', () => {
  it('starts partly cloudy and draws nothing', () => {
    run(1);
    expect(env.weather).toBe('partly-cloudy');
    expect(env.cloudCover).toBeCloseTo(0.4);
    expect(ctx.scene.children).toHaveLength(0);
    expect(getSurfaceWetness(10, 10)).toBe(0);
  });

  it('transitions smoothly and snaps when asked', () => {
    setWeather('rain', { transition: 10 });
    run(2);
    expect(env.cloudCover).toBeGreaterThan(0.4);
    expect(env.rain).toBe(0);
    run(10);
    expect(env.rain).toBeGreaterThan(0.5);
    expect(env.wetness).toBeGreaterThan(0);
    setWeather('clear', { immediate: true });
    expect(env.wetness).toBe(0);
    env.capture = true;
    setWeather('storm', { transition: 10 });
    expect(env.rain).toBe(1);
  });

  it('accepts engine aliases', () => {
    setWeather('haze', { immediate: true });
    run(0.5);
    expect(getWeather()).toBe('haze');
    expect(env.haze).toBeGreaterThan(2.5);
    expect(env.rain).toBe(0);
    expect(setWeather('cloudy')).toBe(true);
  });

  it('dries the film before the puddles', () => {
    const m = new WeatherModel();
    m.snap('storm'); m.to('clear', 1);
    for (let i = 0; i < 400; i++) m.step(0.25, 1);
    expect(m.s.wetness).toBe(0);
    expect(m.s.puddles).toBeGreaterThan(0.2);
  });

  it('dries in patches with monotonic coverage', () => {
    const cov = (w: number) => { setSurfaceWetness(w, 0); return mean(getSurfaceWetness); };
    const a = cov(0.3), b = cov(0.6);
    expect(a).toBeGreaterThan(0.1); expect(a).toBeLessThan(b); expect(cov(1)).toBeGreaterThan(0.99);
    setSurfaceWetness(1, 1);
    const p = mean((x, z) => getSurfaceWater(x, z).puddle);
    expect(p).toBeGreaterThan(0.2); expect(p).toBeLessThan(0.5);
  });

  it('keeps sheltered ground dry', () => {
    setWeather('rain', { immediate: true });
    const off = addShelter([[0, 0], [10, 0], [10, 4], [0, 4]], 8);
    expect(getSurfaceWetness(5, 2)).toBe(0);
    expect(getSurfaceWetness(5, 2, 8)).toBeGreaterThan(0.9);
    expect(getRainAt(5, 5, 2)).toBe(0);
    run(0.2);
    off();
    expect(getSurfaceWetness(5, 2)).toBeGreaterThan(0.9);
  });

  it('rasterises shelters toroidally', () => {
    const idx = new ShelterIndex(), map = new WeatherMap();
    idx.add([[-20, 300], [-10, 300], [-10, 310], [-20, 310]], 9);
    map.update(idx, -30, 6, 290, () => 3);
    const at = (x: number, z: number) => map.data.slice(((Math.floor(z / MAP_CELL) & 255) * MAP_N + (Math.floor(x / MAP_CELL) & 255)) * 4, ((Math.floor(z / MAP_CELL) & 255) * MAP_N + (Math.floor(x / MAP_CELL) & 255)) * 4 + 4);
    expect(Array.from(at(-15, 305))).toEqual([9, 1, 3, 1]);
    expect(at(-25, 305)[1]).toBe(0);
  });

  it('stops rain indoors', () => {
    setWeather('rain', { immediate: true });
    run(0.2);
    expect(ctx.scene.getObjectByName('weather')!.visible).toBe(true);
    env.indoor = 1; run(0.1);
    expect(ctx.scene.getObjectByName('weather')!.visible).toBe(false);
  });

  it('reports lightning with a thunder delay', () => {
    const got: number[] = [];
    const off = onLightning((e) => got.push(e.delay));
    run(0.1);
    triggerLightning({ position: { x: 686, y: 0, z: 0 } });
    run(0.1);
    expect(got).toHaveLength(1); expect(got[0]).toBeCloseTo(2);
    expect(env.lightning).toBeGreaterThan(0);
    let slot = 0;
    while (!slotStrike(slot, 7)) slot++;
    const s = slotStrike(slot, 7)!;
    expect(slotStrike(slot, 7)).toEqual(s);
    expect(s.t - slot * STRIKE_SLOT).toBeLessThan(STRIKE_SLOT);
    expect(flash(s, 0.02)).toBeGreaterThan(0);
    off();
  });
});
