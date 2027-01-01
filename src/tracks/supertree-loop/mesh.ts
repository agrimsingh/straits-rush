// Small indexed mesh builder for the route's fittings. Every vertex carries its material, height above
// the foot and a per-piece seed.
import * as THREE from 'three';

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

const cache = new Map<number, V>();
export function rgb(hex: number): V {
  let c = cache.get(hex);
  if (!c) { const k = new THREE.Color(hex); cache.set(hex, (c = [k.r, k.g, k.b])); }
  return c;
}

export class Mesh3 {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; col: number[] = []; fit: number[] = []; idx: number[] = [];
  private c: V = [1, 1, 1]; private kind = 0; private amt = 0; seed = 0.5; base = -100;

  /** Select the material for what follows. `amt` is metalness for metal, strength for glow and 1 for coursed stone. */
  use(kind: number, color: number | V, amt = 0, seed = this.seed) {
    this.kind = kind; this.c = typeof color === 'number' ? rgb(color) : color; this.amt = amt; this.seed = seed;
    return this;
  }
  get count() { return this.pos.length / 3; }
  vert(p: V, n: V, u: number, v: number) {
    this.pos.push(p[0], p[1], p[2]); this.nrm.push(n[0], n[1], n[2]); this.uv.push(u, v);
    this.col.push(this.c[0], this.c[1], this.c[2]);
    this.fit.push(this.kind, Math.min(4, p[1] - this.base), this.seed, this.amt);
    return this.count - 1;
  }
  /** Quad a-b-c-d, counter-clockwise from the front; u runs a->b. */
  quad(a: V, b: V, c: V, d: V, u0 = 0) {
    const n = norm(cross(sub(b, a), sub(d, a))), w = len(sub(b, a)), h = len(sub(d, a)), i = this.count;
    this.vert(a, n, u0, 0); this.vert(b, n, u0 + w, 0); this.vert(c, n, u0 + w, h); this.vert(d, n, u0, h);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** Quad wound to face along `n`, with UVs in metres. */
  face(a: V, b: V, c: V, d: V, n: V) {
    if (dot(cross(sub(b, a), sub(d, a)), n) < 0) [b, d] = [d, b];
    this.quad(a, b, c, d);
  }
  /** Leaf card rooted at `o`, reaching `len` along `dir` and `w` across `side`. */
  card(o: V, dir: V, side: V, len: number, w: number, n: V) {
    const i = this.count, e = add(o, dir, len);
    this.vert(add(o, side, -w / 2), n, 0, 0); this.vert(add(o, side, w / 2), n, 1, 0);
    this.vert(add(e, side, w / 2), n, 1, 1); this.vert(add(e, side, -w / 2), n, 0, 1);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** Bevel the long edges of beams. */
  bevel = false;
  /** Beam of width w and height h between two points. Long beams are split so baked light can fall off along them. */
  beam(a: V, b: V, w: number, h = w, ref: V = UP) {
    const D = sub(b, a), L = len(D), f = mul(D, 1 / (L || 1));
    const r = norm(cross(f, Math.abs(dot(f, ref)) > 0.97 ? [1, 0, 0] : ref)), u = cross(r, f);
    const x = w / 2, y = h / 2, c = Math.min(0.03, Math.min(w, h) * 0.2);
    const prof: [number, number][] = this.bevel && Math.min(w, h) > 0.08
      ? [[x, -y + c], [x, y - c], [x - c, y], [-x + c, y], [-x, y - c], [-x, -y + c], [-x + c, -y], [x - c, -y]]
      : [[x, -y], [x, y], [-x, y], [-x, -y]];
    const n = prof.length, segs = this.split ? Math.max(1, Math.ceil(L / this.split)) : 1;
    const at = (t: number, k: number) => add(add(add(a, D, t), r, prof[k][0]), u, prof[k][1]);
    let acc = 0;
    for (let k = 0; k < n; k++) {
      const j = (k + 1) % n, ex = prof[j][0] - prof[k][0], ey = prof[j][1] - prof[k][1], el = Math.hypot(ex, ey) || 1e-3;
      const N = norm(add(mul(r, ey / el), u, -ex / el)), i0 = this.count;
      for (let i = 0; i <= segs; i++) { this.vert(at(i / segs, k), N, (L * i) / segs, acc); this.vert(at(i / segs, j), N, (L * i) / segs, acc + el); }
      this.grid(i0, segs + 1, 2);
      acc += el;
    }
    for (const t of [0, 1]) {
      const i0 = this.count;
      for (let k = 0; k < n; k++) this.vert(at(t, k), t ? f : mul(f, -1), prof[k][0], prof[k][1]);
      for (let k = 1; k < n - 1; k++) this.idx.push(i0, i0 + (t ? k + 1 : k), i0 + (t ? k : k + 1));
    }
  }
  /** Longest stretch of an unsplit beam, or 0. */
  split = 0;
  /** Block from a to b, `w` wide, rising `h` above that line, with chamfered top edges and closed ends. */
  block(a: V, b: V, w: number, h: number, ch = 0.04, u0 = 0) {
    if (!ch) { this.beam(lift(a, h / 2), lift(b, h / 2), w, h); return; }
    const f = sub(b, a), L = len(f), out = norm([-f[2], 0, f[0]]), x = w / 2;
    const st = [{ o: a, out, v: u0 }, { o: b, out, v: u0 + L }];
    const prof: [number, number][] = [[-x, 0], [-x, h - ch], [-x + ch, h], [x - ch, h], [x, h - ch], [x, 0]];
    this.sweep(st, prof);
    const P = (o: V, i: number) => lift(add(o, out, prof[i][0]), prof[i][1]);
    for (const [o, sgn] of [[a, -1], [b, 1]] as [V, number][]) {
      const n = mul(norm(f), sgn), i0 = this.count;
      for (let i = 0; i < 6; i++) this.vert(P(o, i), n, prof[i][0], prof[i][1]);
      const flip = dot(cross(sub(P(o, 1), P(o, 0)), sub(P(o, 2), P(o, 0))), n) < 0;
      for (let i = 1; i < 5; i++) this.idx.push(i0, i0 + (flip ? i + 1 : i), i0 + (flip ? i : i + 1));
    }
  }
  /** Smooth tube through a polyline with a radius per point. */
  tube(pts: V[], r: number | ((i: number) => number), sides = 6, cap = false) {
    const R = typeof r === 'number' ? () => r : r, i0 = this.count;
    let acc = 0, side: V | null = null;
    for (let i = 0; i < pts.length; i++) {
      const f = norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
      if (i) acc += len(sub(pts[i], pts[i - 1]));
      side = side ? norm(add(side, f, -dot(side, f))) : norm(cross(f, Math.abs(f[1]) > 0.95 ? [1, 0, 0] : UP));
      const up = cross(f, side), rr = R(i);
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2, n = add(mul(side, Math.cos(a)), up, Math.sin(a));
        this.vert(add(pts[i], n, rr), n, acc, (k / sides) * rr * 6.28);
      }
    }
    this.grid(i0, pts.length, sides + 1, true);
    if (cap) {
      const e = pts.length - 1, f = norm(sub(pts[e], pts[e - 1])), c = this.vert(lift(pts[e], 0), f, acc, 0), b = i0 + e * (sides + 1);
      for (let k = 0; k < sides; k++) this.idx.push(b + k + 1, b + k, c);
    }
  }
  /** Indices for a grid of rows x cols. */
  grid(i0: number, rows: number, cols: number, flip = false) {
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
      const a = i0 + r * cols + c, b = a + cols;
      if (flip) this.idx.push(a, a + 1, b + 1, a, b + 1, b); else this.idx.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
  /** Thin open strut of three sides, for bracing and other slender members. */
  strut(a: V, b: V, r: number) { this.tube([a, b], r, 3); }
  /** Lathe around a vertical axis. Profile runs bottom to top as [radius, height]. */
  lathe(o: V, prof: [number, number][], sides = 8) {
    const i0 = this.count;
    prof.forEach(([r, y], i) => {
      const a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)];
      const dr = b[0] - a[0], dy = b[1] - a[1];
      for (let k = 0; k <= sides; k++) {
        const t = (k / sides) * Math.PI * 2, cs = Math.cos(t), sn = Math.sin(t);
        this.vert([o[0] + cs * r, o[1] + y, o[2] + sn * r], norm([cs * dy, -dr, sn * dy]), y, t * r);
      }
    });
    this.grid(i0, prof.length, sides + 1);
  }
  /** Sweep a profile of [out, up] points along stations. Faces point to the left of travel along the profile. */
  sweep(st: { o: V; out: V; v: number }[], prof: [number, number][]) {
    if (st.length < 2) return;
    const fwd = sub(st[1].o, st[0].o), flip = dot(cross(st[0].out, UP), fwd) < 0;
    let acc = 0;
    for (let k = 0; k < prof.length - 1; k++) {
      const [o0, y0] = prof[k], [o1, y1] = prof[k + 1], L = Math.hypot(o1 - o0, y1 - y0) || 1e-3;
      const no = -(y1 - y0) / L, ny = (o1 - o0) / L, i0 = this.count;
      for (const s of st) {
        const n = norm([s.out[0] * no, ny, s.out[2] * no]);
        this.vert([s.o[0] + s.out[0] * o0, s.o[1] + y0, s.o[2] + s.out[2] * o0], n, s.v, acc);
        this.vert([s.o[0] + s.out[0] * o1, s.o[1] + y1, s.o[2] + s.out[2] * o1], n, s.v, acc + L);
      }
      this.grid(i0, st.length, 2, flip);
      acc += L;
    }
  }

