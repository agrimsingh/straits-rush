// Yellow flame grown in Blender. Geometry is baked offline by tools/.
import type { SpeciesDef } from '../../core/model';

export const ID = 'yellow-flame';
/** Variant 0 is in full flower, variant 1 lightly flowering. */
export const VARIANTS = 2;
export const ATLASES = ['hero-d-flame/bark', 'hero-d-flame/leaves'];

/** One baked version per quality tier; `cap` bounds the triangles of each LOD. Ultra and above reuse `high`. */
export const TIERS = [
  { name: 'medium', minLevel: 1, dir: 'hero-d-flame', cap: [20000, 6000, 2400, 900] },
  { name: 'high', minLevel: 2, dir: 'hero-d-flame-high', cap: [30000, 8500, 3000, 900] },
];

export const species: SpeciesDef[] = TIERS.map((t) => ({
  id: ID, variantCount: VARIANTS, atlases: ATLASES, baked: true, hero: true, minLevel: t.minLevel, modelDir: t.dir,
  build: () => { throw new Error(`${ID} is pre-baked; load models/${t.dir}/${ID}-<variant>.bin`); },
}));
