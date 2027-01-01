// Frame and modelling helpers for Tokio Marine Centre.
// u runs north-west along the party wall from the east corner of the lot; v points north-east, so the site lies at negative v. Heights are above ground.
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn } from '../../api';
import { orient } from '../../../core/geom';
import type { HeroCtx, HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';
import { P, U, V } from './layout';
import type { P2 } from './layout';

export { P };
export type { P2 };
export const fr = (a: P2, b: P2) => frameOn(P(a[0], a[1]), P(b[0], b[1]));
/** Frame on the party wall: s = u, d = v. */
export const G = fr([0, 0], [28.5, 0]);
export const on = (f: HeroFrame, s: number, d = 0): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
export const sub = (f: HeroFrame, s: number, d = 0, len = f.len - s): HeroFrame => ({ o: on(f, s, d), t: f.t, n: f.n, len });
export const ring = (pts: P2[]) => pts.map((p) => P(p[0], p[1]));
export const dir3 = (du: number, dy: number, dv: number): Vec3 => [U[0] * du + V[0] * dv, dy, U[1] * du + V[1] * dv];

export function hash(a: number, b = 0, c = 0) {
  let h = Math.imul(Math.round(a * 10) | 0, 374761393) ^ Math.imul(Math.round(b * 10) | 0, 668265263) ^ Math.imul(Math.round(c * 10) | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crs = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export class Kit {
  m: HeroMesh; lod: 0 | 1 | 2; g: number;
  constructor(c: HeroCtx) { this.m = c.m; this.lod = c.lod; this.g = c.b[0]?.groundY ?? 4; }
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }
  use(s: HeroSurface) { this.m.use(s); return this; }
  p(f: HeroFrame, s: number, h: number, d = 0): Vec3 { return at(f, s, this.g + h, d); }
  w(u: number, h: number, v: number): Vec3 { return this.p(G, u, h, v); }
  rect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) { if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.rect(f, s0, this.g + h0, s1, this.g + h1, d); }
  /** Rect whose texture starts at height `base`. */
  rectB(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, base: number, d = 0) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.quad(this.p(f, s0, h0, d), this.p(f, s1, h0, d), this.p(f, s1, h1, d), this.p(f, s0, h1, d), [s0, h0 - base]);
  }
  box(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides = 29) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3 && d1 - d0 > 1e-3) this.m.box(f, s0, this.g + h0, d0, s1, this.g + h1, d1, sides);
  }
  reveal(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number) { this.m.reveal(f, s0, this.g + h0, s1, this.g + h1, d0, d1); }
  quadT(a: Vec3, b: Vec3, c: Vec3, d: Vec3, t: Vec3) {
    const n = crs(minus(b, a), minus(d, a));
    if (n[0] * t[0] + n[1] * t[1] + n[2] * t[2] < 0) this.m.quad(b, a, d, c); else this.m.quad(a, b, c, d);
  }
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) { this.m.pane(f, s0, this.g + h0, s1, this.g + h1, d, w); }
  cap(r: P2[], h: number, down = false) { this.m.cap(ring(r), this.g + h, down); }
  floor(f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number, down = false) {
    this.quadT(this.p(f, s0, h, d1), this.p(f, s1, h, d1), this.p(f, s1, h, d0), this.p(f, s0, h, d0), [0, down ? -1 : 1, 0]);
  }
  /** Vertical panel across the frame at s, facing +s (dir 1) or -s. */
  side(f: HeroFrame, s: number, d0: number, d1: number, h0: number, h1: number, dir: number) {
    this.quadT(this.p(f, s, h0, d0), this.p(f, s, h0, d1), this.p(f, s, h1, d1), this.p(f, s, h1, d0), [f.t[0] * dir, 0, f.t[1] * dir]);
  }
  /** Walls along a closed ring of plan points, facing outward. */
  walls(r: P2[], h0: number, h1: number, base = h0) {
    for (const f of edges(r)) this.rectB(f, 0, h0, f.len, h1, base);
  }
  light(pos: Vec3, color: Hex, intensity: number, range: number, o: { dir?: Vec3; cone?: number; live?: boolean } = {}) {
    if (!this.near) return;
    this.m.light({ pos, color, intensity, range, ...(o.live ? {} : { spill: false }), ...o });
  }
}

/** Outward frames of a plan ring listed clockwise in (u, v); edge i runs from point i to point i + 1. */
export function edges(r: P2[]): HeroFrame[] {
  const w = ring(r), q = orient(w);
  if (q[0] !== w[0]) throw new Error('ring runs the wrong way');
  return q.map((p, i) => frameOn(p, q[(i + 1) % q.length]));
}
