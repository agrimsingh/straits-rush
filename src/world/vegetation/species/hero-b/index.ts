// Hero street trees for the Fullerton Road stretch and citywide rebuilds of catalog species, grown and
// baked offline by tools/build.sh. Geometry ships in vegetation/models/<id>-<variant>.bin.
import { SPECIES, type SpeciesId } from '../../core/catalog';
import type { SpeciesDef } from '../../core/model';

export const LEAVES = 'hero-b/leaves', FAR = 'hero-b/far', BARK = 'hero-b/bark';

export const FRANGI_LEAVES = 'hero-b/frangipani', FRANGI_BARK = 'hero-b/frangibark';
// Palm trunks reuse the bark atlas the other palms already load.
export const PALM_LEAVES = 'hero-b/palms', PALM_BARK = 'palms/bark';

const def = (id: SpeciesId, atlases = [BARK, LEAVES, FAR]): SpeciesDef => ({
  id, variantCount: SPECIES[id].variants, atlases, baked: true,
  ...(SPECIES[id].family === 'hero' ? {} : { hero: true }),
  build: () => { throw new Error(`${id} is baked`); },
});

export const species: SpeciesDef[] = [def('hero-street-tree'), def('hero-small-tree'), def('mahogany'),
  def('tembusu'), def('sea-almond'), def('young-street-tree'),
  def('frangipani', [FRANGI_BARK, FRANGI_LEAVES]),
  def('royal-palm', [PALM_BARK, PALM_LEAVES]), def('foxtail-palm', [PALM_BARK, PALM_LEAVES])];