  /** Bake irradiance from point sources into the vertices. `power` is intensity in the renderer's units. */
  bake(src: { p: V; c: V; power: number; r: number }[]) {
    const n = this.count, out = new Float32Array(n * 3), P = this.pos, N = this.nrm;
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      for (const s of src) {
        const dx = s.p[0] - P[o], dy = s.p[1] - P[o + 1], dz = s.p[2] - P[o + 2], d2 = dx * dx + dy * dy + dz * dz, r2 = s.r * s.r;
        if (d2 >= r2) continue;
        const d = Math.sqrt(d2) || 1, ndl = (dx * N[o] + dy * N[o + 1] + dz * N[o + 2]) / d;
        // A little wrap stands in for bounce.
        const k = (Math.max(0, ndl) * 0.85 + 0.15) * (s.power / (d2 + 1.5)) * (1 - (d2 / r2) ** 2) ** 2;
        out[o] += s.c[0] * k; out[o + 1] += s.c[1] * k; out[o + 2] += s.c[2] * k;
      }
    }
    this.lit = out;
  }
  private lit?: Float32Array;

  build(m: THREE.Material, shadows: boolean) {
    const g = new THREE.BufferGeometry(), n = this.count;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aFit', new THREE.Float32BufferAttribute(this.fit, 4));
    g.setAttribute('aLit', new THREE.BufferAttribute(this.lit ?? new Float32Array(n * 3), 3));
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = shadows; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    return mesh;
  }
}

export function rng(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
