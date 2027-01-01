import type { SpeciesId } from './catalog';
import type { AtlasCell, PlantGeometry, PlantLod, PlantModel } from './model';

/** Small deterministic PRNG. */
export class Rng {
  private s: number;
  constructor(seed: number | string) {
    let h = 2166136261;
    const str = String(seed);
    for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
    this.s = h >>> 0;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number { return a + (b - a) * this.next(); }
  int(n: number): number { return Math.floor(this.next() * n); }
  pick<T>(a: readonly T[]): T { return a[this.int(a.length)]; }
  chance(p: number): boolean { return this.next() < p; }
  /** Approximately normal, mean 0, sd 1. */
  gauss(): number { return (this.next() + this.next() + this.next() + this.next() - 2) * 1.732; }
  fork(salt: number | string): Rng { return new Rng(`${this.s}:${salt}`); }
  /** Unit vector. */
  dir(): V3 {
    const y = this.range(-1, 1), a = this.range(0, Math.PI * 2), r = Math.sqrt(1 - y * y);
    return [r * Math.cos(a), y, r * Math.sin(a)];
  }
}

export type V3 = [number, number, number];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const madd = (a: V3, b: V3, s: number): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const anyPerp = (a: V3): V3 => norm(cross(a, Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
export function rotate(v: V3, axis: V3, ang: number): V3 {
  const c = Math.cos(ang), s = Math.sin(ang), d = dot(axis, v) * (1 - c);
  const k = cross(axis, v);
  return [v[0] * c + k[0] * s + axis[0] * d, v[1] * c + k[1] * s + axis[1] * d, v[2] * c + k[2] * s + axis[2] * d];
}
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

export interface Surf {
  tint: V3; // linear multiplier, 1 = neutral, max 2
  ao: number; // 1 = open
  bend: number;
  phase: number;
  flutter: number;
  osc: number;
}
export const SURF: Surf = { tint: [1, 1, 1], ao: 1, bend: 0, phase: 0, flutter: 0, osc: 0 };
const u8 = (x: number) => Math.round(clamp01(x) * 255);

/** Geometry accumulator producing the shared layout. */
export class GeoBuilder {
  pos: number[] = [];
  nrm: number[] = [];
  uvs: number[] = [];
  tint: number[] = [];
  wind: number[] = [];
  idx: number[] = [];

  get count(): number { return this.pos.length / 3; }

  vert(p: V3, n: V3, u: number, v: number, s: Surf): number {
    const i = this.pos.length / 3;
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(n[0] / l, n[1] / l, n[2] / l);
    this.uvs.push(u, v);
    this.tint.push(u8(s.tint[0] * 0.5), u8(s.tint[1] * 0.5), u8(s.tint[2] * 0.5), u8(s.ao));
    this.wind.push(u8(s.bend), u8(s.phase), u8(s.flutter), u8(s.osc));
    return i;
  }
  tri(a: number, b: number, c: number): void { this.idx.push(a, b, c); }
  quad(a: number, b: number, c: number, d: number): void { this.idx.push(a, b, c, a, c, d); }

  /**
   * Tube along a polyline with parallel-transported rings.
   * tileM = metres per texture repeat; u repetitions are rounded to whole tiles when r*2π > tileM[0].
   */
  tube(pts: V3[], radii: number[], sides: number, surf: (i: number, p: V3) => Surf, tileM: [number, number] = [1, 1], cap = false): void {
    let t0 = norm(sub(pts[1], pts[0]));
    let n = anyPerp(t0);
    const uRep = Math.max(1, Math.round((2 * Math.PI * radii[0]) / tileM[0]));
    const uScale = 2 * Math.PI * radii[0] < tileM[0] ? (2 * Math.PI * radii[0]) / tileM[0] : uRep;
    let dist = 0;
    const start = this.count;
    for (let i = 0; i < pts.length; i++) {
      const t = norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
      n = norm(madd(n, t, -dot(n, t)));
      t0 = t;
      const b = cross(t0, n);
      if (i > 0) dist += len(sub(pts[i], pts[i - 1]));
      const s = surf(i, pts[i]);
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        const d = add(mul(n, Math.cos(a)), mul(b, Math.sin(a)));
        this.vert(madd(pts[i], d, radii[i]), d, (k / sides) * uScale, dist / tileM[1], s);
      }
      if (i > 0) {
        const r0 = start + (i - 1) * (sides + 1), r1 = start + i * (sides + 1);
        for (let k = 0; k < sides; k++) this.quad(r0 + k, r0 + k + 1, r1 + k + 1, r1 + k);
      }
    }
    if (cap) {
      const last = pts.length - 1, r = start + last * (sides + 1);
      const c = this.vert(pts[last], t0, 0.5, dist / tileM[1], surf(last, pts[last]));
      for (let k = 0; k < sides; k++) this.tri(r + k, r + k + 1, c);
    }
  }

  /**
   * Flat card from an atlas cell. `right` and `up` are the cell's +s and +t directions in model space.
   * `shade` customises normal and surface per vertex; `reach` is 0 at the pivot and ~1 at the far end.
   */
  card(cell: AtlasCell, at: V3, right: V3, up: V3, scale: number,
    shade: (p: V3, faceN: V3, reach: number) => [V3, Surf], mirror = false): void {
    const w = cell.sizeM[0] * scale, h = cell.sizeM[1] * scale;
    const faceN = norm(cross(right, up));
    const [u0, v0, u1, v1] = cell.rect;
    const [ps, pt] = cell.pivot;
    const outline = cell.outline ?? [[0, 0], [1, 0], [1, 1], [0, 1]];
    const far = Math.max(Math.hypot(Math.max(ps, 1 - ps) * w, Math.max(pt, 1 - pt) * h), 1e-4);
    const base = this.count;
    const sx = mirror ? -1 : 1;
    for (const [s, t] of outline) {
      const dx = (s - ps) * w, dy = (t - pt) * h;
      const p = madd(madd(at, right, dx * sx), up, dy);
      const [n, sf] = shade(p, faceN, Math.min(1, Math.hypot(dx, dy) / far));
      this.vert(p, n, u0 + (u1 - u0) * s, v0 + (v1 - v0) * t, sf);
    }
    for (let i = 1; i < outline.length - 1; i++) {
      if (mirror) this.tri(base, base + i + 1, base + i); else this.tri(base, base + i, base + i + 1);
    }
  }

  /**
   * Curved strip grid over a cell. `at(s, t)` maps cell space to model space.
   */
  grid(cell: AtlasCell, cols: number, rows: number, at: (s: number, t: number) => V3,
    shade: (p: V3, faceN: V3, s: number, t: number) => [V3, Surf]): void {
    const [u0, v0, u1, v1] = cell.rect;
    const base = this.count;
    const P: V3[] = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) P.push(at(i / cols, j / rows));
    const g = (i: number, j: number) => P[Math.max(0, Math.min(rows, j)) * (cols + 1) + Math.max(0, Math.min(cols, i))];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const fn = norm(cross(sub(g(i + 1, j), g(i - 1, j)), sub(g(i, j + 1), g(i, j - 1))));
      const p = g(i, j), s = i / cols, t = j / rows;
      const [n, sf] = shade(p, fn, s, t);
      this.vert(p, n, u0 + (u1 - u0) * s, v0 + (v1 - v0) * t, sf);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const a = base + j * (cols + 1) + i;
      this.quad(a, a + 1, a + cols + 2, a + cols + 1);
    }
  }

