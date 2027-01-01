// Palms and ornamental trees. Pure module: safe in workers and Node.
import { makeModel } from '../../core/build';
import { SPECIES, type SpeciesId } from '../../core/catalog';
import type { AtlasLookup, PlantLod, SpeciesDef } from '../../core/model';
import { fanLod, growFan, growTraveller, travellerLod } from './broad';
import { BARK, LEAVES } from './cells';
import { applyFit, fitTransform } from './mesh';
import { OPTIONAL, PALMS, growPalm, palmLod } from './palm';
import { growBucida, growFrangipani, treeLod } from './tree';

type Meta = { sway: number; branchSway: number; clearHeight: number };
function def(id: SpeciesId, meta: Meta, prep: (v: number) => (lod: number, a: AtlasLookup) => PlantLod, flatFan = false): SpeciesDef {
  const info = SPECIES[id];
  return {
    id, variantCount: info.variants, atlases: [BARK, LEAVES],
    build(variant, atlas) {
      const v = ((variant % info.variants) + info.variants) % info.variants, make = prep(v);
      const lods = [make(0, atlas), make(1, atlas), make(2, atlas)] as [PlantLod, PlantLod, PlantLod];
      // Keep every variant near the catalog size; variants keep a little of their own proportions.
      const [sx, sy] = fitTransform(lods[0], info.height * [1, 1.03, 0.97][v % 3], info.crown * [1, 0.97, 1.02][v % 3], flatFan);
      for (const l of lods) applyFit(l, sx, sy);
      return makeModel(id, variant, lods, { ...meta, clearHeight: +(meta.clearHeight * sy).toFixed(2) });
    },
  };
}
const palm = (id: string, f: (typeof PALMS)[string]) => def(id as SpeciesId, { sway: f.sway, branchSway: f.branchSway, clearHeight: f.clear }, (v) => {
  const g = growPalm(f, `${id}:${v}`, v);
  return (lod, a) => palmLod(g.F, g.stems, lod, a);
});

export const species: SpeciesDef[] = [
  ...Object.entries(PALMS).map(([id, f]) => palm(id, f)),
  def('travellers-palm', { sway: 0.15, branchSway: 0.2, clearHeight: 3.5 }, (v) => { const t = growTraveller(v); return (l, a) => travellerLod(t, l, a); }, true),
  def('frangipani', { sway: 0.08, branchSway: 0.06, clearHeight: 2.0 }, (v) => { const t = growFrangipani(v); return (l, a) => treeLod(t, l, a); }),
  def('bucida', { sway: 0.15, branchSway: 0.1, clearHeight: 2.2 }, (v) => { const t = growBucida(v); return (l, a) => treeLod(t, l, a); }),
  ...Object.entries(OPTIONAL).map(([id, f]) => palm(id, f)),
  def('fan-palm', { sway: 0.2, branchSway: 0.15, clearHeight: 4.5 }, (v) => { const t = growFan(v); return (l, a) => fanLod(t, l, a); }),
];
