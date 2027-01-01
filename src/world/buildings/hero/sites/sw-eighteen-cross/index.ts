// 18 Cross, 18 Cross Street, as reclad by Benoy in 2025.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { Kit } from './kit';
import { DATA } from './layout';
import { LAMPW } from './look';
import { TUNE } from './tune';
import { E0, EAST, FRONT, GATE, gx } from './plan';
import { podium } from './podium';
import { tower } from './tower';

export const SITE: HeroBuilding[] = [
  defineHero({
    id: 'sw-eighteen-cross',
    replaces: ['w47300929'],
    sculpt: `${DATA}/sculpt.json`,
    finish: { preset: 'new', combine: true, glass: { gain: 1.3, hue: 0.75, coat: 0.7, sat: 0.95, see: 1.2, falloff: 0.8, blinds: 0.1, grime: 0.1, vary: 0.3, distort: 0.5 }, weather: 0.4, clear: 0.7, mullions: { width: 0.14 } },
    shadowInset: 0.1,
    relief: false,
    build(c) {
      const k = new Kit(c);
      podium(k); tower(k);
      k.light(k.p(FRONT, (GATE[0] + GATE[1]) / 2, 3.6, -3), LAMPW, 0.8, 14, undefined, undefined, true);
      // shop light reaching the pavement in front of the busiest bays
      for (const s of [gx(4), gx(1), -10]) k.light(k.p(FRONT, s, 3.2, 0.5), '#ffd8b0', TUNE.street, 14, undefined, undefined, true);
      k.light(k.p(EAST, 8, 6, -3), LAMPW, 0.8, 14, undefined, undefined, true);
      for (const s of [-30, -10, gx(0.5), gx(3.5), gx(5.5), E0 - 4]) k.spill(k.p(FRONT, s, 3.5, -1), LAMPW, 1.0, 11);
      for (const s of [14, 24, 33]) k.light(k.p(EAST, s, 7, -3), LAMPW, 1.0, 12, [0, -1, 0], 1.3);
    },
  }),
];
