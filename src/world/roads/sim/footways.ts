// Feeds the generated footway layout into the surface field at ground level: from the precomputed
// raster when given, otherwise by sampling kit/footway live (tools and tests).
import type { City } from '../kit/city';
import { footwayAt } from '../kit/footway';
import { FlatGrid } from './spatial';
import { CELL, FOOT_CLASSES, type FootData } from './footdata';
import type { SurfaceField, SurfaceHit, SurfaceKind } from './surface';

/** lattice spacing and tile size of the eased kerb raster */
const STEP = 0.4;
const TILE = 16;
const MARGIN = 0.6;
/** Above this difference between generated and field height the field keeps authority. */
const AGREE = 1.0;

interface Cls { kind: SurfaceKind; off: number }
const PAVING: Cls = { kind: 'sidewalk', off: 0 }, PATH: Cls = { kind: 'walk', off: 0 }, ROAD: Cls = { kind: 'road', off: 0 };
const classes: Cls[] = [ROAD];
const classIx = new Map<string, number>();

function classify(kind: string, mat: string, edge: number): number {
  if (kind === 'road') return 1;
  const key = kind + '|' + mat + (edge < 0 ? '|0' : '');
  let i = classIx.get(key);
  if (i !== undefined) return i;
  const soft = mat.includes('grass') ? 0 : /soil/.test(mat) ? 1 : -1;
  const c: Cls = soft === 0 ? { kind: kind === 'median' || kind === 'island' ? 'median' : 'grass', off: 0.5 }
    : soft === 1 ? { kind: kind === 'median' || kind === 'island' ? 'median' : 'dirt', off: 0.7 }
    : kind === 'median' || kind === 'island' ? { kind: 'median', off: 0 }
    : kind === 'path' || edge < 0 ? PATH : PAVING;
  classes.push(c); classIx.set(key, (i = classes.length));
  return i;
}

interface Tile { raw: Float32Array; cls: Uint8Array; edge: Int32Array; smooth: Float32Array }

export class FootwayLayer {
  private gate: FlatGrid;
  private tiles = new Map<number, Tile>();
  private lastKey = NaN;
  private last: Tile | null = null;
  private keep: SurfaceHit | null = null;
  /** number of eased tiles built so far */
  get built() { return this.count; }
  private count = 0;

  constructor(private city: City, private f: SurfaceField, private baked: FootData | null = null) {
    const d = city.data;
    if (baked) { this.gate = new FlatGrid(0, 0, 1, 1).finish(); return; }
    this.gate = FlatGrid.forRect(d.coverage, 32);
    const mark = (p: number[], pad: number) => {
      for (let i = 0; i + 5 < p.length; i += 3) this.gate.add(Math.min(p[i], p[i + 3]) - pad, Math.min(p[i + 2], p[i + 5]) - pad, Math.max(p[i], p[i + 3]) + pad, Math.max(p[i + 2], p[i + 5]) + pad, 0);
    };
    for (const e of d.edges) if (e.grade === 'ground' || e.grade === 'ramp') mark(e.pts, e.width / 2 + Math.max(8, e.walkL, e.walkR, Math.min(e.median, 14)) + 6);
    for (const w of d.walks) if (w.owner === 'surface') mark(w.pts, w.width + 2);
    for (const h of f.hullList) if (!h.high && !h.low)  this.gate.add(h.bb.minX - 12, h.bb.minZ - 12, h.bb.maxX + 12, h.bb.maxZ + 12, 0);
    this.gate.finish();
  }

  private gated(x: number, z: number) { if (this.baked) return this.baked.covers(x, z); const c = this.gate.cell(x, z); return c >= 0 && this.gate.offsets[c + 1] > this.gate.offsets[c]; }

  /** Build the generated layout around a point ahead of use. */
  warm(x: number, z: number, r = 0) {
    if (this.baked) return;
    for (let i = -r; i <= r; i += 32) for (let j = -r; j <= r; j += 32) if (this.gated(x + i, z + j)) this.raw(Math.round((x + i) / STEP), Math.round((z + j) / STEP));
  }

