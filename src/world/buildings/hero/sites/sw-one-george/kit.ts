// Site grid and geometry helpers. u runs south along South Bridge Road from the north-west corner,
// e runs east into the site, h is height above the ground.
import { at, frameOn } from '../../api';
import type { HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';
import { orient, signedArea } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';

const O: Vec2 = [-584.6, -351.7];
const L0 = Math.hypot(-625.1 - O[0], -283.2 - O[1]);
export const U: Vec2 = [(-625.1 - O[0]) / L0, (-283.2 - O[1]) / L0];
/** Outward normal of the west face. */
export const WEST: Vec2 = [-U[1], U[0]];
export const W = (u: number, e: number): Vec2 => [O[0] + U[0] * u - WEST[0] * e, O[1] + U[1] * u - WEST[1] * e];
/** Frame whose s is u and whose d points west (d = -e). */
export const GRID: HeroFrame = { o: O, t: U, n: WEST, len: 80 };

export const hash = (a: number, b = 0, c = 0) => { const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return x - Math.floor(x); };
export const rectPts = (u0: number, e0: number, u1: number, e1: number): Vec2[] => [[u0, e0], [u1, e0], [u1, e1], [u0, e1]];
export const ringOf = (pts: Vec2[]) => orient(pts.map((p) => W(p[0], p[1])));

export interface Edge { f: HeroFrame; a: Vec2; b: Vec2; side: 'w' | 'e' | 'n' | 's' }

/** Outward-facing frames around a plan given in (u, e). */
export function edges(pts: Vec2[]): Edge[] {
  const w = pts.map((p) => W(p[0], p[1]));
  const q = signedArea(w) < 0 ? pts.slice().reverse() : pts;
  return q.map((a, i) => {
    const b = q[(i + 1) % q.length], f = frameOn(W(a[0], a[1]), W(b[0], b[1]));
    const nu = f.n[0] * U[0] + f.n[1] * U[1], nw = f.n[0] * WEST[0] + f.n[1] * WEST[1];
    return { f, a, b, side: Math.abs(nw) > Math.abs(nu) ? (nw > 0 ? 'w' : 'e') : nu > 0 ? 's' : 'n' };
  });
}

/** Frame at (u, e) facing the direction (du, de). */
export function facing(u: number, e: number, du: number, de: number): HeroFrame {
  const o = W(u, e), p = W(u + du, e + de), l = Math.hypot(p[0] - o[0], p[1] - o[1]) || 1;
  const n: Vec2 = [(p[0] - o[0]) / l, (p[1] - o[1]) / l];
  return { o, n, t: [n[1], -n[0]], len: 1 };
}

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Accumulates triangles for one raw face. */
export class Batch {
  p: Vec3[] = []; n: Vec3[] = []; uv: Vec2[] = []; i: number[] = [];
  v(p: Vec3, n: Vec3, u: number, v: number) { this.p.push(p); this.n.push(n); this.uv.push([u, v]); return this.p.length - 1; }
  /** Quad with its own normal, wound to face `n`. */
  q(a: Vec3, b: Vec3, c: Vec3, d: Vec3, n?: Vec3, uv: [number, number, number, number] = [0, 0, 1, 1]) {
    let g = norm(cross(sub(b, a), sub(d, a)));
    const flip = n ? g[0] * n[0] + g[1] * n[1] + g[2] * n[2] < 0 : false;
    if (!n) n = g; else g = n;
    const k = this.v(a, g, uv[0], uv[1]); this.v(b, g, uv[2], uv[1]); this.v(c, g, uv[2], uv[3]); this.v(d, g, uv[0], uv[3]);
    if (flip) this.i.push(k, k + 2, k + 1, k, k + 3, k + 2); else this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  t(a: Vec3, b: Vec3, c: Vec3, n: Vec3, uv: Vec2[] = [[0, 0], [1, 0], [0.5, 1]]) {
    const g = cross(sub(b, a), sub(c, a)), flip = g[0] * n[0] + g[1] * n[1] + g[2] * n[2] < 0;
    const k = this.v(a, n, uv[0][0], uv[0][1]); this.v(b, n, uv[1][0], uv[1][1]); this.v(c, n, uv[2][0], uv[2][1]);
    if (flip) this.i.push(k, k + 2, k + 1); else this.i.push(k, k + 1, k + 2);
  }
  out(m: HeroMesh) {
    if (!this.i.length) return;
    // a lone quad would be treated as a flat panel by the baker
    if (this.i.length === 6) this.i.push(this.i.shift()!);
    m.raw(this.p, this.n, this.uv, this.i);
  }
}

export class K {
  constructor(readonly m: HeroMesh, readonly lod: 0 | 1 | 2, readonly g: number) {}
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }
  use(s: HeroSurface) { this.m.use(s); return this; }
  P(u: number, h: number, e: number): Vec3 { const w = W(u, e); return [w[0], this.g + h, w[1]]; }
  A(f: HeroFrame, s: number, h: number, d = 0): Vec3 { return at(f, s, this.g + h, d); }
  rect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) { this.m.rect(f, s0, this.g + h0, s1, this.g + h1, d); }
  box(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides = 29) { this.m.box(f, s0, this.g + h0, d0, s1, this.g + h1, d1, sides); }
  /** Box on the site grid. */
  gbox(u0: number, e0: number, h0: number, u1: number, e1: number, h1: number, sides = 31) { this.box(GRID, u0, h0, -e1, u1, h1, -e0, sides); }
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) { this.m.pane(f, s0, this.g + h0, s1, this.g + h1, d, w); }
  cap(pts: Vec2[], h: number, down = false) { this.m.cap(ringOf(pts), this.g + h, down); }
  /** Horizontal quad on the grid with UVs in metres. */
  flat(u0: number, e0: number, u1: number, e1: number, h: number, down = false) {
    const y = this.g + h;
    if (down) this.m.quad(at(GRID, u0, y, -e1), at(GRID, u1, y, -e1), at(GRID, u1, y, -e0), at(GRID, u0, y, -e0), [u0, -e1]);
    else this.m.quad(at(GRID, u0, y, -e0), at(GRID, u1, y, -e0), at(GRID, u1, y, -e1), at(GRID, u0, y, -e1), [u0, -e0]);
  }
  cyl(u: number, e: number, r: number, h0: number, h1: number, seg = 12, r1 = r, top = false) { const w = W(u, e); this.m.cyl(w[0], w[1], r, this.g + h0, this.g + h1, seg, r1, top); }
  /** Quad on a frame with explicit UVs. */
  tile(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, uv: [number, number, number, number]) {
    const n: Vec3 = [f.n[0], 0, f.n[1]];
    this.m.raw([this.A(f, s0, h0, d), this.A(f, s1, h0, d), this.A(f, s1, h1, d), this.A(f, s0, h1, d)], [n, n, n, n],
      [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]], [1, 2, 0, 2, 3, 0]);
  }
  /** Smooth vertical wall swept along a path in (u, e). The outside lies to the right of travel in (u, e) when `flip` is false. */
  sweep(path: Vec2[], h0: number, h1: number, o: { u0?: number; v?: [number, number]; rows?: number; inward?: boolean; us?: number } = {}) {
    const b = new Batch(), rows = o.rows ?? 1, [v0, v1] = o.v ?? [h0, h1], us = o.us ?? 1;
    const w = path.map((p) => W(p[0], p[1]));
    let s = o.u0 ?? 0;
    for (let i = 0; i < w.length; i++) {
      if (i) s += Math.hypot(w[i][0] - w[i - 1][0], w[i][1] - w[i - 1][1]);
      const a = w[Math.max(0, i - 1)], c = w[Math.min(w.length - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      const k = o.inward ? -1 : 1, n: Vec3 = [(-(c[1] - a[1]) / l) * k, 0, ((c[0] - a[0]) / l) * k];
      for (let r = 0; r <= rows; r++) { const t = r / rows; b.v([w[i][0], this.g + h0 + (h1 - h0) * t, w[i][1]], n, s * us, v0 + (v1 - v0) * t); }
      if (i) for (let r = 0; r < rows; r++) {
        const p = (i - 1) * (rows + 1) + r, q = i * (rows + 1) + r;
        if (o.inward) b.i.push(p, p + 1, q + 1, p, q + 1, q); else b.i.push(p, q, q + 1, p, q + 1, p + 1);
      }
    }
    b.out(this.m);
    return s;
  }
  /** Square-section member between two world points. */
  beam(b: Batch, p: Vec3, q: Vec3, r: number, sides = 4) {
    const d = norm(sub(q, p)), x = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), y = cross(d, x);
    const len = Math.hypot(...sub(q, p));
    for (let i = 0; i < sides; i++) {
      const a0 = ((i + 0.5) / sides) * Math.PI * 2, a1 = ((i + 1.5) / sides) * Math.PI * 2, am = (a0 + a1) / 2;
      const o = (a: number) => add(add([0, 0, 0], x, Math.cos(a) * r), y, Math.sin(a) * r);
      const n = norm(o(am)), o0 = o(a0), o1 = o(a1);
      b.q(add(p, o0), add(p, o1), add(q, o1), add(q, o0), n, [0, 0, r * 2, len]);
    }
  }
  /** Lumpy ellipsoid in world space. */
  blob(b: Batch, c: Vec3, rx: number, ry: number, rz: number, seg: number, rough: number, seed: number) {
    const rows = Math.max(3, Math.round(seg * 0.6)), k0 = b.p.length;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) {
      const th = (j / rows) * Math.PI, ph = ((i % seg) / seg) * Math.PI * 2;
      const n: Vec3 = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
      const k = 1 + (hash(i % seg, j, seed) - 0.5) * 2 * rough * (j === 0 || j === rows ? 0.3 : 1);
      b.v([c[0] + n[0] * rx * k, c[1] + n[1] * ry * k, c[2] + n[2] * rz * k], n, (i / seg) * rx * 6.28 + seed, (1 - j / rows) * ry * 3.14);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) {
      const a = k0 + j * (seg + 1) + i, c = a + seg + 1;
      if (j > 0) b.i.push(a, a + 1, c);
      if (j < rows - 1) b.i.push(a + 1, c + 1, c);
    }
  }
}

/** Points on an ellipse in (u, e); angle 0 faces west, 90 faces south. Ordered so the outside faces out. */
export function arc(cu: number, ce: number, ru: number, re: number, a0: number, a1: number, n: number, sq = 2): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a), k = 2 / sq;
    out.push([cu + ru * Math.sign(s) * Math.abs(s) ** k, ce - re * Math.sign(c) * Math.abs(c) ** k]);
  }
  return out;
}

/** Two-sided card sharing one shading normal. */
export function card(b: Batch, p: Vec3[], n: Vec3, uv: Vec2[]) {
  const k = b.p.length;
  p.forEach((q, i) => b.v(q, n, uv[i][0], uv[i][1]));
  for (let i = 1; i < p.length - 1; i++) b.i.push(k, k + i, k + i + 1, k, k + i + 1, k + i);
}
