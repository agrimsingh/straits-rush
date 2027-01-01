// Victoria Theatre and Concert Hall in the local frame. -Z faces Empress Place (south-east).
// +X is the theatre wing (south-west, toward the Asian Civilisations Museum); -X is the concert hall.
import type { Vec2, Vec3 } from '../_kit/meta';

export const FRAME = { origin: [-156.98, 4, -591.29] as Vec3, rotationY: -2.1832 };

/** Heights above ground. */
export const FLOOR = 7.9, ORDER = 17.8, CORNICE = 20.3, RAIL = 1.1, RIDGE = 26.2, TOP = 54;
/** Plan lines. */
export const FRONT = -23.7, PORTICO_X = 21.3, PORTICO_W = 7.75, PORTICO_Z = -30.9;
export const OUTER = 37.3, PAV_Z = -15.1, HALL_X = -30.8, HALL_Z = 13.6, HALL_BACK = 25.6, THEATRE_X = 34.6, BACK = 24.4, REAR = 29.4;
/** Rear projections [x0, x1]. */
export const REAR_HALL: Vec2 = [-31, -11.2], REAR_THEATRE: Vec2 = [10.1, 28.7];
/** Centre bay under the tower. */
export const CENTRE = 5.0, CENTRE_Z = -24.5;
/** Clock tower. */
export const TZ = -19.7, TH = 4.0, CLOCK_Y = 40.2, CLOCK_R = 1.75, SHAFT = 42.5, BELFRY = 48.0, DOME = 49.8, BUTTRESS = 27.6;
/** Central passageway. */
export const PASS_W = 2.3, PASS_SPRING = 3.3;

export const OUTLINE: Vec2[] = [
  [-OUTER, FRONT], [-PORTICO_X - PORTICO_W, FRONT], [-PORTICO_X - PORTICO_W, PORTICO_Z], [-PORTICO_X + PORTICO_W, PORTICO_Z], [-PORTICO_X + PORTICO_W, FRONT],
  [PORTICO_X - PORTICO_W, FRONT], [PORTICO_X - PORTICO_W, PORTICO_Z], [PORTICO_X + PORTICO_W, PORTICO_Z], [PORTICO_X + PORTICO_W, FRONT],
  [OUTER, FRONT], [OUTER, PAV_Z], [THEATRE_X, PAV_Z], [THEATRE_X, BACK], [REAR_THEATRE[1], BACK], [REAR_THEATRE[1], REAR], [REAR_THEATRE[0], REAR], [REAR_THEATRE[0], BACK],
  [REAR_HALL[1], BACK], [REAR_HALL[1], REAR], [REAR_HALL[0], REAR], [REAR_HALL[0], HALL_BACK], [-OUTER, HALL_BACK], [-OUTER, HALL_Z], [HALL_X, HALL_Z], [HALL_X, PAV_Z], [-OUTER, PAV_Z],
];

/** Paved forecourt between the porticos. */
export const COURT_Z = -36.5;
/** Low planted beds [x0, z0, x1, z1]. */
export const BEDS: [number, number, number, number][] = [
  [-36.6, -27.4, -30.8, -25.6], [30.8, -27.4, 36.6, -25.6],
  [-34.6, -11.5, -33.0, 10],
];
export const BED_H = 0.4;
