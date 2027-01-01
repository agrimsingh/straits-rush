import { bbox, cumulative, frameAt, Grid, inPoly, project, sampleHeight, segDist, type Frame, type Projection } from './geom';
import type { Cover, Crossing, Feature, Footprint, Junction, Poly, Rect, RoadData, RoadEdge, Shore, Structure, WalkEdge } from './types';

interface Seg { e: RoadEdge; k: number }
export interface EdgeHit extends Projection { edge: RoadEdge }
const grow = (r: Rect, d: number): Rect => ({ minX: r.minX - d, minZ: r.minZ - d, maxX: r.maxX + d, maxZ: r.maxZ + d });
const pt = (x: number, z: number): Rect => ({ minX: x, minZ: z, maxX: x, maxZ: z });

/** Indexed, read-only view of RoadData shared by every layer. Node-safe. */
export class City {
  private segs = new Grid<Seg>(32);
  private edgeG = new Grid<RoadEdge>(128);
  private jG = new Grid<Junction>(128);
  private cG = new Grid<Crossing>(128);
  private wG = new Grid<WalkEdge>(128);
  private fG = new Grid<Feature>(128);
  private bG = new Grid<Footprint>(64);
  private covG = new Grid<Cover>(128);
  private stG = new Grid<Structure>(256);
  private shG = new Grid<{ s: Shore; k: number }>(64);
  private landBB: { p: Poly; r: Rect }[];
  private landCache = new Map<number, boolean>();
  readonly featureKinds = new Map<string, Feature[]>();
  readonly walkCum: number[][];
  /** membership of edges inside junctions */
  readonly innerEdges = new Set<number>();
  readonly crossingsByEdge = new Map<number, Crossing[]>();
  /** free per-world cache for layers, e.g. derived indexes */
  readonly cache = new Map<string, unknown>();

  constructor(readonly data: RoadData) {
    for (const e of data.edges) {
      this.edgeG.insert(grow(bbox(e.pts, 3), e.width / 2), e);
      for (let k = 0; k < e.cum.length - 1; k++) this.segs.insert(bbox(e.pts.slice(k * 3, k * 3 + 6), 3), { e, k });
    }
    for (const j of data.junctions) { this.jG.insert(pt(j.x, j.z), j); for (const i of j.inner) this.innerEdges.add(i); }
    for (const c of data.crossings) {
      const f = this.at(c.at.edge, c.at.s); this.cG.insert(pt(f.x, f.z), c);
      const l = this.crossingsByEdge.get(c.at.edge); if (l) l.push(c); else this.crossingsByEdge.set(c.at.edge, [c]);
    }
    this.walkCum = data.walks.map((w) => cumulative(w.pts));
    for (const w of data.walks) this.wG.insert(bbox(w.pts, 3), w);
    for (const f of data.features) {
      this.fG.insert(f.pts ? bbox(f.pts) : f.ring ? bbox(f.ring) : pt(f.x, f.z), f);
      const l = this.featureKinds.get(f.kind); if (l) l.push(f); else this.featureKinds.set(f.kind, [f]);
    }
    for (const b of data.buildings) this.bG.insert(bbox(b.ring), b);
    for (const c of data.cover) this.covG.insert(bbox(c.ring), c);
    for (const s of data.structures) if (s.deck || s.edges.length || s.walks.length) this.stG.insert(s.deck ? bbox(s.deck.ring) : pt(s.x, s.z), s);
    for (const s of data.shores) for (let k = 0; k + 3 < s.pts.length; k += 2) this.shG.insert(bbox(s.pts.slice(k, k + 4)), { s, k });
    this.landBB = data.land.map((p) => ({ p, r: bbox(p.ring) }));
  }

  memo<T>(key: string, make: () => T): T {
    if (!this.cache.has(key)) this.cache.set(key, make());
    return this.cache.get(key) as T;
  }

  /** Terrain height (before any cut or raised verge). */
  ground(x: number, z: number) { return sampleHeight(this.data.terrain, x, z); }
  edge(i: number) { return this.data.edges[i]; }
  at(edge: number, s: number): Frame { const e = this.data.edges[edge]; return frameAt(e.pts, e.cum, s); }
  /** [s0, s1] of the straight carriageway strip between junctions. */
  strip(e: RoadEdge): [number, number] { return [e.trimA, e.length - e.trimB]; }

