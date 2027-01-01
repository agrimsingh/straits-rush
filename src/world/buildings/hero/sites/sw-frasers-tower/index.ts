// Frasers Tower, 182 Cecil Street (DP Architects, 2018), with The Oasis podium.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { base } from './base';
import { crown } from './crown';
import { front } from './front';
import { ATLAS, GLAZING } from './glaze';
import { TOP, U0, U1, V0, V1, kit, ringOf } from './kit';
import { PODIUM, podium } from './podium';
import { sides } from './sides';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-frasers-tower',
  replaces: ['w627103707'],
  atlas: ATLAS,
  photoGlaze: GLAZING,
  collision: (b) => ({ mode: 'replace', prisms: [
    { ring: ringOf([[U0, V0], [U1 + 2.6, V0], [U1 + 2.6, V1], [U0, V1]]), y0: b[0].groundY - 3, y1: b[0].groundY + TOP },
    { ring: PODIUM, y0: b[0].groundY - 3, y1: b[0].groundY + 15 },
  ] }),
  build(c) {
    const k = kit(c, 182);
    base(k); podium(k); front(k); sides(k); crown(k);
  },
})];
