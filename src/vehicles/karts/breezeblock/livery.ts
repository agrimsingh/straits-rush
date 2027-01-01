import type { Livery } from '../../core/catalog';

const STOCK = { primary: '#E4E0D6', secondary: '#9CC43A' };
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The stock lime accent only suits the off-white body, so racer colours get off-white accents. */
export function harmonise(l: Livery): Livery {
  return l && !same(l.primary, STOCK.primary) && same(l.secondary, STOCK.secondary) ? { ...l, secondary: STOCK.primary } : l;
}
