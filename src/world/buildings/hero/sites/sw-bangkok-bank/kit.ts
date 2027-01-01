// Frame and modelling helpers for the Bangkok Bank Building.
// u runs north-east along Cecil Street from the south corner of the lot; v points out to the street. Heights are above ground.
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn } from '../../api';
import type { HeroCtx, HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';
import { ART } from './art';

export type P2 = [number, number];
const O: P2 = [-581.7, 445.3];
const L0 = Math.hypot(-567.2 - O[0], 420.8 - O[1]);
const U: P2 = [(-567.2 - O[0]) / L0, (420.8 - O[1]) / L0], V: P2 = [-U[1], U[0]];
export const P = (u: number, v: number): Vec2 => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v];
export const fr = (a: P2, b: P2) => frameOn(P(a[0], a[1]), P(b[0], b[1]));
/** Frame on the Cecil Street edge: s = u, d = v. */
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
  /** Colour tile centred on (c, h) at its own aspect. */
  pic(name: string, f: HeroFrame, c: number, h: number, ht: number, d: number, glow = 0, o: Partial<HeroSurface> = {}) {
    const w = (ht * ART[name][0]) / 2;
    this.m.use({ mat: 'paint', tint: ART[name][1], sculpt: name, wear: 0, bounce: 0.35, ...(glow ? { glow, glowColor: '#ffffff' as Hex } : {}), ...o });
    this.rect(f, c - w, h - ht / 2, c + w, h + ht / 2, d);
  }
  light(pos: Vec3, color: Hex, intensity: number, range: number, o: { dir?: Vec3; cone?: number; live?: boolean } = {}) {
    if (!this.near) return;
    this.m.light({ pos, color, intensity, range, ...(o.live ? {} : { spill: false }), ...o });
  }
}

/** Outward frames of a closed plan ring. */
export function edges(r: P2[]): HeroFrame[] {
  let a = 0;
  for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; }
  // In plan (u, v) the outward normal is the right-hand side of travel when the ring runs clockwise.
  const q = a > 0 ? r.slice().reverse() : r;
  return q.map((p, i) => fr(p, q[(i + 1) % q.length]));
}
