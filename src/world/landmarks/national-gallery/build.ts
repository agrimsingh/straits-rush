import { defineBuild, SignAtlas, type Vec3 } from '../_kit/kit';
import { atrium } from './atrium';
import { canopy } from './canopy';
import { court } from './court';
import { M, reseed, type G } from './geom';
import { grounds } from './grounds';
import { hall } from './hall';
import { CH, CH_R, FLOOR, FRONT, REAR, SIGN } from './plan';

function flag(b: G) {
  const x = CH.x, z = CH.colZ + 0.4, y = CH.parapet, h = 19;
  b.cylinder(M.clad, x, y, z, b.lod === 2 ? 0.25 : 0.13, h, b.pick(8, 5, 3), { rTop: b.lod === 2 ? 0.15 : 0.07 });
  if (b.lod === 2) { b.block(M.redFar, x + 1.8, y + h - 1.3, z, 3.6, 1.2, 0.1); b.block(M.white, x + 1.8, y + h - 2.5, z, 3.6, 1.2, 0.1); return; }
  const wave = (u: number, y0: number) => (uu: number, v: number): Vec3 => [x + 0.1 + uu * u, y0 + v * 1.2 - uu * 0.25, z + Math.sin(uu * 7) * 0.22 * uu];
  b.grid(M.red, b.pick(8, 3), 1, wave(3.6, y + h - 1.3));
  b.grid(M.cloth, b.pick(8, 3), 1, wave(3.6, y + h - 2.5));
}

export default defineBuild({
  build(b, lod) {
    reseed();
    court(b);
    hall(b);
    canopy(b);
    atrium(b);
    flag(b);
    if (lod === 2) return;
    grounds(b);
    const sans = '"Helvetica Neue", Arial, sans-serif', cond = '"Arial Narrow", "Helvetica Neue", Arial, sans-serif';
    const atlas = SignAtlas.create([
      { text: 'NATIONAL GALLERY SINGAPORE', color: '#8f8a62', edge: '#4a4632', glowColor: '#ffe2a8', heightM: 1.5, font: sans, weight: 600, spacing: 0.08, glow: 0.45 },
      { text: 'NATIONAL GALLERY SINGAPORE', color: '#c8c9c6', glowColor: '#000000', heightM: 1.1, font: cond, weight: 700, spacing: 0.02, glow: 0 },
      { text: 'NATIONAL GALLERY SINGAPORE', color: '#c9a95c', edge: '#5a4a2c', glowColor: '#ffe2a8', heightM: 0.7, font: sans, weight: 600, spacing: 0.08, glow: 1.2 },
      { text: 'NATIONAL', color: '#f0e8e0', glowColor: '#000000', heightM: 0.42, font: sans, weight: 700, spacing: 0.02, glow: 0 },
      { text: 'GALLERY', color: '#f0e8e0', glowColor: '#000000', heightM: 0.42, font: sans, weight: 700, spacing: 0.02, glow: 0 },
      { text: 'SINGAPORE', color: '#f0e8e0', glowColor: '#000000', heightM: 0.42, font: sans, weight: 700, spacing: 0.02, glow: 0 },
    ]);
    if (!atlas) return;
    atlas.place(0, CH.x, CH.cornice + 1.45, CH.colZ + 0.7 + 0.3, Math.PI, 30);
    atlas.place(2, CH_R + 2.8, 4.5, (FRONT + REAR) / 2 - 3, -Math.PI / 2, 18);
    // Stand the letters on their plinth: capitals fill the middle half of each cell.
    atlas.place(1, (SIGN.x0 + SIGN.x1) / 2, FLOOR + 0.95, SIGN.z, Math.PI, SIGN.x1 - SIGN.x0, { lift: 0.5 });
    if (!lod) for (const i of [-6, -3, 3, 6]) for (let k = 0; k < 3; k++) atlas.place(3 + k, CH.x + i * CH.bay, 14.2 - k * 0.6, CH.colZ - 1.2 + 0.08, Math.PI, 2.3);
    b.add(atlas.mesh());
  },
});
