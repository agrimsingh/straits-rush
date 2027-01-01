// OCBC Centre: two granite-clad cores carrying three cantilevered tiers of offices.
import { defineBuild, SignAtlas, type MeshBuilder } from '../_kit/kit';
import bake from './bake';
import { annexes, forecourt, hall } from './base';
import { disc, front } from './geom';
import { mats, type Mats } from './mats';
import { loadFit } from './ocbc-fit';
import { FRONT_SIGNS } from './ocbc-front';
import { geoTower } from './ocbc-geo';
import { loadPhoto } from './photo';
import { R, TW } from './plan';

/** Red disc standing in for the emblem, with plain lettering beside it. */
function emblem(b: MeshBuilder, m: Mats, signs: SignAtlas | null, idx: number, x: number, y: number, z: number, r: number, width: number, north: boolean) {
  disc(b, m.red, x, y, z, r, b.pick(24, 12, 6));
  const tx = x + r * 1.4 + width / 2;
  if (signs) signs.place(idx, north ? -tx : tx, y, north ? -z : z, north ? 0 : Math.PI, width);
  else if (b.lod === 2) front(b, m.red, tx - width / 2, tx + width / 2, y - r * 0.5, y + r * 0.5, z);
}

function tower(b: MeshBuilder, m: Mats, signs: SignAtlas | null) {
  geoTower(b, m, (north, y, r) => emblem(b, m, signs, 0, -TW + 2.4, y, R + 0.4, r, 10, north));
  hall(b, m, signs);
}

export default defineBuild({
  bake,
  async build(b, lod) {
    await Promise.all([loadPhoto(), loadFit()]);
    const m = mats();
    const signs = lod < 2 ? SignAtlas.create([
      { text: 'OCBC', heightM: 4.2, color: '#a8181a', weight: 800, glow: 3, glowColor: '#ff4020', edge: '#901416' },
      ...FRONT_SIGNS,
      { text: 'OCBC Centre', heightM: 0.36, color: '#3a3a3a', weight: 600, glow: 0.1, glowColor: 'black' },
      { text: '65 Chulia Street', heightM: 0.36, color: '#3a3a3a', weight: 600, glow: 0.1, glowColor: 'black' },
    ]) : null;
    tower(b, m, signs);
    annexes(b, m, signs);
    forecourt(b, m);
    if (signs) b.add(signs.mesh());
  },
});
