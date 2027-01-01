import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { deck, foot } from './deck';
import { PODIUM_FINISH, TOWER_FINISH } from './finish';
import { kit } from './kit';
import { eastBase, podium } from './podium';
import { tower } from './tower';

export const SITE: HeroBuilding[] = [
  defineHero({ id: 'mbsuites', replaces: ['w393092728'], finish: TOWER_FINISH, sculpt: 'sculpt.json', build(c) { const k = kit(c, 393); tower(k); foot(k); eastBase(k); } }),
  defineHero({ id: 'mbsuites-podium', replaces: ['w1035284763'], range: 1300, finish: PODIUM_FINISH, sculpt: 'sculpt.json', build(c) { const k = kit(c, 1035); podium(k); deck(k); } }),
];
