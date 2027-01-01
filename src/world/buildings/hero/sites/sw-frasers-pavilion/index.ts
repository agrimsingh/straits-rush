// Single-storey restaurant pavilion in the garden in front of Frasers Tower, 182 Cecil Street.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { facade } from './facade';
import { Kit } from './kit';
import * as L from './look';
import { roof } from './roof';
import { room } from './room';

export const SITE: HeroBuilding[] = [
  defineHero({
    id: 'sw-frasers-pavilion',
    replaces: ['w1125793889'],
    sculpt: 'r1/sculpt.json',
    finish: {
      preset: 'kept', combine: true,
      glass: { gain: 1, hue: 0.5, see: 0.8, contrast: 0.8, falloff: 0.8, blinds: 0.05, grime: 0.2, vary: 0.2, distort: 0.3, sat: 0.8 },
      weather: 0.35, clear: 1.0,
    },
    shadowInset: 0.3,
    relief: false,
    build(c) {
      const k = new Kit(c, L.G);
      roof(k); facade(k); room(k);
      for (const i of [0, 2, 3]) { const f = L.FACES[i]; k.light(k.p(f, f.len / 2, 2.6, 1.4), L.WARM, 0.6, 11, undefined, undefined, true); }
    },
  }),
];
