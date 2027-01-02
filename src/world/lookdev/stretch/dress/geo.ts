import * as THREE from 'three';
import { parkBuilder } from '../../../../perf/mem/dressing/park';
import { HERO_MATS, type HeroMat } from '../../../buildings/hero/api';

export type V = [number, number, number];
export type Rect = [number, number, number, number];

/** Surface ids: 0..39 scanned library materials, then authored surfaces. */
export const M = Object.fromEntries(HERO_MATS.map((n, i) => [n, i])) as Record<HeroMat, number>;
export const S = {
  flat: 40,      // plain, param = roughness
  gloss: 41,     // glazed ceramic / plastic
  metal: 42,     // bare metal, param = roughness
  atlas: 43,     // printed atlas cell
  glow: 44,      // emissive fixture
  lantern: 45,   // paper lantern, uv around / along
  room: 46,      // parallax interior, param = layer
  shutter: 47,   // louvred timber
  roller: 48,    // roller shutter
  stripe: 49,    // striped canvas
  peranakan: 50, // patterned tiles
  planks: 51,
  leaf: 52,      // alpha-cut atlas card
  lattice: 53,
  bulb: 54,
  rubber: 55,
  floor: 56,     // interior floor tiles
  screen: 57,    // backlit atlas cell
  hazard: 58,
  cloth: 59,
  asphalt: 60,
  slabs: 61,     // large granite slabs on a darker grid, par = grid pitch
  cut: 62,       // alpha-cut lit atlas cell
} as const;

const lin = new Map<number, V>();
export function rgb(hex: number): V {
  let c = lin.get(hex);
  if (!c) { const t = new THREE.Color(hex); c = [t.r, t.g, t.b]; lin.set(hex, c); }
  return c;
}
export const mixHex = (a: number, b: number, t: number) => {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
  return ch(16) | ch(8) | ch(0);
};
export const scaleHex = (a: number, k: number) => (k < 1 ? mixHex(0, a, k) : mixHex(a, 0xffffff, Math.min(1, k - 1)));

export class Rng {
  constructor(public s = 1) { this.s = (s * 2654435761) >>> 0 || 7; }
  next() { let t = (this.s = (this.s + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  r(a: number, b: number) { return a + (b - a) * this.next(); }
  i(n: number) { return Math.floor(this.next() * n); }
  p(prob: number) { return this.next() < prob; }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.next() * a.length)]; }
}

export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const lerp = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const up = (a: V, h: number): V => [a[0], a[1] + h, a[2]];
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: V) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V): V => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Affine frame: columns x, y, z and origin. */
export class Xf {
  constructor(public x: V = [1, 0, 0], public y: V = [0, 1, 0], public z: V = [0, 0, 1], public o: V = [0, 0, 0]) {}
  /** Frame whose +z points along (nx, nz). */
  static facing(o: V, nx: number, nz: number) { const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; return new Xf([nz, 0, -nx], [0, 1, 0], [nx, 0, nz], o); }
  static yaw(o: V, a: number) { return Xf.facing(o, Math.sin(a), Math.cos(a)); }
  p(x: number, y: number, z: number): V { return [this.o[0] + this.x[0] * x + this.y[0] * y + this.z[0] * z, this.o[1] + this.x[1] * x + this.y[1] * y + this.z[1] * z, this.o[2] + this.x[2] * x + this.y[2] * y + this.z[2] * z]; }
  d(x: number, y: number, z: number): V { return [this.x[0] * x + this.y[0] * y + this.z[0] * z, this.x[1] * x + this.y[1] * y + this.z[1] * z, this.x[2] * x + this.y[2] * y + this.z[2] * z]; }
  /** Child frame moved and turned about its y axis. */
  at(x: number, y: number, z: number, yaw = 0, s = 1) {
    const c = Math.cos(yaw) * s, n = Math.sin(yaw) * s;
    return new Xf(this.d(c, 0, -n), this.d(0, s, 0), this.d(n, 0, c), this.p(x, y, z));
  }
  /** Child tilted about its x axis (positive tips +y toward +z). */
  tilt(x: number, y: number, z: number, a: number) {
    const c = Math.cos(a), n = Math.sin(a);
    return new Xf(this.x, this.d(0, c, n), this.d(0, -n, c), this.p(x, y, z));
  }
  /** Child rolled about its z axis. */
  roll(x: number, y: number, z: number, a: number) {
    const c = Math.cos(a), n = Math.sin(a);
    return new Xf(this.d(c, n, 0), this.d(-n, c, 0), this.z, this.p(x, y, z));
  }
  /** Heading of something facing local +z. */
  heading(yaw = 0) { const d = this.d(Math.sin(yaw), 0, Math.cos(yaw)); return Math.atan2(-d[0], -d[2]); }
}

