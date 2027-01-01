// Switches of the corner set pieces. Light enough for the system to import.
export const SYSTEM = 'it-corners';
export type Variant = 'stands' | 'rigs';
export const DEFAULT: Variant = 'stands';
export const TRACKS = ['skyline-glide'];

/** `?it.corners=0` turns the set pieces off; `stands` or `rigs` picks a treatment. */
export function variantOf(raw: URLSearchParams): Variant | null {
  const v = raw.get('it.corners');
  if (v === '0' || v === 'off') return null;
  return v === 'stands' || v === 'rigs' ? v : DEFAULT;
}
