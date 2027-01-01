import { rgbOf } from '../../../buildings/core/facade';
import { orient, triangulate } from '../../../buildings/core/geom';
import { F_ALL, F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, Sink, at, frameBetween } from '../../../buildings/core/sink';
import type { Frame, MeshData } from '../../../buildings/core/sink';
import type { Hex, Vec2, Vec3 } from '../../../buildings/core/types';

/** Vertex kind the shared building shader leaves unused; the site material shades it. */
export const KIND = 3;

/** Surface treatments drawn by the site shader. */
export const S = {
  CONC: 1, FRAME: 2, SCAF: 3, SHEET: 4, STEEL: 5, LATTICE: 6, TIER: 7, DECK: 8, YARD: 9,
  MURAL: 10, PILE: 11, LAMP: 12, RAIL: 13, FINS: 14, CORE: 15, CABIN: 16, INNER: 17, NET: 18, SLAB: 19, CAGE: 20,
} as const;
export type Style = (typeof S)[keyof typeof S];

export const WALLS = F_FRONT | F_BACK | F_LEFT | F_RIGHT;
export const SHELL = WALLS | F_TOP;

export interface V { p: Vec3; n?: Vec3; uv?: [number, number]; ao?: number }

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const len3 = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const xz = (p: Vec3): Vec2 => [p[0], p[2]];

const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));

/** Emits site surfaces into a building sink. Heights passed to `p`, `fr` and `blk` are above ground. */
export class Pen {
  readonly g: Sink;
  constructor(readonly lod: number, readonly gy: number, ox: number, oz: number) {
    this.g = new Sink(ox, oz);
    this.g.groundY = gy;
    this.g.baseSlot = this.g.addFacade({
      pattern: 'blank', mat: 'plaster', bay: 4, floor: 3.6, win: [0.5, 0.5], sill: 0.2, recess: 0, split: [1, 1], group: 1,
      wall: '#cccccc', trim: '#cccccc', frame: '#555555', glass: '#444444', wear: 0, lit: 0, warm: 0.5, glow: '#000000',
      glowMode: 'none', interior: 'dark', groundY: gy, height: 90, seed: 7,
    });
  }

  /** `k` scales the work light reaching the surface (0..4); `aux` 0..255 and `seed` 0..127 are per-style parameters. */
  s(style: Style, color: Hex, k = 1, aux = 0, seed = 0, ao = 1): this {
    const [r, g, b] = rgbOf(color);
    this.g.restore([KIND, style, r, g, b, ao, byte(k * 60), byte(aux), this.g.baseSlot, seed & 127]);
    return this;
  }
  p(x: number, h: number, z: number): Vec3 { return [x, this.gy + h, z]; }
  /** Wall frame on a->b, a on the left seen from outside. */
  fr(a: Vec2, b: Vec2): Frame { return frameBetween(a, b, this.gy); }

  private v(q: V, n: Vec3): number {
    const N = q.n ?? n, [x, y, z] = q.p;
    let uv = q.uv;
    if (!uv) {
      if (Math.abs(N[1]) > 0.7) uv = [x - this.g.ox, z - this.g.oz];
      else { const l = Math.hypot(N[0], N[2]) || 1; uv = [((x - this.g.ox) * N[2] - (z - this.g.oz) * N[0]) / l, y - this.gy]; }
    }
    return this.g.vtx(x, y, z, N[0], N[1], N[2], uv[0], uv[1], q.ao ?? 1);
  }

  /** Quad facing `out` when given, else counter-clockwise. */
  quad(a: V | Vec3, b: V | Vec3, c: V | Vec3, d: V | Vec3, out?: Vec3) {
    const w = (q: V | Vec3): V => (Array.isArray(q) ? { p: q } : q);
    const A = w(a); let B = w(b); const C = w(c); let D = w(d);
    let n = cross(sub(C.p, A.p), sub(D.p, B.p));
    if (Math.hypot(n[0], n[1], n[2]) < 1e-7) return;
    n = norm(n);
    if (out && dot(n, out) < 0) { [B, D] = [D, B]; n = [-n[0], -n[1], -n[2]]; }
    const i = this.v(A, n); this.v(B, n); this.v(C, n); this.v(D, n);
    this.g.tri(i, i + 1, i + 2); this.g.tri(i, i + 2, i + 3);
  }
  tri(a: V | Vec3, b: V | Vec3, c: V | Vec3, out?: Vec3) {
    const w = (q: V | Vec3): V => (Array.isArray(q) ? { p: q } : q);
    const A = w(a); let B = w(b), C = w(c);
    let n = cross(sub(B.p, A.p), sub(C.p, A.p));
    if (Math.hypot(n[0], n[1], n[2]) < 1e-7) return;
    n = norm(n);
    if (out && dot(n, out) < 0) { [B, C] = [C, B]; n = [-n[0], -n[1], -n[2]]; }
    const i = this.v(A, n); this.v(B, n); this.v(C, n);
    this.g.tri(i, i + 1, i + 2);
  }
  /** Quad with explicit uv, seen from both sides. */
  both(a: Vec3, b: Vec3, c: Vec3, d: Vec3, uv: [number, number][]) {
    const q: V[] = [a, b, c, d].map((p, i) => ({ p, uv: uv[i]! }));
    this.quad(q[0]!, q[1]!, q[2]!, q[3]!);
    this.quad(q[1]!, q[0]!, q[3]!, q[2]!);
  }

