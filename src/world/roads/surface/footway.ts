// Queries over the generated road surface and footways. Pure: no three.js, no DOM.
import type { City } from '../kit/city';
import type { Verge } from '../kit/footway';
import { frameAt, offX, offZ } from '../kit/geom';
import { KERB_HEIGHT, type Flat3, type Rect, type RoadEdge } from '../kit/types';
import { sampleRing, ST } from './clip';
import { ROAD_BASE } from './corners';
import { humpsOn, type Hump } from './humps';
import { Model } from './layout';
import { newAt, stripAt } from './net';
import { F_CORE, F_ISLAND, type Corner, F_MARGIN, F_MEDIAN, F_PATH, F_SOFT, type Piece } from './pieces';
import { surveyedStop } from './stops';
import { M, MATS, MEDIAN, WALK, sideAt } from './verge';

const models = new WeakMap<City, Model>();
export function model(city: City): Model {
  let m = models.get(city);
  if (!m) models.set(city, (m = new Model(city)));
  return m;
}

const at = newAt();
const sd = sideAt0();
function sideAt0() { return { kind: 0, g: 0, o: 0, gap: 0, front: false }; }

/** Topmost piece at (x, z) on the level of edge height y. */
function on(mod: Model, e: RoadEdge, x: number, z: number, y: number): Piece | null {
  if (e.grade === 'ground' || (e.grade === 'ramp' && y - mod.city.ground(x, z) < 2)) return mod.at(x, z);
  return mod.atLevel(x, z, y);
}

export type FootwayKind = 'road' | 'footway' | 'verge' | 'median' | 'island' | 'path' | 'edging';

function kindOf(p: Piece): FootwayKind {
  if (p.road) return 'road';
  if (p.f & F_ISLAND) return 'island';
  if (p.f & F_MEDIAN) return 'median';
  if (p.f & F_PATH) return 'path';
  if (p.f & F_MARGIN) return 'edging';
  return p.f & F_SOFT ? 'verge' : 'footway';
}

function verge(city: City, e: RoadEdge, s: number, side: 1 | -1): Verge {
  const mod = model(city), st = mod.net.strip(e.id);
  stripAt(st, s, at);
  const f = frameAt(e.pts, e.cum, s);
  const lx = at.lx * side, lz = at.lz * side;
  // distance from the caller's frame to our kerb line
  const kx = at.x + lx * at.h, kz = at.z + lz * at.h;
  const kerb = Math.max(0, ((kx - f.x) * f.dz - (kz - f.z) * f.dx) * side);
  const y = mod.net.height(kx, kz, at.y);
  const X = (o: number) => offX(f, side * (kerb + o)), Z = (o: number) => offZ(f, side * (kerb + o));
  const want = sideAt(mod.verges.get(e.id).sides[side > 0 ? 0 : 1], s, sd), depth = want.o, front = want.front;
  const ground = e.grade === 'ground' || e.grade === 'ramp';
  const solid = (q: number) => { const p = on(mod, e, X(q), Z(q), y); return !!p && !p.road && !(ground && city.buildingAt(X(q), Z(q))); };
  const p0 = on(mod, e, X(0.12), Z(0.12), y);
  if (!p0 || p0.road || !solid(0.12)) return { kerb, outer: kerb, top: y };
  const cap = Math.min(p0.f & F_MEDIAN && depth > 0 ? depth : Math.max(depth, 3) + (front ? 0.5 : 1.5), 16);
  let o = 0.12, hi = Math.min(cap, 1.4);
  if (!front && depth > 1 && solid(depth - 0.1) && solid(depth / 2)) { o = depth - 0.1; hi = Math.min(cap, o + 0.6); }
  while (hi <= cap && solid(hi)) { o = hi; if (hi >= cap) break; hi = Math.min(cap, hi + 1.0); }
  hi = Math.min(hi, cap);
  if (o < hi) for (let i = 0; i < 5; i++) { const mid = (o + hi) / 2; if (solid(mid)) o = mid; else hi = mid; }
  const q = Math.min(0.6, o / 2), p = on(mod, e, X(q), Z(q), y) ?? p0;
  return { kerb, outer: kerb + o, top: mod.pieceY(p, X(q), Z(q)) };
}

/** Visible ground-level surface height. Excludes bridge decks, tunnels and high ramps. */
function surfaceY(city: City, x: number, z: number): number {
  const mod = model(city), p = mod.at(x, z);
  return p ? mod.pieceY(p, x, z) : city.ground(x, z);
}

