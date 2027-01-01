// 16 Collyer Quay (Collyer Quay Centre, 1992) and its podium..
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { setGround } from './kit';
import { podium } from './podium';
import { rear } from './rear';
import { tower } from './tower';

export const SITE: HeroBuilding[] = [
  defineHero({ id: 'cq16-tower', replaces: ['w407926393'], shadowInset: 0.9, build(c) { setGround(c.b[0]?.groundY ?? 4); tower(c); } }),
  defineHero({ id: 'cq16-podium', replaces: ['w171999336'], build(c) { setGround(c.b[0]?.groundY ?? 4); podium(c); rear(c); } }),
];
