import { defineBuild, SignAtlas, type Vec3 } from '../_kit/kit';
import bake from './bake';
import { extraDetail } from './extra';
import { facades, farFace } from './facade';
import { grounds } from './grounds';
import { at, face, FACES, SCREEN, TOWER_FACES, Y } from './plan';
import { plaza } from './plaza';
import { roofs } from './roofs';
import { wings } from './wings';

export default defineBuild({
  bake,
  build(b, lod) {
    b.shade({ glow: 0 }, () => {
      if (lod === 2) {
        for (const f of FACES) farFace(b, f, Y.foot, Y.parapet);
        for (const f of TOWER_FACES) farFace(b, f, Y.eave, Y.upEave + 0.6);
        plaza(b);
      } else {
        facades(b); grounds(b);
      }
      roofs(b); wings(b);
      extraDetail(b);
    });
    if (lod === 2) return;

    const serif = '"Trajan Pro", "Optima", Georgia, serif', sans = '"Helvetica Neue", Arial, sans-serif';
    const words = ['ASIAN', 'CIVILISATIONS', 'MUSEUM'];
    // The atlas shares one emission level, so each sign's night brightness lives in its glow colour.
    const east = { heightM: 0.8, color: '#0a0908', glowColor: '#3a3632', glow: 0.6, font: serif, weight: 700, spacing: 0.1 };
    const roof = { heightM: 1.15, color: '#1c1b1a', glowColor: '#1a1816', glow: 0.6, font: sans, weight: 800, spacing: 0.22 };
    const inner = { heightM: 0.5, color: '#cfc8b8', glowColor: '#fff0d8', glow: 0.6, font: serif, weight: 500, spacing: 0.04 };
    // One entry per word keeps each line inside the atlas width.
    const atlas = SignAtlas.create([east, roof, inner].flatMap((st) => words.map((text) => ({ ...st, text }))));
    if (!atlas) return;
    // A metallic response drops the grey sheen that washes out dark lettering.
    atlas.material.roughness = 0.9; atlas.material.metalness = 1;
    /** Lay line `n` out centred on `o`, reading along `d`, facing `f`, at most `max` metres wide. */
    const line = (n: number, o: Vec3, d: readonly number[], f: readonly number[], max: number, gap: number) =>
      atlas.line({ signs: [0, 1, 2].map((i) => n * 3 + i), at: [o[0], o[1], o[2]], along: [d[0], d[1]], face: [f[0], f[1]], max, gap });
    const e = face('porch', 'e'), s = face('central', 's');
    line(0, at(e, e.L / 2, Y.cap + 0.42, 0.12), e.d, e.n, 11.8, 0.3);
    line(1, at(s, s.L / 2, Y.parapet + 0.75, 0.15), s.d, s.n, 19.5, 0.8);
    if (lod === 0) line(2, [(SCREEN.x0 + SCREEN.x1) / 2, Y.terrace + 2.1, SCREEN.z + 0.03], [1, 0], [0, 1], 8, 0.2);
    b.add(atlas.mesh());
  },
});