export const STRIDE = 20; // pos3 nor3 uv2 col4 surf4 light4

/** Growable interleaved vertex store. */
export class Buf {
  a = new Float32Array(STRIDE * 4096); n = 0;
  idx = new Uint32Array(8192); ni = 0;
  grow() { if ((this.n + 64) * STRIDE > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; } }
  tri(i: number, j: number, k: number) {
    if (this.ni + 3 > this.idx.length) { const b = new Uint32Array(this.idx.length * 2); b.set(this.idx); this.idx = b; }
    this.idx[this.ni++] = i; this.idx[this.ni++] = j; this.idx[this.ni++] = k;
  }
  get tris() { return this.ni / 3; }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), ib = new THREE.InterleavedBuffer(this.a.slice(0, this.n * STRIDE), STRIDE);
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0));
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(ib, 3, 3));
    g.setAttribute('dUv', new THREE.InterleavedBufferAttribute(ib, 2, 6));
    g.setAttribute('dCol', new THREE.InterleavedBufferAttribute(ib, 4, 8));
    g.setAttribute('dSurf', new THREE.InterleavedBufferAttribute(ib, 4, 12));
    g.setAttribute('dLight', new THREE.InterleavedBufferAttribute(ib, 4, 16));
    g.setIndex(new THREE.BufferAttribute(this.idx.slice(0, this.ni), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    parkBuilder(this, g, 'a', 'dressing builder', 'typed');
    return g;
  }
}

export const I = new Xf();

/** Modelling pen writing into a Buf through the current frame. */
export class G {
  f: Xf = I;
  col: V = [1, 1, 1]; ao = 1;
  surf = 40; em = 0; par = 0.6; enc = 0;
  /** Authored interior irradiance added on top of the bake. */
  fill: V = [0, 0, 0];
  /** Share of the outdoor bake this surface receives. */
  recv = 1;
  /** Segment multiplier for round things. */
  q = 1;
  rect: Rect | null = null;
  constructor(public b: Buf = new Buf()) {}

  /** Scanned material tinted to `hex`. */
  m(surf: number, hex: number, em = 0, par = 0) { this.surf = surf; this.col = rgb(hex); this.em = em; this.par = par; this.rect = null; return this; }
  flat(hex: number, rough = 0.6, em = 0) { return this.m(S.flat, hex, em, rough); }
  gloss(hex: number, em = 0) { return this.m(S.gloss, hex, em, 0.25); }
  metal(hex: number, rough = 0.35) { return this.m(S.metal, hex, 0, rough); }
  glow(hex: number, em: number) { return this.m(S.glow, hex, em, 0); }
  img(r: Rect, em = 0, surf: number = S.atlas, hex = 0xffffff) { this.m(surf, hex, em, 0); this.rect = r; return this; }
  /** Printed board lit after dark only. */
  board(r: Rect, em: number, hex = 0xffffff) { this.img(r, em, S.screen, hex); this.par = 1; return this; }

  seg(n: number) { return Math.max(3, Math.round(n * this.q)); }

