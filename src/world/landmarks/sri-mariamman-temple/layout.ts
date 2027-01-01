// Site plan. Local +X runs north along South Bridge Road (right when facing the gate), +Z faces out of the gate.
import type { Vec2, Vec3 } from '../_kit/pure';

export const ORIGIN: Vec3 = [-846.37, 4, 41.91];
export const ROT = 1.447545;
export const TOP = 16.0;

/** Stone gateway: centre z, half width, half depth, height. */
export const GZ = -1.2, GW = 2.7, GD = 1.8, GH = 5.0, GF = GZ + GD;
export const DOOR_W = 1.45, DOOR_H = 4.3;

export const WALL_H = 2.3, FLANK_H = 4.5, FLANK_X = 6.2;
/** Boundary wall along Pagoda Street, from the multi-purpose centre to the corner. */
export const NORTH: Vec2[] = [[33.52, -49.29], [10.9, 7.3], [6.2, 5.33]];
export const RETURN: Vec2[] = [[6.2, 5.33], [6.2, 0]];
export const SOUTH: Vec2[] = [[-6.2, -1.2], [-10.4, -1.9]];
/** Distance along the Pagoda Street wall, measured from the corner. */
export const GATE_AT = 48;
export const COWS_AT = [9, 19, 29, 39, 55];

// South wing frame: u runs south along the road front, v runs into the compound.
export const WA: Vec2 = [-10.25, -1.78];
export const WR = 2.744428;
export const wing = (u: number, v: number): Vec2 => {
  const c = Math.cos(WR), s = Math.sin(WR);
  return [WA[0] + u * c + v * s, WA[1] - u * s + v * c];
};
export const WING_UV: Vec2[] = [[0, 0.3], [27.9, 0.3], [28.3, 65.6], [23.5, 65.8], [23.2, 6.6], [0, 6.6]];
export const WING: Vec2[] = WING_UV.map(([u, v]) => wing(u, v));
export const GALLERY = 3.9, GALLERY_TOP = 7.7, PARAPET = 5.2;

export const HALL: Vec2[] = [[-4.6, -2.6], [6.0, -2.6], [6.0, -4], [11.4, -2.6], [15.2, -17], [8, -19], [8, -22.2], [16, -22.8], [15.8, -37], [-5.6, -37]];
export const DOMES: [number, number, number][] = [[0.85, -43.0, 2.6], [-4.4, -39.2, 2.2], [6.0, -39.4, 2.2], [11.8, -39.0, 2.2]];
/** Raised clerestory behind the gate. */
export const CLERESTORY = { x0: -2.8, x1: 3.8, z0: -4.2, z1: -18.5, h: 2.5 };
/** Green barrel vaults: x0, x1, front z, back z, rise. */
export const VAULTS: [number, number, number, number, number][] = [[-4.6, 3.6, -19, -36.6, 3.0], [3.6, 7.6, -19.5, -36.6, 1.8], [8.2, 15.3, -23.3, -36.6, 2.2]];
/** Tensile canopies over the south court: four corners and height. */
export const CANOPIES: [Vec2[], number][] = [
  [[[-5.8, -8], wing(22.4, 7.6), wing(22.4, 19), [-6.1, -19]], 6.6],
  [[[-6.2, -19.2], wing(22.4, 19.2), wing(22.5, 29), [-6.5, -29]], 6.2],
  [[[-6.6, -29.2], wing(22.5, 29.2), wing(22.6, 37), [-8.4, -36.5]], 5.8],
];
export const SHRINE = { x: -4.35, z: -53.35, rot: -0.285 };
export const ANNEX: Vec2[] = [[10.53, -57.98], [7.52, -49.31], [19.26, -45.18], [22.26, -53.85]];
export const KIOSK: Vec2[] = [[28.35, -48.4], [22.96, -49.45], [21.86, -43.66], [27.26, -42.62]];

export const SITE: Vec2[] = [[33.52, -49.29], [10.9, 7.3], [6.2, 5.33], [6.2, 0.8], [-3, 0.8], [-6.2, -1.2], wing(0, 0), wing(28.2, 0), wing(28.6, 65.6), wing(23.5, 65.8), [5.42, -66.69], [3.25, -61.25], [10.53, -57.98], [22.26, -53.85]];

export const lerp2 = (a: Vec2, b: Vec2, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const dist = (a: Vec2, b: Vec2) => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** rotationY that turns local +Z toward (nx, nz). */
export const facing = (nx: number, nz: number) => Math.atan2(nx, nz);

/** Point `d` metres from the corner along the Pagoda Street wall, `off` metres outside it. */
export function onNorth(d: number, off = 0): Vec2 {
  const [a, b] = NORTH, l = dist(a, b), p = lerp2(b, a, d / l);
  return [p[0] + ((b[1] - a[1]) / l) * off, p[1] - ((b[0] - a[0]) / l) * off];
}
export const NORTH_YAW = facing(NORTH[1][1] - NORTH[0][1], NORTH[0][0] - NORTH[1][0]);
export const BEDS: Vec2[] = [[18, -21], [22, -33], [24, -39], [19, -42]];
