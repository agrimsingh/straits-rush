import { describe, expect, it } from 'vitest';
import { triCount } from '../../core/build';
import { SPECIES, SPECIES_IDS, TRI_BUDGET } from '../../core/catalog';
import type { AtlasCell, AtlasManifest } from '../../core/model';
import { contactFor } from '../../runtime/contact';
import type { PreparedModel } from '../../runtime/merge';
import { neededVariants } from '../../runtime/usage';
import { species } from './index';
import { CITY, SHRUBS } from './kit';

// Stand-in manifests, so the test runs without the shared atlases.
const cell: AtlasCell = { rect: [0, 0, 0.5, 0.5], pivot: [0.5, 0], sizeM: [0.4, 0.4], outline: [[0.2, 0], [0.8, 0], [1, 0.5], [0.8, 1], [0.2, 1], [0, 0.5]] };
const atlas = (id: string, names: string[]): AtlasManifest => ({ id, kind: 'foliage', size: [2048, 2048], roughness: 0.55, meanAlbedo: [0.05, 0.08, 0.035], cells: Object.fromEntries(names.map((n) => [n, cell])) });
const ATLASES: Record<string, AtlasManifest> = {
  [CITY]: atlas(CITY, ['alo0', 'paddle0', 'paddle1', 'lime']),
  [SHRUBS]: atlas(SHRUBS, ['bark3', 'ti2a', 'ixL.s0', 'ixL.s1', 'lod-cluster.ixL', 'core.syL']),
};

describe('potted species', () => {
  it('covers the family and stays loaded for callers', () => {
    expect(species.map((s) => s.id).sort()).toEqual(SPECIES_IDS.filter((i) => SPECIES[i].family === 'potted').sort());
    const need = neededVariants(species, new Int16Array(SPECIES_IDS.length).fill(-1), []);
    for (const d of species) expect(need.get(d.id)).toBe(SPECIES[d.id].variants);
  });

  it('fits a pot and the triangle budget', () => {
    for (const d of species) for (let v = 0; v < d.variantCount; v++) {
      const info = SPECIES[d.id], m = d.build(v, (a) => ATLASES[a]), tag = `${d.id}-${v}`;
      expect(Math.abs(m.height / info.height - 1), tag).toBeLessThan(0.1);
      expect(Math.abs(m.crown / info.crown - 1), tag).toBeLessThan(0.1);
      expect(m.height).toBeGreaterThan(0.6); expect(m.height).toBeLessThan(1.2);
      expect(Math.max(m.max[0] - m.min[0], m.max[2] - m.min[2]), tag).toBeLessThan(0.8);
      m.lods.forEach((l, i) => {
        expect(triCount(l), tag).toBeGreaterThan(0);
        expect(triCount(l), `${tag} lod${i}`).toBeLessThanOrEqual(TRI_BUDGET.shrub[i]);
        for (const { atlas: a, geometry: g } of l.parts) {
          expect(d.atlases).toContain(a);
          expect(g.position.every(Number.isFinite) && g.normal.every(Number.isFinite) && g.uv.every(Number.isFinite), tag).toBe(true);
          // Whatever touches the soil stays inside the rim.
          for (let k = 0; k < g.vertexCount; k++) if (g.position[k * 3 + 1] < 0.02) expect(Math.hypot(g.position[k * 3], g.position[k * 3 + 2]), tag).toBeLessThan(0.18);
        }
      });
      expect(contactFor(m as unknown as PreparedModel, 'shrub')).toBeNull();
    }
  });
});