  private tile(ti: number, tj: number): Tile {
    const key = (ti + 8192) * 16384 + tj + 8192;
    if (key === this.lastKey) return this.last!;
    let t = this.tiles.get(key);
    if (!t) {
      if (this.tiles.size > 1500) this.tiles.clear();
      const n = TILE * TILE;
      t = { raw: new Float32Array(n).fill(NaN), smooth: new Float32Array(n).fill(NaN), cls: new Uint8Array(n), edge: new Int32Array(n) };
      this.tiles.set(key, t); this.count++;
    }
    this.lastKey = key;
    return (this.last = t);
  }

  /** Height of the generated surface above terrain at a lattice node, filled on demand. */
  private raw(i: number, j: number): number {
    const ti = Math.floor(i / TILE), tj = Math.floor(j / TILE), t = this.tile(ti, tj), k = (j - tj * TILE) * TILE + (i - ti * TILE);
    let v = t.raw[k];
    if (v === v) return v;
    const x = i * STEP, z = j * STEP, h = footwayAt(this.city, x, z);
    v = 0;
    if (h) { v = h.y - this.f.terrain(x, z); t.cls[k] = classify(h.kind, h.surface, h.edge); t.edge[k] = h.edge; }
    t.raw[k] = v;
    return v;
  }

  private smooth(i: number, j: number): number {
    const ti = Math.floor(i / TILE), tj = Math.floor(j / TILE), t = this.tile(ti, tj), k = (j - tj * TILE) * TILE + (i - ti * TILE);
    let v = t.smooth[k];
    if (v === v) return v;
    // 1-2-1 tent over +-0.4 m eases a kerb across about 1.2 m
    v = (4 * this.raw(i, j) + 2 * (this.raw(i - 1, j) + this.raw(i + 1, j) + this.raw(i, j - 1) + this.raw(i, j + 1))
      + this.raw(i - 1, j - 1) + this.raw(i + 1, j - 1) + this.raw(i - 1, j + 1) + this.raw(i + 1, j + 1)) / 16;
    t.smooth[k] = v;
    return v;
  }

  private owns(x: number, z: number): boolean {
    const o = this.f.out;
    if (o.kind === 'footbridge') return false;
    if (o.grade === 'ground') return o.junction < 0 || !this.f.stackedHull(o.junction);
    return o.grade === 'ramp' && o.junction < 0 && o.y - this.f.terrain(x, z) < 0.5;
  }
  /** Constant-time overlay height for the cheapest ground query, keeping `y` where it does not apply. */
  groundY(x: number, z: number, y: number): number {
    if (!this.baked || !this.baked.covers(x, z) || !this.owns(x, z)) return y;
    const v = this.f.terrain(x, z) + this.baked.lift(x, z, false);
    return v - y > AGREE || y - v > AGREE ? y : v;
  }

  /** Like SurfaceField.query, with the generated layout in place of the approximate ground-level verges. */
  query(x: number, z: number, limit: number, groundOnly = false, hard = false, foot = true): boolean {
    const f = this.f;
    if (!this.gated(x, z)) return f.query(x, z, limit, groundOnly, foot, hard);
    const ok = f.query(x, z, limit + MARGIN, groundOnly, foot, hard);
    if (!ok) return false;
    if (!this.owns(x, z)) {
      if (f.out.y <= limit) return true;
      if (!f.query(x, z, limit, groundOnly, foot, hard)) return false;
      if (!this.owns(x, z)) return true;
    }
    const fy = f.out.y;
    if (!this.apply(x, z, hard, groundOnly)) return fy <= limit || f.query(x, z, limit, groundOnly, foot, hard);
    if (f.out.y <= limit) return true;
    // The generated ground is above the limit: only something well beneath it remains.
    return f.query(x, z, Math.min(limit, fy - MARGIN - 0.6), groundOnly, foot, hard);
  }

