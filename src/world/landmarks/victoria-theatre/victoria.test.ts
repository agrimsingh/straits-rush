import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bakeable, geometryHash } from '../_kit/bake/format';
import { buildLod } from '../_kit/kit';
import { budgetFor, type Lod } from '../_kit/meta';
import { flipped } from '../_river-bridges/check';
import build from './build';
import { CLOCK_Y, FRONT, TH, THEATRE_X, TOP, TZ } from './layout';
import meta from './meta';

const def = { ...meta, ...build };

describe('victoria-theatre', () => {
  it('builds every LOD within budget with outward faces', async () => {
    for (const l of [0, 1, 2] as Lod[]) {
      const { root, stats } = await buildLod(def, l, 'medium');
      const bud = budgetFor(meta)[l];
      expect(stats.tris).toBeLessThan(bud.tris);
      expect(stats.drawCalls).toBeLessThanOrEqual(bud.drawCalls);
      const f = flipped(root);
      expect(f.bad / f.all).toBeLessThan(0.002);
      expect(new THREE.Box3().setFromObject(root).max.y).toBeCloseTo(TOP, 0);
      root.updateMatrixWorld(true);
      const hit = (o: number[], d: number[]) => new THREE.Raycaster(new THREE.Vector3(...o), new THREE.Vector3(...d)).intersectObject(root, true)[0].point;
      expect(hit([0, CLOCK_Y, -60], [0, 0, 1]).z).toBeCloseTo(TZ - TH - 0.08, 1);
      expect(hit([60, CLOCK_Y, TZ], [-1, 0, 0]).x).toBeCloseTo(TH + 0.08, 1);
      expect(hit([60, 17.5, 3.3], [-1, 0, 0]).x).toBeGreaterThan(THEATRE_X - 0.5);
      expect(hit([11, 17.5, -60], [0, 0, 1]).z).toBeLessThan(FRONT + 0.5);
    }
  }, 60000);

  it('keeps baked geometry identical across quality tiers', async () => {
    const [a, b] = await Promise.all([buildLod(def, 0, 'medium'), buildLod(def, 0, 'high')]);
    expect(geometryHash(bakeable(b.root))).toBe(geometryHash(bakeable(a.root)));
    expect(b.stats.tris).toBeGreaterThan(a.stats.tris);
  }, 60000);
});
