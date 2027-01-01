// Switch and span shared with the Straits View stretch, which hands over the frontage of Downtown MRT Exit E.

export const TRACK = 'skyline-glide';
export const FLAG = 'roadsit.central-fit';
export const VARIANTS = ['raised', 'guarded'] as const;
export type Variant = (typeof VARIANTS)[number];
type Raw = { get(k: string): string | null };

/** First metre of the fitted stretch. */
export const HANDOVER = 4129;

export const fitOn = (raw: Raw) => raw.get(FLAG) !== '0';
export const variantOf = (raw: Raw): Variant => VARIANTS.find((v) => v === raw.get(FLAG)) ?? VARIANTS[0];
/** Where the left barrier of the Straits View stretch ends; `guarded` keeps it through the corner. */
export const handover = (raw: Raw): number | null => (fitOn(raw) && variantOf(raw) === 'raised' ? HANDOVER : null);