  closest(x: number, z: number, y: number): boolean {
    const f = this.f;
    const above = this.query(x, z, y + 3) ? f.out.y : NaN;
    if (!Number.isNaN(above) && above <= y + 0.3) return true;
    const keep = (this.keep ??= { ...f.out });
    Object.assign(keep, f.out);
    const had = this.query(x, z, Number.isNaN(above) ? y + 50 : y - 0.01);
    if (Number.isNaN(above)) return had;
    if (had && Math.abs(f.out.y - y) < Math.abs(above - y)) return true;
    Object.assign(f.out, keep);
    return true;
  }

  private apply(x: number, z: number, hard: boolean, groundOnly: boolean): boolean {
    const f = this.f, o = f.out, ter = f.terrain(x, z);
    if (this.baked) {
      // Only the raster decides here, so the surface stays continuous away from the limit case.
      const y = ter + this.baked.lift(x, z, !hard), d = y - o.y;
      if (d > AGREE || d < -AGREE) return false;
      let cl = FOOT_CLASSES[this.baked.classAt(x, z)];
      // The raster rounds kerbs to the nearest cell. Just inside a carriageway edge, trust the edge.
      if (cl?.kind !== 'road' && o.kind === 'road' && o.edge >= 0 && this.f.data.edges[o.edge].width / 2 - Math.abs(o.lat) < CELL * 0.75) cl = FOOT_CLASSES[1];
      if (!cl) {
        if (o.kind === 'road' || o.kind === 'junction' || o.kind === 'sidewalk' || o.kind === 'median') f.fillBase(x, z, y, groundOnly);
        o.y = y;
        return true;
      }
      o.y = y;
      if (o.edge < 0 || (o.s === 0 && o.lat === 0)) { o.edge = f.nearEdge(x, z, y, 16); o.y = y; if (o.edge < 0) { o.s = 0; o.lat = 0; } }
      o.walk = -1; o.offroad = cl.off;
      if (cl.kind !== 'road') { o.kind = cl.kind; o.junction = -1; }
      else if (o.kind !== 'junction') { o.kind = 'road'; o.junction = -1; }
      return true;
    }
    let y: number, c = 0, edge = -1;
    if (hard) {
      const h = footwayAt(this.city, x, z);
      y = h ? h.y : ter;
      if (h) { c = classify(h.kind, h.surface, h.edge); edge = h.edge; }
    } else {
      const u = x / STEP, v = z / STEP, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
      const s00 = this.smooth(i, j), s10 = this.smooth(i + 1, j), s01 = this.smooth(i, j + 1), s11 = this.smooth(i + 1, j + 1);
      const r = (s00 * (1 - a) + s10 * a) * (1 - b) + (s01 * (1 - a) + s11 * a) * b;
      y = ter + r;
      const ni = a < 0.5 ? i : i + 1, nj = b < 0.5 ? j : j + 1, ti = Math.floor(ni / TILE), tj = Math.floor(nj / TILE), t = this.tile(ti, tj);
      const k = (nj - tj * TILE) * TILE + (ni - ti * TILE);
      c = t.cls[k]; edge = t.edge[k];
    }
    const d = y - o.y;
    if (d > AGREE || d < -AGREE || (c === 0 && o.grade === 'ramp')) return false;
    o.y = y;
    if (c === 0) {
      if (o.kind === 'road' || o.kind === 'junction' || o.kind === 'sidewalk' || o.kind === 'median') {
        f.fillBase(x, z, y, groundOnly);
      }
      return true;
    }
    const cl = classes[c - 1];
    if (edge !== o.edge || (o.s === 0 && o.lat === 0)) f.locate(edge, x, z);
    if (cl === ROAD) {
      if (o.kind !== 'junction') { o.kind = 'road'; o.junction = -1; }
      o.offroad = 0; o.walk = -1;
      return true;
    }
    o.kind = cl.kind; o.offroad = cl.off; o.junction = -1; o.walk = -1;
    return true;
  }
}
