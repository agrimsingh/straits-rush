/** Geometry sink for the baker. Collects world-space triangles and packs them into quantised chunks. */
import { ShapeUtils, Vector2 } from 'three';
import atlas from '../../../src/phone/city/atlas.json';
import { STRIDE, UV_UNIT, type ChunkInfo } from '../../../src/phone/city/format';
import { hexToRgb, orient } from '../../../src/world/buildings/core/geom';
import type { Vec2 } from '../../../src/world/buildings/core/types';

export type V3 = [number, number, number];
export type RGB = [number, number, number];

export const TILE: Record<string, number> = {};
atlas.tiles.forEach((t, i) => (TILE[t.name] = i));
export const cells = (t: number): [number, number] => [atlas.tiles[t].cx, atlas.tiles[t].cy];
export const rgb = (h: string): RGB => hexToRgb(h);
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mul = (a: RGB, k: number): RGB => [Math.min(255, a[0] * k), Math.min(255, a[1] * k), Math.min(255, a[2] * k)];

/** Night lighting byte: 4 bits seed, 3 bits share of lit windows, 1 bit warm. */
export const lightByte = (seed: number, lit: number, warm: boolean) => (seed & 15) | (Math.max(0, Math.min(7, Math.round(lit * 7))) << 4) | (warm ? 128 : 0);

export function triangulate(poly: Vec2[], holes: Vec2[][] = []): { pts: Vec2[]; idx: number[] } {
  const c = poly.map((p) => new Vector2(p[0], p[1])), h = holes.map((r) => r.map((p) => new Vector2(p[0], p[1])));
  const faces = ShapeUtils.triangulateShape(c, h);
  const pts = [c, ...h].flat().map((v) => [v.x, v.y] as Vec2);
  const idx: number[] = [];
  for (const [a, b, d] of faces) {
    const A = pts[a], B = pts[b], C = pts[d];
    // counter-clockwise seen from above
    const up = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]);
    if (up >= 0) idx.push(a, b, d); else idx.push(a, d, b);
  }
  return { pts, idx };
}

const F = 13; // x y z nx ny nz ao u v r g b packed

export class Sink {
  v: number[] = [];
  idx: number[] = [];
  tile = 0; col: RGB = [255, 255, 255]; light = 0;
  /** Metres per tile for planar mapping. */
  scale = 6;
  ao = 1;
  /** Optional per-vertex occlusion. */
  aoFn: ((x: number, y: number, z: number) => number) | null = null;
  /** Baked local sun shadow, 0 lit to 1 shaded; the shader cuts the edge at 0.5. */
  shade = 0;

