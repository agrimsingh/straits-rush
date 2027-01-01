import { defineBuild, pointInRing, SignAtlas } from '../_kit/kit';
import { annexeSign, buildAnnexe } from './annexe';
import { addDetail } from './detail';
import { buildDome, shells } from './dome';
import { loadBake } from './esp-bake';
import { resetFronts } from './front';
import { CANOPY_APEX, CANOPY_EDGE, type P2, podiumRing, swt } from './layout';
import { Mesh } from './mesh';
import { buildCanopy, buildPodium, forecourtSign, mallSign } from './podium';
import { BLADE_SIGNS, buildStage, buildWaterfrontTheatre } from './waterfront';

export default defineBuild({
  async build(b, lod) {
    await loadBake();
    const cover: P2[][] = [podiumRing(0.5), [...CANOPY_EDGE, CANOPY_APEX], [[258, -752], [290, -756], [290, -730], [258, -730]]];
    const hidden = (x: number, z: number) => cover.some((r) => pointInRing(x, z, r));
    resetFronts();
    Mesh.run(b, (m) => {
      const ring = podiumRing([1, 0.5, 0.25][lod]);
      for (const sh of [shells.concert, shells.theatre]) buildDome(m, sh, hidden);
      buildCanopy(m);
      buildPodium(m, ring);
      buildAnnexe(m);
      buildStage(m);
      buildWaterfrontTheatre(m);
      if (lod === 0) {
        const signs = SignAtlas.create([
          { text: 'WATERFRONT', color: '#e8e4da', heightM: 1.1, glow: 2 }, { text: 'THEATRE', color: '#e8e4da', heightM: 1.1, glow: 2 },
          { text: 'Esplanade', color: '#f0e8d8', heightM: 0.75, glow: 1.4 },
          { text: 'OUTDOOR', color: '#3a3c3e', glowColor: '#000000', heightM: 0.4, glow: 0, weight: 700 },
          { text: 'THEATRE', color: '#3a3c3e', glowColor: '#000000', heightM: 0.4, glow: 0, weight: 700 },
          { text: 'esplanade', color: '#3a3434', glowColor: '#e8dcd0', heightM: 1.9, glow: 1.0, weight: 700, spacing: 0.02 },
          { text: 'mall', color: '#2f8a8a', glowColor: '#90d8d4', heightM: 1.9, glow: 1.2, weight: 700, spacing: 0.02 },
          { text: 'ANNEXE', color: '#f0ece4', heightM: 0.8, glow: 1.4, weight: 700 },
        ]);
        if (signs) {
          const [x, z] = swt(0.5, 24.4), h = Math.PI / 2 - 0.07, ms = mallSign(), fs = forecourtSign();
          signs.place(0, x, 9.2, z, h, 8).place(1, x, 7.8, z, h, 8).place(2, fs.p[0], 5.75, fs.p[1], fs.heading, 7);
          for (const { p, heading } of BLADE_SIGNS) signs.place(3, p[0], p[1] + 0.25, p[2], heading, 2.1).place(4, p[0], p[1] - 0.25, p[2], heading, 2.1);
          const m1 = ms.at(-1.6), m2 = ms.at(4.6), as = annexeSign();
          signs.place(5, m1[0], ms.y, m1[1], ms.heading, 8.6).place(6, m2[0], ms.y, m2[1], ms.heading, 3.6);
          signs.place(7, as.p[0], as.y, as.p[1], as.heading, 4.5);
          b.add(signs.mesh());
        }
      }
    });
    if (lod === 0) addDetail(b, hidden);
  },
});
