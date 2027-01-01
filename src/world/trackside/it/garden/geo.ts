// Merged world-space geometry for the garden edges. One vertex layout serves masonry, timber, steel,
// signs and foliage, so a whole stretch draws in one call.
import * as THREE from 'three';
import { scanIndex } from '../../../../render/materials/pbr/catalog';
import type { Cell } from '../../../lookdev/stretch/nature/assets';
import { lampGrid, lampLookup } from '../itperf/lamps';
import { finish, type Steps } from '../itperf/steps';

export type V = [number, number, number];
export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V): V => mul(a, 1 / (len(a) || 1));
export const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const UP: V = [0, 1, 0];
export const lift = (a: V, h: number): V => [a[0], a[1] + h, a[2]];
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ss = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export class Rng {
  s: number;
  constructor(s: number) { this.s = (s * 2654435761) >>> 0 || 1; }
  next() { let t = (this.s = (this.s + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  r(a: number, b: number) { return a + (b - a) * this.next(); }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.next() * a.length) % a.length]; }
}

/** Surface codes. 0 and up are leaf atlas layers. */
export const BLADE = -10, PLAIN = -11, GLOW = -12, SIGN = -14;
/** Scanned garden surfaces: concrete, setts, pebble, grass, bark, palm bark, rock, mulch. */
export const SCAN = { concrete: -1, setts: -2, pebble: -3, grass: -4, bark: -5, palm: -6, rock: -7, mulch: -8 };
export const pbr = (name: string) => -20 - Math.max(0, scanIndex(name));

/** Growable float storage. */
class Buf {
  a = new Float32Array(1 << 14); n = 0;
  room(k: number) { if (this.n + k > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; } }
  out() { return this.a.slice(0, this.n); }
}

export const STRIDE = 14; // p3 n3 uv2 c3 code ao gloss

