// Hand-placed trees on the refitted Fullerton stretch. They stand in for city trees that the moved
// kerbs, lamps and props displaced. Positions are fitted between the stretch's lamps, signs and props.
import type { City } from '../kit/city';
import type { Clearance } from '../kit/clearance';
import { FULLERTON_FIT_RECT, fullertonFit, fullertonX, fullertonZ } from '../kit/fullerton';
import { ISLAND_N, ISLAND_S, islandOuter, LAYBY_N, LAYBY_S, laybyOuter, PAD } from '../kit/fullerton-layby';
import { hash, rectsOverlap } from '../kit/geom';
import type { Planting, TileCtx } from '../kit/layer';
import { occupied } from '../kit/occupied';
import { SURFACE_ID } from '../kit/surfaces';
import { model } from './footway';
import type { Scene } from './gen';
import { laybyFrame } from './layby';
import { F_SOFT, type Piece } from './pieces';
import { Sculpt, UP } from './sculpt';

type Where = 'median' | 'kerb' | 'island' | 'open';
/** [where, u, offset, species, height, crown]. Offsets run outward from the west kerb or the island's inner kerb. */
type Spot = [Where, number, number, string, number, number];

const SPOTS: Spot[] = [
  // mature canopy on the median south of the fork
  ['median', 38, 0, 'angsana', 16, 16], ['median', 23, 0, 'mahogany', 17, 15], ['median', 8.5, 0, 'tembusu', 16, 13],
  ['median', -18, 0, 'angsana', 16, 16], ['median', -33, 0, 'mahogany', 17, 15],
  // slimmer trees on the median past the crossover
  ['median', 152, 0, 'tembusu', 13, 10], ['median', 136, 0, 'tembusu', 14, 11], ['median', 120, 0, 'tembusu', 14, 11], ['median', 101, 0, 'tembusu', 14, 11],
  // row of slender trees in round pits across the hotel forecourt
  ['kerb', 98, 3.6, 'tembusu', 11, 8], ['kerb', 109.5, 3.4, 'tembusu', 12, 8.5], ['kerb', 121, 3.4, 'tembusu', 11.5, 8],
  ['kerb', 156.5, 2.3, 'tembusu', 12, 8.5],
  ['open', 119, -30, 'tembusu', 12, 9], ['open', 106, -27, 'tembusu', 11, 8],
  // trees on the lay-by island
  ['island', 12, 2.8, 'mahogany', 17, 14], ['island', 3, 4.2, 'angsana', 16, 15],
  ['island', -24, 2.0, 'angsana', 13, 13],
];

/** City trees inside these corridors [u0, v0, u1, v1, half width] give way to the placed ones. */
const CLEARED: number[][] = [[-36, 1.5, 52, 1.8, 3.5], [98, 3.6, 156, 3.6, 2.6], [70, -17.5, 160, -18.5, 3.6], [104, -27, 120, -30, 4.5]];

/** Once vegetation ships its authored layout for the stretch, that layout owns the planting inside its zone. */
export const AUTHORED = Object.keys(import.meta.glob('../../vegetation/placement/layouts/fullerton.json')).length > 0;
export const yielded = (x: number, z: number) => AUTHORED && x > -130 && x < 180 && z > -480 && (z < -160 || (x > -30 && x < 45 && z < -144));

export interface Tree { x: number; y: number; z: number; species: string; height: number; crown: number; pit: number }

const X = fullertonX, Z = fullertonZ;

function place(city: City, clear: Clearance): Tree[] {
  const mod = model(city), F = laybyFrame(mod.net), out: Tree[] = [];
  const road = (u: number, v: number) => !!mod.at(X(u, v), Z(u, v))?.road;
  const edgeOf = (u: number, v: number, dir: number) => { while (Math.abs(v) < 40 && road(u, v)) v += dir * 0.1; return v; };
  const free = (x: number, z: number, y: number, r: number) => {
    if (city.buildingAt(x, z) || occupied(city, x, z, r ? 0.5 : 0)) return false;
    if (!clear.empty && (['props', 'edges', 'cut'] as const).some((k) => clear.blocked(k, x, z, 2.5, y, y + 6))) return false;
    return !out.some((t) => Math.hypot(t.x - x, t.z - z) < 6);
  };
  for (const [where, u0, o, species, height, crown] of SPOTS) {
    for (const du of [0, 1, -1, 2, -2, 3, -3, 4, -4, 6, -6]) {
      const u = u0 + du;
      let v = o;
      if (where === 'median') v = (edgeOf(u, -6, 1) + edgeOf(u, 11, -1)) / 2;
      else if (where === 'kerb') v = edgeOf(u, -8, -1) - o;
      else if (where === 'island') { if (!F) break; v = F.main(u) + o; }
      const x = X(u, v), z = Z(u, v), p: Piece | null = mod.at(x, z);
      if (yielded(x, z)) break;
      if (where !== 'open' && (!p || p.road)) continue;
      const y = p ? mod.pieceY(p, x, z) : city.ground(x, z);
      const pit = p && !(p.f & F_SOFT) ? 1.0 : 0;
      if (!free(x, z, y, pit)) continue;
      out.push({ x, y, z, species, height, crown, pit });
      break;
    }
  }
  return out;
}

const cache = new WeakMap<Clearance, WeakMap<City, Tree[]>>();
export function fullertonTrees(city: City, clear: Clearance): Tree[] {
  if (!fullertonFit(city.data)) return [];
  let m = cache.get(clear);
  if (!m) cache.set(clear, (m = new WeakMap()));
  let t = m.get(city);
  if (!t) m.set(city, (t = place(city, clear)));
  return t;
}

