export type Look = 'planter' | 'hedge';
export const SYSTEM = 'it-gardenfix2';
const DEFAULT: Look = 'hedge';

/** `?it.gardenfix2=0` brings back the banner barriers; `?it.gardenfix2=planter|hedge` picks a variant. */
export function penLook(raw: URLSearchParams): Look | null {
  const v = raw.get('it.gardenfix2');
  if (v === '0' || v === 'off') return null;
  return v === 'planter' || v === 'hedge' ? v : DEFAULT;
}