  get count() { return this.v.length / F; }
  get tris() { return this.idx.length / 3; }
  set(tile: string | number, col: RGB, scale = 6, ao = 1) {
    this.tile = typeof tile === 'string' ? TILE[tile] : tile;
    if (this.tile === undefined) throw new Error(`no tile ${tile}`);
    this.col = col; this.scale = scale; this.ao = ao; return this;
  }
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, ao = 1) {
    const a = this.ao * ao * (this.aoFn ? this.aoFn(x, y, z) : 1);
    this.v.push(x, y, z, nx, ny, nz, a, u, v, this.col[0], this.col[1], this.col[2], (this.tile | (Math.round(Math.max(0, Math.min(1, this.shade)) * 255) << 8)) + this.light * 65536);
    return this.count - 1;
  }
  tri(a: number, b: number, c: number) { this.idx.push(a, b, c); }

  /** Quad a b c d counter-clockwise seen from the front; uv per corner. */
  quad(a: V3, b: V3, c: V3, d: V3, uv?: number[], ao?: number[]) {
    const n = normal(a, b, d);
    if (!n) return;
    const t = uv ?? this.planar([a, b, c, d], n);
    const i = this.vert(a[0], a[1], a[2], n[0], n[1], n[2], t[0], t[1], ao?.[0]);
    this.vert(b[0], b[1], b[2], n[0], n[1], n[2], t[2], t[3], ao?.[1]);
    this.vert(c[0], c[1], c[2], n[0], n[1], n[2], t[4], t[5], ao?.[2]);
    this.vert(d[0], d[1], d[2], n[0], n[1], n[2], t[6], t[7], ao?.[3]);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  face(a: V3, b: V3, c: V3, uv?: number[]) {
    const n = normal(a, b, c);
    if (!n) return;
    const t = uv ?? this.planar([a, b, c], n);
    const i = this.vert(a[0], a[1], a[2], n[0], n[1], n[2], t[0], t[1]);
    this.vert(b[0], b[1], b[2], n[0], n[1], n[2], t[2], t[3]);
    this.vert(c[0], c[1], c[2], n[0], n[1], n[2], t[4], t[5]);
    this.idx.push(i, i + 1, i + 2);
  }
  /** Face wound to point along `dir`. */
  faceTo(a: V3, b: V3, c: V3, dir: V3, uv?: number[]) {
    const n = normal(a, b, c); if (!n) return;
    if (n[0] * dir[0] + n[1] * dir[1] + n[2] * dir[2] < 0) this.face(a, c, b, uv && [uv[0], uv[1], uv[4], uv[5], uv[2], uv[3]]); else this.face(a, b, c, uv);
  }
  quadTo(a: V3, b: V3, c: V3, d: V3, dir: V3, uv?: number[], ao?: number[]) {
    const n = normal(a, b, d) ?? normal(a, b, c); if (!n) return;
    if (n[0] * dir[0] + n[1] * dir[1] + n[2] * dir[2] < 0) this.quad(a, d, c, b, uv && [uv[0], uv[1], uv[6], uv[7], uv[4], uv[5], uv[2], uv[3]], ao && [ao[0], ao[3], ao[2], ao[1]]);
    else this.quad(a, b, c, d, uv, ao);
  }
  planar(p: V3[], n: V3): number[] {
    const s = 1 / this.scale, out: number[] = [];
    let tx = 1, tz = 0;
    const hl = Math.hypot(n[0], n[2]);
    if (hl > 0.3) { tx = n[2] / hl; tz = -n[0] / hl; }
    let u0 = Infinity, v0 = Infinity;
    for (const q of p) {
      let u: number, v: number;
      if (Math.abs(n[1]) > 0.95) { u = q[0] * s; v = -q[2] * s; }
      else {
        u = (q[0] * tx + q[2] * tz) * s;
        // distance up the slope
        v = (q[1] * hl - ((q[0] * n[0] + q[2] * n[2]) / hl) * n[1]) * s;
      }
      out.push(u, v); u0 = Math.min(u0, u); v0 = Math.min(v0, v);
    }
    u0 = Math.floor(u0); v0 = Math.floor(v0);
    for (let i = 0; i < out.length; i += 2) { out[i] -= u0; out[i + 1] -= v0; }
    return out;
  }
  /** Vertical wall from a (left) to b (right) seen from outside. */
  wall(a: Vec2, b: Vec2, y0: number, y1: number, uv?: [number, number, number, number], ao0 = 1, ao1 = 1) {
    if (y1 - y0 < 0.01) return;
    const A: V3 = [a[0], y0, a[1]], B: V3 = [b[0], y0, b[1]], C: V3 = [b[0], y1, b[1]], D: V3 = [a[0], y1, a[1]];
    this.quad(A, B, C, D, uv && [uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]], [ao0, ao0, ao1, ao1]);
  }
  walls(poly: Vec2[], y0: number, y1: number, ao0 = 1, ao1 = 1) {
    for (let i = 0; i < poly.length; i++) this.wall(poly[i], poly[(i + 1) % poly.length], y0, y1, undefined, ao0, ao1);
  }
  cap(poly: Vec2[], y: number, holes: Vec2[][] = [], down = false, ao = 1) {
    if (poly.length < 3) return;
    const { pts, idx } = triangulate(poly, holes);
    if (!idx.length) return;
    let x0 = Infinity, z1 = -Infinity;
    for (const p of pts) { x0 = Math.min(x0, p[0]); z1 = Math.max(z1, p[1]); }
    const base = this.count, s = 1 / this.scale;
    for (const p of pts) this.vert(p[0], y, p[1], 0, down ? -1 : 1, 0, (p[0] - x0) * s, (z1 - p[1]) * s, ao);
    for (let i = 0; i < idx.length; i += 3) down ? this.tri(base + idx[i], base + idx[i + 2], base + idx[i + 1]) : this.tri(base + idx[i], base + idx[i + 1], base + idx[i + 2]);
  }
  prism(poly: Vec2[], y0: number, y1: number, bottom = false) {
    const p = orient(poly);
    this.walls(p, y0, y1); this.cap(p, y1); if (bottom) this.cap(p, y0, [], true);
  }
  /** Band between two rings with the same vertex count. */
  loft(a: Vec2[], ya: number, b: Vec2[], yb: number, ao0 = 1, ao1 = 1) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      this.quad([a[i][0], ya, a[i][1]], [a[j][0], ya, a[j][1]], [b[j][0], yb, b[j][1]], [b[i][0], yb, b[i][1]], undefined, [ao0, ao0, ao1, ao1]);
    }
  }
  /**
   * Box in a wall frame: origin o, t along the wall, n outward. Faces: 1 front, 2 back, 4 left, 8 right, 16 top, 32 bottom.
   */
  box(f: Frame, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number, faces = 61, ao = 1) {
    const P = (s: number, y: number, d: number): V3 => [f.x + f.tx * s + f.nx * d, y, f.z + f.tz * s + f.nz * d];
    const A = [ao, ao, 1, 1];
    if (faces & 1) this.quad(P(s0, y0, d1), P(s1, y0, d1), P(s1, y1, d1), P(s0, y1, d1), undefined, A);
    if (faces & 2) this.quad(P(s1, y0, d0), P(s0, y0, d0), P(s0, y1, d0), P(s1, y1, d0), undefined, A);
    if (faces & 4) this.quad(P(s0, y0, d0), P(s0, y0, d1), P(s0, y1, d1), P(s0, y1, d0), undefined, A);
    if (faces & 8) this.quad(P(s1, y0, d1), P(s1, y0, d0), P(s1, y1, d0), P(s1, y1, d1), undefined, A);
    if (faces & 16) this.quad(P(s0, y1, d1), P(s1, y1, d1), P(s1, y1, d0), P(s0, y1, d0));
    if (faces & 32) this.quad(P(s0, y0, d0), P(s1, y0, d0), P(s1, y0, d1), P(s0, y0, d1), undefined, [0.6, 0.6, 0.7, 0.7]);
  }
  /** Quad in a wall frame with per-corner occlusion and local shadow. */
  fq(f: Frame, c: V3[], dir: V3, uv?: number[], ao?: number[], sh?: number[]) {
    const P = c.map((q): V3 => [f.x + f.tx * q[0] + f.nx * q[2], q[1], f.z + f.tz * q[0] + f.nz * q[2]]);
    let n = normal(P[0], P[1], P[3]); if (!n) return;
    const D: V3 = [f.tx * dir[0] + f.nx * dir[2], dir[1], f.tz * dir[0] + f.nz * dir[2]];
    const flip = n[0] * D[0] + n[1] * D[1] + n[2] * D[2] < 0;
    if (flip) n = [-n[0], -n[1], -n[2]];
    const t = uv ?? this.planar(P, n), keep = this.shade, i = this.count;
    for (let k = 0; k < 4; k++) {
      if (sh) this.shade = Math.max(keep, sh[k]);
      this.vert(P[k][0], P[k][1], P[k][2], n[0], n[1], n[2], t[k * 2], t[k * 2 + 1], ao?.[k] ?? 1);
    }
    this.shade = keep;
    if (flip) this.idx.push(i, i + 2, i + 1, i, i + 3, i + 2); else this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  rect(f: Frame, s0: number, s1: number, y0: number, y1: number, d: number, uv?: [number, number, number, number], ao0 = 1, ao1 = 1) {
    this.wall(at(f, s0, d), at(f, s1, d), y0, y1, uv, ao0, ao1);
  }
}

