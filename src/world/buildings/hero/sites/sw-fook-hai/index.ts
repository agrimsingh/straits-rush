// Fook Hai Building, 150 South Bridge Road (1976), at the corner of Upper Hokien Street.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { ground } from './ground';
import { Kit } from './kit';
import { podium } from './podium';
import { tower } from './tower';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-fook-hai',
  replaces: ['w47299042'],
  sculpt: 'r1d/sculpt.json',
  atlas: { fallback: '#b8b4ac' },
  finish: { preset: 'kept', glass: { gain: 1.0, hue: 0.4, distort: 0.6, grime: 0.4, blinds: 0.1, see: 1.0, sat: 0.6, falloff: 0.6 }, clear: 1.1, clearShade: 0.25, weather: 0.4 },
  // LOD1 stays under a tenth of LOD0 so the shadow proxy keeps the ledges.
  shadowInset: 0.3,
  build(c) {
    const k = new Kit(c);
    podium(k); tower(k); ground(k);
  },
})];
