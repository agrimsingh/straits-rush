// 22 Marina View: the W Singapore hotel (levels 1-14) under W Residences (levels 15-51), shown as built in
// October 2026 with the working deck near level 40. One tower spans both mapped buildings.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { facades } from './tower';
import { kit, lvl, ring } from './kit';
import { TOWER_RING } from './layout';
import { cranes, hoist, podium, shell } from './works';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'marinaview',
  replaces: ['w1431662719', 'w1431662720'],
  collision: (b) => ({ mode: 'add', prisms: [{ ring: ring(TOWER_RING), y0: b[0].groundY + 100, y1: b[0].groundY + lvl(40) }] }),
  build(c) {
    const k = kit(c);
    podium(k); shell(k); facades(k); cranes(k); hoist(k);
  },
})];