/** Plant the stretch's trees and the hedges on the lay-by. */
export function plantFullerton(ctx: TileCtx) {
  if (!fullertonFit(ctx.city.data) || !rectsOverlap(ctx.rect, FULLERTON_FIT_RECT)) return;
  const plants: NonNullable<Planting['plants']> = [], clearances: NonNullable<Planting['clearances']> = [], lines: NonNullable<Planting['lines']> = [];
  for (const t of fullertonTrees(ctx.city, ctx.clear)) if (ctx.owns(t.x, t.z)) plants.push({ species: t.species, position: [t.x, t.y, t.z], height: t.height, crown: t.crown });
  const P = (u: number, v: number): [number, number] => [X(u, v), Z(u, v)];
  const mod = model(ctx.city), F = laybyFrame(mod.net);
  if (ctx.owns(...P(60, 0))) {
    for (const [a, b, c, d, w] of CLEARED) if (!yielded(...P(c, d))) clearances.push({ corridor: [P(a, b), P(c, d)], halfWidth: w, affects: 'trees' });
    // nothing grows on the lay-by carriageway; short pieces follow its width and leave the beds beside it free
    if (F) for (let u = LAYBY_S + 2; u < LAYBY_N - 6; u += 4) {
      const us = [u, u + 2, u + 4];
      const lo = (q: number) => (q > ISLAND_S && q < ISLAND_N ? islandOuter(q, F.main(q)) : F.main(q)), hi = (q: number) => laybyOuter(q, F.main(q));
      const half = Math.min(...us.map((q) => hi(q) - lo(q))) / 2 - 0.2;
      if (half > 0.5) clearances.push({ corridor: us.map((q) => P(q, (lo(q) + hi(q)) / 2)), halfWidth: half, affects: 'all' });
    }
  }
  if (F && ctx.lod === 0) {
    const hedge = (u0: number, u1: number, v: (u: number) => number) => {
      const pts: [number, number, number][] = [];
      for (let u = u0; u <= u1 + 0.01; u += (u1 - u0) / Math.ceil((u1 - u0) / 4)) {
        const [x, z] = P(u, v(u)), p = mod.at(x, z);
        if (!p || p.road) return;
        if (yielded(x, z)) continue;
        const y = mod.pieceY(p, x, z);
        if (!ctx.clear.empty && (['props', 'edges', 'cut'] as const).some((k) => ctx.clear.blocked(k, x, z, 1, y, y + 1))) return;
        pts.push([x, y, z]);
      }
      if (pts.length > 2 && ctx.owns(pts[0][0], pts[0][2])) lines.push({ species: 'hedge-low', points: pts, opts: { seed: Math.floor(hash(u0 | 0, 5) * 1e6) } });
    };
    hedge(PAD[1] + 1.5, ISLAND_N - 7, (u) => F.main(u) + 1.1);
    hedge(PAD[1] + 1.5, ISLAND_N - 12, (u) => islandOuter(u, F.main(u)) - 1.1);
    hedge(-33, PAD[0] - 1.5, (u) => (F.main(u) + islandOuter(u, F.main(u))) / 2);
    hedge(3, 36, (u) => laybyOuter(u, F.main(u)) + 1.3);
  }
  if (plants.length || clearances.length || lines.length) ctx.plant({ plants, clearances, lines });
}

/** Round pits with a granite collar around trunks standing in paving. */
export function treePits(sc: Scene) {
  const { ctx } = sc;
  if (!rectsOverlap(ctx.rect, FULLERTON_FIT_RECT)) return;
  const S = new Sculpt(sc.em.m), G = sc.fine ? new Sculpt(sc.fine.m) : null, N = 16;
  for (const t of fullertonTrees(ctx.city, ctx.clear)) {
    if (!t.pit || !ctx.owns(t.x, t.z)) continue;
    const R = t.pit, W = 0.2;
    const at = (i: number, r: number, h: number) => { const a = (i / N) * Math.PI * 2; return [t.x + Math.cos(a) * r, t.y + h, t.z + Math.sin(a) * r]; };
    for (let i = 0; i < N; i++) {
      const j = i + 1, c = [t.x, t.y + 0.03, t.z];
      S.use(SURFACE_ID.soil, 1.3).q(c, at(i, R - W, 0.03), at(j, R - W, 0.03), at(j, R - W, 0.03), UP, [0, 0, 1, 0, 1, 0.4, 1, 0.4], 0.8);
      S.use(SURFACE_ID.graniteDark, 1.8).q(at(i, R - W, 0.035), at(j, R - W, 0.035), at(j, R, 0.035), at(i, R, 0.035), UP);
      if (!G) continue;
      const k = 1.6 + 0.3 * hash(i >> 1, Math.round(t.x)), a = (i & 1) ? i : i + 0.04, b = (i & 1) ? j - 0.04 : j;
      G.use(SURFACE_ID.graniteDark, k);
      G.q(at(a, R - W + 0.02, 0.07), at(b, R - W + 0.02, 0.07), at(b, R - 0.02, 0.07), at(a, R - 0.02, 0.07), UP, [0.1, 0.1, 0.4, 0.1, 0.4, 0.25, 0.1, 0.25]);
      const m = at(i + 0.5, 1, 0), n = [m[0] - t.x, 0.3, m[2] - t.z];
      G.q(at(a, R, -0.04), at(b, R, -0.04), at(b, R - 0.02, 0.07), at(a, R - 0.02, 0.07), n, undefined, [0.6, 0.6, 1, 1]);
      G.q(at(a, R - W, 0.02), at(b, R - W, 0.02), at(b, R - W + 0.02, 0.07), at(a, R - W + 0.02, 0.07), [-n[0], 0.3, -n[2]], undefined, [0.6, 0.6, 1, 1]);
    }
  }
  S.m.ao = 1;
  if (G) G.m.ao = 1;
}
