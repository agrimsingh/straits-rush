/** How live items meet the road: where each model touches down and the body its shadow stands for. */
import type { KitResult } from './kit';

export interface Footing {
  /** Drop from the model centre to its lowest point. */
  drop: number;
  /** Radius and height of the body that casts the shadow. */
  R: number; H: number;
  ball: boolean;
  /** Share of the shadow an open or thin body casts. */
  weight: number;
}

const SHAPE: Record<string, { r: number; h: number; ball: boolean; sink?: number; weight?: number }> = {
  takraw_ball: { r: 1, h: 1, ball: true, weight: 0.92 },
  // Thorns at the base press in a little.
  durian_trap: { r: 0.86, h: 0.9, ball: true, sink: 0.03 },
  ice_kacang: { r: 0.62, h: 0.85, ball: false },
  chope_lane: { r: 0.62, h: 0.5, ball: false, weight: 0.8 },
};

const cache = new Map<KitResult, Footing>();

export function footing(key: string, g: KitResult): Footing {
  let f = cache.get(g);
  if (f) return f;
  const s = SHAPE[key] ?? { r: 0.8, h: 1, ball: false };
  const bb = g.solid.boundingBox!, lo = Math.min(bb.min.y, g.film?.boundingBox?.min.y ?? 0);
  const R = ((g.size.x + g.size.z) / 4) * s.r;
  f = { drop: -lo - (s.sink ?? 0) * g.size.y, R, H: s.ball ? R * 2 : g.size.y * s.h, ball: s.ball, weight: s.weight ?? 1 };
  cache.set(g, f);
  return f;
}

/** A short, stiff settle after landing: one small rebound that dies out. `u` runs 1 to 0. */
export const settle = (u: number) => Math.sin(u * Math.PI * 2) * u * u;
