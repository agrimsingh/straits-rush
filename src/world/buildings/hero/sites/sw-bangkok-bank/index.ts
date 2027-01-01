// Bangkok Bank Building, 180 Cecil Street (1978): a serrated white office tower over a canopied banking hall.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { base } from './base';
import { Kit } from './kit';
import { tower } from './tower';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-bangkok-bank',
  replaces: ['w171995559'],
  sculpt: 'r1/sculpt.json',
  atlas: { fallback: '#d0d1d0' },
  finish: { preset: 'new', glass: { gain: 1.15, hue: 0.6, coat: 0.6, see: 0.5, falloff: 0.9, blinds: 0.05, grime: 0.15, vary: 0.2, distort: 0.3, contrast: 0.55 }, weather: 0.5, clear: 0.7, clearShade: 0.8 },
  shadowInset: 0.35,
  build(c) {
    const k = new Kit(c);
    tower(k); base(k);
  },
})];
