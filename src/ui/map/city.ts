/** Normalised map geometry from the geo overview, or from the built-in sketch when there is none. */
import type { GeoData, Overview, RoadEdge } from '../../world/data';
import sketch from './data/sketch.json';
import { along, bbox, chain, clamp, cumulative, flatten, Grid, headingOf, inBox, inRing, overlaps, project, type Box, type Line, type Proj, type Pt } from './geom';

export interface Area { rings: Float32Array[]; b: Box; kind?: string; name?: string }
export interface Block extends Area { h: number }
export interface Road { l: Float32Array; c: Float32Array; len: number; b: Box; rank: number; w: number; name?: string; ref?: string; oneway?: boolean; bridge?: boolean; safe: boolean; link?: boolean }
/** Loose collection drawn around or instead of detailed data. */
export interface BaseLayer { land: Area[]; water: Area[]; green: Area[]; roads: Road[]; blocks: Block[] }

export interface GeoLandmark { id: string; name: string; x: number; z: number; tier: number; kind: string; district?: string; year?: number; height?: number; foot?: Area }

export interface Pose { x: number; z: number; heading: number; street?: string }

const RANK: Record<string, number> = { motorway: 6, trunk: 5, primary: 4, secondary: 3, tertiary: 2, residential: 1, unclassified: 1, living_street: 1, road: 1 };

function decode(a: number[], q: number) {
  const o = new Float32Array(a.length); let x = 0, z = 0;
  for (let i = 0; i < a.length; i += 2) { x += a[i]; z += a[i + 1]; o[i] = x * q; o[i + 1] = z * q; }
  return o;
}
export const mkArea = (rings: Float32Array[], kind?: string, name?: string): Area => ({ rings, b: bbox(rings[0]), kind, name });
function mkRoad(l: Line, rank: number, w: number, o: Partial<Road> = {}): Road {
  const f = l instanceof Float32Array ? l : Float32Array.from(l), c = cumulative(f);
  return { l: f, c, len: c[c.length - 1] ?? 0, b: bbox(f), rank, w, safe: rank >= 1 && rank <= 4, ...o };
}
const box4 = (a: number[]): Box => ({ x0: a[0], z0: a[1], x1: a[2], z1: a[3] });

export function sketchLayer(): BaseLayer {
  const q = sketch.q, A = (list: number[][][]) => list.map((r) => mkArea(r.map((x) => decode(x, q))));
  return { land: A(sketch.land), water: [], green: A(sketch.green), blocks: [], roads: (sketch.roads as [number, string, number[]][]).map(([r, n, l]) => mkRoad(decode(l, q), r, 6 + r * 2.5, { name: n || undefined })) };
}

type GeoArea = { footprint: readonly Pt[]; holes?: readonly (readonly Pt[])[]; kind?: string; name?: string | null };
const gArea = (f: GeoArea) => mkArea([f.footprint, ...(f.holes ?? [])].map(flatten), f.kind, f.name ?? undefined);
const isArea = (f: { footprint?: readonly Pt[] }) => !!f.footprint && f.footprint.length >= 3;

export class City {
  /** Detailed extent. Outside it only the sketch is drawn and faded. */
  bounds: Box;
  /** Extent of the sketch. */
  outer: Box = box4(sketch.o);
  base: BaseLayer;
  /** Coarse surroundings, present only with real data. */
  context: BaseLayer | null = null;
  streets: Road[];
  detailed = false;
  landmarks: GeoLandmark[] = [];
  version = 0;
  private grid = new Grid<Road>(128);
  private blockGrid = new Grid<Block>(128);
  private route: Graph | null = null;
  private routeKey = '';
  /** Playable area that arrivals and routes stay inside. */
  limit: Box | null = null;

  constructor() {
    this.bounds = box4(sketch.b);
    this.base = sketchLayer();
    this.streets = this.base.roads;
    this.index();
  }
  get source(): 'geo' | 'sketch' { return this.context ? 'geo' : 'sketch'; }

