import { describe, expect, it } from 'vitest';
import { IDS, buildCluster } from './model';

describe('beachrd-c cluster', () => {
  const lods = [0, 1, 2].map((l) => buildCluster(l));
  it('keeps three LODs inside the cluster budget', () => {
    expect(lods[0].tris).toBeLessThan(40000);
    expect(lods[1].tris).toBeLessThan(15000);
    expect(lods[2].tris).toBeLessThan(4000);
    expect(lods[1].tris).toBeLessThan(lods[0].tris);
    expect(lods[2].tris).toBeLessThan(lods[1].tris);
  });
  it('builds finite geometry for every tower', () => {
    for (const id of IDS) expect(buildCluster(2, (i) => i === id).tris).toBeGreaterThan(20);
    for (const g of lods) {
      expect(g.pos.every(Number.isFinite) && g.nrm.every(Number.isFinite) && g.c.every(Number.isFinite)).toBe(true);
      expect(Math.max(...g.idx.slice(0, 1000))).toBeLessThan(g.pos.length / 3);
    }
  });
});
