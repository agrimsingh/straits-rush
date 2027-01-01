// Hero broadleaf trees. Geometry is baked offline by tools/.
import { SPECIES, type SpeciesId } from '../../core/catalog';
import type { SpeciesDef } from '../../core/model';

export const ID = 'hero-spreading-tree';
export const LEAVES = 'hero-a/leaves', FINE = 'hero-a/fine', FRONDS = 'hero-a/fronds', TUFTS = 'hero-a/tufts', GROVE = 'hero-a/grove', BARK = 'hero-a/bark', FLAME_BARK = 'hero-a/bark-flame';
export const HIGH_DIR = 'hero-a-high';

/** Richer versions used from the high tier up. */
export const HIGH: [SpeciesId, string][] = [['angsana', TUFTS], ['yellow-flame', FRONDS]];

/** Catalog species rebuilt in place, with the foliage atlas each uses. Trumpet tree and banyan are held back. */
export const CITY: [SpeciesId, string][] = [...HIGH, ['bucida', GROVE], ['casuarina', GROVE]];

/** The earlier rain tree, no longer rebuilt here. Another folder replaces it from the medium tier up, so it only serves low. */
const LOW_RAIN: [SpeciesId, string] = ['rain-tree', FINE];

const def = (id: SpeciesId, leaves: string, hero: boolean): SpeciesDef => ({
  id, variantCount: SPECIES[id].variants, atlases: [id === 'yellow-flame' ? FLAME_BARK : BARK, leaves], baked: true, ...(hero ? { hero } : {}),
  build: () => { throw new Error(`${id} is pre-baked; load models/${id}-<variant>.bin`); },
});

export const species: SpeciesDef[] = [def(ID, LEAVES, false), def(...LOW_RAIN, true), ...CITY.map(([id, a]) => def(id, a, true)),
  ...HIGH.map(([id, a]) => ({ ...def(id, a, true), minLevel: 2, modelDir: HIGH_DIR }))];
