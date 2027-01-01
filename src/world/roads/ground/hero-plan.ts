import type { City } from '../kit/city';
import { footwayAt } from '../kit/footway';
import { bbox, inRing, rectsOverlap } from '../kit/geom';
import type { Flat2, Rect } from '../kit/types';
import { addRing, corridorRings, type Edge } from './clip';
import { H, STRETCH, STRETCH_RING } from './hero-surf';
import { APRON, EAST_LAWN, GARDEN_WALK, GARDEN_WALK_HW, NORTH_LAWN, NORTH_WALK, NORTH_WALK_HW, TERRACE, TIP_LAWN, WEST_LAWN } from './lawn-plan';
import { layoutOf } from './layout';
import { hasBay } from './precincts';

export { EAST_LAWN, GARDEN_WALK, NORTH_LAWN, TERRACE, TIP_LAWN, WEST_LAWN };

/** True when this city holds the stretch. */
export const heroOn = (city: City) => hasBay(city) && rectsOverlap(city.data.coverage, STRETCH) && city.data.buildings.length > 0;

/** A floor zone. Earlier zones claim their ground first. */
export interface Zone { id: number; rings: Flat2[]; holes: Flat2[]; bb: Rect; ox: number; oz: number; dx: number; dz: number; soft: boolean }

// Surveyed outlines of The Fullerton and One Fullerton.
export const HOTEL = [-32, -369.4, -32, -355.8, -26, -348.8, -29.26, -347.28, -10.66, -307.34, -7.4, -308.85, -4.44, -302.51, -3.71, -296.55, -0.93, -296.9, -0.32, -291.93, 20.32, -294.47, 19.71, -299.43, 22.49, -299.77, 21.76, -305.73, 24.81, -305.69, 24.9, -312.19, 27.3, -312.15, 28.5, -399.85, 26.1, -399.88, 26.19, -406.88, 24.6, -406.9, 24.6, -412.7, 23.2, -414.1, 16.8, -414.1, 16.8, -419.3, 0.8, -419.3, 0.8, -414.1, -3.14, -416.31, -7.81, -411.64, -11.23, -405.08, -12.83, -405.91, -28.2, -376.43, -26.6, -375.6];
export const PODIUM = [-19.52, -417.56, -37.9, -382.31, -23.43, -374.76, -5.05, -410.01];
export const ONE_S = [100.08, -321.24, 122.7, -313.21, 94.66, -234.24, 92.57, -231.08, 89.08, -229.02, 84.72, -228.36, 80.14, -229.21, 76.06, -231.43, 73.09, -234.7, 71.68, -238.5, 72.05, -242.27];
export const ONE_N = [105.84, -337.45, 128.45, -329.42, 144.11, -373.52, 144.48, -377.29, 143.07, -381.1, 140.1, -384.36, 136.01, -386.59, 131.44, -387.43, 127.08, -386.77, 123.58, -384.71, 121.49, -381.55];
export const REPLACED = new Set(['w46595395', 'r4039936', 'w46595394']);

/** Directions of the paving grids. */
const ROAD = [0.3786, -0.9255], ONE = [0.3346, -0.9424], RIVER = [0.7071, -0.7071];

/** Centre of Fullerton Road, dividing the hotel side from the bay side. */
const AXIS = [0, -140, 8, -160, 30, -210, 52, -260, 72, -310, 84, -350, 92, -390, 104, -430, 115, -490];
const EAST = [...AXIS, 200, -490, 200, -140];

/** Planted strip in front of the Maybank Tower podium, filled by city planting. */
export const MAYBANK_BED = [-51.0, -345.2, -48.0, -346.7, -29.3, -308.0, -32.2, -306.6];
export const PARK = [-140, -490, -20, -490, -60, -440, -100, -405, -140, -390];

function zone(id: number, rings: Flat2[], dir: number[], o: number[] = [0, 0], holes: Flat2[] = []): Zone {
  return { id, rings, holes, bb: bbox(rings.flat()), ox: o[0], oz: o[1], dx: dir[0], dz: dir[1], soft: id >= H.lawn };
}

/** Walks crossing the lawns on the far bank. */
function parkWalks(city: City) {
  const out: { pts: Flat2; hw: number }[] = [];
  for (const w of city.walksIn({ minX: -130, maxX: -25, minZ: -480, maxZ: -390 })) {
    if (w.owner !== 'ground' || w.grade !== 'ground') continue;
    const pts: number[] = [];
    for (let i = 0; i < w.pts.length; i += 3) pts.push(w.pts[i], w.pts[i + 2]);
    out.push({ pts, hw: Math.max(1.1, Math.min(w.width || 2, 4) / 2) });
  }
  return out;
}

