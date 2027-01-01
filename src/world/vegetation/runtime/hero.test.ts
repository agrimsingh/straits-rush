import { describe, expect, it } from 'vitest';
import type { PlantModel } from '../core/model';
import { vertexPrep } from './compact';
import { dappleField } from './dapple';
import { PREP } from './material';
import { LodFades } from './fades';
import { HERO_BUDGET, HERO_CODE, heroLook, heroRanges, heroStandIn, isHero, levelOf, pickHeroLods, stateOf, type HeroCandidate } from './hero';
import { packHero } from './heroEncode';
import { readModel } from './heroPack';
import { prepareModel } from './merge';
import { testManifests, testSpecies } from './testplants';

const model = () => testSpecies[0].build(0, (a) => testManifests[a]);
const cand = (dist: number, cur = -1): HeroCandidate => ({ dist, tris: [30e3, 10e3, 3.5e3, 900], ranges: heroRanges('tree', 4, 1), tall: true, cur });

describe('hero vegetation', () => {
  it('uses the authored distances', () => {
    expect(isHero('hero-street-tree')).toBe(true);
    expect(isHero('mahogany')).toBe(false);
    expect(pickHeroLods([10, 40, 80, 200, 300].map((d) => cand(d)), HERO_BUDGET[1])).toEqual([0, 1, 2, 3, 4]);
    expect(pickHeroLods([cand(10)], HERO_BUDGET[0])).toEqual([1]);
  });
  it('admits the nearest first within the pool', () => {
    const c = Array.from({ length: 40 }, (_, i) => cand(i * 0.5));
    const l = pickHeroLods(c, HERO_BUDGET[1]) as number[];
    expect(l.slice(0, 13).every((v) => v === 0)).toBe(true);
    expect(l[20]).toBeGreaterThan(0);
    expect(l.reduce((a, v) => a + c[0].tris[v], 0)).toBeLessThanOrEqual(HERO_BUDGET[1].total);
  });
  it('keeps a fourth level through packing, merging and fading', async () => {
    const m = model(), four = { ...m, lods: [...m.lods, m.lods[2]] } as unknown as PlantModel;
    const b = await packHero(four);
    const r = await readModel(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
    expect(r.lods).toHaveLength(4);
    const g0 = m.lods[0].parts[0].geometry, g1 = r.lods[0].parts[0].geometry;
    expect(g1.position[5]).toBeCloseTo(g0.position[5], 2);
    expect(g1.uv[7]).toBeCloseTo(g0.uv[7], 2);
    expect(g1.index.length).toBe(g0.index.length);
    const layers = Object.fromEntries(Object.keys(testManifests).map((k, i) => [k, { layer: i, rough: 0.5, kind: testManifests[k].kind === 'foliage' ? 2 : 0 }]));
    const p = prepareModel(r, 'tree', layers, true);
    expect(p.lods[3].part[3]).toBe(HERO_CODE + 3);
    const f = new LodFades();
    f.ensure(4); f.begin(); f.set(1, stateOf(3), 0.1, true); f.end();
    expect(levelOf(f.current(1))).toBe(3);
  });
  it('refuses non-finite positions', async () => {
    for (const bad of [NaN, Infinity]) {
      const m = model(), p = m.lods[1].parts[0];
      const position = p.geometry.position.slice(); position[4] = bad;
      const lods = m.lods.map((l, i) => (i === 1 ? { parts: [{ ...p, geometry: { ...p.geometry, position } }, ...l.parts.slice(1)] } : l));
      await expect(packHero({ ...m, lods } as unknown as PlantModel)).rejects.toThrow(/LOD1/);
    }
  });
  it('undoes only the old hero-b far compensation', () => {
    const m = model(), leaf = m.lods[0].parts.find((p) => testManifests[p.atlas].kind === 'foliage')!;
    const layers = { 'hero-b/leaves': { layer: 0, rough: 0.5, kind: 2 } };
    const run = (gain: number[], vis: number[]) => {
      const lods = gain.map((g, i) => ({ parts: [{ atlas: 'hero-b/leaves', geometry: { ...leaf.geometry, tint: leaf.geometry.tint.map((_, j) => Math.round((j & 3) === 3 ? 255 * vis[i] : 128 * g)) } }] }));
      return prepareModel({ ...m, lods } as unknown as PlantModel, 'tree', layers, true).lods.map((l) => [l.tint[1], l.tint[3]]);
    };
    expect(run([1, 1, 0.72, 0.72], [1, 1, 0.85, 0.85])[3]).toEqual([128, 255]);
    expect(run([1, 0.92, 0.86, 0.78], [1, 1, 1, 1])).toEqual([1, 0.92, 0.86, 0.78].map((g) => [Math.round(128 * g), 255]));
    expect(run([1, 0.92, 0.86, 0.78], [1, 1, 0.85, 0.85])[3]).toEqual([100, 217]);
  });
  it('adapts the shared shading for the compact path', () => {
    expect(vertexPrep(PREP)).toContain('vegFarV = vegFarK();');
  });
  it('keeps most of a shadow closed', () => {
    const f = dappleField(), open = (t: number) => f.filter((v) => v >= t * 255).length / f.length;
    expect(open(0.82)).toBeLessThan(0.02);
    expect(open(0.36)).toBeGreaterThan(0.04);
    expect(open(0.36)).toBeLessThan(0.25);
  });
  it('reads look overrides and finds stand-ins', () => {
    expect(heroLook(undefined)).toEqual([1, 1, 1, 1, 1]);
    expect(heroStandIn('mahogany', ['hero-street-tree', 'hero-small-tree'], 0)).toBe('hero-street-tree');
  });
});
