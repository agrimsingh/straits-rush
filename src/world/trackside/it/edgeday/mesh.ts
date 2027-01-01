// Mesh builder that writes the vertex layout of the temporary race kit, so both share one lit material.
import * as THREE from 'three';
import type { Lod } from '../street-b/kit';

export type V = [number, number, number];
export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V): V => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const UP: V = [0, 1, 0];

/** Surface kinds of the kit material. */
export const K = { plastic: 0, metal: 1, rubber: 2, print: 3, conc: 4, cloth: 5, wire: 6, paint: 8 } as const;
const LOOK: Record<number, [number, number]> = { 0: [0.55, 0], 1: [0.48, 0.6], 2: [0.86, 0], 3: [0.6, 0], 4: [0.9, 0], 5: [0.85, 0], 6: [0.5, 0.4], 8: [0.65, 0] };

/** Rectangle in the atlas: u0, v0 (bottom), u1, v1 (top). */
export type Pic = [number, number, number, number];
const N = 2048, CW = 512, CH = 170;
export const cell = (i: number, a = 0, b = 1): Pic => {
  const x = (i % 4) * CW, y = Math.floor(i / 4) * CH, w = CW * (b - a);
  return [(x + CW * a + 3) / N, 1 - (y + CH - 3) / N, (x + CW * a + w - 3) / N, 1 - (y + 3) / N];
};
export const WEAR: Pic = [32 / N, 1 - (1732 + 256) / N, 288 / N, 1 - 1732 / N];

const STRIDE = 18;

export class Mesh {
  a = new Float32Array(STRIDE * 1024); n = 0; idx: number[] = [];
  kind: number = K.conc; col: V = [1, 1, 1]; pic: Pic | null = null; rgh = 0.8; met = 0;
  /** Height of the ground under the object being built, for grime at its foot. */
  base = 0;

  m(kind: number, hex = 0xffffff, k = 1) {
    this.kind = kind; this.pic = null; [this.rgh, this.met] = LOOK[kind]!;
    this.col = [(((hex >> 16) & 255) / 255) * k, (((hex >> 8) & 255) / 255) * k, ((hex & 255) / 255) * k];
    return this;
  }
  image(p: Pic, k = 1, kind: number = K.print, hex = 0xffffff) { this.m(kind, hex, k); this.pic = p; return this; }