  isLand(x: number, z: number): boolean {
    for (const { p, r } of this.landBB) if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ && inPoly(p, x, z)) return true;
    return false;
  }
  /** Cached isLand on a 4 m lattice. */
  isLandFast(x: number, z: number): boolean {
    const i = Math.round(x / 4), j = Math.round(z / 4), k = (i + 8192) * 16384 + (j + 8192);
    let v = this.landCache.get(k);
    if (v === undefined) this.landCache.set(k, (v = this.isLand(i * 4, j * 4)));
    return v;
  }
  /** Distance to the nearest shoreline, up to maxD. */
  shoreDist(x: number, z: number, maxD = 60): number {
    let d = maxD;
    for (const { s, k } of this.shG.query(grow(pt(x, z), maxD))) d = Math.min(d, segDist(x, z, s.pts[k], s.pts[k + 1], s.pts[k + 2], s.pts[k + 3]));
    return d;
  }

  edgesIn(r: Rect, pad = 0) { return this.edgeG.query(grow(r, pad)); }
  junctionsIn(r: Rect, pad = 0) { return this.jG.query(grow(r, pad)).filter((j) => j.x >= r.minX - pad && j.x < r.maxX + pad && j.z >= r.minZ - pad && j.z < r.maxZ + pad); }
  crossingsIn(r: Rect, pad = 0) {
    return this.cG.query(grow(r, pad)).filter((c) => { const f = this.at(c.at.edge, c.at.s); return f.x >= r.minX - pad && f.x < r.maxX + pad && f.z >= r.minZ - pad && f.z < r.maxZ + pad; });
  }
  walksIn(r: Rect, pad = 0) { return this.wG.query(grow(r, pad)); }
  featuresIn(r: Rect, kind?: string, pad = 0) {
    const q = grow(r, pad);
    return this.fG.query(q).filter((f) => (!kind || f.kind === kind) && (f.pts || f.ring || (f.x >= q.minX && f.x < q.maxX && f.z >= q.minZ && f.z < q.maxZ)));
  }
  buildingsIn(r: Rect, pad = 0) { return this.bG.query(grow(r, pad)); }
  coverIn(r: Rect, pad = 0) { return this.covG.query(grow(r, pad)); }
  structuresIn(r: Rect, pad = 0) { return this.stG.query(grow(r, pad)); }
  buildingAt(x: number, z: number): Footprint | null {
    for (const b of this.bG.cell(x, z)) if (b.minHeight < 4 && b.type !== 'roof' && inPoly(b, x, z)) return b;
    return null;
  }
  coverAt(x: number, z: number): Cover[] { return this.covG.cell(x, z).filter((c) => inPoly(c, x, z)); }

  /** All edges whose centreline is within maxD, nearest first. */
  nearEdges(x: number, z: number, maxD = 30, filter?: (e: RoadEdge) => boolean): EdgeHit[] {
    const best = new Map<number, EdgeHit>();
    for (const { e, k } of this.segs.query(grow(pt(x, z), maxD))) {
      if (filter && !filter(e)) continue;
      const p = e.pts, i = k * 3;
      if (segDist(x, z, p[i], p[i + 2], p[i + 3], p[i + 5]) > maxD) continue;
      const l = e.cum[k + 1] - e.cum[k];
      const pr = project(p.slice(i, i + 6), [0, l], x, z);
      const prev = best.get(e.id);
      if (!prev || pr.dist < prev.dist) best.set(e.id, { ...pr, s: e.cum[k] + pr.s, edge: e });
    }
    return [...best.values()].sort((a, b) => a.dist - b.dist);
  }
  /** Edge whose carriageway (plus margin) covers (x, z); optionally near height y. */
  roadAt(x: number, z: number, margin = 0, y?: number, filter?: (e: RoadEdge) => boolean): EdgeHit | null {
    for (const h of this.nearEdges(x, z, 20 + margin, filter)) {
      if (h.dist > h.edge.width / 2 + margin) continue;
      if (y !== undefined && Math.abs(h.y - y) > 3) continue;
      return h;
    }
    return null;
  }
  /** The edge continuing through a plain joint at end `atB` of e, if any. */
  through(e: RoadEdge, atB: boolean): RoadEdge | null {
    const n = this.data.nodes[atB ? e.b : e.a];
    if (n.edges.length !== 2) return null;
    return this.data.edges[n.edges[0] === e.id ? n.edges[1] : n.edges[0]];
  }
}