export interface Frame { x: number; z: number; tx: number; tz: number; nx: number; nz: number; len: number }
export function frame(a: Vec2, b: Vec2): Frame {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, tx = (b[0] - a[0]) / len, tz = (b[1] - a[1]) / len;
  return { x: a[0], z: a[1], tx, tz, nx: -tz, nz: tx, len };
}
export const at = (f: Frame, s: number, d = 0): Vec2 => [f.x + f.tx * s + f.nx * d, f.z + f.tz * s + f.nz * d];

function normal(a: V3, b: V3, c: V3): V3 | null {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z);
  return l < 1e-7 ? null : [x / l, y / l, z / l];
}

export interface Packed { info: ChunkInfo; data: ArrayBuffer; index: Uint16Array | null }

export function sphere(b: number[]): [number, number, number, number] {
  const r = (v: number) => Math.round(v * 10) / 10;
  return [r((b[0] + b[3]) / 2), r((b[1] + b[4]) / 2), r((b[2] + b[5]) / 2), r(Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2 + 0.2)];
}

/** Packs a sink, splitting at 65535 vertices. */
export function pack(s: Sink, kind: 'solid' | 'ground', far?: number): Packed[] {
  const out: Packed[] = [];
  const v = s.v;
  let start = 0;
  while (start < s.idx.length) {
    const map = new Map<number, number>(), idx: number[] = [];
    let k = start;
    for (; k < s.idx.length && map.size < 65000; k += 3) for (let j = 0; j < 3; j++) {
      const o = s.idx[k + j]; let m = map.get(o);
      if (m === undefined) map.set(o, (m = map.size));
      idx.push(m);
    }
    start = k;
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const o of map.keys()) for (let a = 0; a < 3; a++) { const c = v[o * F + a]; if (c < b[a]) b[a] = c; if (c > b[a + 3]) b[a + 3] = c; }
    const ext = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2], 1);
    let q = 1 / 128; while (ext / q > 65000) q *= 2;
    const o: V3 = [Math.floor(b[0]), Math.floor(b[1]), Math.floor(b[2])];
    const n = map.size, data = new ArrayBuffer(n * STRIDE), u16 = new Uint16Array(data), i8 = new Int8Array(data), u8 = new Uint8Array(data);
    const c8 = (x: number) => Math.max(0, Math.min(255, Math.round(x)));
    for (const [src, m] of map) {
      const p = src * F, w = m * 10, y = m * STRIDE, packed = v[p + 12];
      for (let a = 0; a < 3; a++) { u16[w + a] = Math.round((v[p + a] - o[a]) / q); i8[y + 8 + a] = Math.round(v[p + 3 + a] * 127); }
      u16[w + 3] = packed & 0xffff;
      i8[y + 11] = Math.round(Math.max(0, Math.min(1, v[p + 6])) * 127);
      u16[w + 6] = Math.max(0, Math.min(65535, Math.round(v[p + 7] * UV_UNIT)));
      u16[w + 7] = Math.max(0, Math.min(65535, Math.round(v[p + 8] * UV_UNIT)));
      u8[y + 16] = c8(v[p + 9]); u8[y + 17] = c8(v[p + 10]); u8[y + 18] = c8(v[p + 11]); u8[y + 19] = Math.floor(packed / 65536);
    }
    out.push({ info: { kind, o, q, s: sphere(b), n, i: idx.length, at: 0, ...(far ? { far } : {}) }, data, index: Uint16Array.from(idx) });
  }
  return out;
}
