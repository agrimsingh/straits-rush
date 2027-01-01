// Night fittings traced into the lightmap of the tower feet, lobbies and SkyPark deck.
import { defineBake, type BakeLight } from '../_kit/kit';
import { BASE_H, BED_TOP, CANOPY, DOOR_IN, FLOOR, FOOTS, GLASS_IN, LINK_BASE, LINK_FRONTS, LINK_HALL, LOBBIES, PORTE, SOUTH, type Front } from './forecourt';
import { N } from './mats';
import { DECK, P, stripD, STRIP_W } from './layout';

const WARM = 0xffb878;
const lights: BakeLight[] = [];
const down = (F: Front, x: number, y: number, z: number, k = 1.6, reach = 3) =>
  lights.push({ type: 'spot', pos: F.at(x, y, z), dir: [0, -1, 0], color: WARM, cone: 55, feather: 0.8, intensity: k, reach, range: reach * 3.5, wrap: 0.3, soften: 0.3, radius: 0.2 });
const spill = (F: Front, x: number, w: number, y: number, h: number, z: number, k = 0.8) =>
  lights.push({ type: 'area', pos: F.at(x, y, z), u: F.dir(w / 2, 0, 0), v: [0, h / 2, 0], dir: F.dir(0, 0, 1), color: WARM, intensity: k, reach: 3, range: 12 });

for (const { F, door, piers, beds, out } of FOOTS) {
  for (const x of piers) lights.push({ type: 'uplight', pos: F.at(x, 1.3, 1.3), target: F.at(x, 7, 0.5), color: WARM, cone: 22, feather: 0.8, intensity: 3, reach: 3, range: 10, soften: 0.5, wrap: 0.3, radius: 0.1 });
  for (let i = 0; i < piers.length - 1; i++) {
    const a = piers[i], c = piers[i + 1];
    spill(F, (a + c) / 2, c - a - 2, 3.5, 5, -GLASS_IN + 0.3);
    lights.push({ type: 'strip', points: [F.at(a + 1.5, BASE_H - 1.2, -0.4), F.at(c - 1.5, BASE_H - 1.2, -0.4)], dir: [0, -1, 0], color: WARM, intensity: 1, reach: 2, range: 9, spacing: 3 });
  }
  for (const z of [1.5, out - 2]) lights.push({ type: 'strip', points: [F.at(door - 7, CANOPY.y - 0.8, z), F.at(door + 7, CANOPY.y - 0.8, z)], dir: [0, -1, 0], color: WARM, intensity: 1.1, reach: 3, range: 10, spacing: 2.5, wrap: 0.1 });
  down(F, door, CANOPY.y - 0.3, -DOOR_IN + 1, 1.4, 2.5);
  lights.push({ type: 'point', pos: F.at(door, CANOPY.y - 1, out - 2), color: WARM, intensity: 0.8, reach: 4, range: 16, shadows: false, share: true });
  // Garden uplights shared with render so the shrubs are lit.
  for (const e of beds) {
    const m = (e.x0 + e.x1) / 2, z = (e.z0 + e.z1) / 2;
    lights.push({ type: 'point', pos: F.at(m, BED_TOP + 2.2, z + 1.2), color: 0xffc890, intensity: 2.2, reach: 3, range: 9, shadows: false, only: [N.soil], share: 'shop' });
    lights.push({ type: 'strip', points: [F.at(e.x0 + 1, BED_TOP + 0.4, e.z0 + 0.5), F.at(e.x1 - 1, BED_TOP + 0.4, e.z0 + 0.5)], color: WARM, intensity: 0.8, reach: 1.2, range: 4, spacing: 3, shadows: false });
  }
}
LINK_FRONTS.forEach(({ F, half, door }, i) => {
  const base = i === 0 ? LINK_HALL : LINK_BASE;
  for (let x = -half + 6; x < half - 4; x += 10) spill(F, x, 8, 4, 6, -0.8, 0.7);
  for (const o of [-3, 3]) down(F, door + o, CANOPY.y - 0.3, 3);
  lights.push({ type: 'strip', points: [F.at(-half + 3, base - 1, 0), F.at(half - 3, base - 1, 0)], dir: [0, -1, 0], color: WARM, intensity: 0.8, reach: 2, range: 8, spacing: 5 });
});
spill(SOUTH.F, 0, 20, 4, 6, -1);
for (let x = PORTE.x0 + 6; x < PORTE.x1 - 1; x += 6) for (const z of [8.5, 18.5]) down(SOUTH.F, x, PORTE.y - 0.8, z, 1.2, 4.5);
lights.push({ type: 'strip', points: [SOUTH.F.at(PORTE.x0 + 4, PORTE.y - 2, 13), SOUTH.F.at(PORTE.x1 - 4, PORTE.y - 2, 13)], dir: [0, 1, 0], color: WARM, intensity: 0.4, reach: 2.5, range: 12, spacing: 5, shadows: false });

for (const L of LOBBIES) {
  const z = L.z0 - L.depth * 0.45;
  for (let x = L.x0 + 4; x < L.x1 - 2; x += 8) lights.push({ type: 'point', pos: L.F.at(x, FLOOR + 3.5, z), color: L.light, intensity: 1.2, reach: 3, range: 11, radius: 0.5, soften: 0.3 });
  if (L.top > 15) for (let x = L.x0 + 6; x < L.x1 - 3; x += 12) lights.push({ type: 'point', pos: L.F.at(x, 15.5, z), color: L.light, intensity: 1.2, reach: 4, range: 14, radius: 0.5, soften: 0.3 });
  // light for the indoor foliage
  for (const x of [L.door, ...L.islands.filter((_, i) => i % 2 === 0).map((p) => p[0])])
    lights.push({ type: 'point', pos: L.F.at(x, FLOOR + 4, z + 1), color: L.light, intensity: 2, reach: 4, range: 14, shadows: false, only: [N.soil], share: 'shop' });
}

// Bollards along the drive strip.
for (let s = 12; s < 304; s += 8) for (const sg of [-1, 1])
  lights.push({ type: 'point', pos: P(s, stripD(s) + sg * (STRIP_W / 2 + 0.8), DECK + 0.9), color: 0xffc890, intensity: 1.2, reach: 1.5, range: 7, shadows: false });

export default defineBake({ folder: 'marina-bay-sands/towers/sidegeo3', lights, size: [2048, 0, 0], aoRadius: 4, aoFloor: 0.15, rays: 24, bounce: 0.6, spill: 0.3, maxLight: 10 });
