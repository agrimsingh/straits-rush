// 112 Robinson Road, formerly HB Robinson: a 14-storey office tower whose lower floors were refaced in 2024
// with pale stone fins over an open colonnade, outlined in cool light at night.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { ground } from './ground';
import { Kit, STONE } from './kit';
import { podium } from './podium';
import { tower } from './tower';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-robinson-112',
  replaces: ['w172024969'],
  sculpt: 'r1/sculpt.json',
  atlas: { fallback: STONE, maxSize: 1024 },
  finish: { preset: 'new', glass: { gain: 1.15, hue: 0.6, coat: 0.6, see: 0.5, falloff: 0.9, blinds: 0.05, grime: 0.15, vary: 0.2, distort: 0.3, contrast: 0.55 }, weather: 0.5, clear: 0.6, clearShade: 0.7 },
  shadowInset: 0.6,
  build(c) {
    const k = new Kit(c);
    podium(k); ground(k); tower(k);
  },
})];
