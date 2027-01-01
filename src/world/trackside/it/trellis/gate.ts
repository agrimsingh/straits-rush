export type Variant = 'fitted' | 'sheltered';
export const SYSTEM = 'it-trellis';

/** `?it.trellis=0` turns the garden structures off; `fitted` and `sheltered` pick a layout. */
export function variantOf(raw: URLSearchParams): Variant | null {
  const v = raw.get('it.trellis');
  if (v === '0' || v === 'off') return null;
  return v === 'sheltered' ? 'sheltered' : 'fitted';
}
