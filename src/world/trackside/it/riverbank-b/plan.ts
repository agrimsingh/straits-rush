// Switches of the moored river fleet. Light enough for other systems to import.
import { comboFlag } from '../rivercombo/flag';

export const SYSTEM = 'it-riverbank-b';
export const ASSET = 'tracks/it-riverbank-b/fleet-r4.bin';
export const VARIANTS = ['cruise'] as const;
export type Variant = (typeof VARIANTS)[number];
export const DEFAULT: Variant = 'cruise';

/** `?it.riverbank-b=0` turns the fleet off, and `dev` keeps it switchable for captures. */
export function modeOf(raw: URLSearchParams): Variant | 'dev' | null {
  const v = comboFlag('it.riverbank-b', raw);
  if (v === '0' || v === 'off') return null;
  if (v === 'dev') return 'dev';
  return (VARIANTS as readonly string[]).includes(v ?? '') ? (v as Variant) : DEFAULT;
}
