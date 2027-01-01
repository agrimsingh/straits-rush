// Tung Ann Association Building, 141 Cecil Street (1984): a white concrete office block with a finned crown over a corner coffee shop.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { body } from './body';
import { ground } from './ground';
import { Kit } from './kit';
import * as L from './look';

export const SITE: HeroBuilding[] = [
  defineHero({
    id: 'sw-tung-ann',
    replaces: ['w172024968'],
    sculpt: 'r1/sculpt.json',
    finish: {
      preset: 'kept', combine: true,
      probes: [
        { pos: L.W(14, 24, 12), reach: 60, near: 1, upright: true, facing: L.N },
        { pos: L.W(-12, 24, -11), reach: 60, near: 1, upright: true, facing: [-L.T[0], -L.T[1]] },
      ],
      glass: { gain: 0.9, hue: 0.5, see: 0.5, contrast: 0.8, falloff: 0.8, blinds: 0.05, grime: 0.2, vary: 0.2, distort: 0.3, sat: 0.8 },
      weather: 0.25, clear: 0.7,
    },
    shadowInset: 0.3,
    relief: false,
    build(c) {
      const k = new Kit(c, L.G);
      body(k); ground(k);
      k.light(L.W(5, 2.8, 0.8), L.LAMPW, 0.6, 11, undefined, undefined, true);
      k.light(L.W(20, 2.8, 0.8), L.LAMPW, 0.6, 11, undefined, undefined, true);
      k.light(L.W(-1, 3.0, -12), L.LAMPW, 0.5, 11, undefined, undefined, true);
      k.spill(L.W(12, 2.8, 1.2), L.LAMPW, 0.6, 10);
    },
  }),
];
