// Ying Fo Fui Kun and 110-116 Telok Ayer Street, on either side of Cross Street.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { Kit } from './kit';
import * as L from './look';
import { row } from './row';
import { temple } from './temple';

export const SITE: HeroBuilding[] = [
  defineHero({
    id: 'sw-telok-ayer-row',
    replaces: ['w125836766', 'w172904328', 'w172904338', 'w172904343', 'w172904351'],
    sculpt: 'a-r3/sculpt.json',
    finish: {
      preset: 'kept', combine: true,
      glass: { gain: 0.9, hue: 0.5, see: 0.6, contrast: 0.8, falloff: 0.7, blinds: 0.1, grime: 0.3, vary: 0.2, distort: 0.3, sat: 0.8 },
      weather: 0.4,
    },
    shadowInset: 0.25,
    relief: false,
    build(c) {
      const k = new Kit(c, L.G);
      temple(k); row(k);
      k.light(L.W(L.TF, L.TF.len / 2, 3.2, 1.2), '#ffe8d0', 0.5, 12, undefined, undefined, true);
      k.light(L.W(L.RF, 10.5, 2.6, 2.4), L.WARM, 0.6, 12, undefined, undefined, true);
      k.light(L.W(L.RS, 6, 2.6, 2.2), L.WARM, 0.25, 11, undefined, undefined, true);
      k.spill(L.W(L.RF, 3, 2.6, 2.4), L.WARM, 0.6, 10);
    },
  }),
];
