import { at, defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import type { HeroFinish } from '../../reflections';
import { ground } from './ground';
import { Kit } from './kit';
import { C0, C1, F, CD, CROWN, DEP, END, L0, LOW0, LOW1, OUTD, ring, SLAB, SOF, LEN, TOP } from './plan';
import { podium } from './podium';
import { tower } from './tower';

const Y = 4;
const FINISH: HeroFinish = {
  probes: [
    // Out over Cecil Street for the podium and tower glazing.
    { pos: at(F, 25, Y + 30, 12), heights: [Y + 3.8, Y + 130], reach: 70, near: 1, upright: true },
    // In front of the lobby glazing.
    { pos: at(F, 16, Y + 2.2, -1.2), heights: [Y - 5, Y + SOF - 0.1], self: true, reach: 16, near: 0.3,
      box: { axis: F.n, front: 30, back: 2.4, side: 30, down: 1.9, up: 60, canopy: [5.5, 1.5] } },
  ],
  glass: { gain: 1.1, hue: 0.55, distort: 0.5, grime: 0.25, blinds: 0.05, see: 0.8, falloff: 0.7 },
  clear: 2.0,
  weather: 0.5,
};

/** GB Building, 143 Cecil Street (Kenzo Tange, 1985). */
export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-gb-building',
  replaces: ['w504809533'],
  sculpt: 'r2/sculpt.json',
  finish: FINISH,
  atlas: { fallback: '#c4c7cb' },
  shadowInset: 0.5,
  // The passage under the tower stays open.
  collision: (b) => {
    const y = b[0]?.groundY ?? 4;
    return { mode: 'replace', prisms: [
      { ring: ring(C0, -DEP + CD, C1, -CD), y0: y - 3, y1: y + CROWN },
      { ring: ring(0, -DEP, LEN, 0), y0: y + SLAB, y1: y + CROWN },
      { ring: ring(11, -DEP + 1.6, END, -1.9), y0: y - 3, y1: y + TOP },
      { ring: ring(LOW0, -DEP - OUTD, LOW1, OUTD), y0: y + L0, y1: y + TOP },
      { ring: ring(19.7, -DEP - OUTD, END, OUTD), y0: y + SOF, y1: y + TOP },
    ] };
  },
  build(c) {
    const k = new Kit(c);
    tower(k); podium(k); ground(k);
  },
})];
