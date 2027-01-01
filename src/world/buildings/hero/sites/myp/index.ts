import { Rng } from '../../../core/geom';
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import type { K } from './kit';
import { podium } from './podium';
import { FINISH, tower } from './tower';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'myp',
  replaces: ['w171999283'],
  relief: false,
  finish: FINISH,
  build({ m, lod, b }) {
    const k: K = { m, lod, g: b[0]?.groundY ?? 4, r: new Rng(171999283) };
    podium(k); tower(k);
  },
})];