  private index() {
    this.grid = new Grid<Road>(128); this.route = null;
    for (const r of this.streets) this.grid.add(r);
    this.blockGrid = new Grid<Block>(128);
    for (const b of this.base.blocks) this.blockGrid.add(b);
    this.version++;
  }

  useOverview(o: Overview, cov: { minX: number; minZ: number; maxX: number; maxZ: number }) {
    if (!o.land?.length && !o.roads?.length) return false;
    this.bounds = { x0: cov.minX, z0: cov.minZ, x1: cov.maxX, z1: cov.maxZ };
    this.context = sketchLayer();
    this.base = {
      land: (o.land ?? []).filter(isArea).map(gArea),
      water: (o.water ?? []).filter(isArea).map(gArea),
      green: (o.green ?? []).filter(isArea).map(gArea),
      blocks: (o.buildings ?? []).filter(isArea).map((b) => ({ ...gArea(b), h: b.height || 10 })).sort((a, b) => a.h - b.h),
      roads: (o.roads ?? []).filter((r) => r.points?.length >= 2).map((r) => mkRoad(flatten(r.points), r.rank, r.width || 6, { name: r.name, bridge: !!r.bridge })),
    };
    this.streets = this.base.roads;
    this.landmarks = (o.landmarks ?? []).filter((l) => l.name).map((l) => ({ id: l.id, name: l.name!, x: l.x, z: l.z, tier: 2, kind: l.kind ?? 'landmark' }));
    this.index();
    return true;
  }

  useLandmarks(list: readonly any[]) {
    const out: GeoLandmark[] = [];
    for (const l of list) {
      if (!l?.name || (l.status && l.status !== 'built')) continue;
      const x = l.anchor?.x ?? l.x, z = l.anchor?.z ?? l.z;
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      const h = Number(l.dimensions?.height ?? l.dimensions?.heightM);
      out.push({ id: l.id, name: l.name, x, z, tier: l.tier ?? 3, kind: l.kind ?? 'landmark', district: l.district, year: typeof l.year === 'number' ? l.year : undefined, height: h > 0 ? h : undefined, foot: isArea(l) ? gArea(l) : undefined });
    }
    if (out.length) { this.landmarks = out; this.version++; }
  }

  /** Named, directed streets for lookups and safe arrivals. */
  useRoads(edges: readonly RoadEdge[]) {
    const out: Road[] = [];
    for (const e of edges) {
      const link = !!e.link || e.class.endsWith('_link'), rank = RANK[e.class.replace('_link', '')];
      if (!rank || e.tunnel || (e.layer ?? 0) < 0 || e.points.length < 2) continue;
      const safe = rank <= 4 && !link && !e.restricted && !e.roundabout && !e.passage && !e.bridge && (e.layer ?? 0) === 0 && (e.width ?? 6) >= 5;
      out.push(mkRoad(flatten(e.points), rank, e.width || 6, { name: e.name ?? undefined, ref: e.ref ?? undefined, oneway: !!e.oneway, bridge: e.bridge, safe, link }));
    }
    if (out.length) { this.streets = out; this.detailed = true; this.index(); }
  }

  contains(x: number, z: number, m = 0) { return inBox(this.bounds, x, z, m); }

  onLand(x: number, z: number) {
    const L = this.context && !this.contains(x, z) ? this.context : this.base;
    const hit = (a: Area) => inBox(a.b, x, z) && inRing(x, z, a.rings[0]) && !a.rings.slice(1).some((h) => inRing(x, z, h));
    return L.land.some(hit) && !L.water.some(hit);
  }
  inBuilding(x: number, z: number) { return this.blockGrid.at(x, z).some((b) => inBox(b.b, x, z) && inRing(x, z, b.rings[0])); }