  finish(): PlantGeometry {
    const n = this.count;
    return {
      vertexCount: n,
      position: Float32Array.from(this.pos),
      normal: Float32Array.from(this.nrm),
      uv: Float32Array.from(this.uvs),
      tint: Uint8Array.from(this.tint),
      wind: Uint8Array.from(this.wind),
      index: n > 65535 ? Uint32Array.from(this.idx) : Uint16Array.from(this.idx),
    };
  }
}

/**
 * Post-pass occlusion: voxelises foliage and estimates sky visibility per vertex, then multiplies tint.a.
 * Run after building a LOD so interiors darken and outer clumps stay lit.
 */
export function bakeOcclusion(lod: PlantLod, isFoliage: (atlas: string) => boolean, density = 0.5, floor = 0.25, res = 16): void {
  const { min, max } = boundsOf(lod);
  const size = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2], 0.1);
  const cell = size / res;
  const grid = new Float32Array(res * res * res);
  const ci = (x: number, a: number) => Math.max(0, Math.min(res - 1, Math.floor((x - min[a]) / cell)));
  for (const part of lod.parts) {
    if (!isFoliage(part.atlas)) continue;
    const { position: p, index: ix } = part.geometry;
    for (let i = 0; i < ix.length; i += 3) {
      const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3;
      const e1: V3 = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
      const e2: V3 = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
      const area = len(cross(e1, e2)) * 0.5;
      const steps = Math.min(6, Math.ceil(Math.max(len(e1), len(e2)) / cell));
      const share = (area * 2) / ((steps + 1) * (steps + 2)) / (cell * cell);
      for (let u = 0; u <= steps; u++) for (let v = 0; u + v <= steps; v++) {
        const fu = (u + 0.33) / (steps + 1), fv = (v + 0.33) / (steps + 1);
        const k = ci(p[a] + e1[0] * fu + e2[0] * fv, 0) + res * (ci(p[a + 1] + e1[1] * fu + e2[1] * fv, 1) + res * ci(p[a + 2] + e1[2] * fu + e2[2] * fv, 2));
        grid[k] += share;
      }
    }
  }
  const dirs: V3[] = [[0, 1, 0]];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, y = i % 2 ? 0.65 : 0.15;
    dirs.push(norm([Math.cos(a), y, Math.sin(a)]));
  }
  const cache = new Float32Array(grid.length).fill(-1);
  const visAt = (x: number, y: number, z: number) => {
    const key = x + res * (y + res * z);
    if (cache[key] >= 0) return cache[key];
    let sum = 0, wsum = 0;
    for (const d of dirs) {
      let acc = grid[key] * 0.5;
      for (let s = 1; s < res; s++) {
        const i = Math.floor(x + 0.5 + d[0] * s), j = Math.floor(y + 0.5 + d[1] * s), k = Math.floor(z + 0.5 + d[2] * s);
        if (i < 0 || j < 0 || k < 0 || i >= res || j >= res || k >= res) break;
        acc += grid[i + res * (j + res * k)];
      }
      const w = 0.5 + d[1];
      sum += Math.exp(-acc * density) * w; wsum += w;
    }
    return (cache[key] = sum / wsum);
  };
  // Trilinear sample of the visibility field.
  for (const part of lod.parts) {
    const { position: p, tint, vertexCount } = part.geometry;
    for (let v = 0; v < vertexCount; v++) {
      const f = [0, 1, 2].map((a) => Math.max(0, Math.min(res - 1.001, (p[v * 3 + a] - min[a]) / cell - 0.5)));
      const [i, j, k] = f.map(Math.floor), [x, y, z] = [f[0] - i, f[1] - j, f[2] - k];
      let s = 0;
      for (let c = 0; c < 8; c++) {
        const dx = c & 1, dy = (c >> 1) & 1, dz = c >> 2;
        s += visAt(i + dx, j + dy, k + dz) * (dx ? x : 1 - x) * (dy ? y : 1 - y) * (dz ? z : 1 - z);
      }
      tint[v * 4 + 3] = Math.round(tint[v * 4 + 3] * (floor + (1 - floor) * s));
    }
  }
}

export function boundsOf(lod: PlantLod): { min: V3; max: V3 } {
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const { geometry: g } of lod.parts) for (let i = 0; i < g.vertexCount * 3; i++) {
    const a = i % 3;
    if (g.position[i] < min[a]) min[a] = g.position[i];
    if (g.position[i] > max[a]) max[a] = g.position[i];
  }
  return { min, max };
}

export function makeModel(species: SpeciesId, variant: number, lods: [PlantLod, PlantLod, PlantLod],
  o: { sway: number; branchSway: number; clearHeight: number }): PlantModel {
  for (const l of lods) l.parts = l.parts.filter((p) => p.geometry.index.length > 0);
  const { min, max } = boundsOf(lods[0]);
  return { species, variant, height: max[1], crown: (max[0] - min[0] + max[2] - min[2]) / 2, min, max, ...o, lods };
}

export const triCount = (lod: PlantLod) => lod.parts.reduce((n, p) => n + p.geometry.index.length / 3, 0);
