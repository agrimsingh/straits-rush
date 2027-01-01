import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { driveProblems, flipped, geometryProblems, lods } from '../_river-bridges/check';
import { buildLod } from '../_kit/kit';
import { budgetFor, toLocal2, toWorld } from '../_kit/meta';
import build from './build';
import { at, deckY, depth, LEN, linkReach, LINK, MID, offsetOf, PIERS, stationOf, WATER } from './layout';
import meta from './meta';

const W = (s: number, o = 0, dy = 0) => { const [x, y, z] = toWorld(meta, at(s, o, dy)); return { x, y, z }; };

describe('jubilee-bridge', () => {
  it('is drivable and meets both promenades', () => {
    const p = meta.world.paths[0].points;
    expect(p[0][1]).toBeCloseTo(4.02); expect(p[p.length - 1][1]).toBeCloseTo(4.1);
    expect(Math.hypot(p[p.length - 1][0] - 158.53, p[p.length - 1][2] + 440.83)).toBeLessThan(1);
    expect(driveProblems(meta)).toEqual([]);
  });
  it('keeps the published structure', () => {
    expect(PIERS[1] - PIERS[0]).toBeCloseTo(95);
    expect(depth(MID)).toBeCloseTo(1.5); expect(depth(PIERS[0])).toBeCloseTo(3.5);
    expect(stationOf(at(80)[0], at(80)[2])).toBeCloseTo(80);
    expect(linkReach(LINK)).toBeLessThan(-5); expect(linkReach(LINK)).toBeGreaterThan(-8);
    for (let s = 0; s < LEN; s++) expect(Math.abs(deckY(s + 1) - deckY(s))).toBeLessThan(0.05);
  });
  it('contains karts on the deck', () => {
    const c = meta.collisions[0];
    expect(c.wallAt!(W(60, 2.9), 0.5)).not.toBeNull();
    expect(c.wallAt!(W(150, -2.9), 0.5)).not.toBeNull();
    expect(c.exclusiveAt!(W(60))).toBe(true);
  });
  it('builds every LOD within budget', async () => { expect(await geometryProblems(meta, build)).toEqual([]); });
  it('faces the soffit and piers outward at every LOD', async () => {
    for (const { root } of await lods(meta, build)) {
      root.updateMatrixWorld(true);
      const hit = (from: number[], to: number[]) => {
        const a = new THREE.Vector3(...from), d = new THREE.Vector3(...to).sub(a);
        return new THREE.Raycaster(a, d.clone().normalize(), 0, d.length()).intersectObject(root, true)[0];
      };
      const up = hit(at(MID, 0, -5), at(MID, 0, 0));
      expect(up).toBeDefined();
      expect(up.point.y).toBeCloseTo(deckY(MID) - 1.5, 1);
      for (const p of PIERS) for (const [ds, o] of [[0, 6], [0, -6], [8, 0.3], [-8, -0.3]]) {
        const a = at(p + ds, o), c = at(p, ds ? o : 0);
        const h = hit([a[0], WATER + 1, a[2]], [c[0], WATER + 1, c[2]]);
        expect(h).toBeDefined();
        expect(h.distance).toBeLessThan(Math.hypot(ds, ds ? 0 : o));
      }
    }
  });
  it('keeps the crowd on the deck', () => {
    const crowd = meta.world.anchors.filter((a) => a.kind === 'crowd');
    expect(crowd.length).toBeGreaterThan(0);
    for (const a of crowd) {
      const [x, z] = toLocal2(meta, [a.pos[0], a.pos[2]]);
      expect(Math.abs(offsetOf(x, z)) + (a.radius ?? 0)).toBeLessThanOrEqual(3);
    }
  });
  it('adds detail within the high and ultra budgets', async () => {
    let last = (await buildLod({ ...meta, ...build }, 0)).stats.tris;
    for (const tier of ['high', 'ultra'] as const) {
      const { root, stats } = await buildLod({ ...meta, ...build }, 0, 'high', tier);
      const bud = budgetFor(meta, tier)[0], f = flipped(root);
      expect(stats.tris).toBeGreaterThan(last);
      expect(stats.tris).toBeLessThan(bud.tris * 0.95);
      expect(stats.drawCalls).toBeLessThanOrEqual(bud.drawCalls);
      expect(f.bad).toBeLessThanOrEqual(f.all * 0.002);
      last = stats.tris;
    }
  });
});
