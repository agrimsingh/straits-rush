// Ground-floor frontages of one half, shared by the geometry and the bake.
import type { Vec2, Vec3 } from '../_kit/meta';
import { LINK, MID, O, OF, R } from './layout';

/** A straight frontage in half-plan coordinates with its outward direction. */
export interface Front {
  id: string; a: Vec2; c: Vec2; out: Vec2;
  /** Depth of the glass behind the building line, room depth, and height of the real room. */
  inset: number; depth: number; top: number;
  /** Underside of the overhang. */
  ceil: number;
  /** Trim at each end. */
  t0: number; t1: number;
  doors: number[];
  kind: 'office' | 'shop' | 'home';
  mezz: number;
}

export const OFFICE_FRONTS: Front[] = [
  { id: 'straits', a: [O.x0, O.nz], c: [O.x0, O.z0], out: [-1, 0], inset: 6, depth: 11, top: 3 * OF, ceil: O.lobby, t0: 0.6, t1: 0.6, doors: [23], kind: 'office', mezz: 6.4 },
  { id: 'street', a: [O.x1, O.z1], c: [O.nx, O.z1], out: [0, 1], inset: 6, depth: 10, top: 3 * OF, ceil: O.lobby, t0: 5, t1: 0.6, doors: [30], kind: 'office', mezz: 6.4 },
  { id: 'court', a: [O.x1, 54], c: [O.x1, O.z1], out: [1, 0], inset: 5, depth: 8, top: 2 * OF, ceil: O.lobby, t0: 2, t1: 6.5, doors: [12], kind: 'shop', mezz: 5 },
];
export const HOME_FRONTS: Front[] = [
  { id: 'h-court', a: [R.x0, R.zm + 1], c: [R.x0, R.z1], out: [-1, 0], inset: 5, depth: 8, top: 7.2, ceil: R.base, t0: 1, t1: 5, doors: [11], kind: 'home', mezz: 0 },
  { id: 'h-street', a: [R.x0, R.z1], c: [R.x1, R.z1], out: [0, 1], inset: 5, depth: 8, top: 7.2, ceil: R.base, t0: 5, t1: 5, doors: [26], kind: 'home', mezz: 0 },
  { id: 'h-way', a: [R.x1, R.z1], c: [R.x1, R.z0], out: [1, 0], inset: 5, depth: 8, top: 7.2, ceil: R.base, t0: 5, t1: 5, doors: [20, 55], kind: 'home', mezz: 0 },
  { id: 'h-gap', a: [R.x1, R.z0], c: [R.xm + 3, R.z0], out: [0, -1], inset: 5, depth: 8, top: 7.2, ceil: R.base, t0: 5, t1: 0.5, doors: [12], kind: 'home', mezz: 0 },
];
export const frontLen = (f: Front) => Math.hypot(f.c[0] - f.a[0], f.c[1] - f.a[1]);
/** Point on a frontage in the landmark frame. */
export function frontAt(f: Front, s: number, u: number, y: number, o: number): Vec3 {
  const l = frontLen(f), dx = (f.c[0] - f.a[0]) / l, dz = (f.c[1] - f.a[1]) / l;
  return [f.a[0] + dx * u + f.out[0] * o, y, MID + s * (f.a[1] + dz * u + f.out[1] * o)];
}
export const CANOPY = { x0: LINK.x0 - 7, x1: LINK.x0, z: O.z0 - 2, y: 6.4 };
export const LINK_INSET = 1.2;
/** Low canopy running through each office colonnade. */
export const WALKWAY = { y: 6.6, out: 1.4, half: 14 };
