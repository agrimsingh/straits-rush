import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { merge, type Pack } from '../../roads/iterate/cecil-bake/pack';
import { Mats } from '../../roads/iterate/cecil-fit/mesh';
import { growTree } from '../../roads/iterate/cecil-fit/trees';
import { isSpecies, SPECIES } from '../core/catalog';
import { growCrown, type Crown } from './crown';
import { PLAN } from './plan';
import { Verge, findGrown, regrow } from './verge';

function mats() {
  const M = new Mats({ mats: [], models: new Map() } as Pack);
  for (const n of ['card', 'cffresh']) M.def(n, 'foliage', 0xffffff, 0.8, 0, 8);
  for (const n of ['bark', 'bark2', 'bark3']) M.def(n, 'bark', 0x5a4c40, 0.9, 0, 0);
  return M;
}

function street() {
  const M = mats();
  M.put('a', (m) => growTree(m, { form: 'oval', h: 7, w: 3, clear: 1.8, tint: 'cffresh', cells: [1, 2], fill: 1, lean: 0.2 }, 3));
  M.put('b', (m) => growTree(m, { form: 'cone', h: 8, w: 3, clear: 1.6, tint: 'cffresh', cells: [0, 1], fill: 1, lean: 0.2 }, 5));
  const at = (x: number) => ({ x, y: 4, z: 20, ax: 1, az: 0, ox: 0, oz: 1 });
  const list = [{ model: 'a', frame: at(10) }, { model: 'b', frame: at(30) }];
  const root = new THREE.Group(), leaf = new THREE.MeshBasicMaterial();
  leaf.name = 'roads-it-cecil-leaves';
  for (const leaves of [false, true]) for (const s of ['', '_far']) root.add(new THREE.Mesh(merge(M.pack, list, s, leaves)!, leaves ? leaf : new THREE.MeshBasicMaterial()));
  return root;
}

const tris = (g: THREE.BufferGeometry) => g.index!.count / 3;

describe('cecil-a2', () => {
  it('plants well-formed trees inside the reviewed stretch', () => {
    expect(PLAN.fits).toBeDefined();
    for (const t of [...PLAN.trees, ...PLAN.over]) {
      expect(isSpecies(t.sp) && SPECIES[t.sp].kind === 'tree').toBe(true);
      expect(t.s).toBeGreaterThanOrEqual(1550);
      expect(t.s).toBeLessThanOrEqual(1650);
      if (t.from !== undefined) expect(PLAN.drop[t.from]).toBeDefined();
    }
    for (const t of PLAN.over) expect(PLAN.fell[t.fell]).toBeDefined();
    for (const t of PLAN.saplings) {
      expect(!!t.of !== !!t.form).toBe(true);
      expect(t.s).toBeGreaterThanOrEqual(1550);
      expect(t.s).toBeLessThanOrEqual(1650);
      expect(t.h).toBeGreaterThan(t.clear ?? 1.8);
    }
  });

  it('grows each crown form within budget', () => {
    const M = mats();
    for (const form of ['cone', 'spire', 'oval', 'vase', 'airy'] as Crown[]) {
      const tall = form === 'airy';
      M.put(form, (m) => growCrown(m, { form, h: tall ? 14 : 8.5, w: tall ? 6.5 : 3.6, clear: tall ? 4 : 1.6, tint: 'cffresh', fill: 1.2, lean: 0.2 }, 7));
      const near = M.pack.models.get(form)!, far = M.pack.models.get(`${form}_far`)!;
      expect(near.pos.every(Number.isFinite) && near.nrm.every(Number.isFinite)).toBe(true);
      expect(near.idx.length / 3).toBeLessThan(tall ? 5000 : 3000);
      expect(far.idx.length).toBeLessThan(near.idx.length / 2);
    }
  });

  it('finds, fells and copies stored trees', () => {
    const g = (street().children[2] as THREE.Mesh).geometry, found = findGrown(g);
    expect(found.map((t) => Math.round(t.x))).toEqual([10, 30]);
    expect(found[0].y).toBeCloseTo(4, 2);
    const cut = regrow(g, found, new Set([0]), []);
    expect(tris(cut)).toBeLessThan(tris(g));
    const more = regrow(g, found, new Set(), [{ src: 0, x: 50, y: 4, z: 20, k: 1, w: 1, turn: 0 }]);
    expect(tris(more) - tris(g)).toBe(tris(g) - tris(cut));
  });

  it('adds grown trees to the same meshes and restores them', () => {
    const root = street(), meshes = root.children as THREE.Mesh[], before = meshes.map((m) => m.geometry);
    const v = new Verge(root);
    expect(v.trees.length).toBe(2);
    expect(v.near(30.5, 20)).toBe(1);
    expect(v.near(40, 20)).toBe(-1);
    v.apply(new Set(), [{ src: 0, x: 0, y: 4, z: 20, k: 1, w: 1, turn: 0, grow: { seed: 1, tone: 1, spec: { form: 'cone', h: 8, w: 3.4, clear: 1.5, tint: 'cffresh', fill: 1, lean: 0.2 } } }]);
    meshes.forEach((m, i) => {
      expect(tris(m.geometry)).toBeGreaterThan(tris(before[i]));
      const n = m.geometry.attributes.position.count;
      expect((m.geometry.index!.array as Uint32Array).every((k) => k < n)).toBe(true);
    });
    v.restore();
    meshes.forEach((m, i) => expect(m.geometry).toBe(before[i]));
  });
});
