// Shared plan geometry in the landmark frame: origin at the North Tower centre, +x along its front (bearing 58°), -z out of its front (328°).
import { ringRect, toWorld2, type Vec2, type Vec3 } from '../_kit/meta';

export const FRAME = { origin: [-97.6, 4, 166] as Vec3, rotationY: 0.5576 };

export const FLOOR = 4.25;
export const NORTH = { hw: 28, front: -20, slot: -16, body: -13, back: 19.8, top: 245, crown: 233.75, roof: 241, roofBack: 241, lobby: 34 };

// South Tower sub-frame: -z faces out of the projecting north-west screen.
export const SOUTH = { cx: -76.8, cz: 29.6, rot: 0.45, hw: 25, hd: 24.5, screen: 4.2, slot: 1.6, top: 139.9, crown: 131.75, roof: 127.5, base: 8.5 };
const sf = { origin: [SOUTH.cx, 0, SOUTH.cz] as Vec3, rotationY: SOUTH.rot };
export const south = (x: number, z: number): [number, number] => toWorld2(sf, [x, z]);
export const southRect = (x0: number, z0: number, x1: number, z1: number) => ringRect(...south((x0 + x1) / 2, (z0 + z1) / 2), x1 - x0, z1 - z0, SOUTH.rot);

/** OSM outline w47345006. */
export const SITE: Vec2[] = [[-118.7, 14.9], [-107.4, 53.0], [-103.1, 70.8], [-101.6, 80.4], [-39.8, 52.9], [-24.3, 45.9], [12.4, 28.8], [45.4, 13.7], [22.5, -35.4], [-32.8, -25.7]];
/** Exclusion following the site, held just inside the shared edges with the Marina Bay Suites podium and the link bridge. */
export const EXCLUSION: Vec2[] = [[-120, 14], [-108.6, 53.4], [-102.8, 70.2], [-100.8, 79.4], [-39.8, 52.4], [-24, 46.8], [12.8, 29.7], [46.5, 14], [35.5, -14], [23.2, -36.4], [-33.4, -26.7]];
/** Paved plaza. */
export const PLAZA: Vec2[] = [[-116, 15], [-105, 53], [-100, 77], [-39.5, 51], [-24, 44.5], [12, 27.6], [43.5, 13.2], [22, -33.5], [-32, -24.4]];

export const CLEAR = 7;
/** Light-framed podium wrapping the Marina Boulevard corner of the North Tower. */
export const WING_E: Vec2[] = [[27.5, -13], [34, -13], [38, 15.5], [35, 17], [14, 25.5], [14, 19.3], [27.5, 19.3]];
export const WING_E_H = 23.4;
/** Covered link between the towers; the through-block route passes beneath it. */
export const LINK: Vec2[] = [south(24.5, -16), [-27.5, -4], [-27.5, 19.8], south(24.5, 21)];
/** Head of the glass ribbon, head of the louvre field, roof. */
export const LINK_RIBBON = 9.6, LINK_LOUVRE = 24, LINK_H = 28.25;
/** Stepped block tucked behind the South Tower screen: x0, z0, x1, z1, top. */
export const SOUTH_STEPS = [[-23, -18.7, 22.5, -4, 134], [-20, -18.4, 12, -11, 137], [-15, -4, 12, 6, 130.5]] as const;
export const SOUTH_LAUNCH_Z = 13;
/** Colonnade pier x positions in the South frame. */
export const PIERS = [-23.4, -14.4, -4.8, 4.8, 14.4, 23.4];
export const PIER_Z = -SOUTH.hd + 0.9;
/** Planting beds: [ax, az, bx, bz] centrelines in the North frame. */
export const BEDS: readonly (readonly [number, number, number, number])[] = [
  [-29, -22.6, -10, -25.6], [9, -29.6, 21, -31.5], [-60, -12.5, -74, -5.8], [-30, 42.5, -45, 49.5], [26, -27, 30, -18.5],
];
/** Podium annexe on the south-west and south sides of the South Tower (South frame: x0, z0, x1, z1). */
export const ANNEX_W = [-29.5, -9, -24.5, 32] as const;
export const ANNEX_S = [-29.5, 24, 14, 32] as const;
export const ANNEX_H = 21.25;

/** Through-block route: Raffles Quay forecourt → under the link → drop-off → Marina View Link. */
export const ROUTE: Vec2[] = [[-50, -17], [-39, 2], [-33.5, 27], [-26, 29], [-12, 27.5], [6, 31]];

/** Stone piers at the ends of the link canopies, kept clear of the route: [x, z, rotation]. */
const linkPier = (a: Vec2, b: Vec2, u: number): [number, number, number] => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
  return [a[0] + dx * u, a[1] + dz * u, Math.atan2(-dz, dx)];
};
export const LINK_PIERS = [linkPier(LINK[0], LINK[1], 4), linkPier(LINK[1], LINK[0], 3.2), linkPier(LINK[3], LINK[2], 3)];
export const LINK_PIER = 1.5;
