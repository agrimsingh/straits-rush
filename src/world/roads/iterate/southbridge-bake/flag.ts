// Switch for the baked furniture on South Bridge Road and Robinson Road. Safe to import anywhere.

export const FLAG = 'roadsit.southbridge-bake';
export const PACK = 'roads/iterate/southbridge-bake.bin';
export const VARIANTS = ['open', 'railed'] as const;
export type Variant = (typeof VARIANTS)[number];

/** `?roadsit.southbridge-bake=0` leaves both stretches as they were. */
export function bakeVariant(raw: { get(k: string): string | null }): Variant | null {
  const f = raw.get(FLAG);
  if (f === '0' || f === 'off' || typeof document === 'undefined') return null;
  return VARIANTS.find((v) => v === f) ?? VARIANTS[0];
}
