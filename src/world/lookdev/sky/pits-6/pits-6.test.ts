import { describe, expect, it } from 'vitest';
import { buildModel } from './model';

describe('pits-6', () => {
  const lods = [0, 1, 2].map((l) => buildModel(l));
  it('keeps three LODs inside the cluster budget', () => {
    expect(lods[0].tris).toBeLessThan(20000);
    expect(lods[1].tris).toBeLessThan(15000);
    expect(lods[2].tris).toBeLessThan(3000);
    expect(lods[1].tris).toBeLessThan(lods[0].tris);
    expect(lods[2].tris).toBeLessThan(lods[1].tris);
  });
  it('builds finite geometry', () => {
    for (const g of lods) {
      for (const a of [g.pos, g.nrm, g.uv, g.a, g.b, g.c]) expect(a.every(Number.isFinite)).toBe(true);
      expect(g.idx.reduce((m, i) => Math.max(m, i), 0)).toBeLessThan(g.pos.length / 3);
    }
  });
});
