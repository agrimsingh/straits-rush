/** Hero hedges, beds, shrubs and citywide understory rebuilds. Geometry is baked offline by tools/build.sh. */
import { SPECIES, type SpeciesId } from '../../core/catalog';
import type { SpeciesDef } from '../../core/model';

export const HERO_C: SpeciesId[] = ['hero-hedge', 'hero-bed', 'hero-shrub'];
/** Catalog species replaced in place. bed-layered keeps the two calm variants (4, 5) of the original. */
export const CITY_C: [SpeciesId, number][] = [['bed-layered', 6], ['hedge-low', 2], ['broadleaf-cluster', 3], ['heliconia', 2]];

/** Second wave of citywide rebuilds, all on one atlas. */
export const SHRUBS_C: SpeciesId[] = ['ti-plant', 'ixora', 'groundcover', 'fern-clump', 'ornamental-grass', 'bougainvillea', 'bougainvillea-drape', 'hedge-tall'];

/** Richer geometric versions for the high and ultra tiers. */
export const HIGH_C: [SpeciesId, number][] = [['bed-layered', 6], ['hedge-low', 2]];

const baked = (id: SpeciesId): SpeciesDef['build'] => () => { throw new Error(`${id} is baked; run species/hero-c/tools/build.sh`); };

export const species: SpeciesDef[] = [
  ...HERO_C.map((id) => ({ id, variantCount: SPECIES[id].variants, atlases: ['hero-c/leaves'], baked: true, build: baked(id) })),
  ...CITY_C.map(([id, variantCount]) => ({ id, variantCount, atlases: ['hero-c/leaves', 'hero-c/city'], baked: true, hero: true, build: baked(id) })),
  ...SHRUBS_C.map((id) => ({ id, variantCount: SPECIES[id].variants, atlases: ['hero-c/shrubs'], baked: true, hero: true, build: baked(id) })),
  ...HIGH_C.map(([id, variantCount]) => ({ id, variantCount, atlases: ['hero-c/leaves', 'hero-c/city'], baked: true, hero: true, minLevel: 2, modelDir: 'hero-c-high', build: baked(id) })),
];
