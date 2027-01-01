// Allocation-light spatial helpers for hot queries.
import { bbox, inRing } from '../kit/geom';
import type { Poly, Rect } from '../kit/types';

/** Flat CSR grid of integer ids. Build once with `add` calls then `finish`. */
export class FlatGrid {
  readonly nx: number; readonly nz: number;
  private start: Int32Array;
  private items: Int32Array = new Int32Array(0);
  private pending: number[] = [];
  constructor(readonly x0: number, readonly z0: number, w: number, h: number, readonly size = 16) {
    this.nx = Math.max(1, Math.ceil(w / size)); this.nz = Math.max(1, Math.ceil(h / size));
    this.start = new Int32Array(this.nx * this.nz + 1);
  }
  static forRect(r: Rect, size = 16, pad = 64) { return new FlatGrid(r.minX - pad, r.minZ - pad, r.maxX - r.minX + 2 * pad, r.maxZ - r.minZ + 2 * pad, size); }
  private cx(x: number) { return Math.min(this.nx - 1, Math.max(0, Math.floor((x - this.x0) / this.size))); }
  private cz(z: number) { return Math.min(this.nz - 1, Math.max(0, Math.floor((z - this.z0) / this.size))); }
  add(minX: number, minZ: number, maxX: number, maxZ: number, id: number) {
    const i0 = this.cx(minX), i1 = this.cx(maxX), j0 = this.cz(minZ), j1 = this.cz(maxZ);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const c = j * this.nx + i; this.start[c + 1]++; this.pending.push(c, id); }
  }
  finish() {
    for (let c = 0; c < this.nx * this.nz; c++) this.start[c + 1] += this.start[c];
    const fill = this.start.slice();
    this.items = new Int32Array(this.pending.length / 2);
    for (let k = 0; k < this.pending.length; k += 2) this.items[fill[this.pending[k]]++] = this.pending[k + 1];
    this.pending = [];
    return this;
  }
  get ids() { return this.items; }
  get offsets() { return this.start; }
  /** Cell index or -1 outside. */
  cell(x: number, z: number) {
    const i = Math.floor((x - this.x0) / this.size), j = Math.floor((z - this.z0) / this.size);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i;
  }
  /** Visit ids in cells overlapping the box (may repeat). */
  each(minX: number, minZ: number, maxX: number, maxZ: number, fn: (id: number) => void) {
    const i0 = this.cx(minX), i1 = this.cx(maxX), j0 = this.cz(minZ), j1 = this.cz(maxZ);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const c = j * this.nx + i;
      for (let k = this.start[c]; k < this.start[c + 1]; k++) fn(this.items[k]);
    }
  }
}

