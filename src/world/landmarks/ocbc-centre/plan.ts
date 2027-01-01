// OCBC Centre layout in metres. Origin at the centre of the tower; +X runs east along Chulia Street, -Z faces the river.
import type { Ring, Vec2, Vec3 } from '../_kit/pure';

export type P2 = [number, number];
export const FRAME = { origin: [-409.24, 4, -250.61] as Vec3, rotationY: (-27 * Math.PI) / 180 };

export const rect = (x0: number, z0: number, x1: number, z1: number): P2[] => [[x0, z0], [x0, z1], [x1, z1], [x1, z0]];
/** Rotate points CCW seen from above and move them. */
export function turn(r: Ring, rot: number, x = 0, z = 0): P2[] {
  const c = Math.cos(rot), s = Math.sin(rot);
  return r.map(([px, pz]) => [x + px * c + pz * s, z - px * s + pz * c]);
}

// ---- Tower ----
export const H = 197.7;
/** Half length of the straight wall between the cores, and the radius of each core. */
export const HALF = 19.5, R = 10.5;
/** Storey height and floors per tier. */
export const F = 3.6, FLOORS = 14;
/** Half width of each cantilevered tier and the depth of its outer face. */
export const TW = 19, TD = 16;
/** Underside of the first floor of each tier, measured from commons-137279433. */
export const TIERS = [20.4, 78.0, 135.6];
export const tierTop = (i: number) => TIERS[i] + FLOORS * F;
/** Heights above each tier used to place the floodlight on the cores. */
export const CAPS = [2.6, 2.6, 4.6];

/** Stadium outline of the two cores and the wall between them. */
export function stadium(n = 16, r = R, half = HALF, cx = 0, cz = 0): P2[] {
  const out: P2[] = [];
  for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * Math.PI; out.push([cx + half + r * Math.cos(a), cz - r * Math.sin(a)]); }
  for (let i = 0; i <= n; i++) { const a = Math.PI / 2 + (i / n) * Math.PI; out.push([cx - half + r * Math.cos(a), cz - r * Math.sin(a)]); }
  return out;
}

/** Banking hall portal on the river side. */
export const HALL = { hw: 14.5, top: 12.4, glass: 5.2, back: 9.5, floor: 0.9 };
/** Stepped reveal and red frame of the portal, measured on kartaview-1877562937-f260 and kartaview-1877589929-f204.
 * Depths run outward from the tower's axis. */
export const PORTAL = { frame: 5.9, stepAt: 8.4, step: 0.5, side: 1.15, head: 1.5 };
/** Half width and head of the glazing inside the red frame. */
export const GLAZE = { hw: HALL.hw - PORTAL.step - PORTAL.side, top: HALL.top - PORTAL.step - PORTAL.head };
/** Raised granite terrace in front of the tower. */
export const TERRACE = { x0: -31, x1: 55.5, z: -19.6 };
export const APRON = -23.5;
/** Glazed link between the east core and Centre East (kartaview-1877562937-f165). */
export const LINK = { x0: 27, x1: 42, z: -6, h: 10.8, door: 32.6 };
/** Dark raised plinth of the sculpture west of the steps (kartaview-1880690905-f216). */
export const PLINTH = { x0: -45.5, x1: -31, z0: -20.4, z1: -11.5, h: 1.5 };
/** Small planted islands in front of the link: [x, z, radius]. */
export const ISLANDS: [number, number, number][] = [[29.6, -11.5, 2.0], [37.2, -13.2, 2.2]];

// ---- Annexes ----
/** Six-storey car park behind the tower. */
export const PARK: P2[] = [[-62.6, 17], [-62.6, 51], [-49, 51], [-49, 58.4], [-23.4, 58.4], [-23.4, 52.7], [32.6, 52.7], [32.6, 17]];
export const PARK_H = 21.6, PARK_F = 3.6;

/** OCBC Centre South: a slab with rounded ends on Church Street. */
export const SOUTH = { cx: -24.2, cz: 70.8, half: 22.3, r: 12.2, h: 28.8 };

/** OCBC Centre East, turned 10.3 degrees to follow Phillip Street and moved 2.5 m toward the tower to match the gap in photos. Local +x faces the street. */
export const EAST = { x: 53.6, z: 19.2, rot: 0.18, hw: 11, hd: 34, h: 61.2, base: 10.8, f: 3.6, crown: 4.2 };
export const east = (r: Ring) => turn(r, EAST.rot, EAST.x, EAST.z);
/** Bowed north-west front of OCBC Centre East, traced from OSM part w407705487. */
export const BOW = { cx: 7, cz: -10, rx: 25.4, rz: 26.6 };
export function eastRing(n = 10, inset = 0): P2[] {
  const { cx, cz } = BOW, rx = BOW.rx - inset, rz = BOW.rz - inset, w = 11 - inset, d = EAST.hd - inset;
  const out: P2[] = [[w, -31 + inset], [cx + inset, -31 + inset]];
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; out.push([cx - rx * Math.sin(a), cz - rz * Math.cos(a)]); }
  out.push([-13.7 + inset, cz + inset], [-13.7 + inset, d], [w, d]);
  return out;
}

/** Low pavilion beside the sculpture terrace (67 Chulia Street). */
export const BAR_H = 8;
export const BAR: P2[] = [[-57.4, -10], [-57.4, 6], [-46.5, 6], [-46.5, -1.6], [-48.4, -1.6], [-48.4, -10]];

/** Planted beds: [x, z, w, d]. */
export const BEDS: [number, number, number, number][] = [[-55, -19.5, 16, 6.5], [-58, 11.5, 9, 6], [-65, 34, 1.6, 30], [-24, 85.6, 40, 1.6], [-38, -8.5, 13, 5], [-35, 3, 3, 10], [57.8, -21, 4, 4]];
export const TREES: Vec2[] = [[-59, -19], [-50, -20.5], [-42, -8.5], [-35, -8.5], [-58, 11.5], [-35, 3], [57.8, -21]];
export const BED_TOP = 0.5;
