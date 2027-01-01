import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { buildPodium } from './podium';
import { FINISH } from './facade';
import { buildTower } from './tower';

export const SITE: HeroBuilding[] = [
  defineHero({ id: 'singland-tower', replaces: ['w46595418'], relief: false, finish: FINISH, build: buildTower }),
  defineHero({ id: 'singland-podium', replaces: ['w939684168'], build: buildPodium }),
];
