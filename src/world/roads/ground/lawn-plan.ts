// Outlines of the lawns around The Fullerton. Pure, so surface queries can share them.
import type { City } from '../kit/city';
import { FULLERTON_RECT } from '../kit/fullerton';
import { bbox, inRect, inRing, rectsOverlap } from '../kit/geom';
import type { Flat2 } from '../kit/types';
import { corridorRings } from './clip';
import { hasBay } from './precincts';

export const TERRACE = [27.61, -334.6, 33.61, -334.52, 33.68, -339.92, 42.18, -339.8, 46.33, -350.75, 46.98, -361.74, 46.1, -370.75, 42.81, -378.8, 34.61, -378.91, 34.69, -384.41, 28.29, -384.5];
/** Diagonal garden walk from the north forecourt to the road. */
export const GARDEN_WALK = [30.5, -432.4, 38.4, -419.1, 46.3, -405.8, 54.5, -392.4, 62.7, -379, 68, -370.5];
export const EAST_LAWN = [31.5, -424, 80, -424, 80, -300, 48, -297, 33, -301, 31.5, -306];
export const WEST_LAWN = [-47, -272, -40, -281, -27, -297, -17, -280, -17.5, -266];
export const NORTH_LAWN = [64, -428, 72, -432, 80, -440, 84, -450, 99, -440, 92, -410, 78, -410];
export const TIP_LAWN = [-8, -436, 6, -430, 22, -431, 28, -434, 22, -452];
export const GARDEN_WALK_HW = 1.3;
export const NORTH_WALK = [76.9, -410.9, 82.8, -455.2], NORTH_WALK_HW = 1.2;
/** Paving around the hotel terrace. */
export const APRON: Flat2[] = [...corridorRings([...TERRACE, TERRACE[0], TERRACE[1]], 3.2), [46, -362.5, 64, -362.5, 64, -353.5, 46, -353.5]];

const boxed = (rings: Flat2[]) => rings.map((r) => ({ r, b: bbox(r) }));
const hit = (list: ReturnType<typeof boxed>, x: number, z: number) => list.some((q) => inRect(q.b, x, z) && inRing(q.r, x, z));
const LAWNS = boxed([EAST_LAWN, WEST_LAWN, TIP_LAWN]), NORTH = boxed([NORTH_LAWN]);
const PAVED = boxed([...corridorRings(GARDEN_WALK, GARDEN_WALK_HW), TERRACE, ...APRON]), CROSSING = boxed(corridorRings(NORTH_WALK, NORTH_WALK_HW));
const AREA = bbox([...EAST_LAWN, ...WEST_LAWN, ...TIP_LAWN, ...NORTH_LAWN]);

/** True inside a lawn the ground layer draws beside Fullerton Road, ignoring roads laid over it. */
export function inDrawnLawn(city: City, x: number, z: number) {
  if (!inRect(AREA, x, z)) return false;
  if (!(hit(LAWNS, x, z) || (hit(NORTH, x, z) && !hit(CROSSING, x, z))) || hit(PAVED, x, z)) return false;
  return hasBay(city) && rectsOverlap(city.data.coverage, FULLERTON_RECT) && city.data.buildings.length > 0;
}
