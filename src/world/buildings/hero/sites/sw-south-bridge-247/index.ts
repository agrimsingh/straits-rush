// 247-265 South Bridge Road, Chinatown: ten shophouses from the blue pair beside 245 to the tower of the 1910 Eu Yan Sang building.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { centre } from './centre';
import { rear } from './common';
import { far } from './far';
import type { HeroFinish } from '../../reflections';
import { Kit, ROW } from './kit';
import { north } from './north';
import { mid } from './plan';
import { signs } from './signs';
import { south } from './south';

const IDS = ['w172769013', 'w172769014', 'w172769030', 'w172769032', 'w172769034', 'w172769036', 'w172769039', 'w172769056', 'w172769059', 'w172769063'];

const Y = 4;
const FINISH: HeroFinish = {
  preset: 'kept',
  probes: [{ pos: [ROW.o[0] + ROW.t[0] * 25 + ROW.n[0] * 1.5, Y + 2, ROW.o[1] + ROW.t[1] * 25 + ROW.n[1] * 1.5], heights: [Y - 5, Y + 20], facing: ROW.n, reach: 18, near: 0.5 }],
  glass: { gain: 1.1, distort: 0.5, grime: 0.35, blinds: 0.2, falloff: 0.8 },
  clear: 1.5,
  weather: 0.5,
};

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-south-bridge-247',
  replaces: IDS,
  shadowInset: 0.9,
  relief: false,
  sculpt: 'sculpt.json',
  finish: FINISH,
  build(c) {
    const k = new Kit(c);
    if (c.lod > 0) far(k);
    else { north(k); centre(k); south(k); signs(k); rear(k); }
    k.spill(ROW, mid(0), 2.9, '#ffd0a0', 0.9);
    k.spill(ROW, mid(2), 3.0, '#ffe8d0', 1.1, true);
    k.spill(ROW, mid(4), 3.0, '#ffd8b0', 0.6);
    k.spill(ROW, mid(5), 2.3, '#ffcc98', 1.0, false, 0.8);
    k.spill(ROW, mid(6), 2.1, '#ffc088', 1.1, true, 0.8);
    k.spill(ROW, mid(7), 2.9, '#ffd8a8', 1.0);
    k.spill(ROW, mid(8), 2.8, '#ffd0a0', 0.9);
  },
})];
