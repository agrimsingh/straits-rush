import { describe, expect, it } from 'vitest';
import { triCount } from '../../core/build';
import { SPECIES, TRI_BUDGET } from '../../core/catalog';
import { COVER, FALLBACK, LEAVES } from './cells';
import type { PlantLod } from '../../core/model';
import { species } from './index';

const lookup = (id: string) => FALLBACK[id];
const cells = Object.entries(FALLBACK[LEAVES].cells);
function leafArea(l: PlantLod) {
  const g = l.parts.find((p) => p.atlas === LEAVES)!.geometry, P = g.position;
  let sum = 0;
  for (let i = 0; i < g.index.length; i += 3) {
    const [a, b, c] = [g.index[i], g.index[i + 1], g.index[i + 2]];
    const e = [0, 1, 2].map((k) => P[b * 3 + k] - P[a * 3 + k]), f = [0, 1, 2].map((k) => P[c * 3 + k] - P[a * 3 + k]);
    const u = (g.uv[a * 2] + g.uv[b * 2] + g.uv[c * 2]) / 3, v = (g.uv[a * 2 + 1] + g.uv[b * 2 + 1] + g.uv[c * 2 + 1]) / 3;
    const n = cells.find(([, { rect: r }]) => u >= r[0] && u <= r[2] && v >= r[1] && v <= r[3])?.[0];
    sum += (Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]) / 2) * (n ? COVER[n] : 0.45);
  }
  return sum;
}

describe('palm species', () => {
  it('covers every core species', () => {
    for (const s of Object.values(SPECIES)) if (s.family === 'palms' && s.core) expect(species.some((d) => d.id === s.id)).toBe(true);
  });

  for (const d of species) it(`${d.id} fits budget and size`, () => {
    const info = SPECIES[d.id];
    expect(d.variantCount).toBe(info.variants);
    for (let v = 0; v < d.variantCount; v++) {
      const m = d.build(v, lookup);
      // The crown of a flat fan is its width in the fan plane.
      const crown = d.id === 'travellers-palm' ? m.max[0] - m.min[0] : m.crown;
      expect(Math.abs(m.height / info.height - 1)).toBeLessThan(0.15);
      expect(Math.abs(crown / info.crown - 1)).toBeLessThan(0.15);
      expect(m.lods).toHaveLength(3);
      const area = leafArea(m.lods[0]);
      m.lods.forEach((l, i) => {
        expect(triCount(l)).toBeGreaterThan(0);
        expect(triCount(l)).toBeLessThanOrEqual(TRI_BUDGET[info.kind][i]);
        if (i) expect(Math.abs(leafArea(l) / area - 1)).toBeLessThan(0.15);
        for (const { atlas, geometry: g } of l.parts) {
          expect(g.position.every(Number.isFinite) && g.normal.every(Number.isFinite)).toBe(true);
          if (atlas === LEAVES) expect(g.uv.every((x) => x >= -1e-4 && x <= 1.0001)).toBe(true);
        }
      });
    }
  });
});
