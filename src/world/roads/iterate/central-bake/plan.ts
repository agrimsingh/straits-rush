// Switch shared with the Straits View stretch and the fitted Central Boulevard streetscape, which this builds on.

export const FLAG = 'roadsit.central-bake';
export const VARIANTS = ['stone', 'lush'] as const;
export type Variant = (typeof VARIANTS)[number];
type Raw = { get(k: string): string | null };

/** The look asked for, or null when switched off. */
export const bakeVariant = (raw: Raw): Variant | null => {
  const v = raw.get(FLAG);
  return v === '0' ? null : VARIANTS.find((k) => k === v) ?? VARIANTS[0];
};
