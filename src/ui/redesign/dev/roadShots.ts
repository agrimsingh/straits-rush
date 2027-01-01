import type { Shot } from './roll';

/** Camera shared by the clean course plates and their cut-outs. */
export const ROAD = { fov: 56, dist: 5.2, h: 0.95, aim: 1.0, shift: 0.3, roll: 0, ang: 150, drift: 1, slip: -12 };

/** Positions of the `road-<id>` plates, for `shoot` in roll.ts at 1920×1080 with `quality=high&seed=3`. `ang` is negated where the cut-out is mirrored. */
export const ROAD_SHOTS: Record<string, Shot> = {
  'supertree-loop': { ...ROAD, track: 'supertree-loop', s: 720, rev: true, time: 19.6, follow: true, fill: 4, blur: 0.5, n: 16, cast: [['lumi', 'breezeblock', -2.5, 22], ['boro', 'channel-gt', 2.5, 32]] },
  'river-run': { ...ROAD, track: 'river-run', time: 10, follow: true, sun: true, ang: -150, s: 1470, turn: -15, rev: true, blur: 0.15, n: 12, cast: [['kip', 'louvre', -3, 22], ['dev', 'channel-gt', 2, 32]] },
  'chinatown-sprint': { ...ROAD, track: 'chinatown-sprint', s: 780, time: 19.3, follow: true, fill: 4, ang: -150, blur: 0.5, n: 16, cast: [['brine', 'quayside', -2.5, 22], ['shufen', 'louvre', 2.5, 32]] },
  'skyline-glide': { ...ROAD, track: 'skyline-glide', time: 16.25, follow: true, sun: true, s: 1398, lat: -1, turn: -12, blur: 0.15, n: 12, cast: [['nadia', 'louvre', -3, 24], ['dev', 'breezeblock', 2, 36]] },
  'marina-night': { ...ROAD, track: 'marina-night', s: 1550, time: 20, follow: true, fill: 4, ang: -150, blur: 0.5, n: 16, cast: [['dev', 'louvre', -2.5, 22], ['kip', 'hauler', 2.5, 32]] },
};

/** Shared by the daylight plates below. */
const SUN = { follow: true, sun: true, blur: 0.2, n: 14 };

/**
 * Positions of `course-<id>` and `load-<id>` plates, captured like `ROAD_SHOTS` with `weather=clear`.
 * Each capture first shoots once without blur and lets the world settle for about three seconds.
 */
export const PLATE_SHOTS: Record<string, Shot> = {
  'course-river-run': { ...SUN, track: 'river-run', time: 10, fov: 54, dist: 4.8, h: 1.5, aim: 1.3, shift: 0.3, drift: 1, slip: -12, s: 1612, ang: 155, rev: true, foam: 0.85, cast: [['mika', 'quayside'], ['vela', 'louvre', 3, 14]] },
  'load-river-run': { ...SUN, track: 'river-run', time: 10, fov: 52, dist: 5, h: 1.3, aim: 1, shift: 0.46, drift: -1, slip: 6, roll: -2, s: 1580, ang: -40, foam: 0.85, cast: [['nadia', 'quayside'], ['dev', 'channel-gt', -4, -9]] },
  'course-skyline-glide': { ...SUN, track: 'skyline-glide', time: 16.25, fov: 58, dist: 4.8, h: 1.5, aim: 1.6, shift: 0.3, drift: 1, slip: -12, s: 1722, ang: 140, cast: [['shufen', 'channel-gt'], ['dev', 'louvre', 3, 14]] },
  'load-skyline-glide': { ...SUN, track: 'skyline-glide', time: 16.25, fov: 54, dist: 5.4, h: 1.4, aim: 1.15, shift: 0.46, drift: -1, roll: -2, s: 1690, ang: -25, turn: 12, rev: true, cast: [['dev', 'quayside'], ['brine', 'louvre', 5, -9]] },
};

/**
 * Sun of the daylight cut-out sets, in camera space as `shoot` in roll.ts reports it (x right, y up,
 * z away from the camera). Each matches the `ROAD_SHOTS` plate that uses the set, with x negated
 * where the cut-out is mirrored.
 */
export const ROAD_SUN: Record<'day' | 'water', { sun: [number, number, number]; time: number; color: number }> = {
  day: { sun: [-0.46, 0.62, -0.64], time: 16.25, color: 0xfff0dc },
  water: { sun: [-0.34, 0.62, -0.7], time: 10, color: 0xfff6ec },
};
