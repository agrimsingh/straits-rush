/** Understory species: shrubs, hedges, roadside beds and groundcover. Pure, worker-safe. */
import { bakeOcclusion, boundsOf, makeModel, type V3 } from '../../core/build';
import { SPECIES, type SpeciesId } from '../../core/catalog';
import type { PlantLod, PlantModel, SpeciesDef } from '../../core/model';
import { ATLAS, FALLBACK, Kit, type Manifest } from './kit';
import { FORMS } from './plants';

const cl = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

function meanAo(l: PlantLod) {
  const t = l.parts[0].geometry.tint; let s = 0;
  for (let i = 3; i < t.length; i += 4) s += t[i];
  return s / (t.length / 4);
}

export function buildPlant(id: SpeciesId, variant: number, man: Manifest = FALLBACK): PlantModel {
  const info = SPECIES[id], form = FORMS[id]!;
  const linear = info.length > 0, drape = info.kind === 'drape';
  const lods: PlantLod[] = [];
  let fit: V3 = [1, 1, 1], ao0 = 0;
  let b0: { min: V3; max: V3 } | null = null;
  for (let lod = 0; lod < 3; lod++) {
    const K = new Kit(lod, man, `${id}#${variant}`);
    const nominal = form.height?.(variant) || info.height;
    K.H = nominal;
    K.vol = { c: [0, info.height * 0.4, 0], r: [info.crown / 2, info.height * 0.6, info.crown / 2] };
    form.gen(K, variant);
    const L: PlantLod = { parts: [{ atlas: ATLAS, geometry: K.g.finish() }] };
    const g = L.parts[0].geometry, b = boundsOf(L);
    const ext = (bb: typeof b, a: number) => bb.max[a] - bb.min[a];
    const hgt = (bb: typeof b) => (drape ? -bb.min[1] : bb.max[1]);
    let s: V3;
    if (lod === 0) {
      // Pull the measured size inside the catalog tolerance.
      const want = (have: number, nom: number) => cl(have, nom * 0.95, nom * 1.08) / have;
      const ky = want(hgt(b), nominal);
      if (linear) fit = [id === 'creeper-wall' ? want(ext(b, 0), info.length) : 1, ky, want(ext(b, 2), info.crown)];
      else { const kx = want((ext(b, 0) + ext(b, 2)) / 2, info.crown); fit = [kx, ky, kx]; }
      s = fit;
    } else {
      const o = b0!;
      const m = (a: number) => cl((ext(o, a) / ext(b, a)) * 0.97, 0.7, 1.3);
      s = [m(0), cl(hgt(o) / hgt(b), 0.75, 1.3), m(2)];
      if (linear) s[0] = cl((ext(o, 0) / ext(b, 0)), 0.85, 1.15);
    }
    for (let i = 0; i < g.position.length; i += 3) { g.position[i] *= s[0]; g.position[i + 1] *= s[1]; g.position[i + 2] *= s[2]; }
    if (lod === 0) b0 = boundsOf(L);
    bakeOcclusion(L, () => true, form.occ ?? 0.45, 0.35, lod === 0 ? 14 : 10);
    if (lod === 0) ao0 = meanAo(L);
    else { const k = ao0 / meanAo(L); for (let i = 3; i < g.tint.length; i += 4) g.tint[i] = Math.min(255, Math.round(g.tint[i] * k)); }
    lods.push(L);
  }
  const m = makeModel(id, variant, lods as [PlantLod, PlantLod, PlantLod], { sway: form.sway, branchSway: form.branchSway, clearHeight: form.clear ?? 0 });
  if (drape) m.height = -m.min[1];
  if (linear) m.crown = m.max[2] - m.min[2];
  return m;
}

export const species: SpeciesDef[] = (Object.keys(FORMS) as SpeciesId[]).map((id) => {
  const n = Math.max(SPECIES[id].variants, FORMS[id]!.variants ?? 0);
  return {
    id, variantCount: n, atlases: [ATLAS],
    build: (variant, atlas) => {
      const man = atlas(ATLAS) as Manifest;
      // An atlas older than this code lacks the newer cells.
      return buildPlant(id, ((variant % n) + n) % n, man?.cells?.['mass.bed5'] ? man : FALLBACK);
    },
  };
});
