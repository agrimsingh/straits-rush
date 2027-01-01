import { describe, expect, it } from 'vitest';
import { HeroMesh } from '../../api';
import { Rng, pointInPoly } from '../../../core/geom';
import { SITE } from './index';
import { W, y } from './kit';
import { WORDMARK } from './tower';

const build = (lod: 0 | 1 | 2) => { const m = new HeroMesh(); SITE[0].build({ lod, m, rng: new Rng(1), b: [] }); return m; };

describe('20 Collyer Quay', () => {
  const lods = [build(0), build(1), build(2)];
  it('stays within budget', () => {
    expect(lods[0].tris).toBeLessThan(140000);
    expect(lods[1].tris).toBeLessThan(lods[0].tris * 0.15);
    expect(lods[2].tris).toBeLessThan(lods[0].tris * 0.04);
  });
  it('collides with the podium and leaves the colonnade open', () => {
    const c = SITE[0].collision; if (typeof c !== 'function') throw new Error('no collision');
    const col = c([]); if (Array.isArray(col)) throw new Error('expected a mode');
    const hit = (u: number, w: number, h: number) => { const [x, z] = W(u, w); return col.prisms.some((p) => p.y0 <= y(h) && p.y1 >= y(h) && pointInPoly(x, z, p.ring)); };
    expect(hit(50, 10, 1)).toBe(true); expect(hit(12, 2.5, 1)).toBe(false); expect(hit(12, 2.5, 10)).toBe(true);
    expect(hit(9.8, 1, 1)).toBe(true); expect(hit(12, 15, 60)).toBe(true);
  });
  it('keeps height and signs at every LOD', () => {
    for (const m of lods) {
      let top = 0;
      for (let i = 0; i < m.pos.length; i++) { if (!Number.isFinite(m.pos[i])) throw new Error('bad vertex'); if (i % 3 === 1) top = Math.max(top, m.pos[i]); }
      expect(top - 4).toBeGreaterThan(99); expect(top - 4).toBeLessThan(103);
      expect(m.surfs).toContain(WORDMARK);
    }
  });
});