  nearest(x: number, z: number, max: number, ok: (r: Road) => boolean, bias?: (r: Road) => number): { road: Road; p: Proj } | null {
    for (const r of max > 160 ? [120, max] : [max]) {
      let best = Infinity, hit: { road: Road; p: Proj } | null = null;
      const p: Proj = { x: 0, z: 0, d: 0, s: 0, i: 0 };
      for (const road of this.grid.near(x, z, r)) {
        if (!inBox(road.b, x, z, r) || !ok(road)) continue;
        project(road.l, road.c, x, z, p);
        if (p.d > r) continue;
        const score = p.d + (bias?.(road) ?? 0);
        if (score < best) { best = score; hit = { road, p: { ...p } }; }
      }
      if (hit && (r === max || hit.p.d < r * 0.5)) return hit;
    }
    return null;
  }

  streetAt(x: number, z: number, max = 35): string | null {
    return this.nearest(x, z, max, (r) => !!r.name && !r.link, (r) => -r.w / 2)?.road.name ?? null;
  }

  /** Safe kerbside pose on the nearest suitable street, facing along the traffic. */
  arrival(x: number, z: number, prefer?: number): Pose | null {
    const A = this.bounds, L = this.limit, B = L ? { x0: Math.max(A.x0, L.x0), z0: Math.max(A.z0, L.z0), x1: Math.min(A.x1, L.x1), z1: Math.min(A.z1, L.z1) } : A;
    x = clamp(x, B.x0 + 60, B.x1 - 60); z = clamp(z, B.z0 + 60, B.z1 - 60);
    const bias = (r: Road) => (r.len < 30 ? 60 : r.len < 50 ? 20 : 0) + (r.rank === 1 ? 45 : r.rank === 4 ? 20 : 0) + (r.name ? 0 : 60);
    let hit = this.nearest(x, z, 700, (r) => r.safe && inBox(B, r.l[0], r.l[1], -40) && inBox(B, r.l[r.l.length - 2], r.l[r.l.length - 1], -40), bias);
    hit ??= this.nearest(x, z, 1500, (r) => r.rank <= 5 && !r.link && (!L || (inBox(L, r.b.x0, r.b.z0, -10) && inBox(L, r.b.x1, r.b.z1, -10))), bias);
    if (!hit) return null;
    const r = hit.road, m = Math.min(22, r.len / 2);
    const a = along(r.l, r.c, clamp(hit.p.s, m, r.len - m));
    let h = headingOf(a.dx, a.dz);
    if (!r.oneway && prefer !== undefined && Math.cos(h - prefer) < 0) h += Math.PI;
    // Keep left. Two-way streets put us in the middle of our half.
    const off = r.oneway ? Math.min(r.w * 0.25, 3.5) : r.w * 0.25;
    let px = a.x - Math.cos(h) * off, pz = a.z + Math.sin(h) * off;
    if (this.inBuilding(px, pz)) { px = a.x; pz = a.z; }
    return { x: px, z: pz, heading: Math.atan2(Math.sin(h), Math.cos(h)), street: r.name };
  }

  /** Road route for waypoint guidance, or null. */
  path(ax: number, az: number, bx: number, bz: number, within: Box | null = this.limit): Float32Array | null {
    const key = within ? `${within.x0},${within.z0},${within.x1},${within.z1}` : '';
    if (key !== this.routeKey) { this.routeKey = key; this.route = null; }
    this.route ??= new Graph(within ? this.streets.filter((r) => inBox(within, r.b.x0, r.b.z0) && inBox(within, r.b.x1, r.b.z1)) : this.streets);
    return this.route.find(ax, az, bx, bz);
  }

  /** Long street runs for labels. */
  labelRuns(): { name: string; rank: number; road: Road }[] {
    const g = new Map<string, { rank: number; parts: Line[] }>();
    for (const r of this.streets) {
      const n = r.rank >= 5 && r.ref && r.ref.length <= 4 ? r.ref : r.name;
      if (!n || r.link) continue;
      const e = g.get(n); if (e) { e.parts.push(r.l); e.rank = Math.max(e.rank, r.rank); } else g.set(n, { rank: r.rank, parts: [r.l] });
    }
    const out: { name: string; rank: number; road: Road }[] = [];
    for (const [name, e] of g) for (const l of chain(e.parts, this.detailed ? 1 : 30)) {
      const road = mkRoad(l, e.rank, 10, { name });
      if (road.len > 90 && overlaps(road.b, this.bounds)) out.push({ name, rank: e.rank, road });
    }
    return out.sort((a, b) => b.rank - a.rank || b.road.len - a.road.len);
  }
}

