/** Trees modelled for Straits View on skyline-glide. Baked offline by tools/make.sh. Pure. */
import { FIRST as SITE_FIRST } from '../sitetrees/models';

export const DIR = 'hero-parkb';
export const TRACK = 'skyline-glide';
/** First site-model slot these trees take. Other stretches' sets keep the slots below. */
export const SLOT = 128;
/** Instances of the site trees' host with a variant from here up draw model `variant - FIRST`. */
export const FIRST = SITE_FIRST + SLOT;
/** Bark and foliage the city loads for its grown street trees; these models add no textures. */
export const ATLASES = ['hero-b/bark', 'hero-grown/leaves'];

/** Model index to form. Models of one form share an impostor. */
export const FORMS = [
  'rain', 'rain', 'rain', 'rain', 'rain',
  'hopea', 'hopea', 'hopea', 'hopea',
] as const;
export type Form = (typeof FORMS)[number];

/** These compact crowns keep their finer levels further out than the city's broad trees. */
export const DETAIL = [1.6, 1.5, 1.2, 1];

type V4 = [number, number, number, number];
/** Near leaf clusters on these trees alone: deeper self-shadow, less fill and sharper leaves than on the city's broad crowns. */
export const LEAVES: { base: number; count: number; look: Record<string, V4> } = {
  base: SLOT, count: FORMS.length,
  look: {
    light: [0.6, 1.3, 1.1, 1.3], form: [0.95, 1.0, 1.0, 0.7], shape: [0.5, 0.25, 0.6, 0.7],
    grade: [1.12, 1.3, 1.4, 1.2], mass: [0.5, 8.0, 1.5, 1.0], lobe: [0.4, 0.15, 0.25, 0.45],
    air: [0.4, 0.08, 0.2, 0.35], fine: [0.6, 0.3, 0.08, 0.3], tone: [0.45, 0.16, 0.25, 0.8],
    sky: [0.3, 0.35, 0.0, 0.4], body: [0.6, 0.05, 0.1, 0.5], glow: [0.0, 0.05, 0.3, -0.04],
    join: [0.2, 0.2, 0.0, 0.0], ease: [0.5, 0.5, 0.0, 1.2], dapple: [1.4, 0.02, 1.2, 0.5],
  },
};

export const parkbWanted = (raw: URLSearchParams) => !['0', 'off', 'false'].includes(raw.get('parkb') ?? '');
