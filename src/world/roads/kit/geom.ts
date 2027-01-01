import { TILE_SIZE } from '../../../core/geo';
import type { Flat2, Flat3, Heightfield, Poly, Rect, RoadEdge } from './types';

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const headingOf = (dx: number, dz: number) => Math.atan2(-dx, -dz);
export const wrapAngle = (a: number) => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI; };

/** Deterministic hash in [0, 1). */
export function hash(n: number, seed = 0): number {
  let h = Math.imul((n | 0) ^ Math.imul(seed | 0, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const tileId = (tx: number, tz: number) => `${tx}_${tz}`;
export const tileRect = (tx: number, tz: number): Rect => ({ minX: tx * TILE_SIZE, minZ: tz * TILE_SIZE, maxX: (tx + 1) * TILE_SIZE, maxZ: (tz + 1) * TILE_SIZE });
export const inRect = (r: Rect, x: number, z: number, pad = 0) => x >= r.minX - pad && x < r.maxX + pad && z >= r.minZ - pad && z < r.maxZ + pad;

export function bbox(p: ArrayLike<number>, stride = 2): Rect {
  const r = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  const o = stride - 1;
  for (let i = 0; i < p.length; i += stride) {
    const x = p[i], z = p[i + o];
    if (x < r.minX) r.minX = x; if (x > r.maxX) r.maxX = x;
    if (z < r.minZ) r.minZ = z; if (z > r.maxZ) r.maxZ = z;
  }
  return r;
}
export const rectsOverlap = (a: Rect, b: Rect, pad = 0) => a.minX - pad <= b.maxX && a.maxX + pad >= b.minX && a.minZ - pad <= b.maxZ && a.maxZ + pad >= b.minZ;

export function sampleHeight(h: Heightfield, x: number, z: number): number {
  const fx = clamp((x - h.x0) / h.step, 0, h.nx - 1.0001), fz = clamp((z - h.z0) / h.step, 0, h.nz - 1.0001);
  const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz, i = iz * h.nx + ix, H = h.heights;
  return lerp(lerp(H[i], H[i + 1], u), lerp(H[i + h.nx], H[i + h.nx + 1], u), v);
}

export function cumulative(p: ArrayLike<number>, stride = 3): number[] {
  const o = stride - 1, c = [0];
  for (let i = stride; i < p.length; i += stride) c.push(c[c.length - 1] + Math.hypot(p[i] - p[i - stride], p[i + o] - p[i + o - stride]));
  return c;
}

/** A sample on a centreline. (dx, dz) = unit forward; left = (dz, -dx). */
export interface Frame { x: number; y: number; z: number; dx: number; dz: number; s: number }
/** World position at lateral offset lat (+ = left) from a frame. */
export const offX = (f: Frame, lat: number) => f.x + f.dz * lat;
export const offZ = (f: Frame, lat: number) => f.z - f.dx * lat;

/** Sample on a Flat3 polyline at distance s. */
export function frameAt(p: ArrayLike<number>, cum: ArrayLike<number>, s: number): Frame {
  const n = cum.length;
  s = clamp(s, 0, cum[n - 1]);
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
  const len = cum[lo + 1] - cum[lo] || 1e-6, t = (s - cum[lo]) / len, i = lo * 3;
  const dx = (p[i + 3] - p[i]) / len, dz = (p[i + 5] - p[i + 2]) / len;
  return { x: lerp(p[i], p[i + 3], t), y: lerp(p[i + 1], p[i + 4], t), z: lerp(p[i + 2], p[i + 5], t), dx, dz, s };
}

/** Frames along [s0, s1] keeping original vertices, with mitred/averaged tangents. */
export function frames(p: Flat3, cum: number[], s0 = 0, s1 = cum[cum.length - 1], maxStep = 1e9): Frame[] {
  const ss: number[] = [s0];
  const push = (s: number) => {
    const prev = ss[ss.length - 1], d = s - prev;
    if (d < 0.05) return;
    const k = Math.ceil(d / maxStep);
    for (let i = 1; i <= k; i++) ss.push(prev + (d * i) / k);
  };
  for (const c of cum) if (c > s0 + 0.05 && c < s1 - 0.05) push(c);
  const prev = ss[ss.length - 1];
  if (s1 - prev < 0.05) { if (ss.length > 1) ss[ss.length - 1] = s1; else ss.push(s1); } else push(s1);
  const out = ss.map((s) => frameAt(p, cum, Math.min(s, cum[cum.length - 1])));
  for (let i = 1; i < out.length - 1; i++) {
    let ax = out[i].x - out[i - 1].x, az = out[i].z - out[i - 1].z, bx = out[i + 1].x - out[i].x, bz = out[i + 1].z - out[i].z;
    const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1;
    ax = ax / la + bx / lb; az = az / la + bz / lb;
    const l = Math.hypot(ax, az);
    if (l > 1e-4) { out[i].dx = ax / l; out[i].dz = az / l; }
  }
  return out;
}

export interface Projection { s: number; lat: number; dist: number; x: number; y: number; z: number }
export function project(p: ArrayLike<number>, cum: ArrayLike<number>, x: number, z: number): Projection {
  let best: Projection = { s: 0, lat: 0, dist: Infinity, x: 0, y: 0, z: 0 };
  for (let k = 0; k < cum.length - 1; k++) {
    const i = k * 3, ax = p[i], az = p[i + 2], ex = p[i + 3] - ax, ez = p[i + 5] - az;
    const l2 = ex * ex + ez * ez || 1e-9;
    const t = clamp(((x - ax) * ex + (z - az) * ez) / l2, 0, 1);
    const qx = ax + ex * t, qz = az + ez * t, d = Math.hypot(x - qx, z - qz);
    if (d < best.dist) {
      const l = Math.sqrt(l2);
      best = { s: cum[k] + t * l, lat: ((x - ax) * ez - (z - az) * ex) / l, dist: d, x: qx, y: lerp(p[i + 1], p[i + 4], t), z: qz };
    }
  }
  return best;
}

/** lat of the centre of lane `i` (0 = leftmost) for direction dir. */
export function laneCenter(e: RoadEdge, dir: 1 | -1, i: number): number {
  return dir === 1 ? e.split + (e.fwd.length - i - 0.5) * e.laneWidth : e.split - (e.bwd.length - i - 0.5) * e.laneWidth;
}

// ---- polygons
export function signedArea(r: ArrayLike<number>): number {
  let a = 0;
  for (let i = 0, n = r.length; i < n; i += 2) { const j = (i + 2) % n; a += r[i] * r[j + 1] - r[j] * r[i + 1]; }
  return a / 2;
}
export function reverse2(r: Flat2): Flat2 { const o: number[] = []; for (let i = r.length - 2; i >= 0; i -= 2) o.push(r[i], r[i + 1]); return o; }
export function inRing(r: ArrayLike<number>, x: number, z: number): boolean {
  let c = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const zi = r[i + 1], zj = r[j + 1];
    if (zi > z !== zj > z && x < ((r[j] - r[i]) * (z - zi)) / (zj - zi) + r[i]) c = !c;
  }
  return c;
}
export const inPoly = (p: Poly, x: number, z: number) => inRing(p.ring, x, z) && !p.holes.some((h) => inRing(h, x, z));

/** Sutherland–Hodgman clip of a ring to a rect (can leave zero-area slivers along edges). */
export function clipRing(r: Flat2, b: Rect): Flat2 {
  let cur = r;
  const edges: [number, number, number][] = [[0, b.minX, 1], [0, b.maxX, -1], [1, b.minZ, 1], [1, b.maxZ, -1]];
  for (const [ax, v, sg] of edges) {
    const out: number[] = [], n = cur.length;
    for (let i = 0; i < n; i += 2) {
      const j = (i + 2) % n, a = (cur[i + ax] - v) * sg, c = (cur[j + ax] - v) * sg;
      if (a >= 0) out.push(cur[i], cur[i + 1]);
      if (a >= 0 !== c >= 0) { const t = a / (a - c); out.push(lerp(cur[i], cur[j], t), lerp(cur[i + 1], cur[j + 1], t)); }
    }
    cur = out;
    if (!cur.length) break;
  }
  return cur;
}

/** Distance from point to segment and parameter. */
export function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1e-9;
  const t = clamp(((x - ax) * ex + (z - az) * ez) / l2, 0, 1);
  return Math.hypot(x - ax - ex * t, z - az - ez * t);
}
export function ringDist(r: ArrayLike<number>, x: number, z: number, closed = true): number {
  let d = Infinity;
  const n = r.length, end = closed ? n : n - 2;
  for (let i = 0; i < end; i += 2) { const j = (i + 2) % n; d = Math.min(d, segDist(x, z, r[i], r[i + 1], r[j], r[j + 1])); }
  return d;
}

export const to3 = (p: Flat2, y: (x: number, z: number) => number): Flat3 => {
  const o: number[] = [];
  for (let i = 0; i < p.length; i += 2) o.push(p[i], y(p[i], p[i + 1]), p[i + 1]);
  return o;
};

/** Uniform grid hash. */
export class Grid<T> {
  private cells = new Map<number, T[]>();
  constructor(readonly size = 64) {}
  private key(i: number, j: number) { return (i + 4096) * 8192 + (j + 4096); }
  insert(r: Rect, v: T) {
    const s = this.size;
    for (let i = Math.floor(r.minX / s); i <= Math.floor(r.maxX / s); i++)
      for (let j = Math.floor(r.minZ / s); j <= Math.floor(r.maxZ / s); j++) {
        const k = this.key(i, j); let c = this.cells.get(k);
        if (!c) this.cells.set(k, (c = []));
        c.push(v);
      }
  }
  cell(x: number, z: number): readonly T[] { return this.cells.get(this.key(Math.floor(x / this.size), Math.floor(z / this.size))) ?? EMPTY; }
  query(r: Rect): T[] {
    const s = this.size, out = new Set<T>();
    for (let i = Math.floor(r.minX / s); i <= Math.floor(r.maxX / s); i++)
      for (let j = Math.floor(r.minZ / s); j <= Math.floor(r.maxZ / s); j++) for (const v of this.cells.get(this.key(i, j)) ?? EMPTY) out.add(v);
    return [...out];
  }
}
const EMPTY: never[] = [];
