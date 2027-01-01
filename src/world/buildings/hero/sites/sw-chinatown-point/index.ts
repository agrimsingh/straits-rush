// Chinatown Point, 133 New Bridge Road: the checker-clad podium between gilded piers and the Perennial office tower,
// dressed in de-lit photographic textures.
import type { Vec3 } from '../../../core/types';
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { forSculpt } from './carrier';
import { drumRing } from './forecourt';
import { Kit } from './kit';
import { LAMPW } from './look';
import { FRONT, GATE, OUTLINE, P, T, TOP, ring } from './plan';
import { ENTRY, podium } from './podium';
import { ROUND } from './regions';
import { tower } from './tower';

const W = (s: number, h: number, d: number): Vec3 => { const [x, z] = P(s, d); return [x, 4 + h, z]; };

const look: Partial<HeroBuilding> = {
  sculpt: `${ROUND}/sculpt.json`,
  finish: {
    preset: 'kept', combine: true,
    probes: [
      { pos: W(20, 75, -28), reach: 220, near: 1, upright: true },
      { pos: W(108, 9, -24), heights: [0, 38], facing: T, reach: 70, near: 1, upright: true },
    ],
    glass: { gain: 1.3, hue: 0.6, coat: 0.75, see: 0.6, contrast: 1.1, falloff: 0.7, blinds: 0.05, grime: 0, vary: 0.1, distort: 0.3, sat: 0.85 },
    weather: 0.25, clear: 1.1, clearShade: 0.25,
  },
};

export const SITE: HeroBuilding[] = [
  defineHero({
    id: 'sw-chinatown-point',
    replaces: ['w125836966'],
    ...look,
    shadowInset: 0.15,
    relief: false,
    collision: [{ ring: ring(OUTLINE), y0: 4, y1: 4 + TOP }, { ring: drumRing(), y0: 4, y1: 12.6 }],
    build(c) {
      const k = new Kit(c);
      podium(k); tower(k);
      k.light(k.p(ENTRY, ENTRY.len / 2, 3.4, 0.5), LAMPW, 0.8, 14, undefined, undefined, true);
      k.light(W(99, 3.8, -9), LAMPW, 0.7, 14, undefined, undefined, true);
      k.light(k.p(GATE, GATE.len / 2, 4.5, 2), LAMPW, 0.9, 16, undefined, undefined, true);
      for (const s of [4, 20, 36]) k.spill(k.p(FRONT, s, 3.6, -1), LAMPW, 0.9, 11);
      forSculpt(c.m);
    },
  }),
];
