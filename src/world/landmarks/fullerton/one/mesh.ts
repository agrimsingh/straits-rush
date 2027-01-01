// Geometry helpers in the One Fullerton frame (x = s, y up, z = o), writing straight into the kit builder.
import * as THREE from 'three';
import type { MeshBuilder, Shade, Surface, Vec2, Vec3 } from '../../_kit/kit';

export type P = Vec3;
export const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: P, b: P, k = 1): P => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a: P, b: P) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: P, b: P): P => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: P) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: P): P => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const UP: P = [0, 1, 0], DOWN: P = [0, -1, 0];

/** A vertical facade frame: u along the wall (to the viewer's right), d outward. */
export interface Face { o: Vec2; t: Vec2; n: Vec2; L: number; lean: number; y0: number; u0: number; /** Outward splay of each end per metre of height. */ splay?: readonly [number, number] }
export function face(a: Vec2, b: Vec2, lean = 0, y0 = 0, u0 = 0): Face {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), t: Vec2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  return { o: a, t, n: [-t[1], t[0]], L, lean, y0, u0 };
}
export const at = (f: Face, u: number, y: number, d = 0): P => {
  const h = y - f.y0, k = d + f.lean * h;
  if (f.splay) u += h * (-f.splay[0] + ((f.splay[0] + f.splay[1]) * u) / f.L);
  return [f.o[0] + f.t[0] * u + f.n[0] * k, y, f.o[1] + f.t[1] * u + f.n[1] * k];
};
export const fn = (f: Face, u = 0, y = 0, d = 1): P => norm([f.t[0] * u + f.n[0] * d, y - f.lean * d, f.t[1] * u + f.n[1] * d]);

export class Mesh {
  /** Instanced furniture placements, one list per set. */
  seats: THREE.Matrix4[][] = [[], [], []];
  private cur: Surface | null = null;
  constructor(readonly b: MeshBuilder) {}
  get lod() { return this.b.lod; }
  get near() { return this.b.lod === 0; }
  pick<T>(a: T, b: T, c?: T): T { return this.b.pick(a, b, c); }

  /** Run fn with overridden vertex shading. */
  with(o: Shade, f: () => void) { this.b.shade(o, f); }
  use(s: Surface) { if (s !== this.cur) { this.b.begin(s); this.cur = s; } }
  /** Place an instanced furniture set. */
  seat(x: number, y: number, z: number, rot = 0, set = 0) { this.seats[set % 3].push(new THREE.Matrix4().makeRotationY(rot).setPosition(x, y, z)); }
  v(p: P, n: P, u: number, w: number) { return this.b.vert(p[0], p[1], p[2], n[0], n[1], n[2], u, w); }

