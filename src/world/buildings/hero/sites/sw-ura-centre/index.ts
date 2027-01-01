// The URA Centre, 45 Maxwell Road: a granite office slab with a louvred west corner behind a low louvred podium.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { Kit } from './kit';
import { BACK, F1, G, S0, S1, TD, TL, TOP, TTOP, boxR, frontP } from './layout';
import { LAMPW, W, mats } from './look';
import { podium } from './base';
import { tower } from './tower';

const onFront = (u: number, h: number, v: number) => { const [s, d] = frontP(u, v); return W(s, h, d); };

export const SITE: HeroBuilding[] = [
  defineHero({
    id: 'sw-ura-centre',
    replaces: ['w47345221'],
    sculpt: 'b-r3/sculpt.json',
    atlas: { fallback: '#b4b8bc' },
    finish: {
      preset: 'new', combine: true, probes: [],
      glass: { gain: 1.25, hue: 0.8, coat: 0.85, see: 0.6, contrast: 0.8, falloff: 0.6, blinds: 0.04, grime: 0.1, vary: 0.15, distort: 0.25, sat: 0.75 },
      weather: 0.45,
    },
    shadowInset: 0.3,
    relief: false,
    collision: (b) => {
      const g = b[0]?.groundY ?? G;
      return [{ ring: boxR(0, -TD, TL, 0), y0: g - 2, y1: g + TTOP }, { ring: boxR(S0, BACK, S1, F1), y0: g - 2, y1: g + TOP }];
    },
    build(c) {
      const k = new Kit(c, c.b[0]?.groundY ?? G), M = mats();
      tower(k, M); podium(k, M);
      k.light(W(S0, 4, 14), LAMPW, 0.7, 12, undefined, undefined, true);
      k.light(onFront(22, 4, 0), LAMPW, 0.7, 12, undefined, undefined, true);
      k.light(onFront(70, 4.2, -1.5), LAMPW, 0.7, 12, undefined, undefined, true);
      for (const u of [8, 34, 46, 56]) k.spill(onFront(u, 3.8, 1), LAMPW, 0.8, 12);
      k.spill(W(-1, 4, -12), LAMPW, 1.0, 12);
    },
  }),
];
