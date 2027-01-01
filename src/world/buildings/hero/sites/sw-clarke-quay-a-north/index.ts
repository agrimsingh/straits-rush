import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { godown } from './godown';
import { house } from './house';
import { Kit } from './kit';
import { AXIS, B0, EAVE, GODOWN, GS, HD, HK, HLEN, JS, on } from './plan';

/** Clarke Quay Block A north, 3A River Valley Road: the River House and the two-storey godown beside it. */
export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-clarke-quay-a-north',
  replaces: ['w172597223'],
  sculpt: 'sculpt.json',
  atlas: { fallback: '#a89c90' },
  // Keeps the shadow proxy just behind the recessed windows while the eaves still cast.
  shadowInset: 0.45,
  // The forecourt in front of the River House is open ground.
  collision: (b) => {
    const y = b[0]?.groundY ?? 4;
    return { mode: 'replace', prisms: [
      { ring: GODOWN, y0: y - 3, y1: y + EAVE },
      { ring: [on(AXIS, GS, HD), on(AXIS, JS, HD), on(AXIS, JS, HD - HLEN * HK), on(AXIS, GS, HD - HLEN * HK)], y0: y - 3, y1: y + 9 },
      { ring: [on(AXIS, JS, -0.75), B0, on(AXIS, 0.2, -51), on(AXIS, JS, -51)], y0: y - 3, y1: y + 8.7 },
    ] };
  },
  build(c) {
    const k = new Kit(c);
    godown(k); house(k);
  },
})];
