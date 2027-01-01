import { describe, expect, it } from 'vitest';
import { SPECIES, SPECIES_IDS, TRI_BUDGET } from '../../core/catalog';
import type { AtlasManifest } from '../../core/model';
import { species } from './index';
import manifests from './manifests.json';

const atlas = (id: string) => (manifests as unknown as Record<string, AtlasManifest>)[id];

describe('canopy trees', () => {
  it('covers every core canopy species', () => {
    const have = new Set(species.map((s) => s.id));
    for (const id of SPECIES_IDS) if (SPECIES[id].family === 'canopy' && SPECIES[id].core) expect(have.has(id), id).toBe(true);
  });

  for (const s of species) for (let v = 0; v < s.variantCount; v++) it(`${s.id} #${v} is valid`, () => {
    expect(s.variantCount).toBe(SPECIES[s.id].variants);
    const m = s.build(v, atlas);
    expect(Math.abs(m.height / SPECIES[s.id].height - 1)).toBeLessThan(0.15);
    expect(Math.abs(m.crown / SPECIES[s.id].crown - 1)).toBeLessThan(0.15);
    expect(m.min[1]).toBeLessThan(-0.2);
    m.lods.forEach((lod, i) => {
      expect(lod.parts.reduce((a, p) => a + p.geometry.index.length / 3, 0)).toBeLessThanOrEqual(TRI_BUDGET.tree[i]);
      for (const { atlas: a, geometry: g } of lod.parts) {
        expect(g.position.every(Number.isFinite)).toBe(true);
        expect(g.index.every((x) => x < g.vertexCount)).toBe(true);
        let worst = 0;
        for (let k = 0; k < g.normal.length; k += 3) worst = Math.max(worst, Math.abs(Math.hypot(g.normal[k], g.normal[k + 1], g.normal[k + 2]) - 1));
        expect(worst).toBeLessThan(0.01);
        if (atlas(a).kind === 'foliage') expect(g.uv.every((x) => x >= 0 && x <= 1)).toBe(true);
      }
    });
    // Limbs: counter-clockwise winding faces outward.
    const g = m.lods[0].parts[0].geometry, p = g.position, n = g.normal;
    let out = 0;
    for (let k = 0; k < g.index.length; k += 3) {
      const a = g.index[k] * 3, b = g.index[k + 1] * 3, c = g.index[k + 2] * 3;
      const u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], w = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
      if ((u[1] * w[2] - u[2] * w[1]) * n[a] + (u[2] * w[0] - u[0] * w[2]) * n[a + 1] + (u[0] * w[1] - u[1] * w[0]) * n[a + 2] > 0) out++;
    }
    expect(out / (g.index.length / 3)).toBeGreaterThan(0.95);
  });

  it('is deterministic', () => {
    const s = species[3];
    expect(s.build(0, atlas).lods[1].parts[1].geometry.position).toEqual(s.build(0, atlas).lods[1].parts[1].geometry.position);
  });
});
