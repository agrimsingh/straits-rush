import type { City } from '../kit/city';
import { Grid, segDist } from '../kit/geom';
import type { Rect } from '../kit/types';
import { hasBay, pavingId, type PavingName } from './precincts';
import type { Zone } from './zones';

// Approximate centrelines of the race routes, used only to prioritise ground detail.
// [x, z, ...] about every 45 m.
export const ROUTES: number[][] = [
  // marina-night
  [700, -745, 655, -746, 610, -747, 565, -748, 520, -748, 475, -749, 430, -753, 396, -782, 365, -814, 333, -846, 301, -878, 260, -886, 237, -849, 208, -816, 169, -795, 156, -753, 152, -708, 145, -663, 138, -619, 131, -575, 124, -530, 116, -486, 109, -441, 101, -397, 91, -353, 79, -310, 62, -268, 45, -227, 30, -184, 56, -152, 101, -149, 146, -147, 190, -145, 236, -143, 280, -140, 308, -109, 306, -64, 304, -19, 302, 26, 291, 69, 257, 98, 250, 140, 282, 171, 316, 199, 351, 228, 386, 256, 421, 285, 453, 316, 446, 358, 435, 399, 472, 418, 503, 387, 525, 348, 511, 307, 496, 265, 523, 230, 567, 231, 609, 222, 634, 184, 658, 146, 683, 109, 707, 71, 730, 32, 750, -8, 774, -46, 813, -67, 818, -111, 840, -150, 854, -192, 861, -236, 866, -281, 870, -326, 872, -371, 893, -410, 912, -450, 913, -494, 890, -533, 881, -576, 883, -621, 883, -666, 882, -711, 882, -756, 882, -801, 881, -846, 881, -891, 911, -920, 956, -919, 1001, -917, 1046, -914, 1090, -905, 1107, -868, 1094, -825, 1081, -782, 1068, -739, 1031, -718, 986, -718, 941, -718, 896, -724, 852, -731, 807, -738, 762, -742, 718, -744, 702, -745],
  // supertree-loop
  [1281, -240, 1324, -227, 1365, -209, 1405, -189, 1444, -167, 1483, -144, 1517, -115, 1534, -76, 1507, -41, 1463, -33, 1418, -30, 1374, -21, 1349, 15, 1321, 49, 1283, 72, 1246, 97, 1227, 138, 1220, 181, 1239, 222, 1226, 262, 1183, 270, 1138, 266, 1102, 242, 1099, 197, 1101, 152, 1107, 108, 1125, 68, 1164, 46, 1178, 6, 1146, -23, 1134, -63, 1149, -104, 1135, -146, 1144, -189, 1170, -225, 1209, -246, 1254, -244, 1268, -242],
  // river-run
  [-478, -326, -518, -347, -558, -368, -598, -355, -621, -317, -645, -278, -669, -240, -710, -241, -750, -263, -789, -284, -828, -306, -867, -329, -867, -370, -841, -407, -815, -444, -798, -484, -824, -519, -861, -544, -890, -577, -883, -620, -860, -658, -830, -691, -791, -715, -752, -738, -713, -759, -668, -766, -624, -765, -580, -754, -538, -739, -498, -718, -458, -696, -419, -675, -386, -644, -368, -604, -372, -560, -365, -516, -328, -492, -289, -469, -250, -446, -222, -414, -235, -373, -271, -346, -308, -320, -344, -293, -385, -278, -425, -299, -465, -320, -465, -320],
  // chinatown-sprint
  [-378, 157, -417, 135, -457, 113, -496, 91, -535, 70, -574, 48, -614, 26, -653, 3, -690, -22, -727, -47, -769, -56, -796, -22, -818, 17, -841, 56, -863, 95, -894, 124, -934, 104, -974, 83, -1016, 76, -1036, 114, -1032, 159, -1038, 202, -1049, 245, -1019, 275, -977, 287, -947, 321, -920, 357, -893, 393, -864, 427, -835, 462, -806, 496, -776, 529, -746, 563, -716, 596, -674, 606, -644, 575, -620, 537, -596, 498, -575, 458, -546, 427, -505, 443, -463, 446, -437, 410, -412, 372, -389, 334, -359, 301, -315, 301, -280, 274, -267, 231, -292, 198, -332, 178, -373, 159, -373, 159],
  // skyline-glide
  [-537, 775, -514, 736, -490, 698, -467, 659, -444, 621, -422, 581, -400, 542, -360, 531, -321, 554, -282, 577, -244, 600, -206, 624, -168, 648, -126, 644, -101, 607, -77, 568, -53, 530, -18, 506, 23, 524, 60, 548, 98, 573, 135, 599, 142, 641, 131, 685, 142, 726, 182, 744, 220, 723, 246, 686, 272, 650, 298, 613, 312, 572, 299, 529, 300, 486, 339, 466, 384, 463, 428, 460, 469, 444, 494, 406, 518, 368, 543, 330, 567, 293, 595, 258, 626, 225, 658, 193, 689, 160, 720, 128, 751, 95, 782, 63, 808, 26, 832, -12, 854, -51, 872, -92, 887, -135, 898, -179, 904, -223, 907, -268, 899, -312, 879, -352, 848, -385, 810, -408, 766, -420, 721, -420, 676, -419, 631, -418, 586, -416, 541, -415, 496, -414, 451, -413, 406, -412, 361, -411, 320, -397, 296, -358, 275, -319, 254, -279, 233, -239, 222, -196, 241, -157, 277, -129, 311, -100, 321, -58, 300, -19, 276, 19, 251, 57, 227, 95, 202, 133, 178, 170, 153, 208, 129, 246, 105, 284, 80, 322, 56, 360, 31, 397, -10, 403, -48, 379, -85, 354, -122, 329, -158, 301, -192, 272, -234, 278, -258, 316, -281, 355, -305, 393, -329, 431, -329, 431],
];

