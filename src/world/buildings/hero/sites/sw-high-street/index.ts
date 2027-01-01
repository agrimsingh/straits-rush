// High Street Centre, 1 North Bridge Road: a blue-glass office tower rising through a clad podium at Elgin Bridge.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { ATLAS, GLAZING } from './glaze';
import { ground } from './ground';
import { rectRing } from './kit';
import { H, PL } from './look';
import type { C } from './look';
import { podium } from './podium';
import { tower } from './tower';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-high-street', replaces: ['w48178719', 'w243430457'],
  atlas: ATLAS, photoGlaze: GLAZING,
  // LOD1 carries the same recesses as LOD0 and stays under a tenth of LOD0's triangles, so the
  // shadow proxy is not simplified and ledges and fins keep their shadows.
  shadowInset: 0.06,
  // The tower stands at the river edge of the podium, ahead of its mapped outline.
  collision: (b) => ({ mode: 'replace', prisms: [
    { ring: rectRing(PL.u0, PL.v0, PL.u1, PL.v1), y0: b[0].groundY - 3, y1: b[0].groundY + H.para },
    { ring: rectRing(PL.cu0, PL.cv0, PL.cu1, PL.gv), y0: b[0].groundY + H.para, y1: b[0].groundY + H.crown },
  ] }),
  build({ m, lod, b }) {
    const c: C = { m, lod, g: b[0].groundY };
    tower(c); podium(c); ground(c);
  },
})];
