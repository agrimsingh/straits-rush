import { describe, expect, it } from 'vitest';
import { CELLS, SHARES, cellData } from './cells';
import { farsideOn } from './flag';
import { Styles } from './mesh';
import { PARTS } from './parts';
import { CLUSTERS, buildLod } from './scene';

describe('farside-a', () => {
  it('is on unless switched off', () => {
    expect(farsideOn(new URLSearchParams())).toBe(true);
    expect(farsideOn(new URLSearchParams('sky.farside-a=0'))).toBe(false);
  });
  it('has footprints for every replaced building', () => {
    for (const id of CLUSTERS.flatMap((c) => c.ids)) if (id !== 'w1077992828') expect(PARTS[id]).toBeDefined();
  });
  it('bakes nested lit shares', () => {
    const d = cellData();
    SHARES.forEach((s, c) => {
      let n = 0;
      for (let i = c; i < d.length; i += 4) { if (d[i]) n++; if (c && d[i - 1]) expect(d[i]).toBe(d[i - 1]); }
      expect(n / (CELLS * CELLS)).toBeCloseTo(s, 1);
    });
  });
  it('builds three lighter levels inside the cluster budget', () => {
    const s = new Styles();
    for (const c of CLUSTERS) {
      const t = ([0, 1, 2] as const).map((l) => { const m = buildLod(c, s, l); expect(m.pos.every(Number.isFinite) && m.nrm.every(Number.isFinite)).toBe(true); return m.tris; });
      expect(t[0]).toBeGreaterThan(t[1]); expect(t[1]).toBeGreaterThan(t[2]);
      expect(t[1]).toBeLessThanOrEqual(30000); expect(t[2]).toBeLessThanOrEqual(6000);
    }
  });
});
