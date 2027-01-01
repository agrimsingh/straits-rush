// The live race route, read from the track's cleared corridors. Pure.
import type { City } from '../kit/city';
import type { Clearance } from '../kit/clearance';
import { footwayAt, surfaceY, type Spot } from '../kit/footway';
import { Grid, headingOf, wrapAngle } from '../kit/geom';
import { raceOf, type RaceClearance, R_LEFT, R_RIGHT, R_X, R_Y, R_Z, ROW } from '../race/spec';
import { nearFurniture, nearShelter } from './obstacles';
import { blockedAt, crowded, onRoad } from './site';

/** One sample of the route. (dx, dz) is the racing direction; left of it is (dz, -dx). */
export interface Station { x: number; y: number; z: number; dx: number; dz: number; half: number; s: number; run: number; i: number }
export interface Near extends Station { /** metres left of the centreline */ lat: number }

const STEP = 5;
interface Piece { pts: number[]; half: number; y: number }

/** A race route sampled every few metres. */
export class Route {
  readonly runs: Station[][] = [];
  private grid = new Grid<Station>(32);

  constructor(city: City, readonly clear: Clearance) {
    const pieces: Piece[] = [];
    for (const z of clear.zones) {
      if (z.source !== 'track' || !z.path || !z.kinds.includes('props') || (z.halfWidth ?? 0) < 4) continue;
      pieces.push({ pts: Array.from(z.path), half: z.halfWidth!, y: z.minY !== undefined ? z.minY + 2 : NaN });
    }
    if (!pieces.length) for (const { rows: r } of raceOf(clear)) {
      for (let i = 0; i + ROW < r.length; i += ROW) pieces.push({ pts: [r[i + R_X], r[i + R_Z], r[i + ROW + R_X], r[i + ROW + R_Z]], half: Math.max(r[i + R_LEFT], r[i + R_RIGHT]) + 1, y: r[i + R_Y] });
    }
    let run: Station[] | null = null, end = [NaN, NaN], carry = 0;
    for (const p of pieces) {
      if (!run || Math.hypot(p.pts[0] - end[0], p.pts[1] - end[1]) > 3) { this.runs.push((run = [])); carry = 0; }
      for (let k = 0; k + 3 < p.pts.length; k += 2) {
        const ax = p.pts[k], az = p.pts[k + 1], ex = p.pts[k + 2] - ax, ez = p.pts[k + 3] - az, l = Math.hypot(ex, ez);
        if (l < 0.01) continue;
        for (; carry < l; carry += STEP) {
          const x = ax + (ex * carry) / l, z = az + (ez * carry) / l, guess = Number.isNaN(p.y) ? city.ground(x, z) : p.y;
          const hit = city.roadAt(x, z, 6, guess);
          const q: Station = { x, y: hit ? hit.y : guess, z, dx: ex / l, dz: ez / l, half: p.half, s: run.length * STEP, run: this.runs.length - 1, i: run.length };
          run.push(q);
          this.grid.insert({ minX: x - 40, maxX: x + 40, minZ: z - 40, maxZ: z + 40 }, q);
        }
        carry -= l;
      }
      end = [p.pts[p.pts.length - 2], p.pts[p.pts.length - 1]];
    }
  }

  get empty() { return !this.runs.length; }

  /** Nearest station within `max` metres, optionally only where a face looking along `face` is seen by racers. */
  near(x: number, z: number, y: number, max = 30, face?: number): Near | null {
    let best: Station | null = null, bd = max;
    for (const q of this.grid.cell(x, z)) {
      const d = Math.hypot(q.x - x, q.z - z);
      if (d >= bd || Math.abs(q.y - y) > 5) continue;
      if (face !== undefined && !seen(q, face)) continue;
      bd = d; best = q;
    }
    return best && { ...best, lat: (x - best.x) * best.dz - (z - best.z) * best.dx };
  }

  /** True within `r` metres of the track's own overhead dressing. */
  dressed(q: Station, r: number): boolean {
    const o = (this.clear as RaceClearance).overhead ?? [];
    for (let i = 0; i < o.length; i += 3) if (Math.abs(o[i + 1] - q.y) < 6 && Math.hypot(o[i] - q.x, o[i + 2] - q.z) < r) return true;
    return false;
  }

  /** Station `d` metres further along the same run. */
  at(q: Station, d: number): Station | undefined { return this.runs[q.run][q.i + Math.round(d / STEP)]; }

  /** Turn between two stations; positive is left. */
  turn(a: Station, b: Station) { return wrapAngle(headingOf(b.dx, b.dz) - headingOf(a.dx, a.dz)); }
}

/** True when racers at q look at a face whose heading is `face`. */
export const seen = (q: Station, face: number, min = 0.6) => Math.sin(face) * q.dx + Math.cos(face) * q.dz > min;
/** Heading of a face that looks back at approaching racers. */
export const toward = (q: Station) => headingOf(-q.dx, -q.dz);

const routes = new WeakMap<Clearance, Route>();
export function routeOf(city: City, clear: Clearance): Route | null {
  if (clear.empty) return null;
  let r = routes.get(clear);
  if (!r) routes.set(clear, (r = new Route(city, clear)));
  return r.empty ? null : r;
}

/**
 * Ground beside the route where a post of radius r can stand, or null. `closed` also accepts
 * carriageway left outside the barriers, which carries no traffic during the race.
 */
export function groundAt(city: City, clear: Clearance, x: number, z: number, y: number, h: number, r: number, closed = false): Spot | null {
  if (blockedAt(clear, { x, y, z }, h, r) || city.buildingAt(x, z)) return null;
  const g = footwayAt(city, x, z), on = g && Math.abs(g.y - y) < 1.5;
  if (!on && (Math.abs(city.ground(x, z) - y) > 1.5 || (city.data.land.length && !city.isLand(x, z)))) return null;
  if (!closed && onRoad(city, x, z, y, Math.max(0.3, r))) return null;
  if (crowded(city, x, z, r) || nearFurniture(city, x, z, y, r + 0.2) || nearShelter(city, x, z, y, 1, 1)) return null;
  return { x, y: on ? g.y : surfaceY(city, x, z), z };
}

/** First usable spot outward from the route on one side, starting just past the cleared corridor. */
export function beside(city: City, route: Route, q: Station, side: 1 | -1, h: number, r: number, reach = 8, ok?: (p: Spot) => boolean, closed = false): Spot | null {
  let spare: Spot | null = null;
  for (let o = Math.max(3, q.half - 2); o <= q.half + reach; o += 0.75) {
    const l = side * (o + r), x = q.x + q.dz * l, z = q.z - q.dx * l;
    if (blockedAt(route.clear, { x, y: q.y, z }, h, r)) continue;
    if (city.buildingAt(x, z)) break;
    const p = groundAt(city, route.clear, x, z, q.y, h, r);
    if (p && (!ok || ok(p))) return p;
    if (closed && !spare && o < q.half + 3) { const c = groundAt(city, route.clear, x, z, q.y, h, r, true); if (c && (!ok || ok(c))) spare = c; }
    if (spare && o > q.half + 3) break;
  }
  return spare;
}
