import { describe, expect, it } from 'vitest';
import { grow, sprays, type Form } from './grow';
import { raffles } from './layout';
import { baker } from './light';
import { ST } from './mesh';
import { growPark, type ParkForm } from './park';

const foliage = sprays(Object.fromEntries(['ka0', 'ha0'].map((k) => [k, { rect: [0, 0, 0.25, 0.25] as [number, number, number, number], pivot: [0.5, 0.1] as [number, number] }])));

describe('nightform-b trees', () => {
  for (const form of ['keruing', 'mahogany'] as Form[]) {
    it(`grows a ${form} with coarser levels and room kept toward the track`, () => {
      const g = grow({ form, h: 12, w: 7, clear: 4, seed: 11, front: 3, foliage });
      const tris = g.lods.map(([w, l]) => (w.ni + l.ni) / 3);
      expect(tris[0]).toBeGreaterThan(tris[1]);
      expect(tris[1]).toBeGreaterThan(tris[2]);
      expect(tris[2]).toBeGreaterThan(0);
      for (const b of g.blobs) expect(b.p[0]).toBeLessThanOrEqual(3);
      for (const [w, l] of g.lods) for (const m of [w, l]) expect(m.a.subarray(0, m.n * ST).every(Number.isFinite)).toBe(true);
    });
  }

  for (const form of ['pruned', 'flame'] as ParkForm[]) {
    it(`grows a ${form} park tree lit from the side of its lamps`, () => {
      const g = growPark({ form, h: 16, w: 12, clear: 5, seed: 7, front: 6, back: 8, light: [1, 0.4, 0] });
      const tris = g.lods.map((l) => l.m.ni / 3);
      expect(tris[0]).toBeGreaterThan(tris[1]);
      expect(tris[1]).toBeGreaterThan(tris[2]);
      expect(tris[2]).toBeGreaterThan(0);
      const { m, l, r } = g.lods[1], sum = [0, 0], n = [0, 0];
      expect(l.every(Number.isFinite) && r.every(Number.isFinite) && m.a.subarray(0, m.n * ST).every(Number.isFinite)).toBe(true);
      for (let i = 0; i < m.n; i++) {
        if (l[i * 4 + 3]) continue;
        expect(m.a[i * ST + 7]).toBeLessThanOrEqual(0.8 + 1e-6);
        const k = m.a[i * ST] > 0 ? 0 : 1; sum[k] += l[i * 4]; n[k]++;
      }
      expect(sum[0] / n[0]).toBeGreaterThan((1.5 * sum[1]) / n[1]);
    });
  }

  it('plants the right verge beside War Memorial Park clear of the grandstand', () => {
    const at = (s: number, d: number, h = 0): [number, number, number] => [d, h, s];
    const site = { at, out: (s: number, side: number, e: number, h = 0) => at(s, side * (8 + e), h), ground: () => ({ y: 0, kind: 'grass' }), building: () => false };
    const plan = raffles(site, [280, 450], { taken: () => false, stands: [{ s0: 393, s1: 437, side: -1, e0: 5, e1: 13.5 }] });
    expect(plan.plants.length).toBeGreaterThan(15);
    for (const p of plan.plants) if (p.s > 393 && p.s < 437) expect(p.e).toBeGreaterThan(13.5);
    expect(plan.replaces(350, 10, false, -1)).toBe(true);
    expect(plan.replaces(350, 10, false, 1)).toBe(false);
    expect(plan.replaces(350, 10, true, -1)).toBe(false);
  });

  it('lights the side of a crown that faces the lamp', () => {
    const g = grow({ form: 'keruing', h: 10, w: 6, clear: 3.5, seed: 5, foliage });
    const leaf = g.lods[1][1];
    baker(g.blobs, { lamps: [{ p: [10, 10, 0], dir: [-0.7, -0.7, 0], k: 1 }], road: [12, 0, 0], density: 1.6, spill: 0.1 })(leaf, false);
    const sum = [0, 0], n = [0, 0];
    for (let i = 0; i < leaf.n; i++) { const k = leaf.a[i * ST] > 0 ? 0 : 1; sum[k] += leaf.a[i * ST + 11]; n[k]++; }
    expect(sum[0] / n[0]).toBeGreaterThan((2 * sum[1]) / n[1]);
  });
});
