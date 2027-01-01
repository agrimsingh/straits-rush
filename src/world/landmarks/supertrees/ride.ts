// Lines that karts ride around the skyway, shared by gameplay data and geometry. Pure data.
import { offsetLine, RAIL_H, resample, SKYWAY_W, SKYWAY_Y, smoothLine } from './shape';
import { RAMP_ENDS, RAMPS, ROAD } from './route';
import { SKYWAY } from './sites';

type V3 = [number, number, number];
export const RAIL_Y = SKYWAY_Y + RAIL_H;
export const RAIL_LINE = resample(smoothLine(SKYWAY), 3.4);
const lift = (d: number): V3[] => offsetLine(RAIL_LINE, d).map((p) => [p[0], RAIL_Y, p[1]]);

/** The inner handrail is primary: the outer one passes close to grove-north-inner. */
export const GRIND = lift(-SKYWAY_W / 2);
export const GRIND_OUTER = lift(SKYWAY_W / 2);
const copy = (pts: readonly (readonly number[])[]): V3[] => pts.map((p) => [p[0], p[1], p[2]]);
export const APPROACH: V3[] = [...copy(RAMPS.approach.pts), GRIND[RAMPS.approach.join]];
export const EXIT: V3[] = [GRIND[RAMPS.exit.join], ...copy(RAMPS.exit.pts)];

/** True when point (x, y, z) lies inside the space a rider needs along any of the lines. */
export function inRideSpace(x: number, y: number, z: number): boolean {
  for (const [line, half] of [[GRIND, 1.8], [GRIND_OUTER, 1.3], [APPROACH, 4.5], [EXIT, 4.5]] as const) {
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i], dx = b[0] - a[0], dz = b[2] - a[2];
      const f = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
      const h = y - (a[1] + (b[1] - a[1]) * f);
      if (h > -0.8 && h < 4.5 && Math.hypot(x - a[0] - dx * f, z - a[2] - dz * f) < half) return true;
    }
  }
  return false;
}

/** True where a solid end of a built ramp overlaps the skyway deck. */
export function onRampEnd(x: number, z: number, margin = 0.6): boolean {
  for (const l of RAMP_ENDS) for (let i = 1; i < l.length; i++) {
    const a = l[i - 1], b = l[i], dx = b[0] - a[0], dz = b[2] - a[2];
    const f = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
    if (a[1] + (b[1] - a[1]) * f < SKYWAY_Y - 1.5) continue;
    if (Math.hypot(x - a[0] - dx * f, z - a[2] - dz * f) < a[3] + (b[3] - a[3]) * f + margin) return true;
  }
  return false;
}

/** Distance from (x, z) to the edge of the supertree-loop road. */
export function roadGap(x: number, z: number): number {
  let g = Infinity;
  for (const p of ROAD) g = Math.min(g, Math.hypot(p[0] - x, p[1] - z) - p[2]);
  return g;
}
