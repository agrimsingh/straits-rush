// Frame and modelling helpers for the colonnaded block at Amoy Street.
// u runs north-west along Cross Street from the east corner of the lot; v points out to the street. Heights are above ground.
import { orient } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn } from '../../api';
import type { HeroCtx, HeroFrame, HeroMesh, HeroSurface } from '../../api';
import { ART } from './art';
import { MASK } from './look';

export type P2 = [number, number];
const O: P2 = [-535.5, 81.1], A: P2 = [-556.1, 69.4];
const L0 = Math.hypot(A[0] - O[0], A[1] - O[1]);
const U: P2 = [(A[0] - O[0]) / L0, (A[1] - O[1]) / L0], V: P2 = [-U[1], U[0]];
export const P = (u: number, v: number): Vec2 => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v];
export const fr = (a: P2, b: P2) => frameOn(P(a[0], a[1]), P(b[0], b[1]));
/** Frame on the Cross Street edge: s = u, d = v. */
export const G = fr([0, 0], [23.7, 0]);
export const ring = (pts: P2[]) => pts.map((p) => P(p[0], p[1]));
export const dir3 = (du: number, dy: number, dv: number): Vec3 => [U[0] * du + V[0] * dv, dy, U[1] * du + V[1] * dv];

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crs = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export class Kit {
  m: HeroMesh; lod: 0 | 1 | 2; g: number;
  constructor(c: HeroCtx) { this.m = c.m; this.lod = c.lod; this.g = c.b[0]?.groundY ?? 4; }
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }
  private cur: HeroSurface = { mat: 'paint' };
  use(s: HeroSurface) { this.cur = s; this.m.use(this.far ? this.flat(s, 3) : s); return this; }
  private mask() { return typeof this.cur.sculpt === 'string' && this.cur.glow ? MASK[this.cur.sculpt] : undefined; }
  /** LOD2 stand-in that keeps the light level of a masked surface at height h. */
  private flat(s: HeroSurface, h: number): HeroSurface {
    const q = this.mask();
    return q ? { ...s, glow: +((s.glow ?? 0) * (h < q[2] || !q[2] ? q[0] : q[1])).toFixed(4) } : s;
  }
  private bands(h0: number, h1: number, draw: (a: number, b: number) => void) {
    const q = this.far ? this.mask() : undefined;
    if (!q?.[2]) { draw(h0, h1); return; }
    const cuts = q[2] > h0 + 0.3 && q[2] < h1 - 0.3 ? [h0, q[2], h1] : [h0, h1];
    for (let i = 0; i + 1 < cuts.length; i++) { this.m.use(this.flat(this.cur, (cuts[i] + cuts[i + 1]) / 2)); draw(cuts[i], cuts[i + 1]); }
  }
  p(f: HeroFrame, s: number, h: number, d = 0): Vec3 { return at(f, s, this.g + h, d); }
  w(u: number, h: number, v: number): Vec3 { return this.p(G, u, h, v); }
  rect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) { if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.bands(h0, h1, (a, b) => this.m.rect(f, s0, this.g + a, s1, this.g + b, d)); }
  /** Rect cut from a full-height wall tile that repeats along u. */
  rectB(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, _base = 0, d = 0, top = 11.4) {
    if (s1 - s0 < 1e-3 || h1 - h0 < 1e-3) return;
    if (this.far) { this.rect(f, s0, h0, s1, h1, d); return; }
    const n: Vec3 = [f.n[0], 0, f.n[1]], v = (h: number) => Math.min(1, Math.max(0, h / top));
    this.m.raw([this.p(f, s0, h0, d), this.p(f, s1, h0, d), this.p(f, s1, h1, d), this.p(f, s0, h1, d)], [n, n, n, n], [[s0, v(h0)], [s1, v(h0)], [s1, v(h1)], [s0, v(h1)]], [1, 2, 3, 1, 3, 0]);
  }
  /** Rect cut from a tile stretched over [a, b, c, e]. */
  mapped(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, [a, b, c, e]: [number, number, number, number]) {
    if (this.far) { this.rect(f, s0, h0, s1, h1); return; }
    const n: Vec3 = [f.n[0], 0, f.n[1]], q: P2[] = [[s0, h0], [s1, h0], [s1, h1], [s0, h1]];
    this.m.raw(q.map(([s, h]) => this.p(f, s, h, 0)), [n, n, n, n], q.map(([s, h]): Vec2 => [(s - a) / (c - a), Math.min(1, Math.max(0, (h - b) / (e - b)))]), [1, 2, 3, 1, 3, 0]);
  }
  box(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides = 29) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3 && d1 - d0 > 1e-3) this.m.box(f, s0, this.g + h0, d0, s1, this.g + h1, d1, sides);
  }
  reveal(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number) { this.m.reveal(f, s0, this.g + h0, s1, this.g + h1, d0, d1); }
  quadT(a: Vec3, b: Vec3, c: Vec3, d: Vec3, t: Vec3) {
    const n = crs(minus(b, a), minus(d, a));
    if (n[0] * t[0] + n[1] * t[1] + n[2] * t[2] < 0) this.m.quad(b, a, d, c); else this.m.quad(a, b, c, d);
  }
  cap(r: P2[], h: number, down = false) { this.m.cap(ring(r), this.g + h, down); }
  floor(f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number, down = false) {
    this.quadT(this.p(f, s0, h, d1), this.p(f, s1, h, d1), this.p(f, s1, h, d0), this.p(f, s0, h, d0), [0, down ? -1 : 1, 0]);
  }
  /** Vertical panel across the frame at s, facing +s (dir 1) or -s. */
  side(f: HeroFrame, s: number, d0: number, d1: number, h0: number, h1: number, dir: number) {
    this.quadT(this.p(f, s, h0, d0), this.p(f, s, h0, d1), this.p(f, s, h1, d1), this.p(f, s, h1, d0), [f.t[0] * dir, 0, f.t[1] * dir]);
  }
  /** Walls along a closed plan ring, facing outward. */
  walls(r: P2[], h0: number, h1: number, base = h0) {
    for (const f of edges(r)) this.rectB(f, 0, h0, f.len, h1, base);
  }
  /** Walls along an open run, facing its right-hand side. */
  run(r: P2[], h0: number, h1: number, base = h0) {
    for (let i = 0; i + 1 < r.length; i++) { const f = fr(r[i], r[i + 1]); this.rectB(f, 0, h0, f.len, h1, base); }
  }
  /** Box in plan coordinates. */
  blk(u0: number, h0: number, v0: number, u1: number, h1: number, v1: number, sides = 63) { this.box(G, u0, h0, v0, u1, h1, v1, sides); }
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
  const q = orient(ring(r));
  return q.map((p, i) => frameOn(p, q[(i + 1) % q.length]));
}
