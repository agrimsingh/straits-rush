// Compiled centreline of chinatown-sprint (wip/tracks-chinatown-sprint @ 1fc11e9) around the hall.
// [x, z, half width] in the local frame, 2.5 m apart, in travel direction. Pure data.
export const TRACK: readonly (readonly [number, number, number])[] = [
  [-40.56, 65.01, 7.38], [-38.77, 63.26, 7.33], [-36.85, 61.66, 7.28], [-34.82, 60.21, 7.22], [-32.69, 58.90, 7.16],
  [-30.47, 57.75, 7.10], [-28.17, 56.77, 7.04], [-25.81, 55.96, 6.98], [-23.39, 55.31, 6.92], [-20.98, 54.66, 6.86],
  [-18.61, 53.88, 6.80], [-16.30, 52.92, 6.74], [-14.07, 51.79, 6.69], [-11.93, 50.51, 6.64], [-9.89, 49.06, 6.59],
  [-7.96, 47.48, 6.54], [-6.15, 45.75, 6.50], [-4.47, 43.90, 6.47], [-2.93, 41.93, 6.43], [-1.55, 39.85, 6.40],
  [-0.31, 37.68, 6.37], [0.77, 35.42, 6.35], [1.77, 33.13, 6.32], [2.77, 30.85, 6.29], [3.78, 28.56, 6.27],
  [4.78, 26.27, 6.24], [5.79, 23.98, 6.22], [6.79, 21.69, 6.19], [7.79, 19.40, 6.17], [8.74, 17.09, 6.15],
  [9.57, 14.73, 6.13], [10.27, 12.33, 6.11], [10.82, 9.89, 6.09], [11.25, 7.43, 6.08], [11.53, 4.95, 6.07],
  [11.68, 2.45, 6.07], [11.69, -0.05, 6.07], [11.56, -2.54, 6.07], [11.29, -5.03, 6.08], [10.89, -7.49, 6.10],
  [10.35, -9.93, 6.11], [9.68, -12.34, 6.13], [8.89, -14.71, 6.15], [8.08, -17.08, 6.17], [7.26, -19.44, 6.19],
  [6.45, -21.80, 6.21], [5.64, -24.17, 6.23], [4.83, -26.53, 6.25], [4.01, -28.89, 6.27], [3.20, -31.26, 6.29],
  [2.39, -33.62, 6.31], [1.58, -35.99, 6.33], [0.75, -38.35, 6.36], [-0.18, -40.66, 6.38], [-1.31, -42.89, 6.40],
  [-2.64, -45.01, 6.43], [-4.17, -46.98, 6.45], [-5.86, -48.82, 6.48], [-7.72, -50.49, 6.52], [-9.74, -51.97, 6.56],
  [-11.87, -53.26, 6.60], [-14.12, -54.36, 6.64], [-16.46, -55.23, 6.69], [-18.87, -55.89, 6.74], [-21.33, -56.33, 6.80],
  [-23.82, -56.53, 6.85], [-26.32, -56.50, 6.91], [-28.81, -56.34, 6.97], [-31.30, -56.15, 7.03], [-33.80, -55.97, 7.09],
  [-36.29, -55.79, 7.15], [-38.78, -55.60, 7.20], [-41.28, -55.42, 7.26], [-43.77, -55.24, 7.32], [-46.26, -55.05, 7.38],
  [-48.75, -54.87, 7.44],
];
/** First and last samples of the track's interior range. */
export const INSIDE = [21, 50] as const;
/** The track this centreline belongs to. */
export const RACE_TRACK = 'chinatown-sprint';
/** Name of the group holding the railing along the corridor. */
export const RAILING = 'race:railing';

/**
 * Line across each gate of the hall where the track's paving meets the hall floor, just inside the floor's edge.
 * The frame repeats ORIGIN and ROT of plan.ts, which is too heavy to load with the trackside kit.
 */
export const THRESHOLD = { x: -288.5, z: 266.0, rot: (-31.5 * Math.PI) / 180, d: 34.8 };
/** Metres outside the threshold line of the nearer gate (negative inside the hall), for a world point. */
export function pastThreshold(x: number, z: number): number {
  return Math.abs((x - THRESHOLD.x) * Math.sin(THRESHOLD.rot) + (z - THRESHOLD.z) * Math.cos(THRESHOLD.rot)) - THRESHOLD.d;
}
