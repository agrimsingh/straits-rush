// Jinrikisha Station, 1 Neil Road (1903).
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { corner, tower } from './corner';
import { front } from './front';
import type { Bay } from './front';
import { Kit } from './kit';
import { WARM } from './look';
import { EAST, MITRE, NORTH, outline } from './plan';
import { roof } from './roof';

// Neil Road, from the corner inward.
const NEIL: Bay[] = [
  { inner: 'door', curtain: true }, { inner: 'pair', curtain: true }, { curtain: true }, { quoin: true, lit: 0.2 }, { quoin: true, inner: 'pair' },
  { kind: 'portal', quoin: true, urns: true, inner: 'door' }, { inner: 'pair', curtain: true }, {},
];
// Tanjong Pagar Road, from the far end toward the corner.
const TANJONG: Bay[] = Array.from({ length: 12 }, (_, i) => ({
  quoin: i >= 4 && i < 8, curtain: i === 11, lit: i === 6 ? 0.2 : 0,
  inner: i === 5 || i === 9 ? 'door' : i % 3 === 1 ? 'pair' : 'win',
}));

export const SITE: HeroBuilding[] = [
  defineHero({
    id: 'sw-jinrikisha',
    replaces: ['w172814077'],
    sculpt: 'sculpt.json',
    finish: { preset: 'kept', glass: { gain: 1.05, see: 1.1, falloff: 0.6, blinds: 0.15, grime: 0.4 }, weather: 0.5 },
    // LOD1 stays under a tenth of LOD0 so the shadow proxy keeps its ledges unsimplified
    shadowInset: 0.08,
    relief: false,
    build(c) {
      const k = new Kit(c);
      front(k, { f: NORTH, bays: NEIL, pipes: [1, 3, 6.12], seed: 10, e0: MITRE, e1: 0, rich: true });
      front(k, { f: EAST, bays: TANJONG, pipes: [2, 4, 6, 8, 10], seed: 30, e0: 0, e1: MITRE, rich: false });
      corner(k); tower(k); roof(k);
      k.light(k.p(NORTH, (NORTH.len / 8) * 5.5, 2.8, 1.6), WARM, 0.4, 10, undefined, undefined, true);
      k.light(k.p(NORTH, (NORTH.len / 8) * 1.5, 2.8, 1.6), WARM, 0.35, 10, undefined, undefined, true);
    },
    collision: (b) => { const g = b[0]?.groundY ?? 4.05; return [{ ring: outline(), y0: g - 1, y1: g + 11 }]; },
  }),
];
