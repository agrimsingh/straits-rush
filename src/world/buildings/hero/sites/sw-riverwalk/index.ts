// The Riverwalk, 20 Upper Circular Road: a 1980s condominium tower over a stepped riverside podium.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import type {} from '../../reflections';
import { ground } from './ground';
import type { C } from './look';
import { podium } from './podium';
import { tower } from './tower';
import { TUNE } from './tune';

export const SITE: HeroBuilding[] = [defineHero({
  // Relief maps smear the narrow tower strips; the distant LODs carry their own geometry.
  id: 'sw-riverwalk', replaces: ['w97660754'], relief: false,
  sculpt: `${TUNE.data}/sculpt.json`, atlas: { fallback: '#e8dfc8' },
  finish: { preset: 'kept', combine: true, probes: [], glass: { gain: 1.15, hue: 0.45, distort: 0.5, grime: 0.3, blinds: 0.12, see: 0.7, sat: 0.7, vary: 0.6, falloff: 0.6 }, clear: 1.2, clearShade: 0.5, weather: 0.25 },
  build({ m, lod, b }) {
    const c: C = { m, lod, g: b[0].groundY };
    tower(c); podium(c); ground(c);
  },
})];
