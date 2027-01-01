/** Sea gutta trees modelled for Upper Hokien Street on river-run. Baked offline by tools/make.sh. Pure. */

export const DIR = 'hero-hokien';
export const TRACK = 'river-run';
/** Instances of the site host with a variant from here up draw model `variant - FIRST`. */
export const FIRST = 224;
/** Bark and branch sprays the city loads for its hero street trees; these models add no textures. */
export const ATLASES = ['hero-b/bark', 'hero-b/far', 'hero-b/leaves'];

/** Model index to form. Models of one form share an impostor. */
export const FORMS = ['gutta-tall', 'gutta-tall', 'gutta-tall', 'gutta', 'gutta', 'gutta', 'gutta-tall', 'gutta-broad', 'gutta'] as const;

/** These crowns fill the frame along the whole street, so they keep their fine sprays further out. */
export const DETAIL = [1.6, 1.6, 1.3, 1];

export const hokienWanted = (raw: URLSearchParams) => !['0', 'off', 'false'].includes(raw.get('hokientrees') ?? '');
