// Shape of a ramp: a curved wedge with eased skirts on its open sides.
import type { Ramp } from './types';

type Shape = Pick<Ramp, 'height' | 'width' | 'bevelL' | 'bevelR'>;

/** Height of the ramp top at u (0 = foot, 1 = lip). */
export function rampProfile(height: number, u: number) {
  return height * u * Math.sqrt(u);
}

/** Share of the top height left at `x` metres from the ramp centre (+ = left): 1 on top, easing to 0 across each bevel. */
export function rampSide(r: Shape, x: number): number {
  const over = Math.abs(x) - r.width / 2;
  if (over <= 0) return 1;
  const b = x > 0 ? r.bevelL : r.bevelR;
  if (!(over < b)) return 0;
  const t = over / b;
  return 1 - t * t * (3 - 2 * t);
}

/** Height of the ramp surface above the road at u (0 = foot, 1 = lip) and x metres from its centre (+ = left). */
export function rampHeight(r: Shape, u: number, x: number): number {
  return r.height > 0 ? rampProfile(r.height, u) * rampSide(r, x) : 0;
}
