import { defineBuild, SignAtlas } from '../_kit/kit';
import bake from './bake';
import { extraDetail } from './extra';
import { grounds } from './grounds';
import { hotel } from './hotel';
import { pier } from './pier';
import { atE, CANOPY, CORE, E, H, PORTAL_Y, PZ } from './plan';
import { CANOPY_T, portal } from './portal';
import { roof } from './roof';

const SERIF = '"Times New Roman", Times, serif';

export default defineBuild({
  bake,
  build(b, lod) {
    b.shade({ glow: 0 }, () => {
      hotel(b); roof(b); pier(b); portal(b); grounds(b);
      extraDetail(b);
    });
    if (lod === 2) return;
    const atlas = SignAtlas.create([
      { text: 'THE FULLERTON BAY HOTEL', heightM: 1.7, color: '#1e1a16', edge: '#1e1a16', glowColor: '#ffc860', glow: 2.2, font: SERIF, weight: 700, spacing: 0.02 },
      { text: 'THE FULLERTON BAY HOTEL', heightM: 0.95, color: '#6e604c', glowColor: '#ffd070', glow: 1.8, font: SERIF, weight: 400, spacing: 0.1 },
      { text: 'THE', heightM: 0.6, color: '#4a3a2c', glowColor: '#c8a070', glow: 0.5, font: SERIF },
      { text: 'FULLERTON BAY', heightM: 1.0, color: '#4a3a2c', glowColor: '#c8a070', glow: 0.5, font: SERIF },
      { text: 'HOTEL', heightM: 0.6, color: '#4a3a2c', glowColor: '#c8a070', glow: 0.5, font: SERIF },
      { text: 'f', heightM: 2.4, color: '#8a3a2a', glowColor: '#d06040', glow: 0.6, font: 'Georgia, serif', weight: 700 },
    ]);
    if (!atlas) return;
    // Lettering is condensed: place it oversized and squeeze it back about its centre.
    const put = (i: number, x: number, y: number, z: number, rot: number, w: number, k = 1) => atlas.place(i, x, y, z, rot, w / k, { squeeze: k });
    for (const s of ['e', 'n', 's'] as const) {
      const e = E[s], p = atE(e, (e.s0 + e.s1) / 2, (H.crown + H.roof) / 2, 0.25);
      put(0, p[0], p[1], p[2], e.rot + Math.PI, 22, 0.72);
    }
    put(1, CANOPY.x0 + 0.4, PORTAL_Y.canopy + CANOPY_T + 0.42, PZ, Math.PI / 2, 14, 0.95);
    const cz = (CORE.z0 + CORE.z1) / 2;
    [[5, 14.5], [2, 12.2], [3, 11.2], [4, 10.2]].forEach(([i, y]) => put(i, CORE.x0 - 0.1, y, cz, Math.PI / 2, 9));
    atlas.material.roughness = 0.9; atlas.material.alphaTest = 0.3;
    b.add(atlas.mesh());
  },
});
