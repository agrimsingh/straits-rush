import { SignAtlas, defineBuild, type MeshBuilder } from '../_kit/kit';
import bake from './bake';
import { highDetail, ultraDetail } from './detail';
import { cube } from './geo';
import { mats, type Mats } from './mats';
import { gardenCards } from './parkroyal-geo-cards';
import { loadLeaves } from './parkroyal-mat-leaves';
import { SIGN, TOP, WINGS, ZF } from './plan';
import { podium } from './podium';
import { tower } from './tower';

const SW = 14.5, SX = (WINGS[0][0] + WINGS[0][1]) / 2, EX = WINGS[2][1], EZ = 0;

function signs(b: MeshBuilder, M: Mats) {
  // Red underline beneath each rooftop name.
  cube(b, M.red, SX - SW / 2, TOP - 4.6, ZF - 0.35, SX + SW / 2, TOP - 4.35, ZF - 0.15, '');
  cube(b, M.red, EX + 0.15, TOP - 4.6, EZ - SW / 2, EX + 0.35, TOP - 4.35, EZ + SW / 2, '');
  const serif = 'Georgia, "Times New Roman", serif', sans = 'Helvetica, Arial, sans-serif';
  const a = SignAtlas.create([
    { text: 'PARKROYAL', color: '#d8d6d0', heightM: 2.2, font: serif, weight: 500, glow: 1.6, glowColor: '#fff4e6', spacing: 0.04 },
    { text: 'COLLECTION', color: '#d8d6d0', heightM: 1.4, font: serif, weight: 500, glow: 1.6, glowColor: '#fff4e6', spacing: 0.12 },
    { text: 'PARKROYAL COLLECTION', color: '#f0eee8', heightM: 0.9, font: sans, weight: 600, glow: 1.4, glowColor: '#fff4e6', spacing: 0.06 },
    { text: 'PICKERING', color: '#e0ded8', heightM: 0.45, font: sans, weight: 600, glow: 1.2, glowColor: '#fff4e6', spacing: 0.1 },
  ]);
  if (!a) return;
  a.place(0, SX, TOP - 1.7, ZF - 0.3, 0, SW).place(1, SX, TOP - 3.5, ZF - 0.3, 0, SW);
  a.place(0, EX + 0.3, TOP - 1.7, EZ, -Math.PI / 2, SW).place(1, EX + 0.3, TOP - 3.5, EZ, -Math.PI / 2, SW);
  a.place(2, SIGN.x, 1.85, SIGN.z - 0.08, 0, SIGN.w - 0.5).place(3, SIGN.x, 0.9, SIGN.z - 0.08, 0, 4);
  b.add(a.mesh());
}

export default defineBuild({
  bake,
  async build(b, lod) {
    if (lod < 2) await loadLeaves();
    const M = mats(lod);
    tower(b, M);
    podium(b, M);
    gardenCards(b);
    if (lod < 2) signs(b, M);
    b.detail('high', (d) => highDetail(d, M));
    b.detail('ultra', (d) => ultraDetail(d, M));
  },
});
