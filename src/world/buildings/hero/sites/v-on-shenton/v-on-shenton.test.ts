import { describe, expect, it } from 'vitest';
import { HeroMesh } from '../../api';
import { Rng } from '../../../core/geom';
import { SITE } from './index';

const count = (m: HeroMesh): number => m.tris + m.instances.reduce((s, i) => s + count(i.mod.mesh), 0);
const build = (lod: 0 | 1 | 2) => { const m = new HeroMesh(); SITE[0].build({ lod, m, rng: new Rng(1), b: [] }); return m; };

describe('V on Shenton', () => {
  const lods = [build(0), build(1), build(2)];
  it('stays within the budget for two towers', () => {
    expect(count(lods[0])).toBeLessThan(240000);
    expect(count(lods[1])).toBeLessThan(30000);
    expect(count(lods[2])).toBeLessThan(6000);
  });
  it('keeps its height and signs at every LOD', () => {
    for (const m of lods) {
      let top = 0;
      for (let i = 0; i < m.pos.length; i++) { if (!Number.isFinite(m.pos[i])) throw new Error('bad vertex'); if (i % 3 === 1) top = Math.max(top, m.pos[i]); }
      expect(top - 4).toBeGreaterThan(235); expect(top - 4).toBeLessThan(240);
      expect(m.signs.some((s) => s.text === 'UIC Building')).toBe(true);
    }
  });
});
