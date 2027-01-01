// Where storefront triangles go: by quality tier and by distance from the race routes.
import type { BuildCtx } from '../../core/kit';

/** Ground-level runs of the five race routes, simplified to about 8 m, as x, z pairs. */
const ROUTES: number[][] = [
  // marina-night
  [700, -745, 430, -753, 301, -878, 274, -889, 249, -874, 222, -822, 161, -782, 104, -411, 30, -184, 56, -152, 281, -141, 305, -124, 310, -95],
  // marina-night
  [311, -5, 310, 55, 258, 106, 251, 134, 444, 298, 451, 326, 430, 365, 429, 395, 449, 416, 478, 418, 531, 348, 501, 280, 509, 252, 531, 233, 591, 236, 616, 222, 777, -49, 828, -77, 856, -208, 879, -447, 884, -897, 919, -920, 1024, -916, 1097, -902, 1110, -876, 1071, -747, 1052, -724, 933, -719, 710, -744],
  // supertree-loop
  [1281, -240, 1379, -203, 1483, -144, 1527, -104, 1534, -75, 1493, -36, 1388, -26, 1363, -11, 1334, 41, 1256, 87, 1239, 111, 1218, 167, 1239, 222, 1235, 251, 1212, 269, 1137, 266, 1111, 253, 1098, 227, 1107, 107, 1117, 79, 1168, 49, 1181, 23, 1174, -6, 1120, -56, 1137, -112, 1132, -170, 1187, -239, 1276, -240],
  // river-run
  [-478, -326, -558, -368, -587, -365, -682, -234, -855, -321, -874, -357, -798, -484, -812, -510, -890, -577, -878, -635, -841, -681, -713, -759, -624, -765, -498, -718, -419, -675, -376, -632, -365, -516, -238, -438, -222, -414, -235, -373, -370, -278, -465, -320],
  // chinatown-sprint
  [-378, 157, -754, -59, -781, -47, -880, 120, -908, 120, -1002, 72, -1026, 87, -1030, 175, -1049, 232, -1043, 260, -964, 298, -815, 486, -702, 605, -660, 598, -558, 432, -529, 429, -490, 451, -461, 447, -372, 309, -315, 301, -280, 274, -270, 217, -373, 159],
  // skyline-glide
  [-537, 775, -389, 532, -360, 531, -154, 653, -126, 644, -44, 518, -18, 506, 135, 599, 145, 626, 133, 714, 168, 741, 197, 742, 312, 587, 295, 515, 300, 486, 323, 468, 457, 453, 575, 280],
  // skyline-glide
  [467, -413, 347, -410, 311, -386, 222, -197, 240, -158, 310, -101, 322, -74, 317, -45, 26, 392, -14, 400, -212, 268, -237, 282, -329, 431],
];

/** 0 low, 1 medium, 2 high, 3 ultra. Direct builds without a tier count as medium. */
export function tierOf(ctx: BuildCtx) {
  const q = ctx.g.quality ?? 0.8;
  return q < 0.65 ? 0 : q < 0.9 ? 1 : q < 1.1 ? 2 : 3;
}

/** Metres from (x, z) to the nearest race route, capped at `cap`, and the driving direction there. */
export function nearestRoute(x: number, z: number, cap = 200): [number, number, number] {
  let best = cap, ux = 0, uz = 0;
  for (const R of ROUTES) for (let i = 0; i + 3 < R.length; i += 2) {
    const ax = R[i], az = R[i + 1], dx = R[i + 2] - ax, dz = R[i + 3] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) { best = d; const l = Math.hypot(dx, dz) || 1; ux = dx / l; uz = dz / l; }
  }
  return [best, ux, uz];
}

/** Frontages the chase camera passes close by. */
export const ROUTE_REACH = 55;
export const onRoute = (x: number, z: number) => nearestRoute(x, z, ROUTE_REACH)[0] < ROUTE_REACH;
