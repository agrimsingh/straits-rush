import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { grow } from './grow';
import { balls, castTree, LODS, meshTree, Soup, type Kit } from './mesh';
import { PLAN } from './plan';
import { stripTrees } from './strip';
import type { Habit } from './types';
import { lightVolume } from './volume';

const card = { uv: [0, 0, 0.1, 0.1] as [number, number, number, number], w: 2, h: 2, clusters: 4, cover: 1.2 };
const kit: Kit = { barkTile: 2, cards: Object.fromEntries(['tree', 'tree2'].flatMap((k) => ['face', 'side', 'big'].map((v) => [`${k}_${v}`, [card]]))) };
const one = (habit: Habit) => grow({ pos: [0, 4, 0], h: 16, w: 11, clear: 4.8, habit, lean: [1.5, 0, 0], dense: 1, seed: 7 });

describe('hopea', () => {
  it('keeps every tree inside the stretch and clear of the road', () => {
    expect(PLAN.trees.length).toBeGreaterThan(30);
    for (const t of PLAN.trees) {
      expect(t.s).toBeGreaterThanOrEqual(1580);
      expect(t.s).toBeLessThanOrEqual(1800);
      expect(t.e).toBeGreaterThan(2.5);
      expect(t.clear).toBeGreaterThan(3.5);
      expect(t.h).toBeGreaterThan(t.clear + 6);
    }
    for (const a of PLAN.trees) for (const b of PLAN.trees) if (a !== b && a.side === b.side) expect(Math.hypot(a.s - b.s, a.e - b.e)).toBeGreaterThan(2);
  });

  it('grows the same crown from the same seed, above the clear trunk', () => {
    for (const h of ['egg', 'spire', 'vase', 'broad', 'open'] as Habit[]) {
      const g = one(h);
      expect(one(h).tufts).toEqual(g.tufts);
      expect(g.tufts.length).toBeGreaterThan(40);
      for (const f of g.tufts) {
        expect(f.p[1]).toBeGreaterThan(4 + 3.5);
        expect(f.p[1]).toBeLessThan(4 + 17);
      }
    }
  });

  it('shades the inside of the crown and meshes each level of detail more cheaply', () => {
    const g = one('egg'), vol = lightVolume(balls([g], {}), [1, 0], 4);
    expect(vol.a.length).toBe(vol.head.n[0] * vol.head.n[1] * vol.head.n[2] * 4);
    expect(vol.at(g.cen)[1]).toBeLessThan(vol.at([g.cen[0], 4 + 17, g.cen[2]])[1]);
    const n = LODS.map((D) => {
      const w = new Soup(g.pos), l = new Soup(g.pos);
      meshTree(g, w, l, kit, vol, D, {});
      expect(l.d.every(Number.isFinite) && w.d.every(Number.isFinite)).toBe(true);
      return (w.i.length + l.i.length) / 3;
    });
    expect(n[1]).toBeLessThan(n[0]);
    expect(n[2]).toBeLessThan(n[1]);
    const w = new Soup(g.pos), l = new Soup(g.pos);
    castTree(g, w, l, kit, {});
    expect(l.i.length).toBeGreaterThan(0);
  });

  it('takes trees out of the baked foliage and leaves the beds', () => {
    const s = new Soup([0, 0, 0]), root = new THREE.Group();
    for (const tint of [0.5, 2.5]) s.card([0, 0, 0], [0, 0, 1], [0, 1, 0], card, 1, () => [[0, 1, 0], [1, 1, tint, 0]]);
    const g = s.build(), m = new THREE.Mesh(g);
    m.name = 'foliage-leaves'; root.add(m);
    const back = stripTrees(root);
    expect(Array.from(m.geometry.index!.array)).toEqual([4, 5, 6, 4, 6, 7]);
    back(true);
    expect(m.geometry).toBe(g);
  });
});
