import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Exclusions, makeMask, type MaskDef } from '../../../core/masks';
import type { WorldContext } from '../../../core/world-types';
import { City } from '../kit/city';
import { Clearance, PROP_KINDS, type PropKind } from '../kit/clearance';
import type { LayerDef, RoadObject, SurfaceMaterials, TileBuild } from '../kit/layer';
import { MeshBuilder, type MeshData } from '../kit/mesh';
import { bakeNetwork } from '../network/bake';
import { fixtureExtra, fixtureSource } from '../network/fixture';
import { RaceClearance } from '../race/spec';
import { Composer } from './compose';
import { RoadsEngine } from './engine';
import { LAYERS } from './layers';
import { clearanceFromMasks } from './masks';
import { objectsAlong, objectsNear } from './objects';
import { PaintClip } from './paint-clip';
import { RoadWorld } from './world';

const city = new City(bakeNetwork(fixtureSource(), fixtureExtra));
const box = (x0: number, z0: number, x1: number, z1: number): [number, number][] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const ALL = box(-2000, -2000, 2000, 2000);
const clearOf = (...m: MaskDef[]) => new RaceClearance(clearanceFromMasks(m.map((d) => makeMask('lookdev:test', d))));

function area(m: MeshData | undefined) {
  if (!m) return 0;
  let a = 0;
  const P = m.position, I = m.index;
  for (let i = 0; i < I.length; i += 3) {
    const p = I[i] * 3, q = I[i + 1] * 3, r = I[i + 2] * 3;
    a += Math.abs((P[q] - P[p]) * (P[r + 2] - P[p + 2]) - (P[r] - P[p]) * (P[q + 2] - P[p + 2])) / 2;
  }
  return a;
}

function compose(clear: Clearance, layers: LayerDef[], tiles: [number, number][]) {
  const c = new Composer(city, clear, layers, 'medium');
  c.strict = true;
  return tiles.map(([x, z]) => c.build(x, z, 0));
}

describe('integrator mask targets', () => {
  it('maps paint aliases and single kinds, and keeps the broad names', () => {
    for (const t of ['paint', 'markings', 'wear']) {
      const c = clearOf({ ring: box(0, 0, 10, 10), appliesTo: [t] });
      expect(c.blocked('paint', 5, 5)).toBe(true);
      expect(c.blocked('props', 5, 5) || c.blocked('cut', 5, 5) || c.blocked('edges', 5, 5)).toBe(false);
    }
    for (const k of PROP_KINDS) {
      const c = clearOf({ ring: box(0, 0, 10, 10), appliesTo: [k] });
      for (const o of PROP_KINDS) { expect(c.blocked(o, 5, 5)).toBe(o === k); expect(c.picked(o, 5, 5)).toBe(o === k); }
      expect(c.blocked('props', 5, 5)).toBe(false);
    }
    for (const t of ['props', 'clearProps', 'all', 'cut']) {
      const c = clearOf({ ring: box(0, 0, 10, 10), appliesTo: [t] });
      for (const o of PROP_KINDS) expect(c.blocked(o, 5, 5)).toBe(true);
    }
  });

  it('clips decals along the outline and inside the height band', () => {
    const b = new MeshBuilder();
    b.use(7).poly([0, 0, 100, 0, 100, 100, 0, 100], 4);
    const m = b.build();
    const cut = new PaintClip(clearOf({ ring: box(20, 20, 40, 60), appliesTo: ['paint'] })).clip(m);
    expect(area(cut)).toBeCloseTo(10000 - 800, 1);
    for (let i = 0; i < cut.surf.length; i += 2) expect(cut.surf[i]).toBe(7);
    // concave outline
    const L: [number, number][] = [[10, 10], [50, 10], [50, 20], [20, 20], [20, 50], [10, 50]];
    expect(area(new PaintClip(clearOf({ ring: L, appliesTo: ['wear'] })).clip(m))).toBeCloseTo(10000 - 700, 1);
    const corr = new PaintClip(clearOf({ corridor: { path: [[-50, 50], [150, 50]], halfWidth: 5 }, appliesTo: ['markings'] })).clip(m);
    expect(area(corr)).toBeCloseTo(9000, 1);
    expect(new PaintClip(clearOf({ ring: box(20, 20, 40, 60), appliesTo: ['paint'], minY: 8, maxY: 12 })).clip(m)).toBe(m);
  });

  it('clips generated markings and wear but leaves the road', () => {
    const j = city.data.junctions.find((q) => q.signal >= 0)!, t: [number, number][] = [[Math.floor(j.x / 256), Math.floor(j.z / 256)]];
    const layers = [LAYERS.surface, LAYERS.markings, LAYERS.wear];
    const [before] = compose(new Clearance(), layers, t), [after] = compose(clearOf({ ring: ALL, appliesTo: ['paint'] }), layers, t);
    const sum = (b: TileBuild, re: RegExp) => [...b.meshes].filter(([k]) => re.test(k)).reduce((s, [, m]) => s + area(m), 0);
    expect(sum(before, /^markings/)).toBeGreaterThan(0);
    expect(sum(after, /^(markings|wear)/)).toBe(0);
    expect(sum(after, /^solid/)).toBeCloseTo(sum(before, /^solid/), 0);
  });

  it('removes one kind of object and leaves the rest', () => {
    const tiles: [number, number][] = [];
    for (let i = -2; i < 2; i++) for (let k = -2; k < 2; k++) tiles.push([i, k]);
    const layers = [LAYERS.signals, LAYERS.furniture];
    const count = (bs: TileBuild[]) => {
      const n: Record<PropKind, number> = { lamps: 0, furniture: 0, signs: 0, signals: 0 };
      for (const b of bs) for (const o of b.objects ?? []) n[o.target]++;
      return n;
    };
    const base = compose(new Clearance(), layers, tiles), n0 = count(base);
    for (const k of PROP_KINDS) {
      expect(n0[k], k).toBeGreaterThan(0);
      const got = compose(clearOf({ ring: ALL, appliesTo: [k] }), layers, tiles);
      expect(count(got)).toEqual({ ...n0, [k]: 0 });
      if (k === 'lamps') expect(got.flatMap((b) => b.lights).filter((l) => l.kind === 'street')).toHaveLength(0);
    }
    expect(compose(clearOf({ ring: ALL, appliesTo: ['props'] }), layers, tiles).flatMap((b) => b.objects ?? [])).toHaveLength(0);
  }, 60000);

  it('also removes dressing placed for a race', () => {
    const tiles: [number, number][] = [[-1, -1], [-1, 0], [0, -1], [0, 0]];
    const track = makeMask('track:t', { corridor: { path: [[-400, 0], [250, 0], [250, 190]], halfWidth: 10 }, minY: 2, maxY: 11, appliesTo: ['props', 'medians'] });
    const layers = [LAYERS.signals, LAYERS.furniture];
    const objs = (extra: MaskDef[]) => compose(new RaceClearance(clearanceFromMasks([track, ...extra.map((d) => makeMask('lookdev:test', d))])), layers, tiles).flatMap((b) => b.objects ?? []);
    expect(objs([]).length).toBeGreaterThan(0);
    expect(objs([{ ring: ALL, appliesTo: [...PROP_KINDS] }])).toHaveLength(0);
  }, 60000);
});

