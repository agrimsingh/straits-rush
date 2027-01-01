// Tembusu grown in Blender. Geometry is baked offline by tools/.
import type { SpeciesDef } from '../../core/model';

export const ID = 'tembusu';
/** Variant 0 is a younger tree with a tapered crown, variant 1 an old tree with a broad, spreading crown. */
export const VARIANTS = 2;
export const ATLASES = ['hero-d-tembusu/bark', 'hero-d-tembusu/leaves'];

/** One baked version per quality tier; `cap` bounds the triangles of each LOD. Ultra and above reuse `high`. */
export const TIERS = [
  { name: 'medium', minLevel: 1, dir: 'hero-d-tembusu', cap: [16000, 4600, 1660, 512] },
  { name: 'high', minLevel: 2, dir: 'hero-d-tembusu-high', cap: [26000, 8000, 3000, 512] },
];

export const species: SpeciesDef[] = TIERS.map((t) => ({
  id: ID, variantCount: VARIANTS, atlases: ATLASES, baked: true, hero: true, minLevel: t.minLevel, modelDir: t.dir,
  build: () => { throw new Error(`${ID} is pre-baked; load models/${t.dir}/${ID}-<variant>.bin`); },
}));
