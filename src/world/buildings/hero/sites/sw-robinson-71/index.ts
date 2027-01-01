// 71 Robinson Road (2009): a banded office slab with a rounded corner over an open colonnade.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { Kit } from './kit';
import { reseed } from './look';
import { CROWN, outline, SOFFIT } from './plan';
import { podium } from './podium';
import { tower } from './tower';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-robinson-71',
  replaces: ['w47345029'],
  finish: { preset: 'kept', combine: true, glass: { gain: 1.15, hue: 0.6, distort: 0.4, grime: 0.3, blinds: 0.1, see: 0.9, sat: 0.75, vary: 0.4, falloff: 0.7 }, mullions: { width: 0.07, color: '#a8b0b0' }, clear: 1.0, weather: 0.6 },
  shadowInset: 0.3,
  relief: false,
  build(c) {
    const k = new Kit(c);
    reseed();
    podium(k); tower(k);
  },
  collision: (b) => {
    const g = b[0]?.groundY ?? 4;
    return [{ ring: outline(1, 4), y0: g - 1, y1: g + SOFFIT }, { ring: outline(0.5, 4), y0: g + SOFFIT, y1: g + CROWN }];
  },
})];