function stopLineS(city: City, e: RoadEdge, enteringAtB: boolean): number {
  const mod = model(city), st = mod.net.strip(e.id), L = e.length;
  const dir = enteringAtB ? -1 : 1, from = (s: number) => (enteringAtB ? L - s : s);
  const trim = enteringAtB ? e.trimB : e.trimA;
  const mouth = Math.max(trim + 1, Math.min(mod.clearAt(st, enteringAtB) + 1, trim + 6));
  let best = -1;
  const xs = city.crossingsByEdge.get(e.id) ?? [], sig = (n: number) => city.data.junctions[city.data.nodes[n]?.junction]?.signal ?? -1;
  const here = sig(enteringAtB ? e.b : e.a), there = sig(enteringAtB ? e.a : e.b);
  // on short blocks the crossing of the junction behind also lies within reach
  const ours = (s: number) => {
    const a = from(s);
    if (a >= 45 || a > Math.max(30, trim + 14)) return false;
    if (a < trim + 8) return true;
    const c = xs.find((q) => Math.abs(q.at.s - s) < 0.01);
    if (c && c.signal >= 0 && here >= 0 && c.signal !== here) return false;
    if (c && c.kind !== 'signal' && a > trim + 10) return false;
    return !(a > L - a && (there < 0 || there !== here) && city.data.nodes[enteringAtB ? e.a : e.b]?.junction >= 0);
  };
  for (const d of mod.dropsOf(e.id)) {
    if (d.drive) continue;
    if (ours(d.s)) best = Math.max(best, from(d.s + dir * (d.half + 1.5)));
  }
  if (best < 0) for (const c of xs) if (ours(c.at.s)) best = Math.max(best, from(c.at.s) + c.width / 2 + 1.5);
  let a = Math.min(L, Math.max(0, best >= 0 ? best : mouth));
  // where no crossing fixes the line, follow the surveyed position
  if (best < 0) {
    const k = surveyedStop(city, e, enteringAtB);
    if (k > 0 && Math.abs(k - a) < 12 && k < L - 2) a = k;
  }
  return enteringAtB ? L - a : a;
}

/** What lies on the ground at (x, z), or null off the road surface. */
export function footwayAt(city: City, x: number, z: number): { kind: FootwayKind; y: number; surface: string; edge: number } | null {
  const mod = model(city), p = mod.at(x, z);
  return p ? { kind: kindOf(p), y: mod.pieceY(p, x, z), surface: MATS[p.mat], edge: p.edge } : null;
}

/** Raster class of the ground at (x, z), numbered as in the baked footway file. */
export function footClass(city: City, x: number, z: number): number {
  const mod = model(city), p = mod.at(x, z);
  if (!p) return 0;
  if (p.road) return 1;
  const soft = p.mat === M.grass || p.mat === M.grassDry ? 1 : p.mat === M.foliageSoil || p.mat === M.soil ? 2 : 0;
  if (p.f & (F_MEDIAN | F_ISLAND)) return 5 + soft;
  if (soft) return 2 + soft;
  if (mod.lift(x, z, mod.pieceY(p, x, z) - KERB_HEIGHT) < 0.4) return 9;
  return p.f & F_PATH || p.edge < 0 ? 8 : 2;
}

/** Height of the surface nearest `y`, including decks and tunnels; null when nothing is there. */
export function surfaceYNear(city: City, x: number, z: number, y: number): number | null {
  const mod = model(city), p = mod.atLevel(x, z, y);
  return p ? mod.pieceY(p, x, z) : null;
}

export interface PlantStrip {
  kind: 'verge' | 'median';
  /** centreline at soil level */
  pts: Flat3;
  width: number;
  edge: number;
  side: 1 | -1;
  surface: string;
}

/** Planted beds beside carriageways inside rect. Each median is reported once. */
export function strips(city: City, rect: Rect, filter?: (e: RoadEdge) => boolean, only?: PlantStrip['kind'], probe?: (x: number, z: number, y: number) => Piece | null): PlantStrip[] {
  const mod = model(city), out: PlantStrip[] = [], a = newAt();
  for (const e of city.edgesIn(rect)) {
    if ((e.grade !== 'ground' && e.grade !== 'ramp') || (filter && !filter(e))) continue;
    const v = mod.verges.get(e.id), st = v.st;
    for (const side of v.sides) {
      let cur: PlantStrip | null = null;
      for (let i = 0; i < side.n; i++) {
        const k = side.kind[i];
        const bed = (only !== 'median' && k === WALK && side.g[i] >= 1) || (only !== 'verge' && k === MEDIAN && side.gap[i] >= 1.5 && side.sg === -1 && !(e.twin >= 0 && e.twin < e.id && city.data.edges[e.twin].twin === e.id));
        let ok = false;
        if (bed) {
          stripAt(st, side.s[i], a);
          const w = k === WALK ? side.g[i] - 0.16 : side.gap[i] - 0.32, o = k === WALK ? 0.16 + w / 2 : side.gap[i] / 2;
          const l = side.sg * (a.h + o), x = a.x + a.lx * l, z = a.z + a.lz * l, y = a.y;
          const p = x >= rect.minX && x < rect.maxX && z >= rect.minZ && z < rect.maxZ ? (probe ? probe(x, z, y) : on(mod, e, x, z, y)) : null;
          if (p && p.f & F_SOFT && !(p.f & F_ISLAND)) {
            ok = true;
            const kind = k === WALK ? 'verge' : 'median';
            if (!cur || cur.kind !== kind) { if (cur && cur.pts.length > 3) out.push(cur); cur = { kind, pts: [], width: w, edge: e.id, side: side.sg, surface: MATS[p.mat] }; }
            cur.width = Math.min(cur.width, w);
            cur.pts.push(x, mod.pieceY(p, x, z), z);
          }
        }
        if (!ok && cur) { if (cur.pts.length > 3) out.push(cur); cur = null; }
      }
      if (cur && cur.pts.length > 3) out.push(cur);
    }
  }
  return out;
}