export function zonesOf(city: City): Zone[] {
  return city.memo('ground.heroZones', () => {
    const L = layoutOf(city);
    // promenade strip along the far bank
    const bank: Flat2[] = [];
    for (const { r, i } of L.segsIn({ minX: -140, maxX: -20, minZ: -490, maxZ: -385 })) {
      const a = r.st[i], b = r.st[i + 1];
      if (!inRing(PARK, a.x, a.z)) continue;
      bank.push([a.x - a.nx, a.z - a.nz, b.x - b.nx, b.z - b.nz, b.x + b.nx * 7, b.z + b.nz * 7, a.x + a.nx * 7, a.z + a.nz * 7]);
    }
    const zs: Zone[] = [
      zone(H.path, corridorRings(GARDEN_WALK, GARDEN_WALK_HW), [0.51, 0.86], [30.5, -432.4]),
      // paved apron around the hotel terrace
      zone(H.forecourt, [TERRACE, ...APRON], [0, -1], [28, -356]),
      zone(H.lawn, [EAST_LAWN], [1, 0]),
      zone(H.lawn, [WEST_LAWN], [1, 0]),
      zone(H.lawn, [TIP_LAWN], [1, 0]),
      zone(H.path, corridorRings(NORTH_WALK, NORTH_WALK_HW), [0.13, -0.99]),
      zone(H.lawn, [NORTH_LAWN], [1, 0]),
      zone(H.bed, [MAYBANK_BED], [0.435, 0.9]),
      zone(H.promenade, bank, RIVER),
      zone(H.path, parkWalks(city).flatMap((w) => corridorRings(w.pts, w.hw)), RIVER),
      zone(H.lawn, [PARK], [1, 0]),
      // Fullerton Square forecourt
      zone(H.forecourt, [[-12, -300, 60, -310, 60, -290, 22, -228, 0, -250, -14, -258]], ROAD, [0, -150]),
      zone(H.square, [[22, -228, 200, -228, 200, -140, 0, -140]], [0, 1], [56, -215]),
      zone(H.promenade, [EAST], ONE, [112.1, -326.1]),
      zone(H.promenade, [[-60, -490, 130, -490, 130, -400, -60, -360]], RIVER),
      zone(H.plaza, [STRETCH_RING], ROAD),
    ];
    return zs.filter((z) => z.rings.length);
  });
}

export function zoneAt(zs: Zone[], x: number, z: number): Zone {
  for (const q of zs) {
    if (x < q.bb.minX || x > q.bb.maxX || z < q.bb.minZ || z > q.bb.maxZ) continue;
    for (const r of q.rings) if (inRing(r, x, z)) return q;
  }
  return zs[zs.length - 1];
}
export const zoneEdges = (q: Zone, out: Edge[], g: number) => { for (const r of q.rings) addRing(out, r, 1, g); };

/** Back edge of the footway on one side of Fullerton Road, every metre of z. */
export interface Back { z: number; x: number; y: number }
export function backEdge(city: City, side: -1 | 1): Back[] {
  return city.memo('ground.heroBack' + side, () => {
    const out: Back[] = [];
    for (let z = -425; z <= -160; z++) {
      let i = 0; while (i < AXIS.length - 4 && AXIS[i + 3] > z) i++;
      const t = (z - AXIS[i + 1]) / (AXIS[i + 3] - AXIS[i + 1]);
      let x = AXIS[i] + (AXIS[i + 2] - AXIS[i]) * t;
      // north of the fork follow the slip road on the hotel side
      if (side < 0 && z < -388) x = 80 - (-388 - z) * 0.75 - 8;
      if (!footwayAt(city, x, z)) continue;
      const start = x;
      let f = footwayAt(city, x, z), y = f!.y, kind = f!.kind;
      while (f && Math.abs(x - start) < 45) { y = f.y; kind = f.kind; x += side * 0.25; f = footwayAt(city, x, z); }
      if (kind === 'road' || Math.abs(x - start) >= 45) continue;
      let lo = x - side * 0.25, hi = x;
      for (let k = 0; k < 4; k++) { const mid = (lo + hi) / 2; if (footwayAt(city, mid, z)) lo = mid; else hi = mid; }
      out.push({ z, x: hi, y });
    }
    return out;
  });
}
