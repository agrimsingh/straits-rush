import { offsetRing } from '../../_kit/kit';
import type { V } from '../plan';
import type { Part } from '../parts';
import { annexe } from './annexe';
import bake from './bake';
import { brow, skin, type G } from './geo';
import { house } from './house';
import { ANN0, ANN1, ANNEXE, BALCONY, BAY, DOOR, EAST, NOSE0, NOSE1, NORTH, TOWER, TOWER_E, TOWER_IN, WEST, Y } from './layout';
import { M } from './look';

/** Distant silhouette. */
function far(b: G) {
  const body: V[] = [...WEST.line(0, WEST.L, 0, 6), ...TOWER.line(0, NOSE1, 0, 1.8), ...EAST.line(0, EAST.L, 0, 7)];
  skin(b, M.farBody, WEST, 0, WEST.L, Y.foot, Y.parapet);
  skin(b, M.farBody, EAST, TOWER_E, EAST.L, Y.foot, Y.parapet);
  skin(b, M.farBody, NORTH, 0, NORTH.L, Y.foot, Y.parapet);
  skin(b, M.farTower, TOWER, 0, TOWER.L, Y.foot, Y.top - 0.6);
  skin(b, M.stone, EAST, 0, TOWER_E, Y.foot, Y.top - 0.6);
  b.cap(M.deck, body, Y.parapet);
  const t: V[] = [...TOWER.line(0, NOSE1, 0, 1.8), EAST.at(0), EAST.at(TOWER_E), TOWER_IN];
  b.wall(M.stone, [EAST.at(TOWER_E), TOWER_IN, TOWER.at(0)], Y.parapet, Y.top - 0.6);
  b.extrude(M.trim, offsetRing(t, 0.5), Y.top - 0.6, Y.top - 0.3, { bottom: true });
  b.extrude(M.trim, [...BALCONY.line(0, BALCONY.L, 0, 3), WEST.at(WEST.L, -0.5), WEST.at(5, -0.5)], Y.balcony - 0.35, Y.balcony, { bottom: true });
  brow(b, M.trim, WEST, 0, WEST.L, Y.brow, 0.9, 0.2);
  const a = [...ANNEXE.line(0, ANNEXE.L, 0, 4), EAST.at(ANN1, 0), EAST.at((ANN0 + ANN1) / 2, 0)];
  skin(b, M.annexeFar, ANNEXE, 0, ANNEXE.L, 0, Y.annexe, 0, { uv: [0, 0], step: 4 });
  b.cap(M.deck, a, Y.annexe);
}

const font = '"Optima", "Gill Sans", "Helvetica Neue", sans-serif';
const ink = { color: '#4a4640', glowColor: '#c8a880', glow: 0.08, font, weight: 600, spacing: 0.12 };

export const part: Part = {
  build: (b, lod) => b.bakePart('waterboat', bake, () => {
    if (lod === 2) { far(b); return; }
    house(b); annexe(b);
  }),
  signs: [
    { ...ink, text: 'THE FULLERTON', heightM: 0.32, color: '#1c1916' },
    { ...ink, text: 'WATERBOAT HOUSE', heightM: 0.22, color: '#1c1916' },
    { ...ink, text: 'THE FULLERTON WATERBOAT HOUSE', heightM: 0.42, color: '#4a453e' },
  ],
  placeSigns(atlas, at, lod) {
    if (lod === 2) return;
    const [x, z] = BAY.at(DOOR + 0.1, 0.08), h = BAY.frame(DOOR + 0.1).rot + Math.PI;
    atlas.place(at(0), x, 3.92, z, h, 2.8);
    atlas.place(at(1), x, 3.58, z, h, 2.3);
    const e = EAST.frame(18.5, 0.12);
    atlas.place(at(2), e.o[0], 9.0, e.o[1], e.rot + Math.PI, 7.5);
  },
};