/** Height of the carriageway at (x, z) on the level near y, or null off the carriageway. */
export function asphaltAt(city: City, x: number, z: number, y: number): number | null {
  const p = model(city).asphalt(x, z, y);
  return p ? sampleRing(p.r, x, z, 2) : null;
}

/** Access to the generated carriageway for the markings generator. */
export function carriageway(city: City) {
  const mod = model(city);
  return {
    /** Traffic-lane priority of the strip under a point: edge id for a road strip, -1 for junction fill, -2 off road. */
    owner(x: number, z: number, y: number): number {
      const p = mod.asphalt(x, z, y);
      return !p ? -2 : p.f & F_CORE || p.prio < ROAD_BASE ? -1 : p.edge;
    },
    source: (x: number, z: number, y: number) => mod.asphalt(x, z, y)?.edge ?? -1,
    line: (edge: number) => mod.net.strip(edge),
    /** inside the lanes of some road */
    inLanes(x: number, z: number, y: number, inset: number) {
      let hit = false;
      mod.net.near(x, z, (e, k) => {
        if (hit || !(e.fwd.length + e.bwd.length) || e.kind === 'service') return;
        const p = e.pts, i = k * 3, ex = p[i + 3] - p[i], ez = p[i + 5] - p[i + 2], l = Math.hypot(ex, ez) || 1e-6, t = ((x - p[i]) * ex + (z - p[i + 2]) * ez) / (l * l);
        if (t < 0 || t > 1 || Math.abs(p[i + 1] - y) > 2.5) return;
        const lat = ((x - p[i]) * ez - (z - p[i + 2]) * ex) / l;
        if (lat < e.split + e.fwd.length * e.laneWidth - inset && lat > e.split - e.bwd.length * e.laneWidth + inset) hit = true;
      });
      return hit;
    },
    halfWidth: (e: RoadEdge, s: number) => mod.net.halfWidth(e, s),
    /** True where heights may differ from the centreline profile. */
    varies: (x: number, z: number) => mod.net.varies(x, z),
    variesOn: (edge: number) => mod.net.strip(edge).sloped,
    humps: (edge: number): Hump[] => humpsOn(city, edge),
    corners(r: Rect): Corner[] { return mod.roadSources(r).flatMap((s) => s.corners ?? []); },
    median: (edge: number, side: 1 | -1, s: number) => sideAt(mod.verges.get(edge).sides[side > 0 ? 0 : 1], s, sd).kind === MEDIAN,
    /** width of the median beside an edge, or 0 */
    medianGap: (edge: number, side: 1 | -1, s: number) => { const c = sideAt(mod.verges.get(edge).sides[side > 0 ? 0 : 1], s, sd); return c.kind === MEDIAN ? c.gap : 0; },
  };
}

const outlines = (city: City, r: Rect) => model(city).outlines(r);
const pieces = (city: City, r: Rect) => {
  const mod = model(city);
  return mod.piecesIn(r).map((p) => {
    const pts: number[] = [];
    for (let i = 0; i < p.r.length; i += ST) pts.push(p.r[i], p.r[i + 1], mod.pieceY(p, p.r[i], p.r[i + 1]));
    return { kind: kindOf(p), pts };
  });
};

export const footwayImpl: { outlines?: typeof outlines; asphalt?: typeof asphaltAt; verge?: (city: City, e: RoadEdge, s: number, side: 1 | -1) => Verge; surfaceY?: (city: City, x: number, z: number) => number; stopLineS?: (city: City, e: RoadEdge, enteringAtB: boolean) => number; strips?: (city: City, rect: Rect) => PlantStrip[]; at?: typeof footwayAt; cls?: typeof footClass; pieces?: typeof pieces } =
  { outlines, asphalt: asphaltAt, verge, surfaceY, stopLineS, strips, at: footwayAt, cls: footClass, pieces };
