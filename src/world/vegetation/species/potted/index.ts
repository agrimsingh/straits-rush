/**
 * Compact potted plants for shophouse fronts. The origin is at the soil; the caller draws the pot.
 * Geometry is generated at load and borrows cells from the hero-c atlases, so it adds no textures.
 */
import { boundsOf, clamp01, makeModel, Rng } from '../../core/build';
import { SPECIES, type SpeciesId } from '../../core/catalog';
import type { AtlasLookup, PlantLod, PlantModel, SpeciesDef } from '../../core/model';
import { Kit } from './kit';
import { PLANTS, type PlantDef } from './plants';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function build(id: SpeciesId, P: PlantDef, v: number, look: AtlasLookup): PlantModel {
  const info = SPECIES[id];
  const lods = [0, 1, 2].map((l) => { const K = new Kit(look, P.atlases, info.height, l); P.grow(K, v); return K.finish(); }) as [PlantLod, PlantLod, PlantLod];
  const b = boundsOf(lods[0]), ex = b.max[0] - b.min[0], ez = b.max[2] - b.min[2];
  // Bring the plant near its catalog size and keep every level inside the same bounds.
  const ky = clamp(b.max[1], info.height * 0.95, info.height * 1.05) / b.max[1];
  const wide = (ex + ez) / 2, kx = Math.min(clamp(wide, info.crown * 0.95, info.crown * 1.05) / wide, 0.79 / Math.max(ex, ez));
  const o = new Rng('tone/' + id + v).range(0, 40);
  lods.forEach((l, i) => {
    const q = boundsOf(l), f = (a: number) => (i ? clamp((b.max[a] - b.min[a]) / (q.max[a] - q.min[a]), 0.85, 1.15) : 1);
    const fx = f(0) * kx, fz = f(2) * kx, fy = ky * (i ? clamp(b.max[1] / q.max[1], 0.85, 1.15) : 1);
    for (const { geometry: g } of l.parts) for (let k = 0; k < g.vertexCount; k++) {
      const p = g.position, x = (p[k * 3] *= fx), y = (p[k * 3 + 1] *= fy), z = (p[k * 3 + 2] *= fz);
      // Broad shifts of tone across the plant and a little shade near the soil.
      const w = 0.05 * Math.sin(x * 5 + y * 3 + o) + 0.03 * Math.sin(z * 7 - y * 4 + o * 2);
      const s = 1 - 0.12 * (1 - clamp01(y / 0.3)), val = s * (1 + 0.07 * Math.sin(z * 4 + x * 3 - y * 5 + o));
      const m = [val * (1 + w), val, val * (1 - w * 0.6), s];
      for (let c = 0; c < 4; c++) g.tint[k * 4 + c] = Math.min(255, Math.round(g.tint[k * 4 + c] * m[c]));
    }
  });
  return makeModel(id, v, lods, { sway: P.sway, branchSway: P.sway * 0.6, clearHeight: P.clear });
}

export const species: SpeciesDef[] = (Object.entries(PLANTS) as [SpeciesId, PlantDef][]).map(([id, P]) => ({
  id, variantCount: SPECIES[id].variants, atlases: P.atlases, hero: true, build: (v, look) => build(id, P, v, look),
}));
