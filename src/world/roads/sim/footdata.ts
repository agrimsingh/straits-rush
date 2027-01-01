// Precomputed footway raster, planting strips, stop lines and layer colliders (roads-foot.bin).
// Everything here is constant time per query; nothing generates layout at runtime.
import { KERB_HEIGHT, type Collider, type Rect, type RoadData } from '../kit/types';
import type { SurfaceKind } from './surface';

export const FOOT_FILE = 'roads-foot.bin';
/** metres per raster cell (cells are sampled at integer multiples) */
export const CELL = 0.8;
const T = 16, TN = T * T;
/** cells between floor samples */
export const FLOOR_STEP = 5;
const FLOOR_Q = 0.02;

export interface FootClass { kind: SurfaceKind; off: number; lift: number }
/** Raster classes; index 0 is bare ground. */
export const FOOT_CLASSES: (FootClass | null)[] = [
  null,
  { kind: 'road', off: 0, lift: 0 },
  { kind: 'sidewalk', off: 0, lift: KERB_HEIGHT },
  { kind: 'grass', off: 0.5, lift: KERB_HEIGHT },
  { kind: 'dirt', off: 0.7, lift: KERB_HEIGHT },
  { kind: 'median', off: 0, lift: KERB_HEIGHT },
  { kind: 'median', off: 0.5, lift: KERB_HEIGHT },
  { kind: 'median', off: 0.7, lift: KERB_HEIGHT },
  { kind: 'walk', off: 0, lift: KERB_HEIGHT },
  { kind: 'sidewalk', off: 0, lift: 0.03 },
];
const LIFT = Float32Array.from(FOOT_CLASSES, (c) => c?.lift ?? 0);

export interface BakedStrip { kind: 'verge' | 'median'; pts: number[]; width: number; edge: number; side: 1 | -1; surface: string }

export interface FootBuild {
  /** cell index of the first tile corner */
  i0: number; j0: number; nx: number; nz: number;
  /** tile slot -> TN class bytes */
  tiles: Map<number, Uint8Array>;
  /** floor grid slot (jf * fw + if) -> metres above terrain */
  floor: Map<number, number>;
  strips: BakedStrip[];
  colliders: Collider[];
  /** per edge end (2 * edge + atB): stop line s, or -1 */
  stops: ArrayLike<number>;
}

const MAGIC = 0x31544652;
const cm = (v: number) => Math.round(v * 100);
export const footStamp = (d: RoadData) => `${d.release}/${d.edges.length}/${d.nodes.length}/${d.junctions.length}`;

/** Serialise a build (uncompressed). */
export function encodeFootData(d: RoadData, b: FootBuild): Uint8Array {
  const mats = [...new Set(b.strips.map((s) => s.surface))];
  const layers = [...new Set(b.colliders.map((c) => c.layer ?? ''))];
  const delta = (p: number[], k: number) => { let prev = new Array(k).fill(0); return p.map((v, i) => { const q = cm(v), o = q - prev[i % k]; prev[i % k] = q; return o; }); };
  const head = JSON.stringify({
    stamp: footStamp(d), cell: CELL, i0: b.i0, j0: b.j0, nx: b.nx, nz: b.nz, mats, layers,
    strips: b.strips.map((s) => [s.kind === 'median' ? 1 : 0, s.edge, s.side, cm(s.width), mats.indexOf(s.surface), ...delta(s.pts, 3)]),
    colliders: b.colliders.map((c) => [layers.indexOf(c.layer ?? ''), cm(c.y0), cm(c.y1), cm(c.r ?? 0), ...delta(c.pts, 2)]),
  });
  const hb = new TextEncoder().encode(head);
  const slots = [...b.tiles.keys()].sort((a, c) => a - c);
  const body: number[] = [];
  const v = (n: number) => { while (n > 127) { body.push((n & 127) | 128); n >>>= 7; } body.push(n); };
  v(slots.length);
  let prev = -1;
  for (const s of slots) { v(s - prev - 1); prev = s; }
  for (const s of slots) {
    const t = b.tiles.get(s)!;
    for (let k = 0; k < TN;) {
      let n = 1;
      while (k + n < TN && t[k + n] === t[k] && n < 16) n++;
      // long runs: low nibble class, high nibble length-1; 15 escapes to a varint
      if (n === 16) { while (k + n < TN && t[k + n] === t[k]) n++; body.push(t[k] | 240); v(n - 16); }
      else body.push(t[k] | ((n - 1) << 4));
      k += n;
    }
  }
  const fl = [...b.floor.keys()].sort((a, c) => a - c);
  v(fl.length);
  prev = -1;
  let pv = 0;
  for (const s of fl) { const q = Math.round(b.floor.get(s)! / FLOOR_Q), dq = q - pv; v(s - prev - 1); v(dq < 0 ? -2 * dq - 1 : 2 * dq); prev = s; pv = q; }
  let ns = 0;
  for (let i = 0; i < b.stops.length; i++) if (b.stops[i] >= 0) ns++;
  v(b.stops.length); v(ns);
  prev = -1;
  for (let i = 0; i < b.stops.length; i++) if (b.stops[i] >= 0) { v(i - prev - 1); v(cm(b.stops[i])); prev = i; }
  const out = new Uint8Array(8 + hb.length + body.length), dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true); dv.setUint32(4, hb.length, true);
  out.set(hb, 8); out.set(body, 8 + hb.length);
  return out;
}

