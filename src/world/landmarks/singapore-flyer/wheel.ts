// Wheel kinematics. Pure and Node-safe; rendering and the ride API share these functions.
import { toWorld, type Vec3 } from '../_kit/meta';

/** Local +X runs along the wheel plane (bearing 52°), local +Z along the spindle toward bearing 142°. */
export const FRAME = { origin: [1126.9, 4, -708.8] as Vec3, rotationY: 0.663072 };

export const CAPSULE_COUNT = 28;
/** One revolution every 30 minutes. */
export const PERIOD_S = 1800;
export const HUB_Y = 90;
export const RIM_R = 69;
/** Capsule centre radius; with a 2 m radius the outside reaches 165 m. */
export const CAPSULE_R = 73;
export const CAPSULE_RADIUS = 2;
export const CAPSULE_LENGTH = 7;
/** Floor height below the capsule centre. */
export const CAPSULE_FLOOR = -1.2;

const TAU = Math.PI * 2;

/** Wheel rotation about local +Z in [0, 2π). Positive is clockwise seen from Marina Centre (the -Z side). */
export function wheelAngle(t: number): number {
  const a = ((t / PERIOD_S) % 1) * TAU;
  return a < 0 ? a + TAU : a;
}

/** Angle of capsule `index` at time t, measured CCW from local +X. Capsule 0 is at the bottom at t = 0. */
export function capsuleAngle(index: number, t: number): number {
  return wheelAngle(t) + restAngle(index);
}

/** Angle of a capsule in the wheel's own rotating frame. */
export const restAngle = (index: number) => -Math.PI / 2 + (index * TAU) / CAPSULE_COUNT;

/** Capsule centre in the landmark's local frame. */
export function capsuleLocal(index: number, t: number): [number, number, number] {
  const a = capsuleAngle(index, t);
  return [Math.cos(a) * CAPSULE_R, HUB_Y + Math.sin(a) * CAPSULE_R, 0];
}

/** Yaw of the ride frame inside the landmark: its -Z points along landmark +X, the travel direction at boarding. */
export const RIDE_YAW = -Math.PI / 2;

export interface CapsuleTransform {
  index: number;
  /** World position of the centre of the cabin floor. */
  position: [number, number, number];
  /** World position of the centre of the cabin body. */
  center: [number, number, number];
  /** Fixed yaw about +Y (radians, 0 faces world -Z). Faces bearing 52°, the direction of travel at boarding. */
  heading: number;
  /** World orientation [x, y, z, w]. Ride-frame -Z is forward; the cabin's long axis is ride-frame X. */
  quaternion: [number, number, number, number];
  /** Column-major 4×4 matrix from ride space to world space, identical to the 'capsule' mover. */
  matrix: number[];
  /** World velocity in m/s. */
  velocity: [number, number, number];
  /** Progress through the ride, 0 at the boarding point rising toward 1. */
  progress: number;
}

/** World transform of capsule `index` (0..27) at worldClock() time t seconds. */
export function capsuleTransform(index: number, t: number): CapsuleTransform {
  const i = ((Math.trunc(index) % CAPSULE_COUNT) + CAPSULE_COUNT) % CAPSULE_COUNT;
  const center = toWorld(FRAME, capsuleLocal(i, t));
  const position: [number, number, number] = [center[0], center[1] + CAPSULE_FLOOR, center[2]];
  const h = FRAME.rotationY + RIDE_YAW, c = Math.cos(h), s = Math.sin(h);
  const fc = Math.cos(FRAME.rotationY), fs = Math.sin(FRAME.rotationY);
  const a = capsuleAngle(i, t), v = (TAU * CAPSULE_R) / PERIOD_S;
  const vx = -Math.sin(a) * v, vy = Math.cos(a) * v;
  const progress = ((wheelAngle(t) + (i * TAU) / CAPSULE_COUNT) % TAU) / TAU;
  return {
    index: i,
    position,
    center,
    heading: h,
    quaternion: [0, Math.sin(h / 2), 0, Math.cos(h / 2)],
    matrix: [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, position[0], position[1], position[2], 1],
    velocity: [vx * fc, vy, -vx * fs],
    progress,
  };
}

/** Index of the capsule nearest the boarding point at time t. */
export function boardingCapsule(t: number): number {
  const k = Math.round((wheelAngle(t) / TAU) * CAPSULE_COUNT);
  return (CAPSULE_COUNT - (k % CAPSULE_COUNT)) % CAPSULE_COUNT;
}
