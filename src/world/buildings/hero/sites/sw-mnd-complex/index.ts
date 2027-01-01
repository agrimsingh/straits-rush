// MND Complex, 5 Maxwell Road (1970): the Ministry of National Development tower over a terraced podium.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { ground } from './ground';
import { Kit } from './kit';
import { podium } from './podium';
import { tower } from './tower';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-mnd-complex',
  replaces: ['w47345222'],
  sculpt: 'r1/sculpt.json',
  atlas: { fallback: '#c8c8c6' },
  finish: { preset: 'new', glass: { gain: 1.15, hue: 0.6, coat: 0.6, see: 0.45, falloff: 0.9, blinds: 0.03, grime: 0.15, vary: 0.15, distort: 0.25, contrast: 0.55 }, weather: 0.6, clear: 0.5, clearShade: 0.8 },
  // LOD1 stays under a tenth of LOD0 so the shadow proxy keeps the canopy and colonnade.
  shadowInset: 0.3,
  build(c) {
    const k = new Kit(c);
    podium(k); tower(k); ground(k);
  },
})];
