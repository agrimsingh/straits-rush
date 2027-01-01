// Capital Tower, 168 Robinson Road (RSP Architects, 2000).
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { front } from './front';
import { ATLAS, GLAZING } from './glaze';
import { LOOK, P, P3, POD, TOP, Y, kit, rectRing, resetIds, ringOf } from './kit';
import { podium } from './podium';
import { tower } from './tower';

export function capitalTower(look: Partial<typeof LOOK> = {}): HeroBuilding {
  return defineHero({
    id: 'sw-capital-tower',
    replaces: ['w47345009'],
    atlas: ATLAS,
    photoGlaze: GLAZING,
    relief: false,
    collision: (b) => {
      const g = b[0].groundY, x = POD.x;
      return { mode: 'replace', prisms: [
        { ring: ringOf([[-x, POD.z0], [-x, POD.z1], [x, POD.z1], [x, POD.z0], [10.5, POD.z0], [10.5, -41], [-7.3, -41], [-7.3, POD.z0]]), y0: g - 3, y1: g + POD.top },
        { ring: rectRing(-P.hx, -P.hz, P.hx, P.hz), y0: g + POD.top, y1: g + Y.mid1 },
        { ring: rectRing(-P.bx, -P.bz, P.bx, P.bz), y0: g + POD.top, y1: g + Y.mid1 },
        { ring: rectRing(-24, -16, 24, 16), y0: g + Y.mid1, y1: g + TOP },
      ] };
    },
    build(c) {
      Object.assign(LOOK, look);
      resetIds();
      const k = kit(c);
      podium(k); front(k); tower(k);
      // Distant LODs would inherit every near fixture and wash the cladding white; give them only the street spill.
      if (c.lod) for (const s of [-1, 1]) for (const z of [-20, 0, 18]) k.m.light({ pos: P3(k, s * (POD.x + 1), 3, z), color: '#ffdcb0', intensity: 0.5, range: 9, spill: false });
    },
  });
}

export const SITE: HeroBuilding[] = [capitalTower()];
