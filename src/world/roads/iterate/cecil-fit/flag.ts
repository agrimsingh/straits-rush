// Switch for the fitted layer over cecil-bake. Safe to import anywhere.

export const FITS = ['full', 'calm'] as const;
export type FitVariant = (typeof FITS)[number];

/** `?roadsit.cecil-fit=0` leaves cecil-bake as it was; `=calm` picks a gentler look that keeps the fence at the park shortcut. */
export function fitVariant(flag: string | null): FitVariant | null {
  if (flag === '0' || flag === 'off') return null;
  return FITS.includes(flag as FitVariant) ? (flag as FitVariant) : FITS[0];
}
