// People's Park Centre, 101 Upper Cross Street (1976): residential slab and office block over a shared podium.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { build } from './build';
import { Kit } from './kit';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-peoples-park-centre',
  replaces: ['r16125339', 'r14314382'],
  sculpt: 'r1/sculpt.json',
  atlas: { fallback: '#b8a898' },
  finish: { preset: 'worn', weather: 0.8 },
  shadowInset: 0.3,
  build(c) { build(new Kit(c)); },
})];
