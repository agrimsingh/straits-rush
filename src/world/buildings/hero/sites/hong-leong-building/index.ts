import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import type { K } from './kit';
import { ATLAS, dress, FINISH } from './mats';
import { ground } from './ground';
import { podium } from './podium';
import { tower } from './tower';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'hong-leong-building',
  replaces: ['w47345013'],
  sculpt: ATLAS,
  ...(FINISH ? { finish: FINISH } : {}),
  build({ m, lod, b }) {
    const k: K = { m, lod, g: b[0]?.groundY ?? 4 };
    ground(k); podium(k); tower(k); dress(m, lod);
  },
})];
