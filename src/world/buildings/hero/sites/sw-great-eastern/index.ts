// Great Eastern Centre, 1 Pickering Street.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { Kit } from './kit';
import { reseed } from './parts';
import { OUTLINE, ring, ROOF, TOP, TOWER } from './plan';
import { podium } from './podium';
import { portico } from './portico';
import { tower } from './tower';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-great-eastern',
  replaces: ['w47300926'],
  sculpt: 'sculpt.json',
  finish: { preset: 'kept', glass: { gain: 1.2, hue: 0.6, distort: 0.4, grime: 0.2, blinds: 0.1, see: 1.0, sat: 0.7, vary: 0.4, falloff: 0.6 }, clear: 1.1, weather: 0.4 },
  // LOD1 stays under 8000 triangles so the shadow proxy keeps its recesses.
  shadowInset: 0.12,
  relief: false,
  build(c) {
    const k = new Kit(c);
    reseed();
    tower(k); podium(k); portico(k);
  },
  collision: (b) => {
    const g = b[0]?.groundY ?? 4;
    return [{ ring: ring(OUTLINE), y0: g - 1, y1: g + TOP }, { ring: ring(TOWER), y0: g, y1: g + ROOF }];
  },
})];
