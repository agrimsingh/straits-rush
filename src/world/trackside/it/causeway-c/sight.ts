// Keeps the view of the bay's landmarks open from the chase camera.
import type { V } from './pen';

/** A landmark as an upright slab: centre, half width, and the heights that must stay visible. */
export interface Mark { x: number; z: number; r: number; y0: number; y1: number }

export const FLYER: Mark = { x: 1127, z: -709, r: 85, y0: 25, y1: 165 };
export const MUSEUM: Mark = { x: 690, z: -340, r: 60, y0: 18, y1: 62 };
export const SANDS: Mark = { x: 720, z: -80, r: 150, y0: 120, y1: 200 };
/** The hotel towers down to their podium, for views from close by. */
export const SANDS_LOW: Mark = { x: 710, z: -80, r: 170, y0: 70, y1: 200 };
/** The Flyer seen from Bayfront Bridge, where its foot is already behind the far bank. */
export const FLYER_HIGH: Mark = { x: 1127, z: -709, r: 80, y0: 45, y1: 165 };
export const MERLION: Mark = { x: 167, z: -418, r: 9, y0: 5, y1: 13 };

export interface Eye { p: V; f: V }

/**
 * Highest world y allowed at (x, z) without crossing a sightline from any eye to any mark.
 * Only marks ahead of the eye count.
 */
export function ceiling(eyes: Eye[], marks: Mark[], x: number, z: number, pad = 2): number {
  let top = Infinity;
  for (const e of eyes) {
    const dx = x - e.p[0], dz = z - e.p[2], d = Math.hypot(dx, dz);
    if (d < 4 || d > 260 || (dx * e.f[0] + dz * e.f[2]) / d < 0.45) continue;
    for (const m of marks) {
      const mx = m.x - e.p[0], mz = m.z - e.p[2], D = Math.hypot(mx, mz);
      if (d >= D) continue;
      const along = (dx * mx + dz * mz) / D;
      if (along <= 0) continue;
      const across = Math.abs(dx * mz - dz * mx) / D;
      if (across > (m.r * along) / D + pad) continue;
      top = Math.min(top, e.p[1] + ((m.y0 - e.p[1]) * along) / D);
    }
  }
  return top;
}