  /** Flat polygon facing `hint`. UVs default to a metric projection. */
  poly(s: Surface, pts: readonly P[], hint?: P, uv?: readonly Vec2[]) {
    let n: P = [0, 0, 0];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      n = [n[0] + (p[1] - q[1]) * (p[2] + q[2]), n[1] + (p[2] - q[2]) * (p[0] + q[0]), n[2] + (p[0] - q[0]) * (p[1] + q[1])];
    }
    const l = len(n);
    if (l < 1e-7) return;
    n = [n[0] / l, n[1] / l, n[2] / l];
    const flip = !!hint && dot(n, hint) < 0;
    if (flip) n = [-n[0], -n[1], -n[2]];
    this.use(s);
    const flat = Math.abs(n[1]) > 0.8;
    const T: P = flat ? [1, 0, 0] : norm(cross(UP, n));
    const B: P = flat ? [0, 0, 1] : cross(n, T);
    const ids = pts.map((p, i) => (uv ? this.v(p, n, uv[i][0], uv[i][1]) : this.v(p, n, dot(p, T), dot(p, B))));
    for (let i = 1; i < ids.length - 1; i++) flip ? this.b.tri(ids[0], ids[i + 1], ids[i]) : this.b.tri(ids[0], ids[i], ids[i + 1]);
  }
  quad(s: Surface, a: P, b: P, c: P, d: P, hint?: P, uv?: readonly Vec2[]) { this.poly(s, [a, b, c, d], hint, uv); }

  /** Rectangle on a facade. */
  rect(s: Surface, f: Face, u0: number, u1: number, y0: number, y1: number, d = 0, back = false) {
    if (u1 - u0 < 1e-4 || y1 - y0 < 1e-4) return;
    this.quad(s, at(f, u0, y0, d), at(f, u1, y0, d), at(f, u1, y1, d), at(f, u0, y1, d), fn(f, 0, 0, back ? -1 : 1),
      [[f.u0 + u0, y0], [f.u0 + u1, y0], [f.u0 + u1, y1], [f.u0 + u0, y1]]);
  }
  /** Box on a facade. `skip` lists omitted faces: f front, b back, l, r, t top, d down. */
  fbox(s: Surface, f: Face, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, skip = 'b') {
    const q = (u: number, y: number, d: number) => at(f, u, y, d);
    if (!skip.includes('f')) this.rect(s, f, u0, u1, y0, y1, d1);
    if (!skip.includes('b')) this.rect(s, f, u0, u1, y0, y1, d0, true);
    if (!skip.includes('l')) this.quad(s, q(u0, y0, d0), q(u0, y0, d1), q(u0, y1, d1), q(u0, y1, d0), fn(f, -1, 0, 0));
    if (!skip.includes('r')) this.quad(s, q(u1, y0, d0), q(u1, y0, d1), q(u1, y1, d1), q(u1, y1, d0), fn(f, 1, 0, 0));
    if (!skip.includes('t')) this.quad(s, q(u0, y1, d0), q(u1, y1, d0), q(u1, y1, d1), q(u0, y1, d1), UP);
    if (!skip.includes('d')) this.quad(s, q(u0, y0, d0), q(u1, y0, d0), q(u1, y0, d1), q(u0, y0, d1), DOWN);
  }
  /** Inner faces of a recess cut into a facade. */
  reveal(s: Surface, f: Face, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, skip = '') {
    const q = (u: number, y: number, d: number) => at(f, u, y, d);
    if (!skip.includes('l')) this.quad(s, q(u0, y0, d0), q(u0, y0, d1), q(u0, y1, d1), q(u0, y1, d0), fn(f, 1, 0, 0));
    if (!skip.includes('r')) this.quad(s, q(u1, y0, d0), q(u1, y0, d1), q(u1, y1, d1), q(u1, y1, d0), fn(f, -1, 0, 0));
    if (!skip.includes('t')) this.quad(s, q(u0, y1, d0), q(u1, y1, d0), q(u1, y1, d1), q(u0, y1, d1), DOWN);
    if (!skip.includes('d')) this.quad(s, q(u0, y0, d0), q(u1, y0, d0), q(u1, y0, d1), q(u0, y0, d1), UP);
  }
  /** Axis-aligned box. skip: w(-z) e(+z) s(-x) n(+x) t d. */
  box(s: Surface, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, skip = 'd') {
    if (x0 > x1) [x0, x1] = [x1, x0];
    if (z0 > z1) [z0, z1] = [z1, z0];
    if (!skip.includes('w')) this.quad(s, [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1]);
    if (!skip.includes('e')) this.quad(s, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
    if (!skip.includes('s')) this.quad(s, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
    if (!skip.includes('n')) this.quad(s, [x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0]);
    if (!skip.includes('t')) this.floor(s, x0, x1, z0, z1, y1);
    if (!skip.includes('d')) this.floor(s, x0, x1, z0, z1, y0, true);
  }
  floor(s: Surface, x0: number, x1: number, z0: number, z1: number, y: number, down = false) {
    this.quad(s, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], down ? DOWN : UP);
  }
  /** Horizontal polygon, possibly concave. */
  cap(s: Surface, ring: readonly Vec2[], y: number | ((x: number, z: number) => number), down = false, holes: readonly (readonly Vec2[])[] = []) {
    const all = [...ring, ...holes.flat()];
    const v2 = (r: readonly Vec2[]) => r.map((p) => new THREE.Vector2(p[0], p[1]));
    const tris = THREE.ShapeUtils.triangulateShape(v2(ring), holes.map(v2));
    this.use(s);
    const Y = typeof y === 'number' ? () => y : y;
    const ids = all.map((p) => this.v([p[0], Y(p[0], p[1]), p[1]], down ? DOWN : UP, p[0], p[1]));
    for (const [i, j, k] of tris) {
      const A = all[i], B = all[j], C = all[k];
      const cy = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]);
      (cy > 0) !== down ? this.b.tri(ids[i], ids[j], ids[k]) : this.b.tri(ids[i], ids[k], ids[j]);
    }
  }
  /** Smooth parametric patch. `hint` picks the facing side. */
  patch(s: Surface, nu: number, nv: number, f: (u: number, v: number) => P, hint: P | ((p: P) => P), uv?: (p: P, u: number, v: number) => Vec2) {
    const pts: P[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(f(i / nu, j / nv));
    const g = (i: number, j: number) => pts[Math.min(nv, Math.max(0, j)) * (nu + 1) + Math.min(nu, Math.max(0, i))];
    const ci = nu >> 1, cj = nv >> 1;
    const c = cross(sub(g(ci + 1, cj), g(ci, cj)), sub(g(ci, cj + 1), g(ci, cj)));
    const h = typeof hint === 'function' ? hint(g(ci, cj)) : hint;
    const flip = dot(c, h) < 0;
    let us: number[] = [0], vs: number[] = [0];
    if (!uv) {
      for (let i = 1; i <= nu; i++) us.push(us[i - 1] + len(sub(g(i, cj), g(i - 1, cj))));
      for (let j = 1; j <= nv; j++) vs.push(vs[j - 1] + len(sub(g(ci, j), g(ci, j - 1))));
    } else { us = []; vs = []; }
    this.use(s);
    const ids: number[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      let n = norm(cross(sub(g(i + 1, j), g(i - 1, j)), sub(g(i, j + 1), g(i, j - 1))));
      if (flip) n = [-n[0], -n[1], -n[2]];
      const p = g(i, j), t = uv ? uv(p, i / nu, j / nv) : [us[i], vs[j]];
      ids.push(this.v(p, n, t[0], t[1]));
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = ids[j * (nu + 1) + i], b = a + 1, d = a + nu + 1, c = d + 1;
      if (flip) { this.b.tri(a, c, b); this.b.tri(a, d, c); } else { this.b.tri(a, b, c); this.b.tri(a, c, d); }
    }
  }
  /** Rectangular beam between two points. */
  beam(s: Surface, a: P, b: P, w: number, h = w, up: P = UP, caps = false) {
    const d = norm(sub(b, a));
    let r = cross(d, Math.abs(dot(d, up)) > 0.95 ? [1, 0, 0] : up); r = norm(r);
    const t = cross(r, d);
    const c = (p: P, i: number, j: number) => add(add(p, r, i * w / 2), t, j * h / 2);
    const k: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const L = len(sub(b, a));
    for (let i = 0; i < 4; i++) {
      const [i0, j0] = k[i], [i1, j1] = k[(i + 1) % 4];
      this.quad(s, c(a, i0, j0), c(b, i0, j0), c(b, i1, j1), c(a, i1, j1), add(add([0, 0, 0], r, i0 + i1), t, j0 + j1), [[0, 0], [L, 0], [L, w], [0, w]]);
    }
    if (caps) { this.poly(s, k.map(([i, j]) => c(a, i, j)), [-d[0], -d[1], -d[2]]); this.poly(s, k.map(([i, j]) => c(b, i, j)), d); }
  }
  /** Round tube along a polyline. */
  tube(s: Surface, path: readonly P[], r: number | ((t: number) => number), n = 6, caps = false) {
    this.use(s);
    let prev: number[] | null = null, run = 0, side: P | null = null;
    const R = typeof r === 'number' ? () => r : r;
    for (let i = 0; i < path.length; i++) {
      const d = norm(sub(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)]));
      if (!side) side = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : UP));
      else side = norm(add(side, d, -dot(side, d)));
      const o = cross(d, side);
      if (i) run += len(sub(path[i], path[i - 1]));
      const rr = R(i / (path.length - 1)), ring: number[] = [];
      for (let k = 0; k <= n; k++) {
        const a = (k / n) * Math.PI * 2, nn = add(add([0, 0, 0], side, Math.cos(a)), o, Math.sin(a));
        ring.push(this.v(add(path[i], nn, rr), nn, run, a * rr));
      }
      if (prev) for (let k = 0; k < n; k++) { this.b.tri(prev[k], prev[k + 1], ring[k + 1]); this.b.tri(prev[k], ring[k + 1], ring[k]); }
      prev = ring;
      if (caps && (i === 0 || i === path.length - 1)) {
        const sd = side;
        this.poly(s, Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2; return add(add(path[i], sd, Math.cos(a) * rr), o, Math.sin(a) * rr); }), i ? d : [-d[0], -d[1], -d[2]]);
      }
    }
  }
  post(s: Surface, x: number, z: number, y0: number, y1: number, r: number, n = 8, cap = false) { this.tube(s, [[x, y0, z], [x, y1, z]], r, n, cap); }
  disc(s: Surface, c: P, r: number, n = 8, down = true) {
    this.poly(s, Array.from({ length: n }, (_, k): P => { const a = (k / n) * Math.PI * 2; return [c[0] + Math.cos(a) * r, c[1], c[2] + Math.sin(a) * r]; }), down ? DOWN : UP);
  }
  /** Small octahedral bulb. */
  bulb(s: Surface, c: P, r: number) {
    const e: P[] = [[c[0] + r, c[1], c[2]], [c[0], c[1], c[2] + r], [c[0] - r, c[1], c[2]], [c[0], c[1], c[2] - r]];
    for (const k of [-1, 1]) for (let i = 0; i < 4; i++) {
      const t: P = [c[0], c[1] + k * r * 1.2, c[2]], a = e[i], b = e[(i + 1) % 4];
      this.poly(s, [a, b, t], sub(mix(mix(a, b, 0.5), t, 0.3), c));
    }
  }
  /** Cheaper tetrahedral bulb for long strings. */
  bead(s: Surface, c: P, r: number) {
    const e: P[] = [[c[0] + r, c[1] - r * 0.5, c[2]], [c[0] - r * 0.5, c[1] - r * 0.5, c[2] + r * 0.87], [c[0] - r * 0.5, c[1] - r * 0.5, c[2] - r * 0.87]];
    const t: P = [c[0], c[1] + r, c[2]];
    for (let i = 0; i < 3; i++) { const a = e[i], b = e[(i + 1) % 3]; this.poly(s, [a, b, t], sub(mix(mix(a, b, 0.5), t, 0.3), c)); }
    this.poly(s, e, DOWN);
  }
  /** Sweep a 2D profile [out, up] along a horizontal-ish path. `out` points right of travel. */
  sweep(s: Surface, path: readonly P[], prof: readonly Vec2[], closed = false, smooth = true) {
    const n = path.length;
    const side = (i: number): P => {
      const a = path[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      const d = norm([b[0] - a[0], 0, b[2] - a[2]]);
      return [-d[2], 0, d[0]];
    };
    const S = path.map((_, i) => side(i));
    const idx = closed ? [...path.keys(), 0] : [...path.keys()];
    const run = [0];
    for (let i = 1; i < idx.length; i++) run.push(run[i - 1] + len(sub(path[idx[i]], path[idx[i - 1]])));
    let acc = 0;
    for (let k = 0; k < prof.length - 1; k++) {
      const [a0, a1] = prof[k], [b0, b1] = prof[k + 1], l = Math.hypot(b0 - a0, b1 - a1) || 1e-6;
      // Profile runs counter-clockwise when seen with +out to the right: outward normal is (dy, -dx).
      const no = (b1 - a1) / l, nu = -(b0 - a0) / l;
      this.use(s);
      let prev: [number, number] | null = null;
      idx.forEach((i, m) => {
        const p = path[i], o = S[i];
        let nn: P = [o[0] * no, nu, o[2] * no];
        if (!smooth && m < idx.length - 1) { const q = path[idx[m + 1]], d = norm([q[0] - p[0], 0, q[2] - p[2]]); nn = [-d[2] * no, nu, d[0] * no]; }
        const A: P = [p[0] + o[0] * a0, p[1] + a1, p[2] + o[2] * a0], B: P = [p[0] + o[0] * b0, p[1] + b1, p[2] + o[2] * b0];
        const cur: [number, number] = [this.v(A, nn, run[m], acc), this.v(B, nn, run[m], acc + l)];
        if (prev) {
          const j = idx[m - 1], q = path[j], oj = S[j];
          const A0: P = [q[0] + oj[0] * a0, q[1] + a1, q[2] + oj[2] * a0];
          const c = cross(sub(A, A0), sub(B, A0));
          if (dot(c, nn) >= 0) { this.b.tri(prev[0], cur[0], cur[1]); this.b.tri(prev[0], cur[1], prev[1]); }
          else { this.b.tri(prev[0], cur[1], cur[0]); this.b.tri(prev[0], prev[1], cur[1]); }
        }
        prev = cur;
      });
      acc += l;
    }
  }
}
