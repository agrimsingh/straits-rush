// Rain tree grown in Blender. Geometry is baked offline by tools/.
import type { SpeciesDef } from '../../core/model';

export const ID = 'rain-tree';
export const VARIANTS = 3;
export const ATLASES = ['hero-d/bark', 'hero-d/leaves'];

/** One baked version per quality tier; `cap` bounds the triangles of each LOD. Ultra and above reuse `high`. */
export const TIERS = [
  { name: 'medium', minLevel: 1, dir: 'hero-d', cap: [28000, 8000, 3000, 900] },
  { name: 'high', minLevel: 2, dir: 'hero-d-high', cap: [42000, 11000, 3500, 900] },
];

export const species: SpeciesDef[] = TIERS.map((t) => ({
  id: ID, variantCount: VARIANTS, atlases: ATLASES, baked: true, hero: true, minLevel: t.minLevel, modelDir: t.dir,
  build: () => { throw new Error(`${ID} is pre-baked; load models/${t.dir}/${ID}-<variant>.bin`); },
}));
