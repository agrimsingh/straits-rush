// Modelling helpers. Heights are metres above ground; plan points are [u, v] in a building's own axes.
import { orient } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn, SIDES } from '../../api';
import '../../sculpt/api';
import type { HeroCtx, HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';

export type Hole = [number, number, number, number];
export const OUT = SIDES.outer, OUTB = SIDES.outer | SIDES.bottom;
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crs = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const nrm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };


/** Compass bearing in degrees as a plan direction. */
export const bearing = (deg: number): Vec2 => [Math.sin((deg * Math.PI) / 180), -Math.cos((deg * Math.PI) / 180)];
/** Where the bright flank of the round cladding faces. */
export const SHEEN = bearing(70);

/** A building's plan axes. */
export class Plan {
  constructor(public o: Vec2, public t: Vec2, public n: Vec2) {}
  p(s: number, d: number): Vec2 { return [this.o[0] + this.t[0] * s + this.n[0] * d, this.o[1] + this.t[1] * s + this.n[1] * d]; }
  dir(s: number, h: number, d: number): Vec3 { return [this.t[0] * s + this.n[0] * d, h, this.t[1] * s + this.n[1] * d]; }
  face(s0: number, d0: number, s1: number, d1: number): HeroFrame { return frameOn(this.p(s0, d0), this.p(s1, d1)); }
  ring(pts: Vec2[]): Vec2[] { return orient(pts.map(([s, d]) => this.p(s, d))); }
  box(s0: number, d0: number, s1: number, d1: number): Vec2[] { return this.ring([[s0, d0], [s1, d0], [s1, d1], [s0, d1]]); }
}

/** A baked facade tile laid over a rectangle of a face, so separate pieces of relief share one elevation. */
export interface Sheet { f: HeroFrame; s0: number; h0: number; w: number; h: number }

