import type { City } from '../kit/city';
import type { Clearance } from '../kit/clearance';
import { bbox, Grid, inRing, rectsOverlap } from '../kit/geom';
import type { Lod } from '../kit/layer';
import type { MeshBuilder } from '../kit/mesh';
import type { Flat2, Grade, Rect, RoadEdge } from '../kit/types';
import { addPoly, addRing, corridorRings, decompose, gather, stripRing, type Edge, type Trap } from './clip';
import { hasBay, PRECINCTS, precinctUV, touchesCorridor } from './precincts';
import { M, mat, sty } from './surf';

/** Terrain sits this far below the nominal ground so carriageways never z-fight. */
export const DROP = 0.05;
/** Finest lattice spacing; tile borders follow it at every LOD. */
export const FINE = 8;
const SIZE = 256, N = SIZE / FINE;

export interface Hole { ring: Flat2; bb: Rect; kind: 'cut' | 'trench' | 'inset'}

const to2 = (p: number[], a: number, b: number) => { const o: number[] = []; for (let i = a; i <= b; i++) o.push(p[i * 3], p[i * 3 + 2]); return o; };

/** Level (all samples equal) fast path and lowered nodes under sunken at-grade roads. */
export class GroundModel {
  readonly land: Edge[] = [];
  readonly flat: number | null;
  readonly holes = new Grid<Hole>(128);
  /** fine lattice node -> ceiling height */
  private ceil = new Map<number, number>();

  constructor(readonly city: City) {
    const H = city.data.terrain.heights;
    let flat = true;
    for (let i = 1; i < H.length; i++) if (H[i] !== H[0]) { flat = false; break; }
    for (const p of city.data.land) addPoly(this.land, p, 0);
    for (const e of city.data.edges) this.scanRoad(e);
    for (const w of city.data.walks) if (w.grade === 'trench') this.cutTrench(w.pts, w.width / 2 + 0.3, w.grade, false, false);
    this.flat = flat && !this.ceil.size ? H[0] - DROP : null;
  }

  addHole(ring: Flat2, kind: Hole['kind']) {
    const h: Hole = { ring, bb: bbox(ring), kind };
    this.holes.insert(h.bb, h);
  }
  holesIn(r: Rect) { return this.holes.query(r).filter((h) => rectsOverlap(h.bb, r)); }

  /** Global terrain height at a fine lattice node. */
  node(ix: number, iz: number) {
    const y = this.city.ground(ix * FINE, iz * FINE) - DROP;
    if (!this.ceil.size) return y;
    const c = this.ceil.get((ix + 4096) * 8192 + iz + 4096);
    return c !== undefined && c < y ? c : y;
  }

