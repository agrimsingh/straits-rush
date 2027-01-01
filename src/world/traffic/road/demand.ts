/** Baked offline by tools/bake.py (LTA DataMall). */
export interface CityTraffic {
  /** code, x, z, name, heading*100 (999 unknown), busyness 0..100 */
  stops: [string, number, number, string, number, number][];
  /** service, operator, destination, headways (AM peak, AM off, PM peak, PM off; minutes), first, last (minutes), double-deck %, stop indices and [-1, x, z, h] guides */
  routes: [string, string, string, number[], number, number, number, number[]][];
  /** See tools/bake.py. */
  ways: number[];
}
export interface Demand { flow: Map<string, number>; speed: Map<string, number> }
export const NO_DEMAND: Demand = { flow: new Map(), speed: new Map() };

export function readDemand(d: CityTraffic | null): Demand {
  if (!d) return NO_DEMAND;
  const flow = new Map<string, number>(), speed = new Map<string, number>();
  for (let i = 0, w = 0; i < d.ways.length; i += 2) {
    w += d.ways[i];
    const v = d.ways[i + 1], f = Math.floor(v / 10), k = v % 10;
    if (f) flow.set('w' + w, f * 20);
    if (k) speed.set('w' + w, (82 + 3 * k) / 100);
  }
  return { flow, speed };
}

/** Relative weekday volume by hour, from LTA count sites with a typical night profile; 1 = peak. */
const PROFILE = [0.22, 0.13, 0.08, 0.07, 0.08, 0.18, 0.5, 0.95, 1.0, 0.92, 0.9, 0.9, 0.92, 0.9, 0.9, 0.9, 0.92, 1.0, 1.02, 0.9, 0.72, 0.6, 0.48, 0.34];
export function dayFactor(clock: number): number {
  const h = (((clock / 3600) % 24) + 24) % 24, i = Math.floor(h), f = h - i;
  return PROFILE[i] * (1 - f) + PROFILE[(i + 1) % 24] * f;
}
