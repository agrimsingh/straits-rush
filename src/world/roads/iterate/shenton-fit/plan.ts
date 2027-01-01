// Switch of the fitted streetscape on Shenton Way and Park Street.

export const TRACK = 'skyline-glide';
export const FLAG = 'roadsit.shenton-fit';
export const VARIANTS = ['walk', 'bays'] as const;
export type Variant = (typeof VARIANTS)[number];
type Raw = { get(k: string): string | null };

export const fitOn = (raw: Raw) => raw.get(FLAG) !== '0';
export const variantOf = (raw: Raw): Variant => VARIANTS.find((v) => v === raw.get(FLAG)) ?? VARIANTS[0];
