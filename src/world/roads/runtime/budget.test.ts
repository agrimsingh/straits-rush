import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { LIGHT_PRESETS, resolveLight } from '../../../render/lighting/city/presets';
import { City } from '../kit/city';
import { Clearance } from '../kit/clearance';
import type { LayerDef, LightEmitter, SurfaceMaterials } from '../kit/layer';
import type { RoadData } from '../kit/types';
import { Composer } from './compose';
import { autoIntensity, budgetLights } from './lights';
import { RoadWorld } from './world';

const city = new City({ version: 1, release: 't', coverage: { minX: 0, minZ: 0, maxX: 256, maxZ: 256 }, waterY: 1, sources: [],
  terrain: { x0: -64, z0: -64, step: 64, nx: 8, nz: 8, heights: new Array(64).fill(4) },
  land: [], shores: [], water: [], cover: [], buildings: [], nodes: [], edges: [], junctions: [], signals: [], crossings: [], banned: [],
  walks: [], structures: [], features: [], layers: {} } as unknown as RoadData);

const layer: LayerDef = {
  id: 'test',
  props: [{ id: 'lamp', radius: 0.2, height: 10, build: (m, lod) => { m.use(0).cyl(0, 0, 0, 0.2, 0.2, 10, lod ? 4 : 40); } }],
  build(c) {
    c.mesh('solid:flat').use(0).poly([0, 0, 256, 0, 256, 256, 0, 256], 4);
    c.mesh('solid:near').use(0).box(220, 4, 220, 1, 1, 1);
    c.prop({ prop: 'lamp', x: 220, y: 4, z: 220, heading: 0 });
  },
};

const tris = (w: RoadWorld) => { let n = 0; w.group.traverse((o) => { const g = (o as THREE.Mesh).geometry; if (g && o.visible) n += Math.min(g.drawRange.count, g.index!.count) / 3; }); return n; };

describe('roads budgets', () => {
  it('thins lights at medium and leaves high alone', () => {
    const L: LightEmitter[] = [];
    for (let i = 0; i < 6; i++) L.push({ x: 20 + i * 35, y: 14, z: 100, color: 0, intensity: 2, radius: 30, kind: 'street' });
    for (let i = 0; i < 20; i++) L.push({ x: 20 + i * 8, y: 5, z: 130, color: 0, intensity: 1, radius: 6, kind: 'arcade' });
    expect(budgetLights(L, 'high')).toHaveLength(26);
    const m = budgetLights(L, 'medium');
    const streets = m.filter((l) => l.preset === 'street').length;
    expect(streets).toBe(6);
    expect(m.length).toBeLessThan(16);
    expect(budgetLights([...L].reverse(), 'medium')).toEqual(m);
  });

  it('keeps every lamp at medium and thins lamps only at low', () => {
    const L: LightEmitter[] = Array.from({ length: 80 }, (_, i) => ({ x: 10 + (i % 20) * 12, y: 14, z: 20 + Math.floor(i / 20) * 50, color: 0, intensity: 2, radius: 27, kind: 'street' as const, lamp: { gain: 0.5, trim: 0.8 } }));
    L.push({ x: 5, y: 8, z: 5, color: 0, intensity: 1, radius: 12, kind: 'arcade', lamp: { gain: 1, trim: 1 } }, { x: 9, y: 8, z: 5, color: 0, intensity: 1, radius: 12, kind: 'arcade', lamp: { gain: 1, trim: 1 } });
    for (const lod of [0, 1] as const) {
      const m = budgetLights(L, 'medium', lod);
      expect(m).toHaveLength(L.length);
      expect(m[0].range).toBeCloseTo(27 * 0.8);
      expect(resolveLight({ ...m[0], preset: 'street' }).intensity).toBeCloseTo(autoIntensity('street', 27) * 0.5, 4);
      expect(resolveLight({ ...m[80], preset: 'arcade' }).intensity).toBeCloseTo(autoIntensity('arcade', 12), 4);
    }
    expect(budgetLights(L, 'low').length).toBeLessThan(L.length);
  });

  it('keeps every lamp in the cheaper medium variant with a shorter throw', () => {
    const L: LightEmitter[] = Array.from({ length: 20 }, (_, i) => ({ x: i * 15, y: 14, z: 0, color: 0, intensity: 2, radius: 27, kind: 'street' as const, lamp: { gain: 1.2, trim: i % 2 ? 1 : 0.85 } }));
    const full = budgetLights(L, 'medium', 0, false), lean = budgetLights(L, 'medium', 0, true);
    expect(lean).toHaveLength(L.length);
    lean.forEach((l, i) => {
      expect(l.position).toEqual(full[i].position);
      expect(l.range).toBeLessThan(full[i].range);
      expect(l.intensity).toBeGreaterThan(resolveLight({ ...full[i], preset: 'street' }).intensity);
    });
    expect(budgetLights(L, 'high', 0, true)).toEqual(budgetLights(L, 'high', 0, false));
  });

  it('matches the renderer presets', () => {
    for (const k of ['street', 'arcade', 'interior', 'flood'] as const) {
      expect(LIGHT_PRESETS[k]).toBeTruthy();
      expect(autoIntensity(k, 20)).toBeCloseTo(resolveLight({ position: { x: 0, y: 0, z: 0 }, range: 20, preset: k }).intensity, 5);
    }
  });

  it('swaps chunk detail with distance and keeps flat meshes out of reflections', () => {
    const full = new Composer(city, new Clearance(), [layer], 'medium').build(0, 0, 0);
    const total = [...full.meshes.values()].reduce((s, m) => s + m.index.length / 3, 0);
    const mats = { solid: { material: new THREE.MeshBasicMaterial() }, uniforms: {} } as unknown as SurfaceMaterials;
    const w = new RoadWorld(city, new Clearance(), [layer], { quality: 'medium', mats });
    w.setFocus(220, 220);
    w.add(0, 0, 0, w.composer.build(0, 0, 0));
    expect(tris(w)).toBe(total);
    w.setFocus(0, 0);
    expect(tris(w)).toBeLessThan(total / 2);
    expect(tris(w)).toBeGreaterThan(2);
    w.setFocus(220, 220);
    expect(tris(w)).toBe(total);
    expect(w.group.getObjectByName('roads:solid:flat')!.userData.noReflection).toBe(true);
    const solid = w.group.getObjectByName('roads:solid')!;
    expect(solid.userData.noReflection).toBe(true);
    w.update({ time: 0, night: 1, wet: 0, quality: 'medium' });
    expect(solid.castShadow).toBe(false);
    w.update({ time: 0, night: 0, wet: 0, quality: 'medium' });
    expect(solid.castShadow).toBe(true);
  });
});