  private room() { if ((this.n + 1) * STRIDE > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; } }
  v(p: V, n: V, u: number, w: number, ao = 1) {
    this.room();
    const a = this.a, o = this.n * STRIDE, P = this.pic;
    a[o] = p[0]; a[o + 1] = p[1]; a[o + 2] = p[2]; a[o + 3] = n[0]; a[o + 4] = n[1]; a[o + 5] = n[2];
    if (P) { a[o + 6] = P[0] + (P[2] - P[0]) * u; a[o + 7] = P[1] + (P[3] - P[1]) * w; } else { a[o + 6] = u; a[o + 7] = w; }
    a[o + 8] = this.col[0]; a[o + 9] = this.col[1]; a[o + 10] = this.col[2]; a[o + 11] = ao;
    a[o + 12] = this.kind + (P ? 16 : 0); a[o + 13] = this.rgh; a[o + 14] = this.met; a[o + 15] = p[1] - this.base;
    return this.n++;
  }
  /** Quad a b c d, counter-clockwise from the front; a and b are the lower edge. */
  quad(a: V, b: V, c: V, d: V, ao0 = 1, ao1 = 1, uv?: number[]) {
    let n = cross(sub(c, a), sub(d, b));
    if (len(n) < 1e-9) return;
    n = norm(n);
    let t = uv;
    if (!t) {
      if (this.pic) t = [0, 0, 1, 0, 1, 1, 0, 1];
      else { const w = len(sub(b, a)), h = len(sub(d, a)); t = [0, 0, w, 0, w, h, 0, h]; }
    }
    const i = this.v(a, n, t[0]!, t[1]!, ao0); this.v(b, n, t[2]!, t[3]!, ao0); this.v(c, n, t[4]!, t[5]!, ao1); this.v(d, n, t[6]!, t[7]!, ao1);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  face(a: V, b: V, c: V, d: V, toward: V, ao0 = 1, ao1 = 1, uv?: number[]) {
    if (dot(cross(sub(c, a), sub(d, b)), toward) >= 0) this.quad(a, b, c, d, ao0, ao1, uv);
    else this.quad(b, a, d, c, ao0, ao1, uv && [uv[2]!, uv[3]!, uv[0]!, uv[1]!, uv[6]!, uv[7]!, uv[4]!, uv[5]!]);
  }
  box(f: Frame, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, ao = 1, bottom = false) {
    const p = (x: number, y: number, z: number) => f.p(x, y, z);
    this.quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), ao);
    this.quad(p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), ao);
    this.quad(p(x1, y0, z1), p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), ao);
    this.quad(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), ao);
    this.quad(p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), p(x0, y1, z0));
    if (bottom) this.quad(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1), ao, ao);
  }
  panel(f: Frame, x0: number, y0: number, x1: number, y1: number, z: number, ao0 = 1, ao1 = 1) { this.quad(f.p(x0, y0, z), f.p(x1, y0, z), f.p(x1, y1, z), f.p(x0, y1, z), ao0, ao1); }
  /** Prism between two points. */
  bar(a: V, b: V, r: number, sides = 4, ao = 1, r2 = r) {
    const d = norm(sub(b, a)), x = norm(cross(d, Math.abs(d[1]) > 0.95 ? [1, 0, 0] : UP)), y = cross(d, x), L = len(sub(b, a));
    const ring = (i: number): V => { const t = ((i + 0.5) / sides) * Math.PI * 2; return add([x[0] * Math.cos(t), x[1] * Math.cos(t), x[2] * Math.cos(t)], y, Math.sin(t)); };
    if (sides > 4) {
      const base = this.n;
      for (let i = 0; i <= sides; i++) { const q = ring(i); this.v(add(a, q, r), q, (i / sides) * 6 * r, 0, ao); this.v(add(b, q, r2), q, (i / sides) * 6 * r, L, 1); }
      for (let i = 0; i < sides; i++) { const k = base + i * 2; this.idx.push(k, k + 2, k + 3, k, k + 3, k + 1); }
      return;
    }
    for (let i = 0; i < sides; i++) { const q0 = ring(i), q1 = ring(i + 1); this.quad(add(a, q0, r), add(a, q1, r), add(b, q1, r2), add(b, q0, r2), ao); }
  }
  /** Thin two-sided strip between two points, `w` wide along `across`. */
  strip(a: V, b: V, across: V, w: number) {
    const h = w / 2, p = add(a, across, -h), q = add(b, across, -h), r = add(b, across, h), s = add(a, across, h);
    this.quad(p, q, r, s); this.quad(q, p, s, r);
  }
  /**
   * Surface of revolution about the vertical through c. prof holds [radius, height, ao]; the arc runs from
   * angle a0 to a1, measured from direction `f`.
   */
  lathe(c: V, f: V, prof: [number, number, number][], seg: number, a0 = -Math.PI, a1 = Math.PI) {
    const x = cross(UP, f), base = this.n, R = prof.length;
    for (let i = 0; i <= seg; i++) {
      const t = a0 + ((a1 - a0) * i) / seg, ct = Math.cos(t), st = Math.sin(t);
      const dx = f[0] * ct + x[0] * st, dz = f[2] * ct + x[2] * st;
      for (let j = 0; j < R; j++) {
        const [r, y, ao] = prof[j]!, A = prof[Math.max(0, j - 1)]!, B = prof[Math.min(R - 1, j + 1)]!;
        const dr = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dr, dy) || 1, nr = dy / l, ny = -dr / l;
        this.v([c[0] + dx * r, c[1] + y, c[2] + dz * r], [dx * nr, ny, dz * nr], this.pic ? i / seg : t * 0.3, this.pic ? j / (R - 1) : y, ao);
      }
    }
    for (let i = 0; i < seg; i++) for (let j = 0; j < R - 1; j++) {
      const k = base + i * R + j;
      this.idx.push(k, k + R, k + R + 1, k, k + R + 1, k + 1);
    }
  }
  /** Copy of an unprinted module of the race kit, its +z along (fx, fz). `paint` recolours the whole module as painted steel. */
  module(l: Lod, o: V, fx: number, fz: number, tint = 0xffffff, sx = 1, k = 1, paint = false) {
    const fl = Math.hypot(fx, fz) || 1, zx = fx / fl, zz = fz / fl, xx = zz, xz = -zx, v0 = this.n;
    const T = [((tint >> 16) & 255) / 255, ((tint >> 8) & 255) / 255, (tint & 255) / 255];
    for (let i = 0; i < l.v; i++) {
      this.room();
      const a = this.a, q = this.n++ * STRIDE, px = l.pos[i * 3]! * sx, py = l.pos[i * 3 + 1]!, pz = l.pos[i * 3 + 2]!;
      a[q] = o[0] + xx * px + zx * pz; a[q + 1] = o[1] + py; a[q + 2] = o[2] + xz * px + zz * pz;
      const nx = l.nrm[i * 4]! / 127, nz = l.nrm[i * 4 + 2]! / 127;
      a[q + 3] = xx * nx + zx * nz; a[q + 4] = l.nrm[i * 4 + 1]! / 127; a[q + 5] = xz * nx + zz * nz;
      a[q + 6] = l.uv[i * 2]! * sx + o[0] * 0.37; a[q + 7] = l.uv[i * 2 + 1]!;
      const slot = l.mat[i * 4 + 3]!;
      a[q + 11] = l.col[i * 4 + 3]! / 255;
      if (paint) { for (let c = 0; c < 3; c++) a[q + 8 + c] = T[c]! * k; a[q + 12] = K.paint; a[q + 13] = 0.5; a[q + 14] = 0; a[q + 15] = py; continue; }
      for (let c = 0; c < 3; c++) a[q + 8 + c] = (l.col[i * 4 + c]! / 255) * k * (slot === 1 || slot === 2 ? T[c]! : 1);
      a[q + 12] = l.mat[i * 4]!; a[q + 13] = l.mat[i * 4 + 1]! / 255; a[q + 14] = l.mat[i * 4 + 2]! / 255; a[q + 15] = py;
    }
    for (let i = 0; i < l.idx.length; i++) this.idx.push(l.idx[i]! + v0);
  }
  geometry() {
    const n = this.n, a = this.a;
    const P = new Float32Array(n * 3), Nn = new Int8Array(n * 4), U = new Float32Array(n * 2), C = new Uint8Array(n * 4), M = new Uint8Array(n * 4);
    const b = (x: number) => Math.max(0, Math.min(255, Math.round(x)));
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE;
      P[i * 3] = a[o]!; P[i * 3 + 1] = a[o + 1]!; P[i * 3 + 2] = a[o + 2]!;
      for (let c = 0; c < 3; c++) Nn[i * 4 + c] = Math.round(a[o + 3 + c]! * 127);
      U[i * 2] = a[o + 6]!; U[i * 2 + 1] = a[o + 7]!;
      for (let c = 0; c < 4; c++) C[i * 4 + c] = b(a[o + 8 + c]! * 255);
      M[i * 4] = a[o + 12]!; M[i * 4 + 1] = b(a[o + 13]! * 255); M[i * 4 + 2] = b(a[o + 14]! * 255); M[i * 4 + 3] = b(a[o + 15]! * 50);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Nn, 4, true));
    g.setAttribute('kUv', new THREE.BufferAttribute(U, 2));
    g.setAttribute('kCol', new THREE.BufferAttribute(C, 4, true));
    g.setAttribute('kMat', new THREE.BufferAttribute(M, 4, false));
    g.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(this.idx) : new Uint32Array(this.idx), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

