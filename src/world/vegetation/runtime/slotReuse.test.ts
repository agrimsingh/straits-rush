import { PerspectiveCamera, Texture, type WebGLRenderer } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlantSpec, VegHandle } from '../core/api';
import { SPECIES, type SpeciesId } from '../core/catalog';
import type { PlantLod, PlantModel } from '../core/model';
import type { LodFades } from './fades';
import { VegField } from './field';
import { LOD3 } from './hero';
import { indoorLevel } from './indoor';
import type { Library } from './library';
import { prepareModel } from './merge';
import { VegRenderer } from './renderer';
import { createService } from './service';
import { testManifests, testSpecies } from './testplants';
import { LOW_TONE } from './treeTone';

const layers = Object.fromEntries(Object.keys(testManifests).map((k, i) => [k, { layer: i, rough: 0.5, kind: testManifests[k].kind === 'foliage' ? 2 : 0 }]));
const base = testSpecies[0].build(0, (a) => testManifests[a]) as PlantModel;
function model(species: SpeciesId, levels: number, hero = true) {
  const lods: PlantLod[] = Array.from({ length: levels }, (_, k) => base.lods[Math.min(k, 2)]);
  return prepareModel({ ...base, species, lods } as PlantModel, SPECIES[species].kind, layers, hero);
}

const cleanup: (() => void)[] = [];
afterEach(() => { while (cleanup.length) cleanup.pop()!(); vi.restoreAllMocks(); });

/** A renderer looking down -z from the origin, with the fade clock running. */
async function scene(models: ReturnType<typeof model>[]) {
  vi.spyOn(VegRenderer.prototype as unknown as { bake(): Promise<void> }, 'bake').mockResolvedValue(undefined);
  const pair = () => ({ albedo: new Texture(), surface: new Texture() });
  const lib = { ...pair(), bark: pair(), big: null, grades: [], models, mipsMs: 0, modelsMs: 0, textureMB: 0, failed: [] } as unknown as Library;
  const field = new VegField({ groundY: 0 }), service = createService();
  field.setCity([], null);
  const view = await VegRenderer.create({ initTexture() {} } as unknown as WebGLRenderer, field, lib, { level: 1, distanceScale: 0.85, shadows: false, farRadius: 2000, fullShading: true, noContact: true }, { onBeforeRender() {} }, false);
  const cam = new PerspectiveCamera(60, 1, 0.5, 3000);
  cam.position.set(0, 2, 0);
  const handles: VegHandle[] = [];
  cleanup.push(() => { handles.forEach((h) => h.remove()); view.dispose(); });
  const fades: LodFades = view['fades'];
  return {
    field, view, fades,
    plant(species: SpeciesId, dist: number, o: Partial<PlantSpec> = {}) {
      const h = service.plant({ species, position: [0, 0, -dist], scale: 1, ...o });
      handles.push(h);
      return h;
    },
    frame() { field.sync(); view.tick(0.016); view.select(cam); },
    /** [source, target, tone] held for instance i. */
    state(i: number) { const d = fades.texture.image.data as Float32Array, k = d[i * 4 + 1]; return [k >> 3, k & 7, d[i * 4 + 3]]; },
  };
}

describe('reused custom plant slots', () => {
  it('starts a three-level shrub afresh in the slot of a four-level tree', async () => {
    const s = await scene([model('hero-street-tree', 4), model('hero-shrub', 3)]);
    const tree = s.plant('hero-street-tree', 150, { indoor: true });
    s.frame();
    expect(s.fades.current(0)).toBe(LOD3);
    expect(s.state(0)[2]).toBeGreaterThanOrEqual(128 + indoorLevel(1) * 256);
    tree.remove();
    s.plant('hero-shrub', 10);
    s.field.sync();
    // Streaming may resolve the new plant's model before the next selection.
    s.view.nearest(0, 0, 100);
    s.frame();
    expect(s.field.d.n).toBe(1);
    expect(s.view.stats.hero!.perLod).toEqual([1, 0, 0, 0]);
    expect(s.state(0)).toEqual([0, 0, LOW_TONE + 128]);
  });

  it('does not cross-fade from a level the new plant also has', async () => {
    const s = await scene([model('hero-shrub', 3)]);
    const far = s.plant('hero-shrub', 70);
    s.frame();
    expect(s.fades.current(0)).toBe(2);
    far.remove();
    s.plant('hero-shrub', 10);
    s.frame();
    expect(s.state(0).slice(0, 2)).toEqual([0, 0]);
    expect(s.view.stats.hero!.perLod).toEqual([1, 0, 0, 0]);
  });
});

describe('LOD state a model cannot draw', () => {
  for (const hero of [true, false]) it(`is dropped by ${hero ? 'rebuilt' : 'ordinary'} plants`, async () => {
    const s = await scene([model(hero ? 'hero-shrub' : 'ixora', 3, hero)]);
    s.plant(hero ? 'hero-shrub' : 'ixora', 8);
    s.frame();
    const was = s.fades.current(0);
    expect(was).toBeGreaterThanOrEqual(0);
    // Once as the current level and once as the level fading out.
    for (const fading of [false, true]) {
      s.fades.set(0, LOD3, 0.1, true);
      if (fading) expect(s.fades.set(0, was === 1 ? 2 : 1, 0.1, false)).toBe(LOD3);
      s.view.invalidate();
      s.frame();
      expect(s.state(0).slice(0, 2)).toEqual([was, was]);
      expect(s.view.stats.perLod.reduce((a, b) => a + b, 0)).toBe(1);
    }
  });
});
