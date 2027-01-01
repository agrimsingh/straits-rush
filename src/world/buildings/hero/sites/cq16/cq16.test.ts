import { describe, expect, it } from 'vitest';
import { HeroMesh } from '../../api';
import { Rng } from '../../../core/geom';
import { SITE } from './index';
import { signFront } from './look';

const tris = (m: HeroMesh): number => m.tris + m.instances.reduce((n, i) => n + tris(i.mod.mesh), 0);
const build = (k: number, lod: 0 | 1 | 2) => { const m = new HeroMesh(); SITE[k].build({ lod, m, rng: new Rng(1), b: [] }); return m; };

describe('16 Collyer Quay', () => {
  SITE.forEach((h, k) => {
    it(`${h.id} stays within budget`, () => {
      const [a, b, c] = [build(k, 0), build(k, 1), build(k, 2)].map((m) => { for (const v of m.pos) if (!Number.isFinite(v)) throw new Error('bad vertex'); return tris(m); });
      expect(a).toBeLessThan(k ? 60000 : 150000);
      expect(b).toBeLessThan(a * 0.15);
      expect(c).toBeLessThan(a * 0.04);
    });
  });
  it('keeps the rooftop signs at every LOD', () => {
    for (const l of [0, 1, 2] as const) expect(build(0, l).surfs).toContainEqual(signFront);
  });
});
