// Switches for the layered roadside behind the street-race kit on river-run and skyline-glide.
export const SYSTEM = 'it-street-c';
export const FLAG = 'it.street-c';
export type Variant = 'promenade' | 'fanzone';
export const DEFAULT: Variant = 'promenade';
export const TRACKS = ['river-run', 'skyline-glide'];

/** `?it.street-c=0` turns the layer off; `promenade` or `fanzone` picks a treatment. */
export function variantOf(raw: URLSearchParams): Variant | null {
  const v = raw.get(FLAG);
  if (v === '0' || v === 'off') return null;
  return v === 'promenade' || v === 'fanzone' ? v : DEFAULT;
}
