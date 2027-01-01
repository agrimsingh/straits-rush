import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Scene } from 'three';
import { addLights, addMovingLight, bakedLighting, env, sharedSlotData, slotIndex } from '../shared';
import type { RenderContext } from '../shared';
import { LightGrid, LightStore, StreakBins, touches } from './grid';
import type { Entry } from './grid';
import { BINS, CUTOFF, axial, beam, falloff, reachOf } from './layout';
import { LIGHT_PRESETS, PROFILE, presetName, resolveLight } from './presets';
import { createCityLightSystem } from './index';

let key = 0;
const entry = (x: number, z: number, intensity = 50): Entry =>
  ({ light: resolveLight({ position: { x, y: 10, z }, intensity, range: 25 }), fade: 1, key: key++, slot: 0, scale: 1, streak: 0, planned: false });

describe('city lights', () => {
  it('resolves presets, aliases and overrides', () => {
    const l = resolveLight({ position: { x: 0, y: 0, z: 0 }, preset: 'street' });
    expect(l.intensity).toBe(LIGHT_PRESETS.street.intensity);
    expect(l.always).toBe(false);
    expect(resolveLight({ position: { x: 0, y: 0, z: 0 }, preset: 'interior' }).always).toBe(true);
    expect(presetName({ position: { x: 0, y: 0, z: 0 }, preset: 'void-deck' as never })).toBe('arcade');
    const s = resolveLight({ position: { x: 0, y: 0, z: 0 }, preset: 'flood', direction: { x: 2, y: 0, z: 0 } });
    expect(s.profile).toBe(PROFILE.spot);
    expect(s.dx).toBe(1);
  });

  it('scales given and preset intensity by gain', () => {
    const position = { x: 0, y: 0, z: 0 };
    expect(resolveLight({ position, preset: 'shop', gain: 1.5 }).intensity).toBeCloseTo(LIGHT_PRESETS.shop.intensity * 1.5);
    expect(resolveLight({ position, intensity: 20, gain: 0.5 }).intensity).toBe(10);
  });

  it('has continuous falloff that ends at zero', () => {
    expect(falloff(PROFILE.road, 20, 400)).toBe(0);
    expect(falloff(PROFILE.road, 20, 399)).toBeLessThan(1e-6);
    expect(axial(PROFILE.road, 1)).toBeCloseTo(1, 1);
    expect(axial(PROFILE.road, -1)).toBeLessThan(0.05);
  });

  it('bounds crowded cells independently of camera position', () => {
    const store = new LightStore();
    const es: Entry[] = [];
    for (let i = 0; i < 60; i++) { const e = entry((i % 8) * 6, Math.floor(i / 8) * 6, 20 + i); es.push(e); store.add(e); }
    store.replan(6);
    const g = new LightGrid();
    g.cap = 6;
    g.build(store, 0, 0, 0, 0, 150, true);
    expect(g.maxOccupancy).toBeLessThanOrEqual(6);
    const a = new Set(g.active);
    g.build(store, 32, 32, 30, 30, 150, true);
    expect(new Set(g.active)).toEqual(a);
    expect(es.some((e) => e.scale < 1)).toBe(true);
    for (const e of es) store.remove(e);
    expect(store.size).toBe(0);
  });

  it('culls only cells a spot cannot light', () => {
    const l = resolveLight({ position: { x: 0, y: 12, z: 0 }, preset: 'flood', intensity: 400, range: 40, direction: { x: 0.7, y: -0.7, z: 0 }, cone: 1.0 });
    const reach = reachOf(l, l.range);
    expect(reach).toBeLessThanOrEqual(40);
    let culled = 0;
    for (let x = -40; x < 40; x += 4) for (let z = -40; z < 40; z += 4) {
      if (touches(l, reach, x + 2, z + 2, 2)) continue;
      culled++;
      for (let i = 0; i <= 4; i += 2) for (let k = 0; k <= 4; k += 2) for (let y = -20; y <= 30; y += 2) {
        const dx = -(x + i), dy = 12 - y, dz = -(z + k), d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2);
        expect(400 * falloff(l.profile, 40, d2) * beam(l, dx / d, dy / d, dz / d)).toBeLessThan(CUTOFF * 1.5);
      }
    }
    expect(culled).toBeGreaterThan(100);
  });

  it('handles azimuth wraparound', () => {
    const b = new StreakBins();
    const [first, n] = StreakBins.span(-10, 0.01, 0.1);
    expect(n).toBeLessThan(BINS);
    expect(b.add(5, first, n, 2)).toBe(true);
    expect(b.counts[0]).toBe(1);
    expect(b.counts[BINS - 1]).toBe(1);
  });

  it('runs through the shared hooks', () => {
    const rel = addLights(Array.from({ length: 500 }, (_, i) => ({ position: { x: (i % 25) * 30 - 375, y: 10, z: Math.floor(i / 25) * 30 - 300 }, preset: 'street' as const })));
    const dir = { x: 0, y: 0, z: -1 };
    const car = addMovingLight({ position: { x: 0, y: 1, z: -20 }, preset: 'headlight', direction: dir });
    const camera = new PerspectiveCamera();
    camera.position.set(0, 3, 0);
    camera.updateMatrixWorld();
    env.night = 1; env.capture = true; env.quality = 'medium';
    const ctx = { renderer: null, scene: new Scene(), camera, env } as unknown as RenderContext;
    const sys = createCityLightSystem();
    void sys.init(ctx);
    sys.update(1 / 60, ctx);
    const st = sys.stats();
    expect(st.registered).toBe(500);
    expect(st.active).toBeGreaterThan(20);
    expect(st.movingActive).toBe(1);
    expect(car.intensity).toBe(LIGHT_PRESETS.headlight.intensity);
    const o = slotIndex('city', 0) * 4;
    expect(sharedSlotData()[o + 3]).toBe(1);
    const active = st.active;
    bakedLighting.box = [-500, -500, 500, 500];
    bakedLighting.covers = () => true;
    sys.update(1 / 60, ctx);
    expect(sys.stats().covered).toBe(500);
    expect(sys.stats().active).toBe(0);
    bakedLighting.box = null;
    bakedLighting.covers = () => false;
    sys.update(1 / 60, ctx);
    expect(sys.stats().active).toBe(active);
    env.night = 0;
    sys.update(1 / 60, ctx);
    expect(sharedSlotData()[o + 3]).toBe(0);
    car.release(); rel();
    expect(sys.stats().registered).toBe(0);
    sys.dispose!();
    env.capture = false;
  });
});