describe('object queries', () => {
  const list: RoadObject[] = [
    { target: 'lamps', kind: 'a', x: 10, y: 4, z: 0, heading: 0, height: 10 },
    { target: 'signs', kind: 'b', x: 3, y: 4, z: 0, heading: 0, height: 3 },
    { target: 'furniture', kind: 'rail', x: -20, y: 4, z: 5, heading: 0, height: 1, to: [20, 5] },
    { target: 'lamps', kind: 'c', x: 4, y: 14, z: 0, heading: 0, height: 10 },
  ];
  it('finds objects near a point and along a corridor', () => {
    expect(objectsNear([list], 0, 0, 6).map((o) => o.kind)).toEqual(['b', 'c', 'rail']);
    expect(objectsNear([list], 0, 0, 20, { targets: ['lamps'], y: 4 }).map((o) => o.kind)).toEqual(['a']);
    expect(objectsAlong([list], [[-30, 0], [30, 0]], 6, { y: 4 }).map((o) => o.kind)).toEqual(['a', 'b', 'rail']);
    const [o] = objectsNear([list], 0, 5, 1, { targets: ['furniture'] });
    o.to![0] = 0;
    expect(list[2].to![0]).toBe(20);
  });

  it('rebuilds loaded tiles when a mask arrives late', () => {
    const ex = new Exclusions();
    let rebuilt = 0;
    const ctx = { exclusions: ex, world: { services: new Map(), clock: 0 }, streamer: { invalidate: () => { rebuilt++; }, stats: () => ({ pending: 0 }) }, env: { night: 0, wetness: 0 }, quality: { tier: 'medium' } } as unknown as WorldContext;
    const e = new RoadsEngine(ctx);
    const layer: LayerDef = { id: 'test', build: (c) => { if (!c.clear.blocked('lamps', 10, 10)) c.note?.({ target: 'lamps', kind: 'a', x: 10, y: 4, z: 10, heading: 0, height: 10 }); } };
    const mats = { solid: { material: new THREE.MeshBasicMaterial() }, uniforms: {} } as unknown as SurfaceMaterials;
    e.world = new RoadWorld(city, new RaceClearance(e.spec().spec), [layer], { quality: 'medium', mats });
    const load = () => { e.world.add(0, 0, 0, e.world.composer.build(0, 0, 0)); e.built.set('0_0', e.spec().specKey); };
    load();
    e.update(new THREE.Vector3());
    expect(rebuilt).toBe(0);
    expect(e.propsNear(10, 10, 5)).toHaveLength(1);
    expect(e.propsReady(10, 10)).toBe(true);
    ex.addMask('lookdev:test', { ring: box(0, 0, 20, 20), appliesTo: ['lamps'] });
    expect(e.propsReady(10, 10)).toBe(false);
    e.update(new THREE.Vector3());
    expect(rebuilt).toBe(1);
    load();
    expect(e.propsAlong([[0, 10], [20, 10]], 2)).toHaveLength(0);
    expect(e.propsReady(10, 10)).toBe(true);
  });
});