export class Geo {
  v = new Buf(); idx: number[] = [];
  code = PLAIN; c: V = [1, 1, 1]; ao = 1; gloss = 0;
  get count() { return this.v.n / STRIDE; }
  get tris() { return this.idx.length / 3; }
  use(code: number, c: V, gloss = 0, ao = 1) { this.code = code; this.c = c; this.gloss = gloss; this.ao = ao; return this; }
  vert(p: V, n: V, u: number, w: number, ao = this.ao, c = this.c) {
    const B = this.v; B.room(STRIDE); const a = B.a; let i = B.n;
    a[i++] = p[0]; a[i++] = p[1]; a[i++] = p[2]; a[i++] = n[0]; a[i++] = n[1]; a[i++] = n[2];
    a[i++] = u; a[i++] = w; a[i++] = c[0]; a[i++] = c[1]; a[i++] = c[2]; a[i++] = this.code; a[i++] = ao; a[i++] = this.gloss;
    B.n = i; return i / STRIDE - 1;
  }
  /** Quad facing `n` (or its own normal), uv in metres times `k`. */
  quad(a: V, b: V, c: V, d: V, n?: V, ao0 = this.ao, ao1 = this.ao, k = 1, u0 = 0, w0 = 0) {
    const g = norm(cross(sub(b, a), sub(d, a)));
    const N = n ?? g, i = this.count, W = len(sub(b, a)) * k, H = len(sub(d, a)) * k;
    this.vert(a, N, u0, w0, ao0); this.vert(b, N, u0 + W, w0, ao0); this.vert(c, N, u0 + W, w0 + H, ao1); this.vert(d, N, u0, w0 + H, ao1);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** Quad with explicit uv rectangle. */
  panel(a: V, b: V, c: V, d: V, r: [number, number, number, number]) {
    const n = norm(cross(sub(b, a), sub(d, a))), i = this.count;
    this.vert(a, n, r[0], r[1]); this.vert(b, n, r[2], r[1]); this.vert(c, n, r[2], r[3]); this.vert(d, n, r[0], r[3]);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  grid(i0: number, rows: number, cols: number) {
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
      const a = i0 + r * cols + c, b = a + cols;
      this.idx.push(a, a + 1, b + 1, a, b + 1, b);
    }
  }
  /** Beam from a to b, `w` across and `h` tall, with chamfered long edges. uv runs along the beam. */
  beam(a: V, b: V, w: number, h = w, o: { ch?: number; ref?: V; seg?: number; k?: number; u0?: number; ao0?: number; ao1?: number; caps?: boolean; skip?: number } = {}) {
    const D = sub(b, a), L = len(D); if (L < 1e-4) return;
    const f = mul(D, 1 / L), ref = o.ref ?? UP;
    const r = norm(cross(f, Math.abs(dot(f, ref)) > 0.97 ? [1, 0, 0] : ref)), u = cross(r, f);
    const x = w / 2, y = h / 2, c = Math.min(o.ch ?? 0.02, Math.min(w, h) * 0.25), k = o.k ?? 1, u0 = o.u0 ?? 0;
    const P: [number, number][] = c > 0.004 ? [[x, -y + c], [x, y - c], [x - c, y], [-x + c, y], [-x, y - c], [-x, -y + c], [-x + c, -y], [x - c, -y]] : [[x, -y], [x, y], [-x, y], [-x, -y]];
    const n = P.length, segs = Math.max(1, Math.ceil(L / (o.seg ?? 1.2)));
    const at = (t: number, q: number) => add(add(add(a, D, t), r, P[q][0]), u, P[q][1]);
    const ao0 = o.ao0 ?? this.ao, ao1 = o.ao1 ?? this.ao;
    let acc = u0 * 0.37;
    for (let q = 0; q < n; q++) {
      const j = (q + 1) % n, ex = P[j][0] - P[q][0], ey = P[j][1] - P[q][1], el = Math.hypot(ex, ey) || 1e-3;
      const N = norm(add(mul(r, ey / el), u, -ex / el));
      if (N[1] < -0.9 && o.skip !== 0) { acc += el; continue; }
      const i0 = this.count, A0 = ao0 + (ao1 - ao0) * (P[q][1] / h + 0.5), A1 = ao0 + (ao1 - ao0) * (P[j][1] / h + 0.5);
      for (let i = 0; i <= segs; i++) { this.vert(at(i / segs, q), N, u0 + (L * i / segs) * k, acc * k, A0); this.vert(at(i / segs, j), N, u0 + (L * i / segs) * k, (acc + el) * k, A1); }
      this.grid(i0, segs + 1, 2); acc += el;
    }
    if (o.caps !== false) for (const t of [0, 1]) {
      const i0 = this.count;
      for (let q = 0; q < n; q++) this.vert(at(t, q), t ? f : mul(f, -1), u0 + P[q][0] * k, P[q][1] * k, ao0 + (ao1 - ao0) * (P[q][1] / h + 0.5));
      for (let q = 1; q < n - 1; q++) this.idx.push(i0, i0 + q, i0 + q + 1);
    }
  }
  /** Box standing on `o`, `w` along `f`, `d` across, `h` tall. */
  box(o: V, f: V, w: number, h: number, d: number, opt: Parameters<Geo['beam']>[4] = {}) {
    const c = lift(o, h / 2); this.beam(add(c, f, -w / 2), add(c, f, w / 2), d, h, opt);
  }
  tube(pts: V[], r: number | ((i: number) => number), sides = 6, ao?: (i: number) => number, k = 1) {
    const R = typeof r === 'number' ? () => r : r, i0 = this.count;
    let acc = 0, side: V | null = null;
    for (let i = 0; i < pts.length; i++) {
      const f = norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
      if (i) acc += len(sub(pts[i], pts[i - 1]));
      side = side ? norm(add(side, f, -dot(side, f))) : norm(cross(f, Math.abs(f[1]) > 0.95 ? [1, 0, 0] : UP));
      const up = cross(f, side), rr = R(i);
      for (let q = 0; q <= sides; q++) {
        const a = (q / sides) * Math.PI * 2, n = add(mul(side, Math.cos(a)), up, Math.sin(a));
        this.vert(add(pts[i], n, rr), n, (q / sides) * rr * 6.28 * k, acc * k, ao ? ao(i) : this.ao);
      }
    }
    this.grid(i0, pts.length, sides + 1);
  }
  /** Lathe about the vertical; each profile step is its own flat band. */
  lathe(o: V, prof: [number, number][], sides = 10, a0 = 0, a1 = Math.PI * 2) {
    for (let i = 0; i < prof.length - 1; i++) {
      const [r0, y0] = prof[i], [r1, y1] = prof[i + 1], dr = r1 - r0, dy = y1 - y0, l = Math.hypot(dr, dy) || 1, i0 = this.count;
      for (let q = 0; q <= sides; q++) {
        const t = a0 + ((a1 - a0) * q) / sides, cs = Math.cos(t), sn = Math.sin(t), n: V = [(cs * dy) / l, -dr / l, (sn * dy) / l];
        this.vert([o[0] + cs * r0, o[1] + y0, o[2] + sn * r0], n, t * r0, y0);
        this.vert([o[0] + cs * r1, o[1] + y1, o[2] + sn * r1], n, t * r0, y1 + Math.abs(dr));
      }
      this.grid(i0, sides + 1, 2);
    }
  }

  /** Leaf card rooted at `at`, growing along `d`, facing `face`. */
  card(cell: Cell, at: V, d: V, face: V, size: number, nrm: (p: V) => V, ao0 = 0.5, ao1 = 1, fold = 0, bend = 0, aspect = cell.sizeM[0] / cell.sizeM[1]) {
    let side = cross(d, face); if (len(side) < 1e-3) side = cross(d, [1, 0, 0]);
    side = norm(side); const f = norm(cross(side, d)), w = size * aspect, [u0, v0, u1, v1] = cell.rect;
    this.code = cell.layer; this.gloss = 0;
    const rows = bend ? 3 : 2, cols = fold ? 3 : 2, i0 = this.count;
    for (let r = 0; r < rows; r++) {
      const tv = r / (rows - 1), along = (tv - cell.pivot[1]) * size;
      for (let c = 0; c < cols; c++) {
        const tu = c / (cols - 1), across = (tu - cell.pivot[0]) * w;
        const off = (fold ? Math.abs(tu - 0.5) * 2 * fold * w : 0) + bend * size * tv * tv;
        const p = add(add(add(at, d, along), side, across), f, off);
        this.vert(p, nrm(p), u0 + (u1 - u0) * tu, v0 + (v1 - v0) * tv, ao0 + (ao1 - ao0) * tv);
      }
    }
    this.grid(i0, rows, cols);
  }
  /** Ribbon along a spine. `half` draws one side only, as for half a frond. */
  ribbon(sp: V[], side: V, width: (t: number) => number, cell: Cell | null, nrm: (p: V, t: number) => V,
    o: { vee?: number; half?: number; ao0?: number; ao1?: number; c0?: V; c1?: V } = {}) {
    const i0 = this.count, N = sp.length, cols = o.half || !o.vee ? 2 : 3;
    if (cell) { this.code = cell.layer; this.gloss = 0; }
    const R = cell?.rect ?? [0, 0, 1, 1], a0 = o.ao0 ?? 0.5, a1 = o.ao1 ?? 1;
    for (let k = 0; k < N; k++) {
      const t = k / (N - 1), d = norm(sub(sp[Math.min(k + 1, N - 1)], sp[Math.max(k - 1, 0)]));
      const sd = norm(add(side, d, -dot(side, d))), f = cross(sd, d), w = width(t), c = o.c0 && o.c1 ? mix(o.c0, o.c1, t) : this.c;
      for (let q = 0; q < cols; q++) {
        const u = q / (cols - 1), x = o.half ? u * o.half : u * 2 - 1;
        const p = add(add(sp[k], sd, x * w), f, (o.vee ?? 0) * Math.abs(x) * w);
        this.vert(p, nrm(p, t), R[0] + (R[2] - R[0]) * u, R[1] + (R[3] - R[1]) * t, a0 + (a1 - a0) * t, c);
      }
    }
    this.grid(i0, N, cols);
  }
}

export function arc(o: V, d: V, L: number, droop: number, n: number): V[] {
  const pts = [o]; let dir = norm(d); const st = L / n;
  for (let i = 0; i < n; i++) { pts.push(add(pts[i], dir, st)); dir = norm([dir[0], dir[1] - droop / n, dir[2]]); }
  return pts;
}
export const dirOf = (az: number, el: number): V => [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)];
export const sideOf = (az: number): V => [-Math.sin(az), 0, Math.cos(az)];
export const outward = (c: V, up = 0.8) => (p: V) => norm(add(norm(sub(p, c)), UP, up));

