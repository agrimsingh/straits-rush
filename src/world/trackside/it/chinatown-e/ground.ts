// Footprints of what stands beside the course, and the places kept for spectators who step aside.
import type { Xf, V } from '../../../lookdev/stretch/dress/geo';
import type { Route } from '../../../lookdev/stretch/dress/site';
import type { Pen } from '../chinatown-d/pen';
import type { Slot } from '../street-c/hold';

interface Foot { f: Xf; x0: number; x1: number; z0: number; z1: number }

export class Plot {
  feet: Foot[] = [];
  slots: Slot[] = [];
  /** Rings kept clear of traffic. */
  closed: [number, number][][] = [];
  constructor(readonly pen: Pen) {}

  /** Marks a rectangle of frame `f` as built on. */
  take(f: Xf, x0: number, x1: number, z0: number, z1: number) { this.feet.push({ f, x0, x1, z0, z1 }); }
  /** Draws one object and marks its footprint. */
  put(f: Xf, seed: number, w: number, back: number, front: number, fn: () => void) { this.take(f, -w / 2, w / 2, -back, front); this.pen.object(f, seed, fn); }
  taken(x: number, z: number, pad = 0.3) {
    for (const { f, x0, x1, z0, z1 } of this.feet) {
      const dx = x - f.o[0], dz = z - f.o[2];
      if (dx * dx + dz * dz > 100) continue;
      const u = dx * f.x[0] + dz * f.x[2], v = dx * f.z[0] + dz * f.z[2];
      if (u > x0 - pad && u < x1 + pad && v > z0 - pad && v < z1 + pad) return true;
    }
    return false;
  }
}

export const at = (f: Xf, y: number) => { f.o = [f.o[0], y, f.o[2]]; return f; };

/** Where a point lies beside the route. */
export function beside(R: Route, x: number, z: number) {
  const l = R.loc(x, z), side = l.offset > 0 ? 1 : -1;
  return { s: l.s, side, e: Math.abs(l.offset) - R.edge(l.s, side) };
}

export const dist = (a: V, b: V) => Math.hypot(b[0] - a[0], b[2] - a[2]);
