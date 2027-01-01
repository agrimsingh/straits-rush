// Cabin dimensions in the ride frame of the landmark's 'capsule' mover:
// origin at the centre of the floor, +Y up, long axis along X, -Z fixed toward bearing 52°.
import { CAPSULE_FLOOR, CAPSULE_LENGTH, CAPSULE_RADIUS } from '../../../landmarks/singapore-flyer/wheel';

const D = Math.PI / 180;

/** Height of the barrel axis above the floor. */
export const AXIS = -CAPSULE_FLOOR;
/** Outer radius of the glazing, as on the landmark shell. */
export const R = CAPSULE_RADIUS - 0.1;
export const HALF = CAPSULE_LENGTH / 2;
/** Where the straight barrel ends and where the flat end wall stands. */
export const BODY = HALF - 0.45;
export const END = HALF - 0.06;
/** Radius of the end wall. A little fuller than the landmark shell so the real door arrangement fits. */
export const END_R = 1.76;
/** Turning rings. */
export const RING_X = 1.35;
export const RING_W = 0.24;

/** Glazed band on each flank, radians above horizontal. */
export const GLASS_LO = -39 * D;
export const GLASS_HI = 33 * D;
/** Waist transom between the upper and lower panes. */
export const WAIST = 1.12;
export const WAIST_H = 0.1;
/** Flat ceiling. */
export const CEIL = 2.48;
/** About as wide as the door portal. */
export const CEIL_W = 0.82;

/** Double door in each end wall. */
export const DOOR_W = 0.68;
export const DOOR_H = 2.12;
/** The exit door is at the +X end, facing Gardens by the Bay; passengers enter through -X. */
export const EXIT_SIDE = 1;

/** Floor sockets for the detachable benches: rows at |x| and columns every `pitch` across. */
export const SOCKET = { x0: 0.22, x1: 1.62, pitch: 0.28, r: 0.085 };
/**
 * Four benches, two along each side of an open centre aisle. Each covers |x| from x0 to x1 and |z| from z0 to z1,
 * with its inner legs on the outermost sockets.
 */
export const BENCH = { x0: 0.06, x1: 1.78, z0: 0.62, z1: 1.06, h: 0.46, leg0: 0.7, leg1: 0.98 };

/** Upper handrail along each flank. */
export const RAIL_Y = 1.1;
export const RAIL_Z = 1.75;
export const RAIL2_Y = 0.64;
export const RAIL2_Z = 1.7;

/** Barrel radius at |x|. */
export function radiusAt(ax: number): number {
  if (ax <= BODY) return R;
  const t = Math.min(1, (ax - BODY) / (END - BODY));
  return R - (R - END_R) * t * t;
}
/** Half width of the barrel at height y and station x. */
export const halfWidth = (y: number, x = 0) => Math.sqrt(Math.max(0, radiusAt(Math.abs(x)) ** 2 - (y - AXIS) ** 2));

/** Walkable limit for the body's edge. */
export const WALK_X = END - 0.22;
export function walkHalf(x: number): number {
  const t = Math.min(1, Math.max(0, (Math.abs(x) - (BODY - 0.25)) / (WALK_X - BODY + 0.25)));
  return 1.5 - 0.25 * t;
}

export interface Passenger { x: number; z: number; heading: number; pose: string; seat?: boolean; style?: string }

const N = 0, S = Math.PI, W = Math.PI / 2, E = -Math.PI / 2;
/** Seated on the bench on side `s`, facing the aisle. */
const sit = (x: number, s: number, pose = 'sit', style?: string): Passenger => ({ x, z: s * 0.8, heading: s > 0 ? N : S, pose, seat: true, ...(style ? { style } : {}) });
/** Groups of fellow passengers. Standing passengers keep to the corners beside the doors so the aisle stays open. */
export const GROUPS: Passenger[][] = [
  [
    { x: -2.6, z: -0.95, heading: N + 0.6, pose: 'photo' },
    sit(-1.0, -1),
    { x: 2.55, z: -0.95, heading: N - 0.5, pose: 'look' },
  ],
  [
    { x: -2.85, z: -0.9, heading: E + 0.9, pose: 'talk' },
    { x: -2.2, z: -1.12, heading: W - 0.9, pose: 'talk' },
    sit(1.0, 1, 'sitphone'),
    { x: 2.6, z: -0.95, heading: E - 0.6, pose: 'photo' },
  ],
  [
    { x: 2.6, z: -0.95, heading: N - 0.4, pose: 'photo' },
    sit(-0.6, -1),
    sit(-1.25, -1, 'sitphone'),
  ],
  [
    { x: -2.7, z: -0.95, heading: N + 0.9, pose: 'look', style: 'family' },
    { x: 2.55, z: 0.95, heading: S + 0.6, pose: 'look', style: 'family' },
    sit(-0.9, 1),
  ],
];

/** A passenger's bag left on a bench, clear of every seat in use. */
export const BAG = { x: 0.5, z: -0.84 };
