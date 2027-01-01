// Switch of the fitted streetscape on South Canal Road, South Bridge Road and Upper Hokien Street.

export const SYSTEM = 'roads-it-canal-fit';
export const TRACK = 'river-run';
export const FLAG = 'roadsit.canal-fit';
export type Variant = 'full';

/** `?roadsit.canal-fit=0` turns it off. */
export function variantOf(raw: { get(k: string): string | null }): Variant | null {
  const v = raw.get(FLAG);
  if (v === '0' || v === 'off') return null;
  return 'full';
}
