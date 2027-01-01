/** Rolling stock dimensions shared by trains and platform screen doors. Origin: car centre at floor level, forward -Z. */
export const HALF_W = 1.6, IN_W = 1.46, DOOR_W = 1.5, DOOR_H = 1.95, CAR = 22.8, CAB = 0.85, CEIL = 2.18;
export const DOORS = [-8.55, -2.85, 2.85, 8.55];

export interface CarLayout { z: number; len: number; /** -1 cab at -z, +1 cab at +z, 0 none */ cab: number }
export function consist(n: number): CarLayout[] {
  return Array.from({ length: n }, (_, i) => ({ z: (i - (n - 1) / 2) * CAR, len: CAR, cab: i === 0 ? -1 : i === n - 1 ? 1 : 0 }));
}
/** Door centres along a train. */
export const consistDoors = (n: number) => consist(n).flatMap((c) => DOORS.map((d) => c.z + d));
