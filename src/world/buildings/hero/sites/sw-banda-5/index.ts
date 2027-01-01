// Kreta Ayer Heights, 5 Banda Street: an 18-storey HDB slab over a three-storey shop podium.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { Pen, ROW } from './kit';
import { podium } from './podium';
import { tower } from './tower';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-banda-5',
  replaces: ['w171985735'],
  relief: false,
  shadowInset: 0.3,
  sculpt: 'sculpt.json',
  atlas: { fallback: '#b8b4ae', fine: true },
  finish: { preset: 'kept', probes: [], glass: { gain: 0.85, distort: 0.4, grime: 0.25, blinds: 0.08, see: 0.9, falloff: 0.7 }, clear: 1.6, weather: 0.25 },
  build({ lod, m, b }) {
    const R = new Pen(m, ROW, b[0]?.groundY ?? 4.0, lod);
    tower(R); podium(R);
  },
})];
