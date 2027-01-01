import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { buildFloral } from './floral';
import { buildImba } from './imba';
import { lift } from './kit';

/** Gardens by the Bay arrival: IMBA Theatre on the West Lawn and Bayfront Plaza with Floral Fantasy. */
export const SITE: HeroBuilding[] = [
  defineHero({ id: 'gardens-arrival-imba', replaces: ['w1467038016'], build({ lod, m, b }) { buildImba(m, lod); lift(m, b[0]?.groundY ?? 4); } }),
  defineHero({ id: 'gardens-arrival-floral', replaces: ['w862677194'], build({ lod, m, b }) { buildFloral(m, lod); lift(m, b[0]?.groundY ?? 4); } }),
];