  private scanRoad(e: RoadEdge) {
    const city = this.city, p = e.pts, n = p.length / 3;
    if (e.grade === 'trench' || e.grade === 'tunnel') {
      const open = (k: number) => {
        const nd = city.data.nodes[k];
        return !nd.boundary && nd.edges.some((i) => i !== e.id && city.edge(i).grade !== 'tunnel');
      };
      const hw = e.width / 2 + Math.max(e.walkL, e.walkR) + 0.4;
      this.cutTrench(p, hw, e.grade, open(e.a), open(e.b));
      return;
    }
    if (e.grade === 'elevated' || e.inBuilding) return;
    // at-grade roads that dip below the terrain pull nearby lattice nodes down
    let dips = false;
    for (let i = 0; i < n; i++) if (p[i * 3 + 1] < city.ground(p[i * 3], p[i * 3 + 2]) - 0.02) { dips = true; break; }
    if (!dips) return;
    const reach = e.width / 2 + Math.max(e.walkL, e.walkR) + FINE * 0.75;
    for (let i = 0; i + 1 < n; i++) {
      const ax = p[i * 3], ay = p[i * 3 + 1], az = p[i * 3 + 2], bx = p[i * 3 + 3], by = p[i * 3 + 4], bz = p[i * 3 + 5];
      const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1;
      for (let ix = Math.ceil((Math.min(ax, bx) - reach) / FINE); ix <= Math.floor((Math.max(ax, bx) + reach) / FINE); ix++)
        for (let iz = Math.ceil((Math.min(az, bz) - reach) / FINE); iz <= Math.floor((Math.max(az, bz) + reach) / FINE); iz++) {
          const x = ix * FINE, z = iz * FINE;
          const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2));
          const d = Math.hypot(x - ax - ex * t, z - az - ez * t);
          if (d > reach) continue;
          const ry = ay + (by - ay) * t, g = city.ground(x, z);
          if (ry > g + 0.02 && ay > g) continue;
          if (g - ry > 3) continue;
          const c = ry - DROP, k = (ix + 4096) * 8192 + iz + 4096, o = this.ceil.get(k);
          if (o === undefined || c < o) this.ceil.set(k, c);
        }
    }
  }

  private cutTrench(p: number[], hw: number, grade: Grade, openA: boolean, openB: boolean) {
    const n = p.length / 3;
    const depth = (i: number) => this.city.ground(p[i * 3], p[i * 3 + 2]) - p[i * 3 + 1];
    const ranges: [number, number][] = [];
    if (grade === 'trench') {
      let a = -1;
      for (let i = 0; i < n; i++) {
        const d = depth(i) > 0.25;
        if (d && a < 0) a = Math.max(0, i - 1);
        if (!d && a >= 0) { ranges.push([a, i]); a = -1; }
      }
      if (a >= 0 && a < n - 1) ranges.push([a, n - 1]);
    } else {
      // portal: open the mouth until the roof has cover
      const run = (from: number, dir: number) => {
        let i = from, len = 0;
        while (i + dir >= 0 && i + dir < n) {
          const j = i + dir;
          len += Math.hypot(p[j * 3] - p[i * 3], p[j * 3 + 2] - p[i * 3 + 2]);
          i = j;
          if (depth(i) > 7 && len >= 2) break;
          if (len > 120) break;
        }
        return i;
      };
      if (openA) ranges.push([0, run(0, 1)]);
      if (openB) ranges.push([run(n - 1, -1), n - 1]);
    }
    for (const [a, b] of ranges) {
      if (b <= a) continue;
      // short overlapping chunks stay simple on tight bends
      for (let s = a; s < b; s += 6) {
        const e = Math.min(b, s + 6);
        this.addHole(stripRing(to2(p, Math.max(a, s === a ? a : s - 1), e), hw), 'trench');
      }
    }
  }
}

