// TMW Maxwell, 31 Tras Street, as it stood in December 2026: topped out and glazed, with the sky terraces still being fitted out.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { Kit } from './kit';
import { reseed } from './look';
import { CROWN, L4, OUTLINE, ring, TOWER } from './plan';
import { podium } from './podium';
import { terraces } from './terraces';
import { tower } from './tower';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-tmw-maxwell',
  replaces: ['w1225155469'],
  sculpt: 'sculpt.json',
  finish: { preset: 'new', combine: true, glass: { gain: 1.0, hue: 0.4, distort: 0.4, grime: 0.5, blinds: 0, see: 0.8, sat: 0.6, vary: 0.6 }, clear: 1.0, weather: 0.7 },
  shadowInset: 0.2,
  relief: false,
  build(c) {
    const k = new Kit(c);
    reseed();
    podium(k); tower(k); terraces(k);
  },
  collision: (b) => {
    const g = b[0]?.groundY ?? 4.1;
    return [{ ring: ring(OUTLINE), y0: g - 1, y1: g + L4 }, { ring: ring(TOWER), y0: g, y1: g + CROWN }];
  },
})];
