import { describe, expect, it } from 'vitest';
import { triCount } from '../../core/build';
import { SPECIES, SPECIES_IDS, TRI_BUDGET } from '../../core/catalog';
import { species } from './index';
import { FALLBACK } from './kit';
import { FORMS } from './plants';

describe('understory species', () => {
  it('covers the family and follows the catalog', () => {
    expect(species.map((s) => s.id).sort()).toEqual(SPECIES_IDS.filter((i) => SPECIES[i].family === 'understory').sort());
    for (const d of species) {
      const info = SPECIES[d.id];
      expect(d.variantCount).toBeGreaterThanOrEqual(info.variants);
      for (let v = 0; v < d.variantCount; v++) {
        const m = d.build(v, () => FALLBACK), tag = `${d.id}-${v}`;
        expect(Math.abs(m.height / (FORMS[d.id]!.height?.(v) || info.height) - 1), tag).toBeLessThan(0.15);
        expect(Math.abs(m.crown / info.crown - 1), tag).toBeLessThan(0.15);
        m.lods.forEach((l, i) => {
          const n = triCount(l);
          expect(n, tag).toBeGreaterThan(0);
          expect(n, `${tag} lod${i}`).toBeLessThanOrEqual(TRI_BUDGET[info.kind][i]);
          const g = l.parts[0].geometry;
          expect(g.position.every(Number.isFinite) && g.normal.every(Number.isFinite) && g.uv.every(Number.isFinite), tag).toBe(true);
        });
        if (info.kind === 'segment') expect(m.max[0] - m.min[0], tag).toBeGreaterThanOrEqual(info.length);
        if (info.kind === 'drape') expect(m.min[1] + m.max[1], tag).toBeLessThan(0);
        if (info.kind === 'climber') expect(m.max[2], tag).toBeLessThan(0.1);
      }
    }
  });
});
