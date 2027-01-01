import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import type { HeroFinish } from '../../reflections';
import { block } from './block';
import { ground } from './ground';
import { Kit } from './kit';
import { B0, BB, BD, E0, E1, GD, GE, HD, HE, HW, K1, poly, R1, REAR, ring, RTOP, SOF, T0, T1, TB, TD, TOP, TT, W0, W1 } from './plan';
import { tower } from './tower';

const FINISH: HeroFinish = {
  combine: true,
  glass: { gain: 1.0, hue: 0.75, distort: 0.3, grime: 0.15, blinds: 0.08, see: 0.25, sat: 0.65, vary: 0.3, coat: 0.9, falloff: 0.6, contrast: 0.9 },
  mullions: { width: 0.06, color: '#4e4240' },
  clear: 1.6,
  clearShade: 0.6,
  weather: 0.7,
};

/** Far East Square, 133 Amoy Street, and The Clan Hotel, 10 Cross Street. */
export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-far-east-square',
  replaces: ['w125836771', 'w713903742'],
  sculpt: 'st-cross-d-r1/sculpt.json',
  finish: FINISH,
  atlas: { fallback: '#6a5a52' },
  shadowInset: 0.5,
  collision: (b) => {
    const y = b[0]?.groundY ?? 4;
    return { mode: 'replace', prisms: [
      { ring: ring(B0 + 1.5, BB, GE, GD), y0: y - 3, y1: y + SOF },
      { ring: ring(B0, BB, E0, BD), y0: y + SOF, y1: y + 15 },
      { ring: ring(B0, BB, E1, BD), y0: y + 15, y1: y + TOP },
      { ring: poly([[W0, W1], [R1, W1], ...REAR]), y0: y - 3, y1: y + RTOP },
      { ring: ring(HW, TB, HE, HD), y0: y - 3, y1: y + SOF },
      { ring: ring(HE, TB, T1, K1), y0: y - 3, y1: y + SOF },
      { ring: ring(T0, TB, T1, TD), y0: y + SOF, y1: y + TT },
    ] };
  },
  build(c) {
    const k = new Kit(c);
    block(k); tower(k); ground(k);
  },
})];
