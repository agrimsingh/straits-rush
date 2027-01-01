// Shared modelling helpers. Heights are metres above ground.
import { orient } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn } from '../../api';
import type { HeroCtx, HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';

export const DATA = 'b-r2';
/** Overall night levels. */
export const NIGHT = { glow: 1, lit: 1, share: 1 };
/** Tuning shared by the builders. */
export const TUNE = { glass: 1, flush: 1.2, grid: 0.95, wash: 1, blank: 5.0, fin: 0.22, stripe: 0.6, cols: 4 };

export function hash(a: number, b = 0, c = 0) {
  let h = Math.imul(Math.round(a * 10) | 0, 374761393) ^ Math.imul(Math.round(b * 10) | 0, 668265263) ^ Math.imul(Math.round(c * 10) | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** A full-colour relief tile with a glow mask. `tint` and `far` stand in at LOD2. */
export interface Skin { tile: string; tint: Hex; glow: number; color: Hex; far?: HeroWindow; bounce?: number }
export const skin = (tile: string, tint: Hex, glow: number, color: Hex, far?: HeroWindow, bounce = 0.45): Skin => ({ tile, tint, glow, color, far, bounce });

export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, wear: 0.1, rough: 0.6, detail: 0.2, bounce: 0.4, ...o });
/** Tinted cladding tile. */
export const clad = (tile: string, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, sculpt: tile, rough: 0.5, wear: 0.08, detail: 0.2, bounce: 0.45, age: 0.15, ...o });
export const ROOF: HeroSurface = { mat: 'roof', tint: '#8a8884', wear: 0.4, rough: 0.95 };

export const cells = (o: Partial<HeroWindow> & { cell: [number, number] }): HeroWindow => ({ room: 'office', lit: 0.8, litShare: 0.4, kelvin: 4000, depth: 6, reflect: 0.5, ...o });

export const edges = (ring: Vec2[]): HeroFrame[] => { const r = orient(ring); return r.map((p, i) => frameOn(p, r[(i + 1) % r.length])); };

/** Local plan: u along `dir`, v to its right (v = (-dir.z, dir.x)). */
export class Plan {
  c: Vec2; u: Vec2; v: Vec2;
  constructor(c: Vec2, dir: Vec2) { const l = Math.hypot(dir[0], dir[1]); this.c = c; this.u = [dir[0] / l, dir[1] / l]; this.v = [-this.u[1], this.u[0]]; }
  p(u: number, v: number): Vec2 { return [this.c[0] + this.u[0] * u + this.v[0] * v, this.c[1] + this.u[1] * u + this.v[1] * v]; }
  ring(u0: number, v0: number, u1: number, v1: number, ch = 0): Vec2[] {
    if (!ch) return orient([this.p(u0, v0), this.p(u1, v0), this.p(u1, v1), this.p(u0, v1)]);
    return orient([this.p(u0 + ch, v0), this.p(u1 - ch, v0), this.p(u1, v0 + ch), this.p(u1, v1 - ch), this.p(u1 - ch, v1), this.p(u0 + ch, v1), this.p(u0, v1 - ch), this.p(u0, v0 + ch)]);
  }
  /** The four faces of a rectangle: [+v, -u, -v, +u]. */
  faces(u0: number, v0: number, u1: number, v1: number): HeroFrame[] {
    const a = this.p(u0, v1), b = this.p(u1, v1), c = this.p(u1, v0), d = this.p(u0, v0);
    return [frameOn(a, b), frameOn(d, a), frameOn(c, d), frameOn(b, c)];
  }
  local(q: Vec2): Vec2 { const x = q[0] - this.c[0], z = q[1] - this.c[1]; return [x * this.u[0] + z * this.u[1], x * this.v[0] + z * this.v[1]]; }
}

export const shift = (f: HeroFrame, d: number, s = 0): HeroFrame => ({ ...f, o: [f.o[0] + f.n[0] * d + f.t[0] * s, f.o[1] + f.n[1] * d + f.t[1] * s] });
export const p2 = (f: HeroFrame, s: number, d = 0): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];

const isSkin = (s: HeroSurface | Skin): s is Skin => 'tile' in s;

