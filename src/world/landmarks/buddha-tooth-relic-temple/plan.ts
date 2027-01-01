// Shared plan and levels. Local frame: +Z toward the main gate on South Bridge Road, +X toward Sago Street,
// -X toward Sago Lane, -Z toward the rear courtyard. Pure data.
import { toWorld, type Vec2, type Vec3 } from '../_kit/meta';

export const ORIGIN: Vec3 = [-975.6, 4, 167.56];
export const ROT = 1.0737;
export const W3 = (x: number, y: number, z: number): Vec3 => {
  const w = toWorld({ origin: ORIGIN, rotationY: ROT }, [x, y, z]);
  return [+w[0].toFixed(2), +w[1].toFixed(2), +w[2].toFixed(2)];
};

export const rect = (x0: number, x1: number, z0: number, z1: number): Vec2[] => [[x0, z1], [x1, z1], [x1, z0], [x0, z0]];
export const sq = (cx: number, cz: number, hx: number, hz = hx): Vec2[] => rect(cx - hx, cx + hx, cz - hz, cz + hz);

/** Levels in metres above the street. */
export const Y = {
  floor: 0.3,
  canopy: 3.55, skirt: 4.6, skirtTop: 5.6,
  s0: 6.6, e0: 9.6, e0rise: 0.7,
  s1: 11.1, s2: 19.3, eave: 5.3,
  roof: 26.3, cler: 27.05,
  pav: 29.05, pavTop: 31.4, finial: 33.0,
  cen: 31.2, cenTop: 34.2, spire: 37.7,
};

/** Corner towers: centres at (±TX, CZ ± TZ), half width TH. */
export const TX = 7.6, TZ = 17.0, CZ = 0.4, TH = 4.15;
export const OX = TX + TH; // outer wall line
export const GX = TX - TH; // half gap between towers on the short sides
export const GZ = TZ - TH; // half gap on the long sides
export const ZR = CZ - TZ - TH, ZF = CZ + TZ + TH;
export const MX = OX - 1.9; // recessed long wall
export const RF = ZF - 3.6, RR = ZR + 4.2; // recessed short walls
export const OVER = 2.5; // main eave overhang

/** Outline of the two tall storeys. */
export const MAIN: Vec2[] = [
  [-OX, ZF], [-GX, ZF], [-GX, RF], [GX, RF], [GX, ZF], [OX, ZF], [OX, CZ + GZ], [MX, CZ + GZ], [MX, CZ - GZ],
  [OX, CZ - GZ], [OX, ZR], [GX, ZR], [GX, RR], [-GX, RR], [-GX, ZR], [-OX, ZR], [-OX, CZ - GZ], [-MX, CZ - GZ], [-MX, CZ + GZ], [-OX, CZ + GZ],
];

/** Rear annex. */
export const AZ = -33.6, ABAY = 5.6, APROJ = 1.0;
export const ANNEX: Vec2[] = [
  [-OX, ZR + TH], [OX, ZR + TH], [OX, AZ], [ABAY, AZ], [ABAY, AZ - APROJ], [-ABAY, AZ - APROJ], [-ABAY, AZ], [-OX, AZ],
];

/** Ground storey walls. */
export const GRX = 12.0, GRZ = AZ - 0.6, GFZ = ZF + 0.4;
/** Reach of the glass canopy beyond the ground walls. */
export const CANOPY = 3.3;
/** Front court: bell and drum towers, gate. */
export const BELL = { x: 8.9, z: 32.9, h: 2.4 };
export const GATE = { z: 36.2, back: 31.6, a: 2.25, b: 5.3, eave: 6.3 };
export const COURT_X = 11.6;

/** Usable hall volume inside the shell, and its two doorways. */
export const HALL = { x: 9.4, z0: -19.5, z1: 17.5, top: Y.floor + 8.2, link: 2.4 };
/** Second hall behind the main one (Universal Wisdom Hall), under the skirt deck. Keep it more than 0.5 m
 * narrower than the main hall on each side: the interior venue centres itself on the widest part of the ring. */
export const REAR_HALL = { x: 8.4, z0: -33.2, top: Y.floor + 5.0 };
export const DOOR_F = { z: RF, w: 3.4, h: 3.5 };
export const DOOR_R = { z: GRZ, w: 3.4, h: 2.9 };
/** Main hall, rear hall and the two short passages that reach the doorways. */
export const HALL_RING: Vec2[] = [
  [-HALL.x, HALL.z1], [-HALL.link, HALL.z1], [-HALL.link, DOOR_F.z], [HALL.link, DOOR_F.z], [HALL.link, HALL.z1], [HALL.x, HALL.z1],
  [HALL.x, HALL.z0], [REAR_HALL.x, HALL.z0], [REAR_HALL.x, REAR_HALL.z0], [HALL.link, REAR_HALL.z0], [HALL.link, DOOR_R.z],
  [-HALL.link, DOOR_R.z], [-HALL.link, REAR_HALL.z0], [-REAR_HALL.x, REAR_HALL.z0], [-REAR_HALL.x, HALL.z0], [-HALL.x, HALL.z0],
];

export const SITE: Vec2[] = [
  [-15.6, 27.2], [-14.2, 27.2], [-14.2, 39.2], [14.2, 39.2], [14.2, 27.2], [15.6, 27.2], [15.6, -38.8], [-15.6, -38.8],
];

/** Roof garden floor and the beds either side of the central pavilion. */
export const GARDEN_Y = Y.s2 + Y.eave + 1.9 - 1.3;
export const CEN_Z = CZ - 0.6;
export const BEDS: [number, number, number, number][] = [[-5.6, 5.6, CEN_Z + 5.6, CEN_Z + 12.4], [-5.6, 5.6, CEN_Z - 11.6, CEN_Z - 5.6]];
/** Planters along the rear and Sago Lane frontages: [x, z]. */
export const POTS: Vec2[] = [[-10.6, GRZ - 1.0], [-7.4, GRZ - 1.0], [-3.3, GRZ - 1.0], [3.3, GRZ - 1.0], [7.4, GRZ - 1.0], [10.6, GRZ - 1.0],
  [-GRX - 1.0, -30], [-GRX - 1.0, -20], [-GRX - 1.0, -10], [-GRX - 1.0, 0], [-GRX - 1.0, 10], [-GRX - 1.0, 19],
  [-4.6, 21], [4.6, 21], [-4.6, 27.5], [4.6, 27.5]];
