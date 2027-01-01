// Airview Building, 38 Maxwell Road (1924), at the corner of Peck Seah Street.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { corner } from './corner';
import { front } from './front';
import { Kit } from './kit';
import { WARM } from './look';
import { CHORD, MAXW, PECK, SKEW, outline } from './plan';
import { roof } from './roof';

export const SITE: HeroBuilding[] = [
  defineHero({
    id: 'sw-airview',
    replaces: ['w172023459'],
    sculpt: 'sculpt.json',
    finish: { preset: 'kept', glass: { gain: 1.05, see: 1.15, falloff: 0.6, blinds: 0.15, grime: 0.3 }, weather: 0.4 },
    // LOD1 stays under a tenth of LOD0 so the shadow proxy keeps its ledges unsimplified
    shadowInset: 0.08,
    relief: false,
    build(c) {
      const k = new Kit(c);
      front(k, { f: MAXW, shops: ['hwang', 'hwang', 'hwang', 'hwang-sign', 'passage'], seed: 100, corner: 'left', rich: true, airy: 0.75, lit: { low3: 0.5, mid1: 0.3, top8: 0.3 }, pipes: [1, 5, 9], skew: SKEW });
      front(k, { f: PECK, shops: ['mimi', 'mimi2', 'hyang', 'lobby', 'lobby2', 'mouth'], seed: 300, corner: 'right', rich: true, airy: 0.5, lit: { low10: 0.5, low11: 0.45, mid10: 0.4, low4: 0.35 }, pipes: [2, 6, 10] });
      corner(k); roof(k);
      k.light(k.p(MAXW, MAXW.len * 0.7, 2.6, -1.2), WARM, 0.5, 9, undefined, undefined, true);
      k.light(k.p(MAXW, MAXW.len * 0.3, 2.6, -1.2), WARM, 0.45, 9, undefined, undefined, true);
      k.light(k.p(CHORD, CHORD.len / 2, 2.6, -0.5), WARM, 0.5, 9, undefined, undefined, true);
    },
    collision: (b) => { const g = b[0]?.groundY ?? 5; return [{ ring: outline(), y0: g - 1, y1: g + 20 }]; },
  }),
];