export class Kit {
  m: HeroMesh; lod: 0 | 1 | 2; g: number;
  constructor(c: Pick<HeroCtx, 'm' | 'lod'>, g: number) { this.m = c.m; this.lod = c.lod; this.g = g; }
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }
  use(s: HeroSurface) { this.m.use(s); return this; }
  p(f: HeroFrame, s: number, h: number, d = 0): Vec3 { return at(f, s, this.g + h, d); }
  rect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) { if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.rect(f, s0, this.g + h0, s1, this.g + h1, d); }
  grid(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, u0: number, v0: number) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.quad(this.p(f, s0, h0, d), this.p(f, s1, h0, d), this.p(f, s1, h1, d), this.p(f, s0, h1, d), [s0 - u0, h0 - v0]);
  }
  /** Part of a sheet at depth d. Split into cells so baked light varies across it. */
  cut(S: Sheet, a: number, b: number, c: number, e: number, d = 0, cell = 12) {
    if (c - a < 1e-3 || e - b < 1e-3) return;
    const nu = Math.max(1, Math.round((c - a) / cell)), nv = Math.max(1, Math.round((e - b) / cell));
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], n: Vec3 = [S.f.n[0], 0, S.f.n[1]];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const s = a + ((c - a) * i) / nu, h = b + ((e - b) * j) / nv;
      pos.push(this.p(S.f, s, h, d)); nn.push(n); uv.push([(s - S.s0) / S.w, (h - S.h0) / S.h]);
      if (i < nu && j < nv) { const q = j * (nu + 1) + i; idx.push(q + 1, q + nu + 2, q, q, q + nu + 2, q + nu + 1); }
    }
    this.m.raw(pos, nn, uv, idx);
  }
  sheet(S: Sheet, d = 0, cell = 12) { this.cut(S, S.s0, S.h0, S.s0 + S.w, S.h0 + S.h, d, cell); }
  box(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides: number = OUT) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3 && d1 - d0 > 1e-3) this.m.box(f, s0, this.g + h0, d0, s1, this.g + h1, d1, sides);
  }
  reveal(f: HeroFrame, [s0, h0, s1, h1]: Hole, d0: number, d1: number) { this.m.reveal(f, s0, this.g + h0, s1, this.g + h1, d0, d1); }
  quadT(a: Vec3, b: Vec3, c: Vec3, d: Vec3, toward: Vec3) {
    if (dot(crs(sub(b, a), sub(d, a)), toward) < 0) this.m.quad(b, a, d, c); else this.m.quad(a, b, c, d);
  }
  polyT(pts: Vec3[], toward: Vec3) { this.m.poly(dot(crs(sub(pts[1], pts[0]), sub(pts[2], pts[0])), toward) < 0 ? pts.slice().reverse() : pts); }
  jamb(f: HeroFrame, s: number, h0: number, h1: number, d0: number, d1: number, dir: 1 | -1) {
    this.quadT(this.p(f, s, h0, d1), this.p(f, s, h0, d0), this.p(f, s, h1, d0), this.p(f, s, h1, d1), [f.t[0] * dir, 0, f.t[1] * dir]);
  }
  flat(f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number, down = false) {
    this.quadT(this.p(f, s0, h, d1), this.p(f, s1, h, d1), this.p(f, s1, h, d0), this.p(f, s0, h, d0), [0, down ? -1 : 1, 0]);
  }
  /** Smooth strip between two rows of points; winding follows the normals. */
  strip(A: Vec3[], B: Vec3[], N: Vec3[], ua: Vec2[], ub: Vec2[]) {
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    for (let i = 0; i < A.length; i++) { pos.push(A[i], B[i]); nn.push(N[i], N[i]); uv.push(ua[i], ub[i]); }
    let sgn = 0;
    for (let i = 0; i + 1 < A.length; i++) sgn += dot(crs(sub(B[i], A[i]), sub(B[i + 1], A[i])), N[i]) + dot(crs(sub(B[i + 1], A[i]), sub(A[i + 1], A[i])), N[i]);
    for (let i = 0; i + 1 < A.length; i++) { const q = i * 2; idx.push(...(sgn >= 0 ? [q, q + 1, q + 3, q, q + 3, q + 2] : [q, q + 3, q + 1, q, q + 2, q + 3])); }
    if (idx.length === 6) idx.push(idx.shift()!);
    this.m.raw(pos, nn, uv, idx);
  }
  /**
   * Round pier. Angle 0 points along `zero`; u runs `circ` metres around the full turn and v is height above `v0`.
   * `bands` splits the height so baked light varies.
   */
  pier(c: Vec2, r: number, h0: number, h1: number, seg: number, zero: Vec2, circ: number, v0 = 0, bands = 1, a0 = 0, a1 = Math.PI * 2) {
    const A: Vec3[] = [], B: Vec3[] = [], N: Vec3[] = [];
    const z0 = Math.atan2(-zero[1], zero[0]);
    for (let b = 0; b < bands; b++) {
      const y0 = h0 + ((h1 - h0) * b) / bands, y1 = h0 + ((h1 - h0) * (b + 1)) / bands, ua: Vec2[] = [], ub: Vec2[] = [];
      A.length = B.length = N.length = 0;
      for (let j = 0; j <= seg; j++) {
        const t = a0 + ((a1 - a0) * j) / seg, x = Math.cos(z0 + t), z = -Math.sin(z0 + t);
        A.push([c[0] + x * r, this.g + y0, c[1] + z * r]); B.push([c[0] + x * r, this.g + y1, c[1] + z * r]); N.push([x, 0, z]);
        ua.push([(t / (Math.PI * 2)) * circ, y0 - v0]); ub.push([(t / (Math.PI * 2)) * circ, y1 - v0]);
      }
      this.strip(A, B, N, ua, ub);
    }
  }
  disc(c: Vec2, r: number, h: number, seg: number, down = false) {
    this.cap(Array.from({ length: seg }, (_, j): Vec2 => { const a = (j / seg) * Math.PI * 2; return [c[0] + Math.cos(a) * r, c[1] - Math.sin(a) * r]; }), h, down);
  }
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) { this.m.pane(f, s0, this.g + h0, s1, this.g + h1, d, w); }
  cap(r: Vec2[], h: number, down = false) { this.m.cap(r, this.g + h, down); }
  prism(r: Vec2[], h0: number, h1: number, top = true, bottom = false) { this.m.prism(r, this.g + h0, this.g + h1, top, bottom); }
  cyl(q: Vec2, r: number, h0: number, h1: number, seg = 12, top = true, r1 = r) { this.m.cyl(q[0], q[1], r, this.g + h0, this.g + h1, seg, r1, top); }
  rod(a: Vec3, b: Vec3, r: number, seg = 6) {
    const t = nrm(sub(b, a)), u = nrm(crs(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = crs(t, u);
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], len = Math.hypot(...sub(b, a));
    for (let k = 0; k <= seg; k++) {
      const an = (k / seg) * Math.PI * 2, c = Math.cos(an), s = Math.sin(an), n: Vec3 = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
      pos.push([a[0] + n[0] * r, a[1] + n[1] * r, a[2] + n[2] * r], [b[0] + n[0] * r, b[1] + n[1] * r, b[2] + n[2] * r]); nn.push(n, n); uv.push([an * r, 0], [an * r, len]);
      if (k < seg) { const i = k * 2; idx.push(i, i + 2, i + 3, i, i + 3, i + 1); }
    }
    this.m.raw(pos, nn, uv, idx);
  }
  light(pos: Vec3, color: Hex, intensity: number, range: number) {
    if (this.near) this.m.light({ pos, color, intensity, range, spill: false });
  }
}
