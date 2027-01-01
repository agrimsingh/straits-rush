// `?it.gardenfix=0` restores the earlier garden edges; `?it.gardenfix=lawn|rail` picks a variant.
import type { Fix } from './silver';

const DEFAULT: Fix = 'lawn';

export function gardenFix(raw: URLSearchParams): Fix | null {
  const v = raw.get('it.gardenfix');
  if (v === '0' || v === 'off') return null;
  return v === 'lawn' || v === 'rail' ? v : DEFAULT;
}