/** How far from a route its extra dressing reaches. */
export const ROUTE_REACH = 90;
const grid = (() => {
  const g = new Grid<number[]>(64), R = ROUTE_REACH;
  for (const p of ROUTES) for (let i = 0; i + 3 < p.length; i += 2) {
    const s = [p[i], p[i + 1], p[i + 2], p[i + 3]];
    g.insert({ minX: Math.min(s[0], s[2]) - R, maxX: Math.max(s[0], s[2]) + R, minZ: Math.min(s[1], s[3]) - R, maxZ: Math.max(s[1], s[3]) + R }, s);
  }
  return g;
})();
/** Distance to the nearest race route, capped at ROUTE_REACH. */
export function routeDist(x: number, z: number) {
  let d = ROUTE_REACH;
  for (const s of grid.cell(x, z)) { const q = segDist(x, z, s[0], s[1], s[2], s[3]); if (q < d) d = q; }
  return d;
}
export const nearRoute = (x: number, z: number, r = ROUTE_REACH) => routeDist(x, z) < r;
export const touchesRoute = (r: Rect) => grid.query(r).length > 0;

/** Citywide detail applies to the real city only. */
export const cityOn = (city: City) => hasBay(city);

/** Paving districts outside the bayside precincts. The shader tests the same boxes in order. */
export interface District { name: string; box: [number, number, number, number]; dir: [number, number]; style: PavingName }
const GRID: [number, number] = [0.848, 0.53];
export const DISTRICTS: District[] = [
  { name: 'cbd', box: [-640, -330, -100, 1000], dir: GRID, style: 'cbd' },
  { name: 'chinatown', box: [-1350, -420, -640, 900], dir: GRID, style: 'chinatown' },
  { name: 'river', box: [-2400, -1150, -100, -330], dir: GRID, style: 'riverside' },
  { name: 'civic', box: [-900, -2100, 0, -1150], dir: [0.812, 0.583], style: 'civic' },
  { name: 'bugis', box: [0, -2100, 2100, -1150], dir: [0.737, 0.676], style: 'city' },
  { name: 'gardens', box: [900, -500, 2400, 900], dir: [0.866, -0.5], style: 'gardens' },
  { name: 'west', box: [-4000, -4000, -1350, 4000], dir: [0.893, -0.45], style: 'concreteWalk' },
];
export const DEFAULT_DISTRICT: District = { name: 'rest', box: [0, 0, 0, 0], dir: GRID, style: 'concreteWalk' };
export const districtAt = (x: number, z: number) => DISTRICTS.find(({ box: b }) => x > b[0] && z > b[1] && x < b[2] && z < b[3]) ?? DEFAULT_DISTRICT;

/** Recipe for a plaza in the given zone. */
export function plazaPaving(zone: Zone, x: number, z: number): number {
  const d = districtAt(x, z).name;
  if (d === 'cbd' || d === 'chinatown' || d === 'river' || d === 'gardens') return pavingId(districtAt(x, z).style);
  return pavingId(zone === 'core' || zone === 'bay' ? 'city' : zone === 'civic' ? 'civic' : zone === 'old' ? 'chinatown' : zone === 'river' ? 'riverside' : 'plain');
}
/** Recipe for a paved footpath. */
export function walkPaving(zone: Zone, wide: boolean): number {
  return pavingId(zone === 'core' || zone === 'bay' ? (wide ? 'city' : 'plain') : zone === 'civic' ? 'civic' : zone === 'old' ? 'chinatown' : zone === 'river' ? (wide ? 'riverside' : 'setts') : 'setts');
}
