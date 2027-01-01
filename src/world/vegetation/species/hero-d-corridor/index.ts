// Mature street forms of Hopea odorata and Sterculia parviflora, grown in Blender. Geometry is baked offline by tools/.
import type { SpeciesId } from '../../core/catalog';
import type { SpeciesDef } from '../../core/model';

/** Variant 0 is the narrower oval form, variant 1 the broader one. */
export const VARIANTS = 2;
export const ATLASES = ['hero-d-corridor/bark', 'hero-d-corridor/leaves'];

/** One baked version per quality tier. Ultra and above reuse `high`; low uses the catalog fallback. */
export const TIERS = [
  { name: 'medium', minLevel: 1, dir: 'hero-d-corridor' },
  { name: 'high', minLevel: 2, dir: 'hero-d-corridor-high' },
];

/** Height of the lowest foliage in metres and triangle ceilings per LOD for each tier. */
export const TREES: Record<'hopea' | 'sterculia', { clear: number; cap: Record<string, number[]> }> = {
  hopea: { clear: 4.5, cap: { medium: [12000, 3200, 1024, 352], high: [17000, 3400, 1024, 352] } },
  sterculia: { clear: 4.3, cap: { medium: [10000, 2800, 1024, 352], high: [15000, 3200, 1024, 352] } },
};
export const IDS = Object.keys(TREES) as (keyof typeof TREES & SpeciesId)[];

export const species: SpeciesDef[] = IDS.flatMap((id) => TIERS.map((t) => ({
  id, variantCount: VARIANTS, atlases: ATLASES, baked: true, hero: true, minLevel: t.minLevel, modelDir: t.dir,
  build: () => { throw new Error(`${id} is pre-baked; load models/${t.dir}/${id}-<variant>.bin`); },
})));
