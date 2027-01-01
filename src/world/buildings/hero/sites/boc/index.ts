// Bank of China Building, 4 Battery Road.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { historic } from './historic';
import { Kit } from './kit';
import { towerAndPodium } from './tower';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'boc',
  replaces: ['w106193390'],
  sculpt: 'sculpt.json', shadowInset: 0.15,
  build(c) { const k = new Kit(c); historic(k); towerAndPodium(k); },
})];
