import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { base } from './base';
import { crown } from './crown';
import { balconies, curtain, endWall } from './facade';
import { EDGES, H, M, kit, xz } from './kit';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'marina-bay-residences', replaces: ['w116905045'],
  sculpt: 'b1/sculpt.json', relief: false,
  build(c) {
    const k = kit(c, 1169), m = k.m, ne = EDGES[3];
    curtain(k, ne, 'e', 0, ne.len, 0, H.rows);
    endWall(k);
    balconies(k);
    crown(k);
    base(k);
    if (k.lod === 2) return;
    // Corner posts.
    for (const i of [0, 1, 3, 4]) {
      const f = EDGES[i], y0 = k.g + (i >= 3 ? H.soffit - 4 * H.floor : H.soffit), y1 = k.g + (i >= 3 ? H.apex : H.soffit + H.rows * H.floor);
      const [x, z] = xz(f, 0, -0.15);
      m.use(M.mullion).cyl(x, z, 0.22, y0, y1, k.lod ? 4 : 8, 0.22, false);
    }
  },
})];
