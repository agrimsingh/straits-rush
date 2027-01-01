// Furama City Centre, 60 Eu Tong Sen Street (1984, refitted in grey cladding).
import { at, defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { BAYS, RING, W, kit } from './kit';
import { FRAMES, podium } from './podium';
import { shops } from './shops';
import { tower } from './tower';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-furama',
  replaces: ['w468206082'],
  sculpt: 'r1/sculpt.json',
  relief: false,
  collision: (b) => ({ mode: 'replace', prisms: [
    { ring: RING, y0: b[0].groundY - 3, y1: b[0].groundY + 15 },
    ...BAYS.map((q) => ({ ring: [W(q.u0, q.v1), W(q.u1, q.v1), W(q.u1, q.v0), W(q.u0, q.v0)], y0: b[0].groundY + 14, y1: b[0].groundY + q.top })),
  ] }),
  build(c) {
    const k = kit(c);
    tower(k); podium(k); shops(k);
    if (c.lod === 0) for (const [i, t] of [[3, 0.6], [5, 0.2]]) c.m.light({ pos: at(FRAMES[i], FRAMES[i].len * t, k.g + 3.2, 0.8), color: '#ffd6a6', intensity: 0.5, range: 11, live: true });
  },
})];