  /** Wall rectangle; uv is (u + s - s0, h) unless `v` is given. */
  rect(f: Frame, s0: number, h0: number, s1: number, h1: number, d = 0, o: { u?: number; v?: number; ao?: [number, number] } = {}) {
    if (s1 - s0 < 1e-3 || h1 - h0 < 1e-3) return;
    const u = o.u ?? s0, v = o.v ?? h0, [a0, a1] = o.ao ?? [1, 1], w = s1 - s0, t = h1 - h0;
    this.quad({ p: at(f, s0, h0, d), uv: [u, v], ao: a0 }, { p: at(f, s1, h0, d), uv: [u + w, v], ao: a0 },
      { p: at(f, s1, h1, d), uv: [u + w, v + t], ao: a1 }, { p: at(f, s0, h1, d), uv: [u, v + t], ao: a1 });
  }
  box(f: Frame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, faces = F_FRONT | F_LEFT | F_RIGHT | F_TOP, aoIn = 0.8) {
    this.g.box(f, s0, h0, d0, s1, h1, d1, faces, aoIn);
  }
  /** Free-standing box centred at (x, z). */
  blk(x: number, h: number, z: number, su: number, t: number, sv: number, ang = 0, faces = SHELL) {
    this.g.block(x, this.gy + h, z, su, t, sv, Math.cos(ang), Math.sin(ang), faces);
  }
  col(x: number, h0: number, z: number, r: number, h1: number, seg = 8) { this.g.cyl(x, this.gy + h0, z, r, h1 - h0, seg, r, false); }
  /** Thin member: three sides near, a pair of crossed strips further out. */
  rod(a: Vec3, b: Vec3, r: number) {
    if (this.lod === 0) { this.g.beam(a, b, r, 3); return; }
    const d = norm(sub(b, a));
    let s = cross(d, [0, 1, 0]); if (Math.hypot(...s) < 1e-3) s = [1, 0, 0];
    s = norm(s); const u = cross(s, d);
    const o = norm(add(s, u, 0.6));
    this.quad(add(a, o, -r), add(b, o, -r), add(b, o, r), add(a, o, r));
    this.quad(add(b, o, -r), add(a, o, -r), add(a, o, r), add(b, o, r));
  }
  /** Square member between two points. */
  beam(a: Vec3, b: Vec3, w: number, t = w, up: Vec3 = [0, 1, 0]) {
    const d = norm(sub(b, a));
    let r = cross(d, up); if (Math.hypot(...r) < 1e-3) r = cross(d, [1, 0, 0]);
    r = norm(r); const u = norm(cross(r, d));
    const c = (p: Vec3, i: number, j: number) => add(add(p, r, i * w / 2), u, j * t / 2);
    const K: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = this.lod && Math.abs(d[1]) < 0.7 ? 1 : 0; i < 4; i++) {
      const [i0, j0] = K[i]!, [i1, j1] = K[(i + 1) % 4]!;
      this.quad(c(a, i0, j0), c(b, i0, j0), c(b, i1, j1), c(a, i1, j1), add(add([0, 0, 0], r, i0 + i1), u, j0 + j1));
    }
  }
  cap(poly: Vec2[], h: number, down = false) { this.g.cap(poly, this.gy + h, [], down); }
  /** Walls around a ring, u running on around it. */
  walls(poly: Vec2[], h0: number, h1: number, ao: [number, number] = [1, 1]) {
    const r = orient(poly); let u = 0;
    for (let i = 0; i < r.length; i++) {
      const f = this.fr(r[i]!, r[(i + 1) % r.length]!);
      this.rect(f, 0, h0, f.len, h1, 0, { u, ao }); u += f.len;
    }
  }
  prism(poly: Vec2[], h0: number, h1: number) { this.walls(poly, h0, h1); this.cap(poly, h1); }
  /** Polygon in a wall frame. */
  shape(f: Frame, pts: Vec2[], d = 0) {
    const t = triangulate(pts.map((q) => [q[0], -q[1]] as Vec2), []), base = this.g.vertexCount;
    for (const q of t.pts) this.v({ p: at(f, q[0], -q[1], d), uv: [q[0], -q[1]] }, [f.nx, 0, f.nz]);
    for (let i = 0; i < t.idx.length; i += 3) this.g.tri(base + t.idx[i]!, base + t.idx[i + 1]!, base + t.idx[i + 2]!);
  }
  build(): MeshData { return this.g.build(); }
}

export { F_ALL, F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at, frameBetween };
export type { Frame, Hex, Vec2, Vec3 };
