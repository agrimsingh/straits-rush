import { defineHero, type HeroBuilding } from '../../api';
import { east, ends, roof } from './east';
import type { K } from './kit';
import { west } from './west';

/** Royal Group Building, 3 Phillip Street: 1997 office slab with a colonnaded street front. */
export const SITE: HeroBuilding[] = [defineHero({
  id: 'royal-group-building',
  replaces: ['w172002558'],
  build({ lod, m, b }) {
    const k: K = { m, lod, g: b[0]?.groundY ?? 4 };
    west(k); east(k); ends(k); roof(k);
  },
})];