/** Contact shade strips for the kit's multiply material. */
export class Shade {
  P: number[] = []; A: number[] = []; I: number[] = [];
  /** Strip from a to b whose centre line is offset by `out` (unit vector) over half width hw. */
  run(a: V, b: V, out: V, hw: number, k: number) {
    const i = this.P.length / 3;
    for (const p of [a, b]) for (const s of [-1, 1]) { this.P.push(p[0] + out[0] * hw * s, p[1] + 0.04, p[2] + out[2] * hw * s); this.A.push(s, 0, k); }
    this.I.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
  }
  blob(p: V, r: number, k: number) {
    const i = this.P.length / 3;
    for (let j = -1; j <= 1; j++) for (const s of [-1, 1]) { this.P.push(p[0] + j * r, p[1] + 0.04, p[2] + s * r); this.A.push(s, j, k); }
    this.I.push(i, i + 1, i + 2, i + 1, i + 3, i + 2, i + 2, i + 3, i + 4, i + 3, i + 5, i + 4);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('kSh', new THREE.Float32BufferAttribute(this.A, 3));
    g.setIndex(this.I); g.computeBoundingSphere();
    return g;
  }
}

export class Frame {
  x: V; y: V; z: V;
  constructor(public o: V, fx: number, fz: number) { this.z = norm([fx, 0, fz]); this.y = UP; this.x = cross(UP, this.z); }
  p(x: number, y: number, z: number): V { return [this.o[0] + this.x[0] * x + this.z[0] * z, this.o[1] + y, this.o[2] + this.x[2] * x + this.z[2] * z]; }
}

export class Rng {
  constructor(private s: number) {}
  f() { this.s = (this.s + 0x6d2b79f5) >>> 0; let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  r(a: number, b: number) { return a + (b - a) * this.f(); }
  i(n: number) { return Math.floor(this.f() * n); }
  pick<T>(l: readonly T[]) { return l[this.i(l.length)]!; }
}