export async function loadCity(city: City, geo: GeoData): Promise<boolean> {
  const o = await geo.loadOverview();
  if (!o || !city.useOverview(o, geo.coverage)) return false;
  try { city.useLandmarks(await geo.loadLandmarks()); } catch (e) { console.warn('[map] landmarks', e); }
  return true;
}

/** Minimal undirected routing graph built by snapping street ends. */
class Graph {
  private xs: number[] = []; private zs: number[] = []; private adj: [number, number, number][][] = []; private ends: [number, number][] = [];
  private cells = new Map<number, number[]>();
  constructor(private roads: Road[]) {
    for (const r of roads) {
      const a = this.node(r.l[0], r.l[1]), b = this.node(r.l[r.l.length - 2], r.l[r.l.length - 1]), i = this.ends.length;
      this.ends.push([a, b]);
      const w = Math.max(1, r.len) * (r.rank >= 3 ? 1 : r.rank === 2 ? 1.15 : 1.4);
      this.adj[a].push([b, w, i]); this.adj[b].push([a, w, i]);
    }
  }
  private node(x: number, z: number) {
    const ci = Math.floor(x / 16), cj = Math.floor(z / 16);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const n of this.cells.get(i * 4096 + j) ?? []) if (Math.abs(this.xs[n] - x) + Math.abs(this.zs[n] - z) < 6) return n;
    const n = this.xs.length; this.xs.push(x); this.zs.push(z); this.adj.push([]);
    const k = ci * 4096 + cj, c = this.cells.get(k); if (c) c.push(n); else this.cells.set(k, [n]);
    return n;
  }
  private snap(x: number, z: number) {
    let best = Infinity, n = -1;
    for (let i = 0; i < this.xs.length; i++) { if (!this.adj[i].length) continue; const d = (this.xs[i] - x) ** 2 + (this.zs[i] - z) ** 2; if (d < best) { best = d; n = i; } }
    return best < 600 * 600 ? n : -1;
  }
  find(ax: number, az: number, bx: number, bz: number): Float32Array | null {
    const s = this.snap(ax, az), t = this.snap(bx, bz);
    if (s < 0 || t < 0 || s === t) return null;
    const N = this.xs.length, g = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), via = new Int32Array(N).fill(-1);
    const heap: [number, number][] = [[0, s]]; g[s] = 0;
    const push = (e: [number, number]) => { let i = heap.push(e) - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= e[0]) break; heap[i] = heap[p]; i = p; } heap[i] = e; };
    const pop = () => { const top = heap[0], e = heap.pop()!; if (heap.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= e[0]) break; heap[i] = heap[c]; i = c; } heap[i] = e; } return top; };
    let done = false;
    while (heap.length) {
      const [f, u] = pop();
      if (u === t) { done = true; break; }
      if (f > g[u] + Math.hypot(this.xs[u] - this.xs[t], this.zs[u] - this.zs[t]) + 1e-6) continue;
      for (const [v, w, ri] of this.adj[u]) {
        const ng = g[u] + w;
        if (ng < g[v]) { g[v] = ng; prev[v] = u; via[v] = ri; push([ng + Math.hypot(this.xs[v] - this.xs[t], this.zs[v] - this.zs[t]), v]); }
      }
    }
    if (!done) return null;
    const seq: number[][] = [];
    for (let v = t; v !== s; v = prev[v]) {
      const r = this.roads[via[v]], a = Array.from(r.l);
      if (this.ends[via[v]][0] !== prev[v]) for (let i = 0, j = a.length - 2; i < j; i += 2, j -= 2) { [a[i], a[j]] = [a[j], a[i]]; [a[i + 1], a[j + 1]] = [a[j + 1], a[i + 1]]; }
      seq.push(a);
    }
    return Float32Array.from([ax, az, ...seq.reverse().flat(), bx, bz]);
  }
}