export function cutHoles(city: City, clear: Clearance, r: Rect, lod: Lod): Hole[] {
  const out: Hole[] = [];
  for (const z of clear.zonesIn(r, 'cut')) {
    const src = z.ring ?? z.path;
    if (!src) continue;
    const b = bbox(src);
    const y = city.ground((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2);
    if ((z.maxY !== undefined && y >= z.maxY) || (z.minY !== undefined && y <= z.minY)) continue;
    if (lod > 0 && Math.max(b.maxX - b.minX, b.maxZ - b.minZ) + 2 * (z.halfWidth ?? 0) < (lod === 1 ? 12 : 40)) continue;
    const rings = z.ring ? [z.ring] : corridorRings(src, z.halfWidth ?? 0);
    for (const ring of rings) { const bb = bbox(ring); if (rectsOverlap(bb, r, 0)) out.push({ ring, bb, kind: 'cut' }); }
  }
  return out;
}

/** Surface and clipping context of one tile. */
export class TileGround {
  readonly edges: Edge[];
  readonly holes: Hole[];
  /** cell size in fine steps (N when the tile is level) */
  readonly k: number;
  readonly level: number | null;
  private hs: Float32Array | null = null;
  private i0: number; private j0: number;

  constructor(readonly model: GroundModel, readonly r: Rect, readonly lod: Lod, clear: Clearance) {
    this.i0 = Math.round(r.minX / FINE); this.j0 = Math.round(r.minZ / FINE);
    this.holes = model.holesIn(r).concat(clear.empty ? [] : cutHoles(model.city, clear, r, lod));
    if (lod === 2) this.holes = this.holes.filter((h) => h.kind !== 'inset');
    this.edges = gather(model.land, r);
    for (const h of this.holes) addRing(this.edges, h.ring, 1, 1);
    if (model.flat !== null) { this.level = model.flat; this.k = N; return; }
    const hs = new Float32Array((N + 1) * (N + 1));
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const y = (hs[j * (N + 1) + i] = model.node(this.i0 + i, this.j0 + j));
      if (y < lo) lo = y; if (y > hi) hi = y;
    }
    if (hi - lo < 0.004) { this.level = lo; this.k = N; return; }
    this.level = null; this.hs = hs;
    const tol = [0.12, 0.5, 1.5][lod];
    let k = [1, 2, 4][lod];
    for (let c = k * 2; c <= 8; c *= 2) { if (this.err(c) > tol) break; k = c; }
    this.k = k;
  }
  private h(i: number, j: number) { return this.hs![j * (N + 1) + i]; }
  private err(c: number) {
    let e = 0;
    for (let j = 0; j < N; j += c) for (let i = 0; i < N; i += c) {
      const a = this.h(i, j), b = this.h(i + c, j), d = this.h(i, j + c), f = this.h(i + c, j + c);
      for (let v = 0; v <= c; v += c >> 2 || 1) for (let u = 0; u <= c; u += c >> 2 || 1) {
        const s = u / c, t = v / c, y = (a * (1 - s) + b * s) * (1 - t) + (d * (1 - s) + f * s) * t;
        e = Math.max(e, Math.abs(y - this.h(i + u, j + v)));
      }
    }
    return e;
  }

  /** Height of the meshed surface at (x, z). Points outside the tile fall back to the lattice. */
  y(x: number, z: number): number {
    if (this.level !== null) {
      if (this.model.flat !== null || (x >= this.r.minX && x <= this.r.maxX && z >= this.r.minZ && z <= this.r.maxZ)) return this.level;
      return this.model.city.ground(x, z) - DROP;
    }
    const fx = (x - this.r.minX) / FINE, fz = (z - this.r.minZ) / FINE;
    if (fx < 0 || fz < 0 || fx > N || fz > N) return this.model.city.ground(x, z) - DROP;
    if (fx === 0 || fz === 0 || fx === N || fz === N) return this.border(fx, fz);
    const k = this.k, i = Math.min(N - k, Math.floor(fx / k) * k), j = Math.min(N - k, Math.floor(fz / k) * k);
    const s = (fx - i) / k, t = (fz - j) / k;
    const a = this.h(i, j), b = this.h(i + k, j), c = this.h(i, j + k), d = this.h(i + k, j + k);
    // same diagonal as emitted quads: a-d
    return s >= t ? a + (b - a) * s + (d - b) * t : a + (c - a) * t + (d - c) * s;
  }
  private border(fx: number, fz: number) {
    const i = Math.min(N - 1, Math.floor(fx)), j = Math.min(N - 1, Math.floor(fz));
    if (fx === 0 || fx === N) return this.h(fx, j) + (this.h(fx, j + 1) - this.h(fx, j)) * (fz - j);
    return this.h(i, fz) + (this.h(i + 1, fz) - this.h(i, fz)) * (fx - i);
  }

  normal(x: number, z: number, o: number[]) {
    if (this.level !== null) { o[0] = 0; o[1] = 1; o[2] = 0; return o; }
    const c = this.model.city, e = FINE;
    const dx = (c.ground(x + e, z) - c.ground(x - e, z)) / (2 * e), dz = (c.ground(x, z + e) - c.ground(x, z - e)) / (2 * e);
    const l = 1 / Math.hypot(dx, 1, dz);
    o[0] = -dx * l; o[1] = l; o[2] = -dz * l;
    return o;
  }

  /** Decompose `clip` (optionally intersected with group-2 edges) following this tile's cells. */
  region(edges: Edge[], b: Rect, both = false): Trap[] {
    const r = this.r, out: Trap[] = [];
    const minX = Math.max(r.minX, b.minX), maxX = Math.min(r.maxX, b.maxX), minZ = Math.max(r.minZ, b.minZ), maxZ = Math.min(r.maxZ, b.maxZ);
    if (minX >= maxX || minZ >= maxZ) return out;
    const all = gather(edges, { minX, maxX, minZ, maxZ });
    if (this.level !== null) return decompose(all, { minX, maxX, minZ, maxZ }, out, both);
    const C = this.k * FINE;
    for (let cz = r.minZ + Math.floor((minZ - r.minZ) / C) * C; cz < maxZ; cz += C) {
      const z0 = Math.max(minZ, cz), z1 = Math.min(maxZ, cz + C);
      const row = gather(all, { minX, maxX, minZ: z0, maxZ: z1 });
      if (!row.length) continue;
      for (let cx = r.minX + Math.floor((minX - r.minX) / C) * C; cx < maxX; cx += C) {
        decompose(row, { minX: Math.max(minX, cx), maxX: Math.min(maxX, cx + C), minZ: z0, maxZ: z1 }, out, both);
      }
    }
    return out;
  }

  private masked: Edge[] | null = null;
  /** Edges restricting an overlay to this tile's visible ground (use with `both`). */
  get mask() { return (this.masked ??= this.edges.map((e) => (e.g === 0 ? { ...e, g: 2 } : e))); }
  inHole(x: number, z: number) {
    for (const h of this.holes) if (x >= h.bb.minX && x <= h.bb.maxX && z >= h.bb.minZ && z <= h.bb.maxZ && inRing(h.ring, x, z)) return true;
    return false;
  }
  nearHole(b: Rect) { for (const h of this.holes) if (rectsOverlap(h.bb, b)) return true; return false; }

  /** Emit trapezoids as up-facing triangles. `uv` maps world -> pattern coordinates. */
  fill(m: MeshBuilder, traps: Trap[], uv: (x: number, z: number, o: number[]) => void = worldUV, conforming = false, lift: number | ((x: number, z: number) => number) = 0) {
    const weld = new Map<number, number>(), nrm = [0, 1, 0], q = [0, 0], r = this.r;
    const vert = (x: number, z: number) => {
      const key = Math.round((x - r.minX) * 2000) * 1048576 + Math.round((z - r.minZ) * 2000);
      let v = weld.get(key);
      if (v === undefined) {
        this.normal(x, z, nrm); uv(x, z, q);
        weld.set(key, (v = m.v(x, this.y(x, z) + (typeof lift === 'number' ? lift : lift(x, z)), z, nrm[0], nrm[1], nrm[2], q[0], q[1])));
      }
      return v;
    };
    const conf = conforming && this.level === null && this.k > 1;
    for (const t of traps) {
      const { l0, r0, l1, r1, z0, z1 } = t;
      if (conf && (z0 === r.minZ || z1 === r.maxZ || (l0 === r.minX && l1 === r.minX) || (r0 === r.maxX && r1 === r.maxX))) {
        // insert fine border samples so neighbouring LODs share the outline
        const poly: number[] = [];
        const side = (ax: number, az: number, bx: number, bz: number) => {
          poly.push(vert(ax, az));
          if (ax === bx && (ax === r.minX || ax === r.maxX)) split(az, bz, (z) => poly.push(vert(ax, z)));
          if (az === bz && (az === r.minZ || az === r.maxZ)) split(ax, bx, (x) => poly.push(vert(x, az)));
        };
        side(l0, z0, l1, z1); side(l1, z1, r1, z1); side(r1, z1, r0, z0); side(r0, z0, l0, z0);
        if (poly.length > 4) {
          const c = vert((l0 + r0 + l1 + r1) / 4, (z0 + z1) / 2);
          for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; if (a !== b) m.tri(c, a, b); }
          continue;
        }
      }
      if (r0 - l0 < 4e-4 && r1 - l1 < 4e-4) continue;
      const a = vert(l0, z0), c = vert(l1, z1), d = vert(r1, z1), b = vert(r0, z0);
      // diagonal a-d, counter-clockwise from above (x right, z down)
      if (c !== d) m.tri(a, c, d);
      if (a !== b) m.tri(a, d, b);
    }
  }

  /** `skip` is ground another builder draws. */
  build(m: MeshBuilder, skip: Flat2 | null = null) {
    mat(m, M.terrain);
    if (this.lod < 2 && touchesCorridor(this.r) && hasBay(this.model.city)) {
      // one grid per precinct; earlier precincts claim their ground first
      const taken = this.edges.slice();
      if (skip) addRing(taken, skip, 1, 1);
      PRECINCTS.forEach((p, i) => {
        if (!rectsOverlap(p.bb, this.r)) return;
        const ed = taken.slice();
        addRing(ed, p.ring, 1, 2);
        mat(m, M.terrain + sty(i + 1), 1, 1, p.ground === 'paved' ? 0.06 : 0);
        this.fill(m, this.region(ed, p.bb, true), (x, z, o) => precinctUV(p, x, z, o), true);
        addRing(taken, p.ring, 1, 1);
      });
      mat(m, M.terrain);
      this.fill(m, this.region(taken, this.r), worldUV, true);
      return;
    }
    this.fill(m, this.region(this.edges, this.r), worldUV, true);
  }
}

function split(a: number, b: number, f: (v: number) => void) {
  if (b > a) for (let v = (Math.floor(a / FINE) + 1) * FINE; v < b; v += FINE) f(v);
  else for (let v = (Math.ceil(a / FINE) - 1) * FINE; v > b; v -= FINE) f(v);
}
const worldUV = (x: number, z: number, o: number[]) => { o[0] = x; o[1] = z; };
