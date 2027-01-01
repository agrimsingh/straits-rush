// Switches and spans of the stalls that carry the Smith Street market on.
export const SYSTEM = 'it-chinatown-e';
export const TRACK = 'chinatown-sprint';
export const ASSETS = 'tracks/it-chinatown-e/';
/** `row`: stalls line the edge of the course. `court`: stalls stand back behind spectators and diners. */
export type Variant = 'row' | 'court';
export const VARIANTS: Variant[] = ['court', 'row'];
export const DEFAULT: Variant = 'court';

/** `?it.chinatown-e=0` turns the stalls off, a variant name picks a treatment and `dev` keeps every treatment switchable. */
export function modeOf(raw: URLSearchParams): Variant | 'dev' | null {
  const v = raw.get('it.chinatown-e');
  if (v === '0' || v === 'off') return null;
  if (v === 'dev') return v;
  return VARIANTS.includes(v as Variant) ? (v as Variant) : DEFAULT;
}

/** From the end of the Smith Street market across Kreta Ayer Square. */
export const SQUARE: [number, number] = [856, 906];
/** The approach to Lau Pa Sat where Boon Tat Street carries on. */
export const SATAY: [number, number] = [2040, 2082];
