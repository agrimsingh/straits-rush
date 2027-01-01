// Switch of the repainted corner house at 268 South Bridge Road.
export const FLAG = 'mm.smith-corner-house';

/** `?mm.smith-corner-house=0` restores the rose house and `=dev` adds a live switch. */
export function houseMode(raw: { get(k: string): string | null }): 'on' | 'dev' | null {
  const v = raw.get(FLAG) ?? '';
  if (v === '0' || v === 'off' || v === 'false') return null;
  return v === 'dev' ? 'dev' : 'on';
}
