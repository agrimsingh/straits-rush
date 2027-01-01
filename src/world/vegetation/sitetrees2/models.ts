/** Trees modelled for Shenton Way on skyline-glide. Baked offline by tools/make.sh. Pure. */

export const DIR = 'hero-site2';
export const TRACK = 'skyline-glide';
/** Instances of the site host with a variant from here up draw model `variant - FIRST`. */
export const FIRST = 96;
/** Bark and branch sprays the city loads for its hero street trees; these models add no textures. */
export const ATLASES = ['hero-b/bark', 'hero-b/far', 'hero-b/leaves'];

/** Model index to form. Models of one form share an impostor. */
export const FORMS = ['old-spire', 'old-spire', 'spire', 'spire', 'spire', 'river-gum', 'river-gum', 'umbrella', 'umbrella', 'broad', 'broad', 'umbrella'] as const;
export type Form = (typeof FORMS)[number];

/** Narrow crowns keep their fine sprays further out than the city's broad trees. */
export const DETAIL = [2.0, 1.6, 1.2, 1];

export const sitetrees2Wanted = (raw: URLSearchParams) => !['0', 'off', 'false'].includes(raw.get('sitetrees2') ?? '');
