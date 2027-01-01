import { defineHero, type HeroBuilding } from '../../api';
import { base } from './base';
import type { K } from './kit';
import { ATLAS, GLAZING } from './look';
import { podium } from './podium';
import { tower } from './tower';

/** Six Battery Road: 1984 granite tower, faceted glass podium and drop-off canopy. */
export const SITE: HeroBuilding[] = [defineHero({
  id: 'six-battery',
  replaces: ['w172916311', 'w1511182439'],
  atlas: ATLAS, photoGlaze: GLAZING,
  build({ lod, m, b }) {
    const k: K = { m, lod, g: b[0]?.groundY ?? 4 };
    tower(k); base(k); podium(k);
  },
})];
