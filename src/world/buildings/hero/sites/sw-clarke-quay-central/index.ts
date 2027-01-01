// Clarke Quay Central, 6 Eu Tong Sen Street.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { ATLAS, GLAZING } from './glaze';
import { Kit } from './kit';
import { outsideIn } from './order';
import { podium } from './podium';
import { towers } from './tower';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-clarke-quay-central',
  replaces: ['w1075237479'],
  atlas: ATLAS, photoGlaze: GLAZING,
  build(c) { const k = new Kit(c); podium(k); towers(k); if (k.near) outsideIn(c.m, k.g); },
})];
