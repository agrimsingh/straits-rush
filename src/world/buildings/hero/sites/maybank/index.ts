import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { K } from './kit';
import { ATLAS, GLAZING } from './photo';
import { podium } from './podium';
import { tower } from './tower';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'maybank',
  replaces: ['w106193386'],
  atlas: ATLAS,
  photoGlaze: GLAZING,
  build(c) {
    const k = new K(c.m, c.lod, c.b[0]?.groundY ?? 4);
    tower(k);
    podium(k);
  },
})];