/** Decoded side file. Tiles stay run-length packed and unpack one at a time on use. */
export class FootData {
  readonly stamps: string;
  readonly colliders: Collider[];
  private mats: string[];
  private rawStrips: number[][];
  private stops: Float32Array;
  private i0: number; private j0: number; private nx: number; private nz: number;
  private bytes: Uint8Array;
  private at: Int32Array;
  private open: (Uint8Array | undefined)[];
  private opened = 0;
  private fw: number;
  private floor: Float32Array;
  private floorAny: Uint8Array;
  private near: Uint8Array;
  private lastSlot = -1;
  private lastTile: Uint8Array | undefined;

  constructor(buf: ArrayBuffer) {
    const dv = new DataView(buf);
    if (buf.byteLength < 8 || dv.getUint32(0, true) !== MAGIC) throw new Error('not a footway file');
    const hl = dv.getUint32(4, true);
    const h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl)));
    if (h.cell !== CELL) throw new Error('footway file has another cell size');
    this.stamps = h.stamp; this.i0 = h.i0; this.j0 = h.j0; this.nx = h.nx; this.nz = h.nz; this.mats = h.mats; this.rawStrips = h.strips;
    this.colliders = (h.colliders as number[][]).map((c) => {
      const o: Collider = { pts: undelta(c, 4, 2), y0: c[1] / 100, y1: c[2] / 100 };
      if (c[3]) o.r = c[3] / 100;
      if (h.layers[c[0]]) o.layer = h.layers[c[0]];
      return o;
    });
    const B = (this.bytes = new Uint8Array(buf, 8 + hl));
    let p = 0;
    const v = () => { let n = 0, s = 0, c: number; do { c = B[p++]; n |= (c & 127) << s; s += 7; } while (c & 128); return n; };
    const n = v(), slots = new Int32Array(n);
    for (let i = 0, prev = -1; i < n; i++) slots[i] = prev += v() + 1;
    this.at = new Int32Array(this.nx * this.nz).fill(-1);
    this.open = new Array(this.nx * this.nz);
    for (let i = 0; i < n; i++) {
      this.at[slots[i]] = p;
      for (let k = 0; k < TN;) { const r = B[p++] >> 4; k += r < 15 ? r + 1 : 16 + v(); }
    }
    this.fw = Math.ceil((this.nx * T) / FLOOR_STEP) + 1;
    this.floor = new Float32Array(this.fw * (Math.ceil((this.nz * T) / FLOOR_STEP) + 1));
    this.floorAny = new Uint8Array(this.nx * this.nz);
    for (let i = v(), prev = -1, pv = 0; i > 0; i--) {
      prev += v() + 1;
      const z = v(); pv += z & 1 ? -((z + 1) >> 1) : z >> 1;
      this.floor[prev] = pv * FLOOR_Q;
      const fi = (prev % this.fw) * FLOOR_STEP, fj = Math.floor(prev / this.fw) * FLOOR_STEP;
      for (const di of [-FLOOR_STEP, 0, FLOOR_STEP]) for (const dj of [-FLOOR_STEP, 0, FLOOR_STEP]) {
        const a = Math.floor((fi + di) / T), c = Math.floor((fj + dj) / T);
        if (a >= 0 && c >= 0 && a < this.nx && c < this.nz) this.floorAny[c * this.nx + a] = 1;
      }
    }
    // gates include neighbours so that eased edges never stop at a tile border
    this.near = Uint8Array.from(this.floorAny);
    for (let i = 0; i < n; i++) {
      const a = slots[i] % this.nx, c = (slots[i] - a) / this.nx;
      for (let q = Math.max(0, c - 1); q <= Math.min(this.nz - 1, c + 1); q++) for (let o = Math.max(0, a - 1); o <= Math.min(this.nx - 1, a + 1); o++) this.near[q * this.nx + o] = 1;
    }
    this.stops = new Float32Array(v()).fill(-1);
    for (let i = v(), prev = -1; i > 0; i--) { prev += v() + 1; this.stops[prev] = v() / 100; }
  }

  matches(d: RoadData) { return this.stamps === footStamp(d); }

  /** Carry the baked layout along with carriageways moved sideways at load time. Tiles are resampled on first use. */
  warp(w: FootWarp) {
    if (this.bent) return;
    this.bent = { ...w, state: new Uint8Array(this.nx * this.nz), tiles: new Map() };
    this.lastSlot = -1;
    for (const [edge, k] of w.rescale) for (const i of [edge * 2, edge * 2 + 1]) if (this.stops[i] >= 0) this.stops[i] *= k;
    const v = [0, 0];
    for (const c of this.colliders) {
      if (c.layer !== 'furniture') continue;
      w.shift(c.pts[0], c.pts[1], v);
      if (v[0] || v[1]) c.pts = c.pts.map((q, i) => q + v[i & 1]);
    }
  }
  private bent: (FootWarp & { state: Uint8Array; tiles: Map<number, Uint8Array> }) | null = null;
  private warped(s: number, a: number, b: number, old: Uint8Array | undefined) {
    const W = this.bent!, hit = W.tiles.get(s);
    if (hit) return hit;
    const x0 = (this.i0 + a * T) * CELL, z0 = (this.j0 + b * T) * CELL;
    if (!W.touches(x0, z0, x0 + T * CELL, z0 + T * CELL)) { W.state[s] = 1; return old; }
    // displacement on a 4-cell lattice, blended between
    const G = 4, n = T / G + 1, g = new Float32Array(n * n * 2), v = [0, 0];
    let any = false;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      W.shift(x0 + i * G * CELL, z0 + j * G * CELL, v);
      g[(j * n + i) * 2] = v[0]; g[(j * n + i) * 2 + 1] = v[1];
      if (Math.abs(v[0]) + Math.abs(v[1]) > CELL / 2) any = true;
    }
    if (!any) { W.state[s] = 1; return old; }
    const t = new Uint8Array(TN);
    for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
      const k = ((j >> 2) * n + (i >> 2)) * 2, u = (i & 3) / G, q = (j & 3) / G, m = k + n * 2;
      const dx = (g[k] * (1 - u) + g[k + 2] * u) * (1 - q) + (g[m] * (1 - u) + g[m + 2] * u) * q;
      const dz = (g[k + 1] * (1 - u) + g[k + 3] * u) * (1 - q) + (g[m + 1] * (1 - u) + g[m + 3] * u) * q;
      const ci = a * T + i - Math.round(dx / CELL), cj = b * T + j - Math.round(dz / CELL), src = this.raw(ci >> 4, cj >> 4);
      t[j * T + i] = src ? src[(cj & (T - 1)) * T + (ci & (T - 1))] : 0;
    }
    W.tiles.set(s, t);
    return t;
  }

  /** Clear the roadside taken by carriageways widened at load time. */
  widen(w: FootWiden) {
    if (this.wide) return;
    this.wide = { ...w, state: new Uint8Array(this.nx * this.nz), tiles: new Map() };
    this.lastSlot = -1;
    const v = [0, 0, 0];
    for (let i = this.colliders.length - 1; i >= 0; i--) {
      const c = this.colliders[i];
      if (c.layer !== 'furniture') continue;
      const o = w.near(c.pts[0], c.pts[1], v);
      if (o >= 0.4 || o < -v[2] - 0.5) continue;
      if (c.pts.length > 2) { this.colliders.splice(i, 1); continue; }
      c.pts = [c.pts[0] + v[0] * (0.6 - o), c.pts[1] + v[1] * (0.6 - o)];
    }
  }
  private wide: (FootWiden & { state: Uint8Array; tiles: Map<number, Uint8Array> }) | null = null;
  private widened(s: number, a: number, b: number, old: Uint8Array | undefined) {
    const W = this.wide!, hit = W.tiles.get(s);
    if (hit) return hit;
    const x0 = (this.i0 + a * T) * CELL, z0 = (this.j0 + b * T) * CELL;
    if (!W.touches(x0, z0, x0 + T * CELL, z0 + T * CELL)) { W.state[s] = 1; return old; }
    const t = old ? old.slice() : new Uint8Array(TN), v = [0, 0, 0];
    for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
      const x = x0 + i * CELL, z = z0 + j * CELL, o = W.near(x, z, v);
      if (o < 0) t[j * T + i] = 1;
      else if (o < 1.2 && t[j * T + i] === 0) {
        // the footway moves out with the kerb
        const ci = Math.round((x - v[0] * v[2]) / CELL) - this.i0, cj = Math.round((z - v[1] * v[2]) / CELL) - this.j0, src = this.raw(ci >> 4, cj >> 4);
        const was = src ? src[(cj & (T - 1)) * T + (ci & (T - 1))] : 0;
        if (was > 1) t[j * T + i] = was;
      }
    }
    W.tiles.set(s, t);
    return t;
  }

  /** Replace part of the baked layout, for stretches refitted at load time. Cells are filled on first use. */
  patch(p: FootPatch) {
    this.live = { ...p, done: new Uint8Array(this.nx * this.nz), tiles: new Map(), built: null };
    this.lastSlot = -1;
    for (const [edge, k] of p.rescale) for (const i of [edge * 2, edge * 2 + 1]) if (this.stops[i] >= 0) this.stops[i] *= k;
    for (const c of this.colliders) if (c.layer === 'furniture' && inR(p.rect, c.pts[0], c.pts[1])) {
      const [dx, dz] = p.shift(c.pts[0], c.pts[1]);
      c.pts = c.pts.map((v, i) => v + (i & 1 ? dz : dx));
    }
  }
  private live: (FootPatch & { done: Uint8Array; tiles: Map<number, Uint8Array>; built: BakedStrip[] | null }) | null = null;
  private liveTile(s: number, a: number, b: number, old: Uint8Array | undefined) {
    const L = this.live!, x0 = (this.i0 + a * T) * CELL, z0 = (this.j0 + b * T) * CELL, w = T * CELL, r = L.rect;
    if (x0 > r.maxX || x0 + w < r.minX || z0 > r.maxZ || z0 + w < r.minZ) { L.done[s] = 1; return old; }
    let t = L.tiles.get(s);
    if (!t) {
      t = new Uint8Array(TN);
      for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
        const x = x0 + i * CELL, z = z0 + j * CELL, k = j * T + i, c = inR(r, x, z) ? L.cls(x, z) : -1;
        t[k] = c < 0 ? old?.[k] ?? 0 : c;
      }
      L.tiles.set(s, t);
    }
    return t;
  }

  stopLine(edge: number, atB: boolean) { return this.stops[edge * 2 + (atB ? 1 : 0)] ?? -1; }

  strips(r: Rect): BakedStrip[] {
    const out: BakedStrip[] = [], L = this.live;
    if (L) {
      const r0 = L.rect;
      if (r.maxX > r0.minX && r.minX < r0.maxX && r.maxZ > r0.minZ && r.minZ < r0.maxZ) {
        L.built ??= L.strips();
        for (const s of L.built) for (let i = 0; i < s.pts.length; i += 3) if (inR(r, s.pts[i], s.pts[i + 2])) { out.push(s); break; }
      }
    }
    for (const s of this.rawStrips) {
      if (L && L.rescale.has(s[1])) continue;
      const pts = undelta(s, 5, 3);
      if (this.bent?.rescale.has(s[1])) for (let i = 0; i < pts.length; i += 3) { this.bent.shift(pts[i], pts[i + 2], tmp); pts[i] += tmp[0]; pts[i + 2] += tmp[1]; }
      let width = s[3] / 100;
      if (this.wide?.edges.has(s[1])) {
        // the widened carriageway takes the inner part of the bed
        const v = [0, 0, 0], o = this.wide.near(pts[0], pts[2], v), cut = Math.max(0, width / 2 - o);
        if (width - cut < 0.8) continue;
        width -= cut;
        for (let i = 0; i < pts.length; i += 3) { this.wide.near(pts[i], pts[i + 2], v); pts[i] += (v[0] * cut) / 2; pts[i + 2] += (v[1] * cut) / 2; }
      }
      let inside = false;
      for (let i = 0; i < pts.length && !inside; i += 3) inside = pts[i] >= r.minX && pts[i] < r.maxX && pts[i + 2] >= r.minZ && pts[i + 2] < r.maxZ;
      if (inside) out.push({ kind: s[0] ? 'median' : 'verge', edge: s[1], side: s[2] as 1 | -1, width, surface: this.mats[s[4]], pts });
    }
    return out;
  }

  private tile(a: number, b: number): Uint8Array | undefined {
    if (a < 0 || b < 0 || a >= this.nx || b >= this.nz) return undefined;
    const s = b * this.nx + a;
    if (s === this.lastSlot) return this.lastTile;
    let t = this.raw(a, b);
    if (this.bent && !this.bent.state[s]) t = this.warped(s, a, b, t);
    if (this.wide && !this.wide.state[s]) t = this.widened(s, a, b, t);
    if (this.live && !this.live.done[s]) t = this.liveTile(s, a, b, t);
    this.lastSlot = s;
    return (this.lastTile = t);
  }

  private raw(a: number, b: number): Uint8Array | undefined {
    if (a < 0 || b < 0 || a >= this.nx || b >= this.nz) return undefined;
    const s = b * this.nx + a;
    let t = this.open[s];
    if (!t && this.at[s] >= 0) {
      if (this.opened > 12000) { this.open = new Array(this.nx * this.nz); this.opened = 0; }
      t = this.open[s] = new Uint8Array(TN); this.opened++;
      const B = this.bytes;
      for (let k = 0, p = this.at[s]; k < TN;) {
        const c = B[p++], r = c >> 4;
        let n = r + 1;
        if (r === 15) { let m = 0, sh = 0, q: number; do { q = B[p++]; m |= (q & 127) << sh; sh += 7; } while (q & 128); n += m; }
        if (c & 15) t.fill(c & 15, k, k + n);
        k += n;
      }
    }
    return t;
  }

  private cell(i: number, j: number): number {
    const t = this.tile(Math.floor(i / T), Math.floor(j / T));
    return t ? t[(j & (T - 1)) * T + (i & (T - 1))] : 0;
  }

  /** Class of the cell nearest (x, z). */
  classAt(x: number, z: number) { return this.cell(Math.round(x / CELL) - this.i0, Math.round(z / CELL) - this.j0); }

  /** Whether anything generated lies in the tile around (x, z). */
  covers(x: number, z: number) {
    const a = Math.floor((x / CELL - this.i0) / T), b = Math.floor((z / CELL - this.j0) / T);
    return a >= 0 && b >= 0 && a < this.nx && b < this.nz && this.near[b * this.nx + a] === 1;
  }

  /** Height above terrain of the generated surface. `eased` softens kerbs with a quadratic B-spline. */
  lift(x: number, z: number, eased: boolean): number {
    const u = x / CELL - this.i0, w = z / CELL - this.j0, i = Math.round(u), j = Math.round(w);
    let y: number;
    if (!eased) y = LIFT[this.cell(i, j)];
    else {
      const a = u - i, b = w - j;
      const x0 = 0.5 * (0.5 - a) ** 2, x1 = 0.75 - a * a, x2 = 0.5 * (0.5 + a) ** 2;
      const z0 = 0.5 * (0.5 - b) ** 2, z1 = 0.75 - b * b, z2 = 0.5 * (0.5 + b) ** 2;
      const li = i & (T - 1), lj = j & (T - 1);
      y = 0;
      if (li > 0 && lj > 0 && li < T - 1 && lj < T - 1) {
        const t = this.tile(i >> 4, j >> 4);
        if (t) {
          const k = lj * T + li;
          y = z0 * (x0 * LIFT[t[k - 17]] + x1 * LIFT[t[k - 16]] + x2 * LIFT[t[k - 15]])
            + z1 * (x0 * LIFT[t[k - 1]] + x1 * LIFT[t[k]] + x2 * LIFT[t[k + 1]])
            + z2 * (x0 * LIFT[t[k + 15]] + x1 * LIFT[t[k + 16]] + x2 * LIFT[t[k + 17]]);
        }
      } else {
        for (let r = -1; r <= 1; r++) y += (r < 0 ? z0 : r ? z2 : z1) * (x0 * LIFT[this.cell(i - 1, j + r)] + x1 * LIFT[this.cell(i, j + r)] + x2 * LIFT[this.cell(i + 1, j + r)]);
      }
    }
    const a2 = i >> 4, b2 = j >> 4;
    if (u >= 0 && w >= 0 && a2 >= 0 && b2 >= 0 && a2 < this.nx && b2 < this.nz && this.floorAny[b2 * this.nx + a2]) {
      const fu = u / FLOOR_STEP, fv = w / FLOOR_STEP, fi = Math.floor(fu), fj = Math.floor(fv), k = fj * this.fw + fi, s = fu - fi, t = fv - fj, F = this.floor;
      y += (F[k] * (1 - s) + F[k + 1] * s) * (1 - t) + (F[k + this.fw] * (1 - s) + F[k + this.fw + 1] * s) * t;
    }
    return y;
  }
}

export interface FootWarp {
  rescale: Map<number, number>;
  touches(minX: number, minZ: number, maxX: number, maxZ: number): boolean;
  shift(x: number, z: number, out: number[]): number[];
}
const tmp = [0, 0];

export interface FootWiden {
  edges: Map<number, number>;
  touches(minX: number, minZ: number, maxX: number, maxZ: number): boolean;
  near(x: number, z: number, out: number[]): number;
}

export interface FootPatch {
  rect: Rect;
  /** moved edges and the ratio of new to old length */
  rescale: Map<number, number>;
  cls: (x: number, z: number) => number;
  strips: () => BakedStrip[];
  shift: (x: number, z: number) => [number, number];
}
const inR = (r: Rect, x: number, z: number) => x >= r.minX && x < r.maxX && z >= r.minZ && z < r.maxZ;

export const FOOT_TILE = T;
export const floorWidth = (nx: number) => Math.ceil((nx * T) / FLOOR_STEP) + 1;

function undelta(a: number[], from: number, k: number) {
  const o: number[] = [], prev = new Array(k).fill(0);
  for (let i = from; i < a.length; i++) { prev[(i - from) % k] += a[i]; o.push(prev[(i - from) % k] / 100); }
  return o;
}
