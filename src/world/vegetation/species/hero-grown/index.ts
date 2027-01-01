// Grown trees: cheap broadleaf models with forked trunks and photographic foliage, for whole laps.
// Geometry and the shared foliage atlas are baked offline by tools/make.sh.
import { SPECIES, type SpeciesId } from '../../core/catalog';
import type { SpeciesDef } from '../../core/model';

export const DIR = 'hero-grown';
/** One foliage atlas for every species; bark reuses an atlas the city already ships. */
export const ATLASES = ['hero-b/bark', 'hero-grown/leaves'];

export const IDS: SpeciesId[] = ['rain-tree', 'angsana', 'tembusu', 'yellow-flame', 'sea-almond', 'mahogany',
  'trumpet-tree', 'young-street-tree', 'pulai', 'gelam', 'hopea', 'sterculia'];

export const species: SpeciesDef[] = IDS.map((id) => ({
  id, variantCount: Math.max(2, SPECIES[id].variants), atlases: ATLASES, baked: true, hero: true, minLevel: 1, modelDir: DIR, override: true,
  build: () => { throw new Error(`${id} is pre-baked; load models/${DIR}/${id}-<variant>.bin`); },
}));