export class Kit {
  m: HeroMesh; lod: 0 | 1 | 2; g: number; b: HeroCtx['b'];
  private cur: Skin | null = null;
  constructor(c: HeroCtx) { this.m = c.m; this.lod = c.lod; this.g = c.b[0]?.groundY ?? 4; this.b = c.b; }
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }

  use(s: HeroSurface | Skin, k = 1) {
    if (isSkin(s)) {
      this.cur = s;
      if (this.far) this.m.use({ mat: 'paint', tint: s.tint, detail: 0.2, rough: 0.7, glow: +(s.glow * 0.12 * k * NIGHT.glow).toFixed(3), glowColor: s.color });
      else this.m.use({ mat: 'paint', tint: s.tint, sculpt: s.tile, glow: +(s.glow * k * NIGHT.glow).toFixed(3), glowColor: s.color, bounce: s.bounce, age: 0.12, wear: 0.05 });
    } else {
      this.cur = null;
      this.m.use(s.glow ? { ...s, glow: +(s.glow * k * NIGHT.glow).toFixed(3) } : s);
    }
    return this;
  }
  p(f: HeroFrame, s: number, h: number, d = 0): Vec3 { return at(f, s, this.g + h, d); }
  rect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) {
    if (s1 - s0 < 1e-3 || h1 - h0 < 1e-3) return;
    if (this.far && this.cur?.far) { this.pane(f, s0, h0, s1, h1, d, this.cur.far); return; }
    this.m.rect(f, s0, this.g + h0, s1, this.g + h1, d);
  }
  /** Rect with its own texture origin. */
  tex(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, u = 0, v = 0, d = 0) {
    if (s1 - s0 < 1e-3 || h1 - h0 < 1e-3) return;
    if (this.far && this.cur?.far) { this.pane(f, s0, h0, s1, h1, d, this.cur.far); return; }
    this.m.quad(this.p(f, s0, h0, d), this.p(f, s1, h0, d), this.p(f, s1, h1, d), this.p(f, s0, h1, d), [u, v]);
  }
  /** Rect that fits a whole number of `bay`-wide modules of a repeated tile. */
  fit(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, bay: number, floor = 0, u = 0, v = 0, d = 0) {
    const w = s1 - s0, h = h1 - h0;
    if (w < 1e-3 || h < 1e-3) return;
    if (this.far) { this.rect(f, s0, h0, s1, h1, d); return; }
    const W = Math.max(1, Math.round(w / bay)) * bay, H = floor ? Math.max(1, Math.round(h / floor)) * floor : h;
    const n: Vec3 = [f.n[0], 0, f.n[1]];
    this.m.raw([this.p(f, s0, h0, d), this.p(f, s1, h0, d), this.p(f, s1, h1, d), this.p(f, s0, h1, d)], [n, n, n, n],
      [[u, v], [u + W, v], [u + W, v + H], [u, v + H]], [0, 1, 2, 0, 2, 3]);
  }
  box(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides = 29) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3 && d1 - d0 > 1e-3) this.m.box(f, s0, this.g + h0, d0, s1, this.g + h1, d1, sides);
  }
  reveal(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number) { this.m.reveal(f, s0, this.g + h0, s1, this.g + h1, d0, d1); }
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) {
    if (s1 - s0 < 1e-3 || h1 - h0 < 1e-3) return;
    this.m.pane(f, s0, this.g + h0, s1, this.g + h1, d, { ...w, lit: w.lit * NIGHT.lit, ...(w.litShare !== undefined ? { litShare: Math.min(1, w.litShare * NIGHT.share) } : {}) });
  }
  /** Horizontal strip in front of a face. */
  slab(f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number, down = false) {
    if (down) this.m.quad(this.p(f, s0, h, d0), this.p(f, s1, h, d0), this.p(f, s1, h, d1), this.p(f, s0, h, d1));
    else this.m.quad(this.p(f, s0, h, d1), this.p(f, s1, h, d1), this.p(f, s1, h, d0), this.p(f, s0, h, d0));
  }
  /** Upright cheek at s; sg 1 faces along +s. */
  cheek(f: HeroFrame, s: number, d0: number, d1: number, h0: number, h1: number, sg: number) {
    const [a, b] = sg < 0 ? [d0, d1] : [d1, d0];
    this.m.quad(this.p(f, s, h0, a), this.p(f, s, h0, b), this.p(f, s, h1, b), this.p(f, s, h1, a), [0, h0]);
  }
  cap(ring: Vec2[], h: number, down = false) { this.m.cap(orient(ring), this.g + h, down); }
  prism(ring: Vec2[], h0: number, h1: number, top = true, bottom = false) { this.m.prism(ring, this.g + h0, this.g + h1, top, bottom); }
  /** Solid block with a separate roof. */
  block(ring: Vec2[], h0: number, h1: number, wall: HeroSurface | Skin, roof: HeroSurface = ROOF) {
    this.use(wall);
    for (const f of edges(ring)) this.tex(f, 0, h0, f.len, h1);
    this.use(roof); this.cap(ring, h1);
  }
  /** Sloped skirt between two rings of equal length. */
  skirt(a: Vec2[], h0: number, b: Vec2[], h1: number) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length, P = (q: Vec2, h: number): Vec3 => [q[0], this.g + h, q[1]];
      this.m.quad(P(a[i], h0), P(a[j], h0), P(b[j], h1), P(b[i], h1));
    }
  }
}
