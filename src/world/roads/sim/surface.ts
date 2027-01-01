// Fast stacked-surface field for roads, junctions, footbridges and terrain.
import { bbox, frameAt, sampleHeight, signedArea } from '../kit/geom';
import { KERB_HEIGHT, type Grade, type Junction, type RoadData, type RoadEdge, type Rect } from '../kit/types';
import { FlatGrid, PolyIndex, PolyMask } from './spatial';

export type SurfaceKind = 'road' | 'junction' | 'sidewalk' | 'median' | 'walk' | 'footbridge' | 'grass' | 'plaza' | 'parking' | 'sand' | 'dirt' | 'paved' | 'water';

export interface SurfaceHit {
  y: number;
  kind: SurfaceKind;
  offroad: number;
  /** edge id, -1 when not on/beside a road */
  edge: number;
  junction: number;
  walk: number;
  /** lateral position relative to the edge (+left) and s along it */
  lat: number; s: number;
  grade: Grade;
  nx: number; ny: number; nz: number;
}

const ROAD = 0, WALK = 1, FOOT = 2;
const G_GROUND = 0, G_SOLID_UP = 1, G_DECK = 2, G_TRENCH = 3, G_TUNNEL = 4;
const GRADE_CODE: Record<Grade, number> = { ground: G_GROUND, ramp: G_SOLID_UP, elevated: G_DECK, trench: G_TRENCH, tunnel: G_TUNNEL };
/** width of the eased kerb */
const KERB_RUN = 0.9;
const BLEND = 4;
const SAME = 1.0;
/** Overlapping surfaces closer than this share one level. */
const HEADROOM = 4;
/** Carriageways overlapping closer than this are driven as one blended surface. */
const MERGE = 2.2;
/** Widest gap between twins off the ground that is still filled as a median. */
const DECK_MEDIAN = 6;
const S = 12; // floats per segment

const COVER: Record<string, [SurfaceKind, number]> = {
  grass: ['grass', 0.6], park: ['grass', 0.6], garden: ['grass', 0.7], meadow: ['grass', 0.7], wood: ['grass', 1], scrub: ['grass', 1], golf: ['grass', 0.6],
  cemetery: ['grass', 0.8], flowerbed: ['dirt', 1], wetland: ['dirt', 1], pitch: ['grass', 0.35], playground: ['paved', 0.2], plaza: ['plaza', 0],
  construction: ['dirt', 0.9], parking: ['parking', 0], beach: ['sand', 0.9], sand: ['sand', 0.9], bare_rock: ['dirt', 0.6], cycleway: ['walk', 0],
};

interface Hull { ring: Float64Array; y: number; bb: Rect; high: boolean; low: boolean; id: number }

