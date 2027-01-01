import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import type { HeroFinish } from '../../reflections';
import { base } from './base';
import { Kit } from './kit';
import { LEN } from './layout';
import { BD, C, DR0, DR1, DRH, FD, HALL, LEGS, P0, P1, POD, ring, TOP, VR, VY } from './plan';
import { OUTLINE, podium } from './podium';
import { tower } from './tower';

const FINISH: HeroFinish = {
  glass: { gain: 0.95, hue: 0.5, distort: 0.4, grime: 0.2, blinds: 0.05, see: 0.5, sat: 0.5, vary: 0.4, falloff: 0.15 },
  clear: 1.4,
  clearShade: 0.6,
  weather: 0.4,
  combine: true,
};

/** The Ritz-Carlton, Millenia Singapore, 7 Raffles Avenue. */
export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-ritz-carlton',
  replaces: ['w46594815', 'r9964358'],
  sculpt: 'b-r4/sculpt.json',
  finish: FINISH,
  atlas: { fallback: '#a8a298' },
  shadowInset: 0.6,
  collision: (b) => {
    const y = b[0]?.groundY ?? 4, P = (r: [number, number][], h0: number, h1: number) => ({ ring: r, y0: y + h0, y1: y + h1 });
    return { mode: 'replace', prisms: [
      P(OUTLINE, -3, POD), P(ring(0, BD, LEN, FD), -3, P0), P(ring(0, BD, LEN, FD), P1, TOP),
      ...LEGS.map(([a, c]) => P(ring(a, BD, c, FD), P0, P1)),
      P(ring(C - 7.5, FD, C + 7.5, DR0), -3, VY + VR), P(ring(C - 7.5, DR1, C + 7.5, HALL + 0.6), -3, VY + VR), P(ring(C - 7.5, DR0, C + 7.5, DR1), DRH, VY + VR),
    ] };
  },
  build(c) {
    const k = new Kit(c);
    tower(k); base(k); podium(k);
  },
})];