/** A light baked into the vertices. `I` is irradiance at 1 m; `dir` and `cone` (cosine) shape a spot. */
export interface Lamp { p: V; c: V; I: number; r: number; dir?: V; cone?: number; soft?: number; leaf?: number; hard?: number }

export function bake(g: Geo, lamps: Lamp[], floor: (x: number, y: number, z: number) => number) { return finish(bakeSteps(g, lamps, floor)); }

/** `bake` in steps of a few hundred vertices. */
export function* bakeSteps(g: Geo, lamps: Lamp[], floor: (x: number, y: number, z: number) => number): Steps<THREE.BufferGeometry> {
  const n = g.count, A = g.v.a;
  const pos = new Float32Array(n * 3), nrm = new Int8Array(n * 4), uv = new Float32Array(n * 2), col = new Float32Array(n * 4);
  const info = new Float32Array(n * 2), lit = new Float32Array(n * 3), dir = new Int8Array(n * 4);
  const grid = lampGrid(lamps, 0.6), D = grid.data, near = lampLookup(grid);
  for (let i = 0; i < n; i++) {
    if (i && !(i & 511)) yield;
    const o = i * STRIDE, x = A[o], y = A[o + 1], z = A[o + 2], nx = A[o + 3], ny = A[o + 4], nz = A[o + 5], code = A[o + 11];
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    nrm[i * 4] = nx * 127; nrm[i * 4 + 1] = ny * 127; nrm[i * 4 + 2] = nz * 127; nrm[i * 4 + 3] = clamp(A[o + 12]) * 127;
    uv[i * 2] = A[o + 6]; uv[i * 2 + 1] = A[o + 7];
    col[i * 4] = A[o + 8]; col[i * 4 + 1] = A[o + 9]; col[i * 4 + 2] = A[o + 10]; col[i * 4 + 3] = A[o + 13];
    info[i * 2] = code; info[i * 2 + 1] = y - floor(x, y, z);
    if (code === GLOW || code === SIGN) continue;
    const leafy = code > -0.5 || code === BLADE;
    let r = 0, gg = 0, b = 0, dx = 0, dy = 0, dz = 0, sum = 0;
    const L = near(x, y, z);
    if (L) for (let q = 0; q < L.length; q++) {
      const l = L[q];
      let vx = D[l] - x, vy = D[l + 1] - y, vz = D[l + 2] - z; const d2 = vx * vx + vy * vy + vz * vz, r2 = D[l + 3];
      if (d2 >= r2) continue;
      const d = Math.sqrt(d2) + 1e-4; vx /= d; vy /= d; vz /= d;
      let w = 1 - (d2 / r2) ** 2; w *= w;
      let e = (D[l + 4] * w) / (d2 + D[l + 5]) * (leafy ? D[l + 6] : D[l + 7]);
      if (D[l + 15]) { const c = -(vx * D[l + 11] + vy * D[l + 12] + vz * D[l + 13]), k = D[l + 14]; e *= 0.06 + 0.94 * ss(k, k + (1 - k) * 0.6, c); }
      if (e < 1e-3) continue;
      const nd = vx * nx + vy * ny + vz * nz;
      const s = leafy ? 0.15 + 1.1 * clamp(nd * 0.75 + 0.3) : 0.08 + 0.92 * clamp(nd * 0.9 + 0.1);
      r += D[l + 8] * e * s; gg += D[l + 9] * e * s; b += D[l + 10] * e * s;
      dx += vx * e * s; dy += vy * e * s; dz += vz * e * s; sum += e * s;
    }
    lit[i * 3] = r; lit[i * 3 + 1] = gg; lit[i * 3 + 2] = b;
    if (sum > 0) { dir[i * 4] = (dx / sum) * 127; dir[i * 4 + 1] = (dy / sum) * 127; dir[i * 4 + 2] = (dz / sum) * 127; }
  }
  const G = new THREE.BufferGeometry();
  G.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  G.setAttribute('aN', new THREE.BufferAttribute(nrm, 4, true));
  G.setAttribute('aUv', new THREE.BufferAttribute(uv, 2));
  G.setAttribute('aC', new THREE.BufferAttribute(col, 4));
  G.setAttribute('aI', new THREE.BufferAttribute(info, 2));
  G.setAttribute('aL', new THREE.BufferAttribute(lit, 3));
  G.setAttribute('aD', new THREE.BufferAttribute(dir, 4, true));
  G.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(g.idx) : new Uint16Array(g.idx), 1));
  G.computeBoundingSphere(); G.computeBoundingBox();
  return G;
}
