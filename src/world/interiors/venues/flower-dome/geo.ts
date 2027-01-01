import * as THREE from 'three';
import { uvOf, type CellId } from './cells';
import { cross, dot, len, madd, norm, perp, sub, TAU, type V3 } from './util';

class Buf<T extends Float32Array | Uint8Array | Uint32Array> {
  n = 0;
  constructor(public a: T) {}
  room(k: number) { if (this.n + k > this.a.length) { const b = new (this.a.constructor as new (n: number) => T)(Math.max(this.a.length * 2, this.n + k)); b.set(this.a); this.a = b; } }
  view() { return this.a.slice(0, this.n) as T; }
}
const b8 = (v: number) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

/**
 * Growable indexed mesh. `col` rgb is stored at half scale (0..2) with occlusion in alpha;
 * `ext` holds four free bytes (material id and parameters).
 */
export class Geo {
  p = new Buf(new Float32Array(3 * 1024)); nr = new Buf(new Float32Array(3 * 1024)); uv = new Buf(new Float32Array(2 * 1024));
  c = new Buf(new Uint8Array(4 * 1024)); e = new Buf(new Uint8Array(4 * 1024)); ix = new Buf(new Uint32Array(4096));
  col: V3 = [1, 1, 1]; ao = 1; ext: [number, number, number, number] = [0, 0, 0, 0];
  /** Optional transform applied to every vertex. */
  xf: { x: number; y: number; z: number; c: number; s: number } | null = null;
  get count() { return this.p.n / 3; }
  get tris() { return this.ix.n / 3; }
  at<T>(x: number, y: number, z: number, a: number, f: () => T): T {
    const prev = this.xf; this.xf = { x, y, z, c: Math.cos(a), s: Math.sin(a) };
    try { return f(); } finally { this.xf = prev; }
  }
  set(col: V3, mat = 0, a = 0, b = 0, c = 0) { this.col = col; this.ext = [mat, a, b, c]; return this; }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, ao = this.ao) {
    this.p.room(3); this.nr.room(3); this.uv.room(2); this.c.room(4); this.e.room(4);
    const t = this.xf;
    if (t) { const X = t.x + x * t.c + z * t.s; z = t.z - x * t.s + z * t.c; x = X; y += t.y; const NX = nx * t.c + nz * t.s; nz = -nx * t.s + nz * t.c; nx = NX; }
    let i = this.p.n; const P = this.p.a, N = this.nr.a;
    P[i] = x; P[i + 1] = y; P[i + 2] = z; N[i] = nx; N[i + 1] = ny; N[i + 2] = nz; this.p.n += 3; this.nr.n += 3;
    this.uv.a[this.uv.n++] = u; this.uv.a[this.uv.n++] = v;
    i = this.c.n; const C = this.c.a, E = this.e.a;
    C[i] = b8(this.col[0] * 0.5); C[i + 1] = b8(this.col[1] * 0.5); C[i + 2] = b8(this.col[2] * 0.5); C[i + 3] = b8(ao);
    E[i] = this.ext[0]; E[i + 1] = this.ext[1]; E[i + 2] = this.ext[2]; E[i + 3] = this.ext[3];
    this.c.n += 4; this.e.n += 4;
    return this.p.n / 3 - 1;
  }
  V(p: V3, n: V3, u: number, v: number, ao = this.ao) { return this.v(p[0], p[1], p[2], n[0], n[1], n[2], u, v, ao); }
  tri(a: number, b: number, c: number) { this.ix.room(3); const I = this.ix.a; I[this.ix.n++] = a; I[this.ix.n++] = b; I[this.ix.n++] = c; }
  quad(a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d); }

  /** Flat quad, counter-clockwise seen from the front; uvs in metres. */
  face(a: V3, b: V3, c: V3, d: V3, ao0 = this.ao, ao1 = this.ao) {
    const n = norm(cross(sub(b, a), sub(d, a))), w = len(sub(b, a)), h = len(sub(d, a));
    const u0 = Math.abs(n[1]) > 0.7 ? 0 : a[0] * 0.7 + a[2] * 0.7, v0 = Math.abs(n[1]) > 0.7 ? 0 : a[1];
    if (Math.abs(n[1]) > 0.7) { this.quad(this.V(a, n, a[0], a[2], ao0), this.V(b, n, b[0], b[2], ao0), this.V(c, n, c[0], c[2], ao1), this.V(d, n, d[0], d[2], ao1)); return; }
    this.quad(this.V(a, n, u0, v0, ao0), this.V(b, n, u0 + w, v0, ao0), this.V(c, n, u0 + w, v0 + h, ao1), this.V(d, n, u0, v0 + h, ao1));
  }
  /** Box centred on x/z standing on y. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, bottom = false) {
    const a = x - w / 2, b = x + w / 2, c = z - d / 2, e = z + d / 2, t = y + h, lo = this.ao * 0.75;
    this.face([a, y, e], [b, y, e], [b, t, e], [a, t, e], lo); this.face([b, y, c], [a, y, c], [a, t, c], [b, t, c], lo);
    this.face([b, y, e], [b, y, c], [b, t, c], [b, t, e], lo); this.face([a, y, c], [a, y, e], [a, t, e], [a, t, c], lo);
    this.face([a, t, e], [b, t, e], [b, t, c], [a, t, c]);
    if (bottom) this.face([a, y, c], [b, y, c], [b, y, e], [a, y, e]);
  }
  /** Surface of revolution from [r, y] pairs, bottom to top. */
  lathe(x: number, y: number, z: number, prof: [number, number][], seg = 12, warp?: (a: number, j: number) => number) {
    const b0 = this.count; let v = 0;
    for (let j = 0; j < prof.length; j++) {
      const [r, h] = prof[j], p = prof[Math.max(0, j - 1)], q = prof[Math.min(prof.length - 1, j + 1)];
      if (j) v += Math.hypot(r - prof[j - 1][0], h - prof[j - 1][1]);
      const dr = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dr, dy) || 1;
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * TAU, cs = Math.cos(a), sn = Math.sin(a), rr = r * (warp ? warp(a, j) : 1);
        this.v(x + cs * rr, y + h, z + sn * rr, (cs * dy) / l, -dr / l, (sn * dy) / l, (i / seg) * TAU * Math.max(r, 0.2), v, this.ao * (0.7 + 0.3 * Math.min(1, h / 0.5)));
        if (j && i) { const k = b0 + j * (seg + 1) + i; this.quad(k - seg - 2, k - 1, k, k - seg - 1); }
      }
    }
  }
  /** Tube along a path. `warp(angle, t)` scales the radius. */
  tube(pts: V3[], rad: (t: number) => number, seg: number, o: { warp?: (a: number, t: number) => number; ao?: (t: number) => number; uvs?: number; cap?: boolean; flat?: number; ribs?: number } = {}) {
    const b0 = this.count, n = pts.length; let v = 0;
    const t0 = norm(sub(pts[1], pts[0])); let side = perp(t0);
    const us = o.uvs ?? 1, circ = o.ribs ?? Math.max(1, Math.round(TAU * rad(0) * us));
    const P: V3[] = [];
    for (let j = 0; j < n; j++) {
      const t = j / (n - 1), d = norm(sub(pts[Math.min(n - 1, j + 1)], pts[Math.max(0, j - 1)]));
      side = norm(madd(side, d, -dot(side, d))); const up = cross(d, side);
      if (j) v += len(sub(pts[j], pts[j - 1]));
      const r = rad(t);
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * TAU, cs = Math.cos(a), sn = Math.sin(a), k = r * (o.warp ? o.warp(a, t) : 1), fl = o.flat ?? 1;
        const nn: V3 = [side[0] * cs + up[0] * sn, side[1] * cs + up[1] * sn, side[2] * cs + up[2] * sn];
        P.push([pts[j][0] + side[0] * cs * k + up[0] * sn * k * fl, pts[j][1] + side[1] * cs * k + up[1] * sn * k * fl, pts[j][2] + side[2] * cs * k + up[2] * sn * k * fl]);
        this.V(P[P.length - 1], nn, (i / seg) * circ, v * us, o.ao ? o.ao(t) : this.ao);
        if (j && i) { const q = b0 + j * (seg + 1) + i; this.quad(q - seg - 2, q - seg - 1, q, q - 1); }
      }
    }
    if (o.warp) this.renorm(b0, n, seg);
    if (o.cap) {
      const d = norm(sub(pts[n - 1], pts[n - 2])), c = this.V(madd(pts[n - 1], d, rad(1) * 0.5), d, 0.5, v * us), last = b0 + (n - 1) * (seg + 1);
      for (let i = 0; i < seg; i++) this.tri(last + i, last + i + 1, c);
    }
  }
  /** Recompute smooth normals of a wrapped grid. */
  renorm(b0: number, rows: number, seg: number, flip = 1) {
    const P = this.p.a, N = this.nr.a, g = (j: number, i: number): V3 => { const k = (b0 + Math.max(0, Math.min(rows - 1, j)) * (seg + 1) + ((i + seg) % seg)) * 3; return [P[k], P[k + 1], P[k + 2]]; };
    for (let j = 0; j < rows; j++) for (let i = 0; i <= seg; i++) {
      const n0 = norm(cross(sub(g(j, i + 1), g(j, i - 1)), sub(g(j + 1, i), g(j - 1, i)))), n = [n0[0] * flip, n0[1] * flip, n0[2] * flip] as V3, k = (b0 + j * (seg + 1) + i) * 3;
      if (len(n) > 0.5) { N[k] = n[0]; N[k + 1] = n[1]; N[k + 2] = n[2]; }
    }
  }
  beam(a: V3, b: V3, r: number, seg = 6) { this.tube([a, b], () => r, seg); }

  /**
   * Leaf card rooted at `o`, growing along `up`. `shade(p)` gives the lighting normal.
   * `fold` bends the card along its midrib.
   */
  card(id: CellId, o: V3, up: V3, right: V3, w: number, h: number, shade: (p: V3) => V3, ao0 = 0.6, ao1 = 1, fold = 0, anchor = 0) {
    const [u0, v0, u1, v1] = uvOf(id), base = madd(o, up, -h * anchor);
    const cols = fold ? 3 : 2, b = this.count, n = cross(right, up);
    for (let j = 0; j < 2; j++) for (let i = 0; i < cols; i++) {
      const s = i / (cols - 1), p = madd(madd(base, right, (s - 0.5) * w), up, j * h);
      const q = fold && i !== 1 ? madd(p, n, -fold * w) : p;
      this.V(q, shade(q), u0 + (u1 - u0) * s, j ? v1 : v0, j ? ao1 : ao0);
    }
    for (let i = 0; i < cols - 1; i++) this.quad(b + i, b + i + 1, b + cols + i + 1, b + cols + i);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p.view(), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nr.view(), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv.view(), 2));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.c.view(), 4, true));
    g.setAttribute('aExt', new THREE.BufferAttribute(this.e.view(), 4, false));
    g.setIndex(new THREE.BufferAttribute(this.count < 65536 ? Uint16Array.from(this.ix.a.subarray(0, this.ix.n)) : this.ix.view(), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}