/** Even-odd membership in a set of polygons, with edges bucketed by horizontal rows. */
export class PolyMask {
  private segs: Float64Array;
  private start: Int32Array;
  private idx: Int32Array;
  private minZ: number;
  private rows: number;
  private cells: Uint8Array;
  private cnx: number; private cnz: number;
  readonly bb: Rect;
  private static ROW = 8;
  private static CELL = 16;
  constructor(polys: Poly[]) {
    const seg: number[] = [];
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (const p of polys) for (const r of [p.ring, ...p.holes]) for (let i = 0, n = r.length; i < n; i += 2) {
      const j = (i + 2) % n;
      seg.push(r[i], r[i + 1], r[j], r[j + 1]);
      minX = Math.min(minX, r[i]); maxX = Math.max(maxX, r[i]); minZ = Math.min(minZ, r[i + 1]); maxZ = Math.max(maxZ, r[i + 1]);
    }
    if (!seg.length) minX = minZ = maxX = maxZ = 0;
    this.bb = { minX, minZ, maxX, maxZ };
    this.segs = Float64Array.from(seg);
    const R = PolyMask.ROW;
    this.minZ = minZ; this.rows = Math.max(1, Math.floor((maxZ - minZ) / R) + 1);
    const start = new Int32Array(this.rows + 1), count = seg.length / 4;
    const span = (s: number) => { const a = seg[s * 4 + 1], b = seg[s * 4 + 3]; return [Math.floor((Math.min(a, b) - minZ) / R), Math.floor((Math.max(a, b) - minZ) / R)]; };
    for (let s = 0; s < count; s++) { const [a, b] = span(s); for (let k = a; k <= b; k++) start[k + 1]++; }
    for (let k = 0; k < this.rows; k++) start[k + 1] += start[k];
    const fill = start.slice(); this.idx = new Int32Array(start[this.rows]); this.start = start;
    for (let s = 0; s < count; s++) { const [a, b] = span(s); for (let k = a; k <= b; k++) this.idx[fill[k]++] = s * 4; }
    // coarse cache: 0 empty, 1 full, 2 boundary
    const C = PolyMask.CELL;
    this.cnx = Math.floor((maxX - minX) / C) + 1; this.cnz = Math.floor((maxZ - minZ) / C) + 1;
    this.cells = new Uint8Array(this.cnx * this.cnz);
    for (let s = 0; s < count; s++) {
      const ax = seg[s * 4], az = seg[s * 4 + 1], bx = seg[s * 4 + 2], bz = seg[s * 4 + 3];
      const n = Math.ceil(Math.hypot(bx - ax, bz - az) / (C / 4)) + 1;
      for (let k = 0; k <= n; k++) {
        const i = Math.floor((ax + ((bx - ax) * k) / n - minX) / C), j = Math.floor((az + ((bz - az) * k) / n - minZ) / C);
        this.cells[j * this.cnx + i] = 2;
      }
    }
    if (count) for (let j = 0; j < this.cnz; j++) {
      const xs = this.crossings(minZ + (j + 0.5) * C).sort((a, b) => a - b);
      let q = 0;
      for (let i = 0; i < this.cnx; i++) {
        const x = minX + (i + 0.5) * C;
        while (q < xs.length && xs[q] <= x) q++;
        if (!this.cells[j * this.cnx + i]) this.cells[j * this.cnx + i] = q & 1;
      }
    }
  }
  private crossings(z: number) {
    const out: number[] = [], row = Math.floor((z - this.minZ) / PolyMask.ROW);
    if (row < 0 || row >= this.rows) return out;
    const S = this.segs;
    for (let k = this.start[row]; k < this.start[row + 1]; k++) {
      const i = this.idx[k], az = S[i + 1], bz = S[i + 3];
      if (az > z !== bz > z) out.push(S[i] + ((S[i + 2] - S[i]) * (z - az)) / (bz - az));
    }
    return out;
  }
  test(x: number, z: number): boolean {
    const b = this.bb;
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) return false;
    const c = this.cells[Math.floor((z - b.minZ) / PolyMask.CELL) * this.cnx + Math.floor((x - b.minX) / PolyMask.CELL)];
    if (c < 2) return c === 1;
    const S = this.segs, row = Math.floor((z - this.minZ) / PolyMask.ROW);
    let inside = false;
    for (let k = this.start[row]; k < this.start[row + 1]; k++) {
      const i = this.idx[k], az = S[i + 1], bz = S[i + 3];
      if (az > z !== bz > z && x < S[i] + ((S[i + 2] - S[i]) * (z - az)) / (bz - az)) inside = !inside;
    }
    return inside;
  }
}

/** Bounding-box accelerated lookup over many (possibly overlapping) polygons. Smallest area first on ties. */
export class PolyIndex<T extends Poly> {
  private grid: FlatGrid;
  readonly items: { p: T; r: Rect; area: number }[];
  constructor(list: readonly T[], bounds: Rect, cell = 32) {
    this.items = list.map((p) => { const r = bbox(p.ring); return { p, r, area: (r.maxX - r.minX) * (r.maxZ - r.minZ) }; }).sort((a, b) => a.area - b.area);
    this.grid = FlatGrid.forRect(bounds, cell);
    this.items.forEach((it, i) => { if (Number.isFinite(it.r.minX)) this.grid.add(it.r.minX, it.r.minZ, it.r.maxX, it.r.maxZ, i); });
    this.grid.finish();
  }
  at(x: number, z: number, filter?: (p: T) => boolean): T | null {
    const c = this.grid.cell(x, z);
    if (c < 0) return null;
    const st = this.grid.offsets, ids = this.grid.ids;
    for (let k = st[c]; k < st[c + 1]; k++) {
      const { p, r } = this.items[ids[k]];
      if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
      if (filter && !filter(p)) continue;
      if (inRing(p.ring, x, z) && !(p.holes.length && p.holes.some((h) => inRing(h, x, z)))) return p;
    }
    return null;
  }
}
