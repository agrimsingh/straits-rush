// V on Shenton (UNStudio, 2017).
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { FINISH } from './finish';
import { K } from './kit';
import { RELIGHT } from './light';
import { office } from './office';
import { podium } from './podium';
import { tower } from './tower';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'v-on-shenton',
  replaces: ['w448084975'],
  finish: FINISH,
  relight: RELIGHT,
  sculpt: 'f2/sculpt.json',
  build({ lod, m, b }) {
    const k = new K(m, lod, b[0]?.groundY ?? 4);
    podium(k); tower(k); office(k);
  },
})];
