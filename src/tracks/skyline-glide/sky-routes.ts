// The glide across the bay offers two routes inside one corridor. They are authored in spec.meta.
import type { Glide, TrackData } from '../../sim/track';

export interface SkyRoute {
  id: string;
  name: string;
  color: string;
  /** Share of AI racers that prefer this route. */
  share: number;
  /** [fraction of the glide, lateral offset, height above the flight line] */
  line: [number, number, number][];
}

export interface SkyPlan { routes: SkyRoute[]; fork: number; join: number; pick: number; glide: Glide; length: number }

export function skyPlan(d: TrackData): SkyPlan | null {
  const glide = d.glides[0], routes = d.meta.skyRoutes as SkyRoute[] | undefined, fork = d.meta.skyFork as [number, number] | undefined;
  if (!glide || !routes?.length || !fork) return null;
  return { routes, fork: fork[0], join: fork[1], pick: (d.meta.skyPick as number) ?? 0.5, glide, length: glide.s1 - glide.s0 };
}

/** Lateral offset and height of a route at glide fraction f. */
export function routeAt(r: SkyRoute, f: number, out: { off: number; dy: number } = { off: 0, dy: 0 }) {
  const L = r.line;
  let i = 1;
  while (i < L.length - 1 && L[i][0] < f) i++;
  const a = L[i - 1], b = L[i];
  const u = Math.min(1, Math.max(0, (f - a[0]) / (b[0] - a[0])));
  const e = u * u * (3 - 2 * u);
  out.off = a[1] + (b[1] - a[1]) * e;
  out.dy = a[2] + (b[2] - a[2]) * e;
  return out;
}

export const flightAt = (g: Glide, s: number) => g.flightY + g.flightSlope * (s - g.s0);