  /** World-space vertex. */
  vw(p: V, n: V, u: number, v: number, ao = 1) {
    const b = this.b; b.grow();
    const a = b.a, o = b.n * STRIDE;
    a[o] = p[0]; a[o + 1] = p[1]; a[o + 2] = p[2]; a[o + 3] = n[0]; a[o + 4] = n[1]; a[o + 5] = n[2];
    a[o + 6] = u; a[o + 7] = v;
    a[o + 8] = this.col[0]; a[o + 9] = this.col[1]; a[o + 10] = this.col[2]; a[o + 11] = this.ao * ao;
    a[o + 12] = this.surf; a[o + 13] = this.em; a[o + 14] = this.par; a[o + 15] = this.enc;
    a[o + 16] = this.fill[0]; a[o + 17] = this.fill[1]; a[o + 18] = this.fill[2]; a[o + 19] = this.recv;
    return b.n++;
  }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, ao = 1) {
    const f = this.f;
    return this.vw(f.p(x, y, z), norm(f.d(nx, ny, nz)), u, v, ao);
  }
  quadIdx(i: number, j: number, k: number, l: number) { this.b.tri(i, j, k); this.b.tri(i, k, l); }

  private uv(u: number, v: number): [number, number] { const r = this.rect; return r ? [r[0] + (r[2] - r[0]) * u, r[1] + (r[3] - r[1]) * v] : [u, v]; }
  private unit() { return !!this.rect || this.surf === S.room; }

  /** World quad, counter-clockwise from bottom left. */
  quadW(a: V, b: V, c: V, d: V, ao0 = 1, ao1 = 1, uvs?: number[]) {
    let n = cross(sub(b, a), sub(d, a)); if (len(n) < 1e-9) n = cross(sub(c, b), sub(d, b)); n = norm(n);
    let t = uvs;
    if (!t) {
      const un = this.unit(), w = un ? 1 : len(sub(b, a)), h = un ? 1 : len(sub(d, a));
      const o = un ? 0 : ((a[0] * 0.731 + a[1] * 0.37 + a[2] * 0.113) % 7 + 7) % 7;
      t = [...this.uv(o, o), ...this.uv(o + w, o), ...this.uv(o + w, o + h), ...this.uv(o, o + h)];
    }
    const i = this.vw(a, n, t[0], t[1], ao0); this.vw(b, n, t[2], t[3], ao0); this.vw(c, n, t[4], t[5], ao1); this.vw(d, n, t[6], t[7], ao1);
    this.quadIdx(i, i + 1, i + 2, i + 3);
  }
  quad(a: V, b: V, c: V, d: V, ao0 = 1, ao1 = 1) { const f = this.f; this.quadW(f.p(...a), f.p(...b), f.p(...c), f.p(...d), ao0, ao1); }
  quad2(a: V, b: V, c: V, d: V) { this.quad(a, b, c, d); this.quad(b, a, d, c); }
  triW(a: V, b: V, c: V) {
    const n = norm(cross(sub(b, a), sub(c, a))), t = norm(sub(b, a)), s = cross(n, t), r = sub(c, a);
    const i = this.vw(a, n, 0, 0); this.vw(b, n, len(sub(b, a)), 0); this.vw(c, n, dot(r, t), dot(r, s)); this.b.tri(i, i + 1, i + 2);
  }
  tri(a: V, b: V, c: V) { const f = this.f; this.triW(f.p(...a), f.p(...b), f.p(...c)); }

  /** Front-facing panel in local xy. */
  panel(x0: number, y0: number, x1: number, y1: number, z: number, ao0 = 1, ao1 = 1) { this.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], ao0, ao1); }
  back(x0: number, y0: number, x1: number, y1: number, z: number) { this.quad([x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z]); }
  top(x0: number, z0: number, x1: number, z1: number, y: number, ao = 1) { this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], ao, ao); }
  under(x0: number, z0: number, x1: number, z1: number, y: number, ao = 1) { this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], ao, ao); }

  /** Axis-aligned box by extents. skip bits: 1 +x, 2 -x, 4 +y, 8 -y, 16 +z, 32 -z. */
  bx(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 0, ao0 = 1) {
    if (!(skip & 16)) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], ao0);
    if (!(skip & 32)) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], ao0);
    if (!(skip & 1)) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], ao0);
    if (!(skip & 2)) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], ao0);
    if (!(skip & 4)) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    if (!(skip & 8)) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], ao0, ao0);
  }
  /** Box from its base centre. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, skip = 8, ao0 = 1) { this.bx(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, skip, ao0); }

  /** Box with chamfered vertical edges and top. */
  cbox(x: number, y: number, z: number, w: number, h: number, d: number, c = 0.02, ao0 = 1) {
    if (this.q < 0.7) { this.box(x, y, z, w, h, d, 8, ao0); return; }
    const hw = w / 2, hd = d / 2;
    const ring = (yy: number, k: number): V[] => {
      const a = hw - k, b = hd - k, e = Math.max(0.002, c - k * 0.4);
      return [[x - a + e, yy, z + b], [x + a - e, yy, z + b], [x + a, yy, z + b - e], [x + a, yy, z - b + e], [x + a - e, yy, z - b], [x - a + e, yy, z - b], [x - a, yy, z - b + e], [x - a, yy, z + b - e]];
    };
    const A = ring(y, 0), B = ring(y + h - c, 0), C = ring(y + h, c);
    for (let i = 0; i < 8; i++) { const j = (i + 1) & 7; this.quad(A[i], A[j], B[j], B[i], ao0); this.quad(B[i], B[j], C[j], C[i]); }
    this.quad(C[7], C[2], C[3], C[6]); this.quad(C[0], C[1], C[2], C[7]); this.quad(C[6], C[3], C[4], C[5]);
  }

  /** Lathe about local y through (x, y, z). Profile runs bottom to top. */
  lathe(x: number, y: number, z: number, prof: readonly (readonly [number, number])[], n = 12, o: { unit?: boolean; flat?: boolean; a0?: number; a1?: number; sz?: number; ao?: (t: number) => number } = {}) {
    n = this.seg(n);
    const a0 = o.a0 ?? 0, a1 = o.a1 ?? Math.PI * 2, sz = o.sz ?? 1, L = prof.length;
    const acc = [0]; for (let i = 1; i < L; i++) acc.push(acc[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
    const tot = acc[L - 1] || 1, rmax = Math.max(...prof.map((p) => p[0]));
    const sn = (i: number): [number, number] => { const dr = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1], l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l]; };
    const un = o.unit || this.unit();
    let prev = -1;
    for (let i = 0; i < L - 1; i++) {
      const [nr, ny] = sn(i);
      const blend = (j: number): [number, number] => {
        if (o.flat || j < 0 || j >= L - 1) return [nr, ny];
        const [mr, my] = sn(j); if (mr * nr + my * ny < 0.6) return [nr, ny];
        const l = Math.hypot(mr + nr, my + ny) || 1; return [(mr + nr) / l, (my + ny) / l];
      };
      const row = (k: number, nn: [number, number]) => {
        const base = this.b.n, t = acc[k] / tot, [r, h] = prof[k];
        for (let s = 0; s <= n; s++) {
          const a = a0 + ((a1 - a0) * s) / n, c = Math.cos(a), si = Math.sin(a);
          const [u, v] = un ? this.uv(1 - s / n, t) : [(s / n) * (a1 - a0) * rmax, acc[k]];
          this.v(x + c * r, y + h, z + si * r * sz, c * nn[0], nn[1], (si * nn[0]) / sz, u, v, o.ao ? o.ao(t) : 1);
        }
        return base;
      };
      const lo = blend(i - 1), hi = blend(i + 1);
      const A = prev >= 0 && (lo[0] !== nr || lo[1] !== ny) ? prev : row(i, lo), B = row(i + 1, hi);
      for (let s = 0; s < n; s++) this.quadIdx(A + s, B + s, B + s + 1, A + s + 1);
      prev = B;
    }
  }
  cyl(x: number, y: number, z: number, r: number, h: number, n = 10, r1 = r, cap = true) {
    this.lathe(x, y, z, cap ? [[r, 0], [r1, h], [0, h]] : [[r, 0], [r1, h]], n);
  }
  ball(x: number, y: number, z: number, r: number, n = 8, sy = 1, sz = 1) {
    const k = Math.max(3, Math.round(n * 0.6 * this.q)), prof: [number, number][] = [];
    for (let i = 0; i <= k; i++) { const a = -Math.PI / 2 + (Math.PI * i) / k; prof.push([Math.max(0, Math.cos(a)) * r, Math.sin(a) * r * sy]); }
    this.lathe(x, y, z, prof, n, { sz });
  }

  /** Tube along a world polyline. */
  tubeW(pts: V[], r: number | ((t: number) => number), n = 6, caps = false) {
    n = this.seg(n);
    const R = typeof r === 'number' ? () => r : r;
    let side: V | null = null, acc = 0, prev = -1;
    for (let i = 0; i < pts.length; i++) {
      const d = norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
      if (!side) side = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
      else side = norm(add(side, d, -dot(side, d)));
      const u = cross(d, side), rr = R(i / (pts.length - 1));
      if (i) acc += len(sub(pts[i], pts[i - 1]));
      const base = this.b.n;
      for (let s = 0; s <= n; s++) {
        const a = (s / n) * Math.PI * 2, nn = add([side[0] * Math.cos(a), side[1] * Math.cos(a), side[2] * Math.cos(a)], u, Math.sin(a));
        this.vw(add(pts[i], nn, rr), nn, (s / n) * 6.28 * rr, acc);
      }
      if (prev >= 0) for (let s = 0; s < n; s++) this.quadIdx(prev + s, prev + s + 1, base + s + 1, base + s);
      prev = base;
    }
    if (caps) {
      const e = pts[pts.length - 1], d = norm(sub(e, pts[pts.length - 2])), c = this.vw(e, d, 0, 0);
      for (let s = 0; s < n; s++) this.b.tri(prev + s, prev + s + 1, c);
    }
  }
  tube(pts: V[], r: number | ((t: number) => number), n = 6, caps = false) { this.tubeW(pts.map((p) => this.f.p(...p)), r, n, caps); }
  rod(a: V, b: V, r: number, n = 6) { this.tube([a, b], r, n); }

  /** Rectangular bar between two world points. */
  barW(a: V, b: V, w: number, h = w) {
    const d = norm(sub(b, a)), s = norm(cross(d, Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), u = cross(s, d);
    const r = (p: V) => [add(add(p, s, -w / 2), u, -h / 2), add(add(p, s, w / 2), u, -h / 2), add(add(p, s, w / 2), u, h / 2), add(add(p, s, -w / 2), u, h / 2)];
    const A = r(a), B = r(b);
    for (let i = 0; i < 4; i++) { const j = (i + 1) & 3; this.quadW(A[i], B[i], B[j], A[j]); }
  }
  bar(a: V, b: V, w: number, h = w) { this.barW(this.f.p(...a), this.f.p(...b), w, h); }

  /** Extrude a 2D outline (counter-clockwise in local xy) from z0 to z1. Convex or star-shaped around its centroid. */
  prism(pts: readonly (readonly [number, number])[], z0: number, z1: number, backFace = false) {
    let cx = 0, cy = 0; for (const p of pts) { cx += p[0]; cy += p[1]; } cx /= pts.length; cy /= pts.length;
    const c = this.v(cx, cy, z1, 0, 0, 1, cx, cy), base = this.b.n;
    for (const p of pts) this.v(p[0], p[1], z1, 0, 0, 1, p[0], p[1]);
    for (let i = 0; i < pts.length; i++) this.b.tri(c, base + i, base + ((i + 1) % pts.length));
    if (backFace) {
      const c2 = this.v(cx, cy, z0, 0, 0, -1, cx, cy), b2 = this.b.n;
      for (const p of pts) this.v(p[0], p[1], z0, 0, 0, -1, p[0], p[1]);
      for (let i = 0; i < pts.length; i++) this.b.tri(c2, b2 + ((i + 1) % pts.length), b2 + i);
    }
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      this.quad([p[0], p[1], z1], [p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1]);
    }
  }
  /** Moulding: profile of [out, up] pairs running bottom to top, swept along local x. */
  mould(x0: number, x1: number, y: number, z: number, prof: readonly (readonly [number, number])[]) {
    for (let i = 0; i < prof.length - 1; i++) {
      const [o0, h0] = prof[i], [o1, h1] = prof[i + 1], ao = h1 > h0 ? 1 : 0.75;
      this.quad([x0, y + h0, z + o0], [x1, y + h0, z + o0], [x1, y + h1, z + o1], [x0, y + h1, z + o1], ao, ao);
    }
    for (let i = 1; i < prof.length - 1; i++) {
      const a = prof[0], b = prof[i], c = prof[i + 1];
      this.tri([x1, y + a[1], z + a[0]], [x1, y + c[1], z + c[0]], [x1, y + b[1], z + b[0]]);
      this.tri([x0, y + a[1], z + a[0]], [x0, y + b[1], z + b[0]], [x0, y + c[1], z + c[0]]);
    }
  }
  /** Disc facing +z. */
  disc(x: number, y: number, z: number, r: number, n = 16, face = 1) {
    n = this.seg(n);
    const [cu, cv] = this.uv(0.5, 0.5), c = this.v(x, y, z, 0, 0, face, cu, cv);
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a), [u, v] = this.uv(0.5 + cs / 2, 0.5 + sn / 2);
      this.v(x + cs * r * face, y + sn * r, z, 0, 0, face, u, v);
      if (i) this.b.tri(c, c + i, c + i + 1);
    }
  }
  /** Subdivided grid surface in local space. */
  grid(nu: number, nv: number, fn: (u: number, v: number) => V, su = 1, sv = 1, two = false) {
    const P: V[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(this.f.p(...fn(i / nu, j / nv)));
    const at = (i: number, j: number) => P[Math.max(0, Math.min(nv, j)) * (nu + 1) + Math.max(0, Math.min(nu, i))];
    for (const side of two ? [1, -1] : [1]) {
      const base = this.b.n;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const n = norm(cross(sub(at(i + 1, j), at(i - 1, j)), sub(at(i, j + 1), at(i, j - 1))));
        const [u, v] = this.unit() ? this.uv(i / nu, j / nv) : [(i / nu) * su, (j / nv) * sv];
        this.vw(at(i, j), [n[0] * side, n[1] * side, n[2] * side], u, v);
      }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i, b = a + 1, c = b + nu + 1, d = a + nu + 1;
        if (side > 0) this.quadIdx(a, b, c, d); else this.quadIdx(a, d, c, b);
      }
    }
  }
  /** Run fn in a child frame. */
  in(f: Xf, fn: () => void) { const o = this.f; this.f = f; fn(); this.f = o; }
}

export function mergeBufs(list: Buf[]): Buf {
  const o = new Buf(), n = list.reduce((s, b) => s + b.n, 0), ni = list.reduce((s, b) => s + b.ni, 0);
  o.a = new Float32Array(n * STRIDE); o.idx = new Uint32Array(ni);
  for (const b of list) { o.a.set(b.a.subarray(0, b.n * STRIDE), o.n * STRIDE); for (let i = 0; i < b.ni; i++) o.idx[o.ni++] = b.idx[i] + o.n; o.n += b.n; }
  return o;
}
