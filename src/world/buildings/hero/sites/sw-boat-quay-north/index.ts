import type { Vec2 } from '../../../core/types';
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { block } from './block';
import { Kit } from './kit';
import { Lot } from './lot';
import { u82, u83, u84, u85 } from './north';
import { reseed } from './parts';
import { u76, u77, u78, u79 } from './south';

const IDS = ['w126012534', 'w126012564', 'w126012595', 'w126012530', 'w126012535', 'w126012569', 'w126012594', 'w126012563', 'w126012597', 'w126012592'];

/** Lot corners: front-left, front-right, back-right, back-left. */
const LOTS: Vec2[][] = [
  [[-408.5, -576], [-409.9, -581.4], [-436, -574.4], [-434.8, -569.4]],
  [[-409.9, -581.4], [-411, -586.3], [-437.5, -579.5], [-436, -574.4]],
  [[-411, -586.3], [-412.5, -591.5], [-439, -584.8], [-437.5, -579.5]],
  [[-412.5, -591.5], [-413.6, -596.5], [-440.3, -589.8], [-439, -584.8]],
  [[-413.6, -596.5], [-414.9, -601.8], [-440.1, -595.2], [-439.1, -590.3]],
  [[-414.9, -601.8], [-416.3, -607.2], [-441.7, -600.7], [-440.1, -595.2]],
  [[-416.3, -607.2], [-417.3, -612.1], [-439, -606.6], [-442.5, -600.5]],
  [[-417.3, -612.1], [-418.7, -616.8], [-435.1, -612.8], [-439, -606.6]],
  [[-418.7, -616.8], [-419.7, -621.8], [-430.9, -619.2], [-435.1, -612.8]],
  [[-419.7, -621.8], [-421.5, -629.3], [-426, -628.1], [-430.9, -619.2]],
];
const UNITS: ((k: Kit, L: Lot) => void)[] = [u76, u77, u78, u79, () => {}, () => {}, u82, u83, u84, u85];

/** 76-85 Boat Quay, the Elgin Bridge end of the riverside shophouse row. */
export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-boat-quay-north',
  replaces: IDS,
  // Keeps the shadow proxy behind the recessed windows.
  shadowInset: 0.8,
  build(c) {
    const k = new Kit(c);
    reseed();
    LOTS.forEach((q, i) => UNITS[i](k, new Lot(76 + i, q)));
    const both = new Lot(80, [LOTS[4][0], LOTS[5][1], LOTS[5][2], LOTS[4][3]]);
    block(k, both, both.loc(LOTS[4][1])[0]);
  },
})];
