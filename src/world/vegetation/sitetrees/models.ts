/** Trees modelled for one stretch of skyline-glide. Baked offline by tools/make.sh. Pure. */
import { speciesIndex, type SpeciesId } from '../core/catalog';

export const DIR = 'hero-site';
export const TRACK = 'skyline-glide';
/** Catalog species the instances are filed under. Its trunk is too thin to collide. */
export const HOST: SpeciesId = 'young-street-tree';
export const HOST_INDEX = speciesIndex(HOST);
/** Instances of HOST with a variant from here up draw site model `variant - FIRST`. */
export const FIRST = 64;
/** Bark and branch sprays the city loads for its hero street trees; these models add no textures. */
export const ATLASES = ['hero-b/bark', 'hero-b/far', 'hero-b/leaves'];

/** Model index to form. Models of one form share an impostor. */
export const FORMS = [
  'agathis', 'agathis', 'agathis', 'agathis',
  'flame', 'flame', 'flame', 'flame',
  'agathis',
] as const;
export type Form = (typeof FORMS)[number];

export const sitetreesWanted = (raw: URLSearchParams) => !['0', 'off', 'false'].includes(raw.get('sitetrees') ?? '');