/** Convex hull (open ring) around the mouths of a junction's arms. */
export function junctionHull(d: Pick<RoadData, 'edges' | 'nodes'>, j: Junction): number[] {
  const pts: [number, number][] = [];
  for (const a of j.arms) {
    const e = d.edges[a.edge], f = frameAt(e.pts, e.cum, a.s), h = e.width / 2;
    pts.push([f.x + f.dz * h, f.z - f.dx * h], [f.x - f.dz * h, f.z + f.dx * h]);
  }
  for (const n of j.nodes) pts.push([d.nodes[n].x, d.nodes[n].z]);
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cr = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: [number, number][]) => { const h: [number, number][] = []; for (const p of list) { while (h.length >= 2 && cr(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  return [...half(pts), ...half(pts.reverse())].flat();
}

const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export class SurfaceField {
  readonly land: PolyMask;
  private coverIdx: PolyIndex<RoadData['cover'][number]> | null = null;
  get cover() { return (this.coverIdx ??= new PolyIndex(this.data.cover, this.data.coverage, 32)); }
  private waterIdx: PolyIndex<RoadData['water'][number]> | null = null;
  private grid: FlatGrid;
  private seg: Float64Array;
  private own: Int32Array;
  private typ: Uint8Array;
  private road: Float64Array; // per edge: half, walkL, walkR, median
  private gcode: Uint8Array;
  private inner: Uint8Array;
  private hulls: Hull[] = [];
  private hgrid: FlatGrid;
  private nSeg = 0;
  // scratch candidates
  private cy = new Float64Array(64); private cw = new Float64Array(64); private cs = new Int32Array(64); private ct = new Float64Array(64); private cl = new Float64Array(64); 
  private ck = new Uint8Array(64);
  private cu = new Float64Array(64);
  readonly out: SurfaceHit = { y: 0, kind: 'paved', offroad: 0, edge: -1, junction: -1, walk: -1, lat: 0, s: 0, grade: 'ground', nx: 0, ny: 1, nz: 0 };

  constructor(readonly data: RoadData) {
    this.land = new PolyMask(data.land);
    const E = data.edges;
    this.road = new Float64Array(E.length * 4); this.gcode = new Uint8Array(E.length); this.inner = new Uint8Array(E.length);
    for (const j of data.junctions) for (const i of j.inner) this.inner[i] = 1;
    let total = 0;
    for (const e of E) total += e.cum.length;
    const walks = data.walks.filter((w) => w.owner !== 'none' && (w.grade === 'elevated' || w.owner !== 'surface'));
    for (const w of walks) total += w.pts.length / 3;
    this.seg = new Float64Array(total * S); this.own = new Int32Array(total); this.typ = new Uint8Array(total);
    this.grid = FlatGrid.forRect(data.coverage, 16);
    const add = (p: number[], k: number, s0: number, len: number, owner: number, type: number, reach: number, half = 0) => {
      const i = k * 3, id = this.nSeg++, o = id * S, A = this.seg;
      const ex = p[i + 3] - p[i], ez = p[i + 5] - p[i + 2], l2 = ex * ex + ez * ez;
      if (l2 < 1e-8) { this.nSeg--; return; }
      A[o] = p[i]; A[o + 1] = p[i + 2]; A[o + 2] = p[i + 1]; A[o + 3] = ex; A[o + 4] = ez; A[o + 5] = p[i + 4] - p[i + 1];
      A[o + 6] = 1 / l2; A[o + 7] = Math.sqrt(l2); A[o + 8] = s0; A[o + 9] = half; A[o + 11] = len;
      this.own[id] = owner; this.typ[id] = type;
      this.grid.add(Math.min(p[i], p[i + 3]) - reach, Math.min(p[i + 2], p[i + 5]) - reach, Math.max(p[i], p[i + 3]) + reach, Math.max(p[i + 2], p[i + 5]) + reach, id);
    };
    for (const e of E) {
      const o = e.id * 4, half = e.width / 2, g = GRADE_CODE[e.grade];
      this.gcode[e.id] = g;
      const med = e.twin >= 0 && g !== G_TUNNEL && (g === G_GROUND || e.median <= DECK_MEDIAN) ? Math.min(e.median, 12) : 0;
      this.road[o] = half; this.road[o + 1] = e.walkL; this.road[o + 2] = med > 0.3 ? -(med / 2 + 0.5) : e.walkR; this.road[o + 3] = med;
      const reach = half + Math.max(e.walkL, e.walkR, med / 2 + 0.5) + (g === G_GROUND || g === G_SOLID_UP ? BLEND : 0.5);
      for (let k = 0; k < e.cum.length - 1; k++) add(e.pts, k, e.cum[k], e.cum[k + 1] - e.cum[k], e.id, ROAD, reach);
    }
    for (const w of walks) {
      let s0 = 0;
      const h = Math.max(0.8, w.width / 2);
      for (let k = 0; k + 1 < w.pts.length / 3; k++) {
        const i = k * 3, l = Math.hypot(w.pts[i + 3] - w.pts[i], w.pts[i + 5] - w.pts[i + 2]);
        add(w.pts, k, s0, l, w.id, w.grade === 'elevated' ? FOOT : WALK, h, h);
        s0 += l;
      }
    }
    this.grid.finish();
    this.hgrid = FlatGrid.forRect(data.coverage, 32);
    for (const j of data.junctions) {
      const ring = j.outline ?? junctionHull(data, j);
      if (ring.length < 6 || Math.abs(signedArea(ring)) < 1) continue;
      const bb = bbox(ring), codes = j.arms.map((a) => this.gcode[data.edges[a.edge].id]);
      this.hgrid.add(bb.minX, bb.minZ, bb.maxX, bb.maxZ, this.hulls.length);
      this.hulls.push({ ring: Float64Array.from(ring), y: j.arms.reduce((s, a) => s + a.y, 0) / j.arms.length, bb, id: j.id, high: codes.some((c) => c === G_DECK), low: codes.some((c) => c === G_TRENCH || c === G_TUNNEL) && j.y < this.terrain(j.x, j.z) - 1 });
    }
    this.hgrid.finish();
    this.stacked = new Uint8Array(data.junctions.length);
    for (const h of this.hulls) if (h.high || h.low) this.stacked[h.id] = 1;
  }
  private stacked: Uint8Array;
  private lastWalk = -1;
  stackedHull(j: number) { return this.stacked[j] === 1; }

  /** Replace `out` with the bare terrain or walk under (x, z). */
  fillBase(x: number, z: number, y: number, groundOnly = false) { return this.fillGround(x, z, y, groundOnly, groundOnly ? -1 : this.lastWalk, -1, 0); }

  /** Fill out.edge, s and lat for one edge near (x, z). */
  locate(edge: number, x: number, z: number) {
    const o = this.out, c = this.grid.cell(x, z), A = this.seg;
    o.edge = edge; o.s = 0; o.lat = 0;
    if (edge < 0 || c < 0) return;
    let best = Infinity;
    for (let q = this.grid.offsets[c]; q < this.grid.offsets[c + 1]; q++) {
      const id = this.grid.ids[q];
      if (this.typ[id] !== ROAD || this.own[id] !== edge) continue;
      const k = id * S, px = x - A[k], pz = z - A[k + 1];
      const t = Math.max(0, Math.min(1, (px * A[k + 3] + pz * A[k + 4]) * A[k + 6]));
      const dx = px - A[k + 3] * t, dz = pz - A[k + 4] * t, d = dx * dx + dz * dz;
      if (d < best) { best = d; o.s = A[k + 8] + A[k + 11] * t; o.lat = (px * A[k + 4] - pz * A[k + 3]) / A[k + 7]; }
    }
  }

  terrain(x: number, z: number) { return sampleHeight(this.data.terrain, x, z); }
  isLand(x: number, z: number) { return this.land.test(x, z); }
  inBounds(x: number, z: number) { const c = this.data.coverage; return x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ; }

  waterY(x: number, z: number) {
    this.waterIdx ??= new PolyIndex(this.data.water.filter((w) => w.cutsLand && w.y != null && Math.abs(w.y - this.data.waterY) > 0.05), this.data.coverage, 64);
    if (!this.waterIdx.items.length) return this.data.waterY;
    return this.waterIdx.at(x, z)?.y ?? this.data.waterY;
  }

  /** Outward reach of the constructed surface on one side (positive metres from centreline). */
  reach(e: RoadEdge, side: 1 | -1) { const o = e.id * 4; return this.road[o] + Math.abs(this.road[o + (side > 0 ? 1 : 2)]); }

  /**
   * Highest surface at or below `limit`. Writes into the shared `out`; returns false over water with nothing above it.
   * With groundOnly, skips decks and anything depressed (used for the visible terrain).
   */
  query(x: number, z: number, limit: number, groundOnly = false, foot = true, hardKerb = false): boolean {
    const A = this.seg, R = this.road;
    let n = 0, onWalk = -1, suppress = false, cut = -Infinity;
    let bestGround = -1, bestGd = Infinity;
    let ter = 0, terKnown = false;
    const c = this.grid.cell(x, z);
    if (c >= 0) {
      const st = this.grid.offsets, ids = this.grid.ids;
      for (let q = st[c], end = st[c + 1]; q < end; q++) {
        const id = ids[q], o = id * S;
        const px = x - A[o], pz = z - A[o + 1], ex = A[o + 3], ez = A[o + 4];
        let t = (px * ex + pz * ez) * A[o + 6];
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = px - ex * t, qz = pz - ez * t, d2 = qx * qx + qz * qz, type = this.typ[id], owner = this.own[id];
        if (type !== ROAD) {
          const h = A[o + 9];
          if (d2 > h * h || groundOnly) continue;
          if (type === WALK) { onWalk = owner; continue; }
          if (!foot || n >= 60) continue;
          const y = A[o + 2] + A[o + 5] * t;
          if (y > limit) continue;
          this.put(n++, id, y, t, 0, 1, 4);
          continue;
        }
        const r = owner * 4, half = R[r], g = this.gcode[owner];
        if (groundOnly && (g === G_DECK || g === G_TRENCH || g === G_TUNNEL)) continue;
        const invL = 1 / A[o + 7], lat = (px * ez - pz * ex) * invL;
        let sideW = lat >= 0 ? R[r + 1] : R[r + 2];
        const isMed = sideW < 0; if (isMed) sideW = -sideW;
        const inner = this.inner[owner] === 1;
        if (inner) sideW = 0;
        const outer = half + sideW, far = outer + (g === G_GROUND || g === G_SOLID_UP ? BLEND : 0);
        if (d2 > far * far) continue;
        const d = Math.sqrt(d2), y0 = A[o + 2] + A[o + 5] * t, out = d - half;
        let y = y0, kind = 0;
        if (out > -0.3 && sideW > 0) {
          y = y0 + KERB_HEIGHT * (hardKerb ? (out > 0 ? 1 : 0) : ease((out + 0.3) / KERB_RUN));
          if (out > 0) kind = isMed ? 3 : 2;
        }
        if (g === G_GROUND && d > outer) {
          if (!terKnown) { ter = this.terrain(x, z); terKnown = true; }
          const w = ease((d - outer) / BLEND);
          y += (ter - y) * w;
          if (d - outer >= bestGd || ter > limit + 0.01 && y > limit) continue;
          if (y > limit) continue;
          bestGd = d - outer;
          if (bestGround < 0) { bestGround = n++; }
          this.put(bestGround, id, y, t, lat, 0, 5);
          continue;
        }
        if (g === G_SOLID_UP && d > outer) {
          // Ramps: low edges feather out, high ones end at a retaining wall
          if (!terKnown) { ter = this.terrain(x, z); terKnown = true; }
          if (y0 - ter > 1.2) continue;
          y += (ter - y) * ease((d - outer) / BLEND);
          if (y > limit || d - outer >= bestGd) continue;
          bestGd = d - outer;
          if (bestGround < 0) bestGround = n++;
          this.put(bestGround, id, y, t, lat, 0, 5);
          continue;
        }
        if (g === G_TRENCH || g === G_TUNNEL) {
          if (!terKnown) { ter = this.terrain(x, z); terKnown = true; }
          if (g === G_TRENCH || y0 > ter - 6.5) { if (y0 <= limit) suppress = true; if (d <= half && y0 > cut) cut = y0; }
        }
        // carriageways just above the limit still take part when overlapping decks are merged
        if ((y > limit && (kind !== 0 || y > limit + MERGE)) || n >= 60) continue;
        // weight favours the carriageway whose centre is relatively closest
        const u = d / half;
        const wgt = kind === 0 ? 1 / (0.2 + u * u) : 0.8 / (1 + out);
        // one candidate per edge
        let dup = -1;
        for (let i = 0; i < n; i++) if (i !== bestGround && this.ck[i] !== 4 && this.own[this.cs[i]] === owner) { dup = i; break; }
        if (dup >= 0) {
          const was = this.cy[dup] > limit;
          if (was === y > limit ? wgt > this.cw[dup] : was) { this.put(dup, id, y, t, lat, wgt, kind); this.cu[dup] = u; }
          continue;
        }
        this.cu[n] = u;
        this.put(n++, id, y, t, lat, wgt, kind);
      }
    }
    // junction fill
    let hull: Hull | null = null;
    const hc = this.hgrid.cell(x, z);
    if (hc >= 0) {
      const st = this.hgrid.offsets, ids = this.hgrid.ids;
      for (let q = st[hc]; q < st[hc + 1]; q++) {
        const h = this.hulls[ids[q]];
        if (x < h.bb.minX || x > h.bb.maxX || z < h.bb.minZ || z > h.bb.maxZ) continue;
        if ((groundOnly && (h.high || h.low)) || h.y > limit + 0.6) continue;
        if (!inside(h.ring, x, z)) continue;
        if (!hull || h.y > hull.y) hull = h;
      }
    }
    // top candidate
    let top = -1;
    if (cut > -Infinity) {
      // At-grade verges, medians and fringes must not reach over an open cutting.
      for (let i = 0; i < n; i++) {
        if (i === bestGround || this.cy[i] <= cut + 0.3) continue;
        const og = this.ck[i] === 4 ? G_DECK : this.gcode[this.own[this.cs[i]]];
        if (this.ck[i] >= 2 || (og === G_GROUND && this.cy[i] - cut < 3)) this.ck[i] = 9;
      }
      if (hull && !hull.low && !hull.high && hull.y > cut + 0.3 && hull.y - cut < 3) hull = null;
    }
    if (n > 1) {
      // Verges, medians and footbridge ramps must not hang over another carriageway.
      for (let i = 0; i < n; i++) {
        if (i === bestGround || this.ck[i] < 2 || this.ck[i] > 4) continue;
        for (let q = 0; q < n; q++) if (q !== bestGround && this.ck[q] === 0 && this.cy[i] - this.cy[q] > 0.35 && this.cy[i] - this.cy[q] < HEADROOM) { this.ck[i] = 9; break; }
      }
    }
    this.lastWalk = onWalk;
    for (let i = 0; i < n; i++) if (i !== bestGround && this.ck[i] !== 9 && this.cy[i] <= limit && (top < 0 || this.cy[i] > this.cy[top])) top = i;
    let merged = NaN, lead = -1;
    if (top >= 0 && n > 1 && this.ck[top] === 0) {
      // Two carriageways overlapping within body height: blend them independently of `limit`.
      let hi = this.cy[top], lo = hi;
      for (let i = 0; i < n; i++) if (i !== bestGround && this.ck[i] === 0 && this.cy[i] > hi && this.cy[i] - this.cy[top] < MERGE) hi = this.cy[i];
      for (let i = 0; i < n; i++) if (i !== bestGround && this.ck[i] === 0 && this.cy[i] < lo && hi - this.cy[i] < MERGE) lo = this.cy[i];
      if (hi - lo > SAME) {
        let sw = 0, sy = 0, bw = -1;
        for (let i = 0; i < n; i++) {
          if (i === bestGround || this.ck[i] !== 0 || this.cy[i] < lo || this.cy[i] > hi) continue;
          const f = 1 - this.cu[i] * this.cu[i], w = f * f + 1e-4;
          sw += w; sy += w * this.cy[i];
          if (w > bw) { bw = w; lead = i; }
        }
        merged = sy / sw;
        if (merged > limit) {
          // The blended deck is out of reach; nothing of this pair is drivable here.
          for (let i = 0; i < n; i++) if (i !== bestGround && this.cy[i] >= lo - 0.5) this.ck[i] = 9;
          if (hull && Math.abs(hull.y - merged) < MERGE) hull = null;
          merged = NaN; lead = -1; top = -1;
          for (let i = 0; i < n; i++) if (i !== bestGround && this.ck[i] !== 9 && this.cy[i] <= limit && (top < 0 || this.cy[i] > this.cy[top])) top = i;
        } else top = lead;
      }
    }
    for (let i = 0; i < n; i++) if (i !== bestGround && this.cy[i] > limit) this.ck[i] = 9;
    if (!terKnown) ter = this.terrain(x, z);
    let base = bestGround >= 0 ? this.cy[bestGround] : ter;
    if (hull && hull.low && hull.y <= limit + 0.6) suppress = true;
    const hasBase = !suppress && (groundOnly || this.land.test(x, z)) && base <= limit;

    // a road we stand on beats terrain that pokes slightly above it
    if (hull && (top < 0 || hull.y > (lead >= 0 ? merged : this.cy[top]) + SAME) && hull.y <= limit) {
      if (top >= 0 || !hasBase || hull.y > base - 1.5) {
        const near = Math.min(limit, this.nearestY(x, z, hull.y));
        return this.fill(near, 'junction', 0, -1, hull.id, -1, 0, 0, 0, 0, hull.high ? 'elevated' : 'ground');
      }
    }
    if (top >= 0 && (!hasBase || this.cy[top] > ter - 2.5 || this.cy[top] > base - 2.5)) {
      const ty = this.cy[top];
      let sw = 0, sy = 0, bi = top;
      // choose the dominant candidate in this level; footbridges only win when alone
      let dom = -1;
      for (let i = 0; i < n; i++) {
        if (i === bestGround || this.ck[i] === 9 || this.cy[i] < ty - SAME) continue;
        if (this.ck[i] !== 4 && (dom < 0 || this.cw[i] > this.cw[dom])) dom = i;
      }
      if (dom >= 0 && (this.ck[dom] === 0 || ty - this.cy[dom] < 0.4)) bi = dom;
      if (lead >= 0) bi = lead;
      for (let i = 0; i < n; i++) {
        if (i === bestGround || this.ck[i] === 9 || Math.abs(this.cy[i] - this.cy[bi]) > SAME || (this.ck[i] === 4) !== (this.ck[bi] === 4)) continue;
        sw += this.cw[i]; sy += this.cw[i] * this.cy[i];
      }
      let y = lead >= 0 ? merged : sy / sw;
      const id = this.cs[bi], o = id * S, owner = this.own[id], s = A[o + 8] + A[o + 11] * this.ct[bi];
      const slope = A[o + 5] / (A[o + 7] * A[o + 7]);
      const k = this.ck[bi];
      if (k === 4) { const w = this.data.walks[owner]; return this.fill(y, 'footbridge', 0, w.edge ?? -1, -1, owner, 0, s, A[o + 3] * slope, A[o + 4] * slope, 'elevated'); }
      const e = this.data.edges[owner];
      if (hull && Math.abs(hull.y - y) < 1.5) {
        if (k !== 0) { y -= Math.max(0, Math.min(KERB_HEIGHT, y - (A[o + 2] + A[o + 5] * this.ct[bi]))); }
        return this.fill(y, 'junction', 0, owner, hull.id, -1, this.cl[bi], s, A[o + 3] * slope, A[o + 4] * slope, e.grade);
      }
      return this.fill(y, k === 0 ? 'road' : k === 2 ? 'sidewalk' : 'median', k === 3 && this.road[owner * 4 + 3] > 2 ? 0.3 : 0, owner, -1, -1, this.cl[bi], s, A[o + 3] * slope, A[o + 4] * slope, e.grade);
    }
    if (!hasBase) {
      return false;
    }
    if (bestGround < 0) base = ter;
    return this.fillGround(x, z, base, groundOnly, onWalk, bestGround >= 0 ? this.own[this.cs[bestGround]] : -1, bestGround >= 0 ? this.cl[bestGround] : 0);
  }

  private fillGround(x: number, z: number, base: number, groundOnly: boolean, onWalk: number, edge: number, lat: number) {
    if (groundOnly) { this.out.y = base; this.out.kind = 'paved'; this.out.edge = -1; this.out.junction = -1; this.out.grade = 'ground'; this.out.lat = 0; this.out.s = 0; this.out.offroad = 0; return true; }
    let kind: SurfaceKind = 'paved', off = 0.1;
    if (onWalk >= 0) { kind = 'walk'; off = 0; }
    else { const cv = this.cover.at(x, z); if (cv) { const m = COVER[cv.kind]; if (m) { kind = m[0]; off = m[1]; } } }
    const gx = (this.terrain(x + 2, z) - this.terrain(x - 2, z)) / 4, gz = (this.terrain(x, z + 2) - this.terrain(x, z - 2)) / 4;
    return this.fill(base, kind, off, edge, -1, onWalk, lat, 0, gx, gz, 'ground');
  }

  /** Heights of the carriageways and junction plates under (x, z), written to `out`; returns the count. */
  decksAt(x: number, z: number, inset: number, skip: number, out: number[]): number {
    const A = this.seg, c = this.grid.cell(x, z);
    let n = 0;
    if (c >= 0) for (let q = this.grid.offsets[c]; q < this.grid.offsets[c + 1]; q++) {
      const id = this.grid.ids[q];
      if (this.typ[id] !== ROAD || this.own[id] === skip) continue;
      const o = id * S, R = this.road[this.own[id] * 4] - inset;
      if (R <= 0) continue;
      const px = x - A[o], pz = z - A[o + 1], raw = (px * A[o + 3] + pz * A[o + 4]) * A[o + 6];
      const t = raw < 0 ? 0 : raw > 1 ? 1 : raw, dx = px - A[o + 3] * t, dz = pz - A[o + 4] * t;
      if (dx * dx + dz * dz < R * R) out[n++] = A[o + 2] + A[o + 5] * t;
    }
    const hc = this.hgrid.cell(x, z);
    if (hc >= 0) for (let q = this.hgrid.offsets[hc]; q < this.hgrid.offsets[hc + 1]; q++) {
      const h = this.hulls[this.hgrid.ids[q]];
      if (x >= h.bb.minX && x <= h.bb.maxX && z >= h.bb.minZ && z <= h.bb.maxZ && inside(h.ring, x, z)) out[n++] = h.y;
    }
    return n;
  }

  /** Nearest other carriageway whose surface lies within `reach` beyond its kerb and `dy` of height y, or -1. */
  carriagewayNear(x: number, z: number, y: number, reach: number, dy: number, skip = -1): number {
    const c = this.grid.cell(x, z), A = this.seg;
    if (c < 0) return -1;
    for (let q = this.grid.offsets[c]; q < this.grid.offsets[c + 1]; q++) {
      const id = this.grid.ids[q];
      if (this.typ[id] !== ROAD || this.own[id] === skip) continue;
      const o = id * S, px = x - A[o], pz = z - A[o + 1], raw = (px * A[o + 3] + pz * A[o + 4]) * A[o + 6];
      const t = raw < 0 ? 0 : raw > 1 ? 1 : raw;
      const dx = px - A[o + 3] * t, dz = pz - A[o + 4] * t, R = this.road[this.own[id] * 4] + reach;
      if (R > 0 && dx * dx + dz * dz < R * R && Math.abs(A[o + 2] + A[o + 5] * t - y) < dy) return this.own[id];
    }
    return -1;
  }

  private nearestY(x: number, z: number, ref: number) {
    // inverse-distance blend of nearby centrelines at this level
    const c = this.grid.cell(x, z), A = this.seg;
    if (c < 0) return ref;
    let sw = 1e-3, sy = ref * 1e-3;
    for (let q = this.grid.offsets[c]; q < this.grid.offsets[c + 1]; q++) {
      const id = this.grid.ids[q];
      if (this.typ[id] !== ROAD) continue;
      const o = id * S, px = x - A[o], pz = z - A[o + 1];
      const t = Math.max(0, Math.min(1, (px * A[o + 3] + pz * A[o + 4]) * A[o + 6]));
      const y = A[o + 2] + A[o + 5] * t;
      if (Math.abs(y - ref) > 1.5) continue;
      const dx = px - A[o + 3] * t, dz = pz - A[o + 4] * t, w = 1 / (1 + dx * dx + dz * dz);
      sw += w; sy += w * y;
    }
    return sy / sw;
  }

  private put(i: number, id: number, y: number, t: number, lat: number, w: number, k: number) {
    this.cs[i] = id; this.cy[i] = y; this.ct[i] = t; this.cl[i] = lat; this.cw[i] = w; this.ck[i] = k;
  }
  private fill(y: number, kind: SurfaceKind, off: number, edge: number, j: number, walk: number, lat: number, s: number, gx: number, gz: number, grade: Grade) {
    const o = this.out, l = Math.sqrt(gx * gx + gz * gz + 1);
    o.y = y; o.kind = kind; o.offroad = off; o.edge = edge; o.junction = j; o.walk = walk; o.lat = lat; o.s = s; o.grade = grade;
    o.nx = -gx / l; o.ny = 1 / l; o.nz = -gz / l;
    return true;
  }

  /** All distinct surface heights at a point, highest first. */
  levels(x: number, z: number): number[] {
    const out: number[] = [];
    let lim = Infinity;
    for (let i = 0; i < 8 && this.query(x, z, lim); i++) { out.push(this.out.y); lim = this.out.y - 1.5; }
    return out;
  }

  /** Surface closest to an approximate height. */
  closest(x: number, z: number, y: number, foot = true): boolean {
    const above = this.query(x, z, y + 3, false, foot) ? this.out.y : NaN;
    if (!Number.isNaN(above) && above <= y + 0.3) return true;
    const below = Number.isNaN(above) ? y + 50 : y - 0.01;
    const had = this.query(x, z, below, false, foot);
    if (Number.isNaN(above)) return had;
    if (had && Math.abs(this.out.y - y) < Math.abs(above - y)) return true;
    return this.query(x, z, y + 3, false, foot);
  }

  /** Nearest centreline by distance within roughly 25 m using the fast grid; returns edge id or -1. Fills out.s/lat/y. */
  nearEdge(x: number, z: number, y = NaN, margin = Infinity): number {
    const c = this.grid.cell(x, z);
    if (c < 0) return -1;
    const A = this.seg;
    let best = Infinity, res = -1;
    for (let q = this.grid.offsets[c]; q < this.grid.offsets[c + 1]; q++) {
      const id = this.grid.ids[q];
      if (this.typ[id] !== ROAD) continue;
      const o = id * S, px = x - A[o], pz = z - A[o + 1];
      let t = (px * A[o + 3] + pz * A[o + 4]) * A[o + 6];
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = px - A[o + 3] * t, dz = pz - A[o + 4] * t, d = Math.sqrt(dx * dx + dz * dz), owner = this.own[id];
      if (d > this.road[owner * 4] + margin) continue;
      const yy = A[o + 2] + A[o + 5] * t;
      if (y === y && Math.abs(yy - y) > 3) continue;
      const score = d - this.road[owner * 4];
      if (score < best) { best = score; res = owner; this.out.s = A[o + 8] + A[o + 11] * t; this.out.lat = (px * A[o + 4] - pz * A[o + 3]) / A[o + 7]; this.out.y = yy; }
    }
    return res;
  }
  hullAt(x: number, z: number, y = NaN): number {
    const hc = this.hgrid.cell(x, z);
    if (hc < 0) return -1;
    for (let q = this.hgrid.offsets[hc]; q < this.hgrid.offsets[hc + 1]; q++) {
      const h = this.hulls[this.hgrid.ids[q]];
      if ((y !== y || Math.abs(h.y - y) < 3) && x >= h.bb.minX && x <= h.bb.maxX && z >= h.bb.minZ && z <= h.bb.maxZ && inside(h.ring, x, z)) return h.id;
    }
    return -1;
  }
  get hullList(): readonly { ring: Float64Array; y: number; id: number; high: boolean; low: boolean; bb: Rect }[] { return this.hulls; }
}

function inside(r: Float64Array, x: number, z: number) {
  let c = false;
  for (let i = 0, n = r.length, j = n - 2; i < n; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c;
  return c;
}
