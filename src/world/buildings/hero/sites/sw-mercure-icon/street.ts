// Shared street-wall kit for the new frontages on Cross Street: modelling helpers, recessed shopfronts with
// photographic interiors, canopies, signs, plinths and planting. Heights are metres above ground.
import { orient, Rng, shadeHex } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn } from '../../api';
import type { HeroCtx, HeroFrame, HeroMat, HeroMesh, HeroRoom, HeroSign, HeroSurface, HeroWindow } from '../../api';

export type P2 = [number, number];
export type R4 = [number, number, number, number];

/** Glow that reproduces the radiance stored in the photographic tiles. */
export const PEAK = 0.25;
export const WARM: Hex = '#ffd2a0', AMBER: Hex = '#ffb870', COOL: Hex = '#e4ecff', DUSK: Hex = '#dfe6f4';

export const S = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, wear: 0.1, rough: 0.55, detail: 0.15, bounce: 0.3, ...o });
export const lamp = (glowColor: Hex, glow = 1.2, tint: Hex = '#e6e0d6'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor });
/** Photographic tile carrying its own light. */
export const photo = (tile: string, k = 1, tint: Hex = '#5a5048', o: Partial<HeroSurface> = {}): HeroSurface =>
  ({ mat: 'paint', tint, sculpt: tile, wear: 0, weather: 0, detail: 0, glow: +(PEAK * k).toFixed(4), glowColor: '#ffffff', ...o });
/** Tinted tile whose mask spreads lamplight over it. */
export const washed = (tile: string, tint: Hex, glow: number, glowColor: Hex = WARM, o: Partial<HeroSurface> = {}): HeroSurface =>
  ({ mat: 'panel', tint, sculpt: tile, wear: 0.05, weather: 0.2, bounce: 0.25, glow, glowColor, ...o });
export const inner = (mat: HeroMat, tint: Hex, glow = 0.1, glowColor: Hex = WARM, o: Partial<HeroSurface> = {}): HeroSurface =>
  ({ mat, tint, indoor: 0.6, rough: 0.6, wear: 0, detail: 0.3, glow, glowColor, ...o });

export const FRAME = paint('#26282b', { rough: 0.45, metal: 0.3, detail: 0 });
export const STEEL = S('steel-brushed', '#a8acae', { rough: 0.35, metal: 0.6, bounce: 0.35, glow: 0.03, glowColor: WARM });
export const CLEAR: HeroSurface = { mat: 'glass-clear', tint: '#a0a8ac', rough: 0.05, transmit: '#ecebe6' };

export function hash(a: number, b = 0, c = 0) {
  let h = Math.imul(Math.round(a * 10) | 0, 374761393) ^ Math.imul(Math.round(b * 10) | 0, 668265263) ^ Math.imul(Math.round(c * 10) | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export const xz = (f: HeroFrame, s: number, d = 0): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
/** Frame between two points given in the plan of `f`. */
export const fr = (f: HeroFrame, s0: number, d0: number, s1: number, d1: number) => frameOn(xz(f, s0, d0), xz(f, s1, d1));
export const ringOf = (f: HeroFrame, pts: P2[]): Vec2[] => pts.map(([s, d]) => xz(f, s, d));
export const part = (f: HeroFrame, a: number, b: number, d = 0): HeroFrame => ({ ...f, o: xz(f, a, d), len: b - a });
/** Frame across `f` at s, facing +s (dir 1) or -s, starting at depth d. */
export const across = (f: HeroFrame, s: number, d: number, len: number, dir: 1 | -1): HeroFrame =>
  ({ o: xz(f, s, d), t: [-f.n[0] * dir, -f.n[1] * dir], n: [f.t[0] * dir, f.t[1] * dir], len });
export const edges = (r: Vec2[]): HeroFrame[] => { const q = orient(r); return q.map((p, i) => frameOn(p, q[(i + 1) % q.length])); };
export const turned = (f: HeroFrame, s: number, d: number, a: number): HeroFrame => {
  const o = xz(f, s, d), c = Math.cos(a), n = Math.sin(a);
  return frameOn(o, [o[0] + f.t[0] * c + f.n[0] * n, o[1] + f.t[1] * c + f.n[1] * n]);
};
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crs = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Kit {
  m: HeroMesh; lod: 0 | 1 | 2; g: number;
  constructor(c: HeroCtx) { this.m = c.m; this.lod = c.lod; this.g = c.b[0]?.groundY ?? 4; }
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }
  use(s: HeroSurface) {
    // LOD2 has no tiles, so each keeps the mean light of its tile.
    if (this.far && s.sculpt) { const { sculpt: _t, ...o } = s; this.m.use(o.glow ? { ...o, glow: +(o.glow * (o.glowColor === '#ffffff' ? 0.08 : 0.45)).toFixed(4) } : o); }
    else this.m.use(s);
    return this;
  }
  p(f: HeroFrame, s: number, h: number, d = 0): Vec3 { return at(f, s, this.g + h, d); }
  rect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) { if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.rect(f, s0, this.g + h0, s1, this.g + h1, d); return this; }
  back(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) { this.m.quad(this.p(f, s1, h0, d), this.p(f, s0, h0, d), this.p(f, s0, h1, d), this.p(f, s1, h1, d)); return this; }
  box(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides = 29) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3 && d1 - d0 > 1e-3) this.m.box(f, s0, this.g + h0, d0, s1, this.g + h1, d1, sides);
    return this;
  }
  /** Box up close, its front alone further away. */
  trim(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides = 29) {
    if (this.near) this.box(f, s0, h0, d0, s1, h1, d1, sides); else if (!this.far) this.rect(f, s0, h0, s1, h1, d1);
    return this;
  }
  reveal(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number) { this.m.reveal(f, s0, this.g + h0, s1, this.g + h1, d0, d1); return this; }
  floor(f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number, down = false) {
    const A = this.p(f, s0, h, d1), B = this.p(f, s1, h, d1), C = this.p(f, s1, h, d0), D = this.p(f, s0, h, d0);
    if (down) this.m.quad(D, C, B, A); else this.m.quad(A, B, C, D);
    return this;
  }
  /** Upright panel across the frame at s, facing +s (dir 1) or -s. */
  side(f: HeroFrame, s: number, d0: number, d1: number, h0: number, h1: number, dir: number) {
    const [a, b] = dir > 0 ? [d1, d0] : [d0, d1];
    this.m.quad(this.p(f, s, h0, a), this.p(f, s, h0, b), this.p(f, s, h1, b), this.p(f, s, h1, a));
    return this;
  }
  /** Quad in frame coordinates facing the frame direction `dir`. */
  q(f: HeroFrame, pts: Vec3[], dir: Vec3) {
    const P = pts.map(([s, h, d]) => this.p(f, s, h, d)), t: Vec3 = [f.t[0] * dir[0] + f.n[0] * dir[2], dir[1], f.t[1] * dir[0] + f.n[1] * dir[2]];
    const n = crs(sub(P[1], P[0]), sub(P[2], P[0]));
    if (n[0] * t[0] + n[1] * t[1] + n[2] * t[2] < 0) P.reverse();
    if (P.length === 4) this.m.quad(P[0], P[1], P[2], P[3]); else this.m.poly(P);
    return this;
  }
  /** Quad with explicit UVs, facing `t`. */
  uvq(P: Vec3[], uv: Vec2[], t: Vec3) {
    let n = nrm(crs(sub(P[1], P[0]), sub(P[3], P[0])));
    const flip = n[0] * t[0] + n[1] * t[1] + n[2] * t[2] < 0;
    if (flip) n = [-n[0], -n[1], -n[2]];
    this.m.raw(P, [n, n, n, n], uv, flip ? [0, 2, 1, 0, 3, 2] : [1, 2, 3, 1, 3, 0]);
    return this;
  }
  /** Tile stretched over a rectangle; `r` picks a part of it. */
  pic(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0, r: R4 = [0, 0, 1, 1]) {
    if (s1 - s0 < 1e-3 || h1 - h0 < 1e-3) return this;
    if (this.far) return this.rect(f, s0, h0, s1, h1, d);
    return this.uvq([this.p(f, s0, h0, d), this.p(f, s1, h0, d), this.p(f, s1, h1, d), this.p(f, s0, h1, d)], [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]], [f.n[0], 0, f.n[1]]);
  }
  /** Tile that repeats along the frame, its height spanning [b0, b1]. */
  run(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0, b0 = h0, b1 = h1, shift = 0) {
    const v = (h: number) => Math.min(1, Math.max(0, (h - b0) / (b1 - b0)));
    return this.pic(f, s0, h0, s1, h1, d, [s0 + shift, v(h0), s1 + shift, v(h1)]);
  }
  /** Tile repeating along a level strip, v = 0 at d0 and 1 at d1. */
  strip(f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number, down = false, shift = 0) {
    if (this.far) return this.floor(f, s0, Math.min(d0, d1), s1, Math.max(d0, d1), h, down);
    return this.uvq([this.p(f, s0, h, d0), this.p(f, s1, h, d0), this.p(f, s1, h, d1), this.p(f, s0, h, d1)], [[s0 + shift, 0], [s1 + shift, 0], [s1 + shift, 1], [s0 + shift, 1]], [0, down ? -1 : 1, 0]);
  }
  /** Tile repeating both ways over a level rectangle. */
  pave(f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number, down = false) {
    if (this.far) return this.floor(f, s0, d0, s1, d1, h, down);
    return this.uvq([this.p(f, s0, h, d0), this.p(f, s1, h, d0), this.p(f, s1, h, d1), this.p(f, s0, h, d1)], [[s0, d0], [s1, d0], [s1, d1], [s0, d1]], [0, down ? -1 : 1, 0]);
  }
  /** Wall with rectangular openings [s0, h0, s1, h1]. */
  wall(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, holes: R4[], d = 0, draw: (a: number, b: number, c: number, e: number) => void = (a, b, c, e) => this.rect(f, a, b, c, e, d)) {
    const xs = [...new Set([s0, s1, ...holes.flatMap((o) => [o[0], o[2]]).filter((x) => x > s0 && x < s1)])].sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i++) {
      const a = xs[i], b = xs[i + 1], c = (a + b) / 2; let y = h0;
      for (const o of holes.filter((o) => o[0] < c && o[2] > c).sort((m, n) => m[1] - n[1])) { if (o[1] > y) draw(a, y, b, o[1]); y = Math.max(y, o[3]); }
      if (h1 > y) draw(a, y, b, h1);
    }
    return this;
  }
  cap(r: Vec2[], h: number, down = false) { this.m.cap(r, this.g + h, down); return this; }
  cyl(f: HeroFrame, s: number, d: number, r: number, h0: number, h1: number, seg = 10, r1 = r, top = true) { const [x, z] = xz(f, s, d); this.m.cyl(x, z, r, this.g + h0, this.g + h1, seg, r1, top); return this; }
  rod(f: HeroFrame, a: Vec3, b: Vec3, r: number, seg = 5) {
    const A = this.p(f, ...a), B = this.p(f, ...b), t = nrm(sub(B, A)), u = nrm(crs(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = crs(t, u);
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const c = Math.cos((i / seg) * 6.2832), s = Math.sin((i / seg) * 6.2832), n: Vec3 = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
      for (const [j, P] of [A, B].entries()) { pos.push([P[0] + n[0] * r, P[1] + n[1] * r, P[2] + n[2] * r]); nn.push(n); uv.push([i * 0.1, j]); }
      if (i < seg) { const k = i * 2; idx.push(k, k + 2, k + 3, k, k + 3, k + 1); }
    }
    this.m.raw(pos, nn, uv, idx); return this;
  }
  blob(f: HeroFrame, s: number, h: number, d: number, rx: number, ry: number, rz: number, seg = 8, lump = 0.25, seed = 1) {
    const c = this.p(f, s, h, d), R = new Rng(seed * 97 + 3), rows = Math.max(3, seg >> 1);
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    const jit = Array.from({ length: (rows + 1) * seg }, () => 1 + (R.next() - 0.5) * lump);
    for (let i = 0; i <= rows; i++) for (let k = 0; k <= seg; k++) {
      const th = (i / rows) * Math.PI, ph = (k / seg) * 6.2832, j = i === 0 || i === rows ? 1 : jit[i * seg + (k % seg)];
      const x = Math.sin(th) * Math.cos(ph), y = -Math.cos(th), z = -Math.sin(th) * Math.sin(ph);
      pos.push([c[0] + x * rx * j, c[1] + y * ry * j, c[2] + z * rz * j]); nn.push(nrm([x / rx, y / ry, z / rz])); uv.push([(k / seg) * 6.28 * rx, (i / rows) * 3.14 * ry]);
    }
    for (let i = 0; i < rows; i++) for (let k = 0; k < seg; k++) { const a = i * (seg + 1) + k, b = a + seg + 1; idx.push(a, a + 1, b + 1, a, b + 1, b); }
    this.m.raw(pos, nn, uv, idx); return this;
  }
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) { if (s1 - s0 > 0.05 && h1 - h0 > 0.05) this.m.pane(f, s0, this.g + h0, s1, this.g + h1, d, w); return this; }
  sign(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, text: string, o: Partial<HeroSign> = {}) {
    this.m.sign(f, s0, this.g + h0, s1, this.g + h1, d, { text, color: '#f2eee6', glow: 0.8, font: 'sans', weight: 600, ...o }); return this;
  }
  light(f: HeroFrame, s: number, h: number, d: number, color: Hex, intensity: number, range: number, live = false) {
    if (this.near) this.m.light({ pos: this.p(f, s, h, d), color, intensity, range, ...(live ? { live } : { spill: false }) });
    return this;
  }
}

export interface Shop {
  tile: string;
  /** Width over height of the tile. */
  aspect?: number;
  gain?: number;
  flip?: boolean;
  /** Depth of the lined room behind the glass. */
  depth?: number;
  /** How far the glass sits behind the wall face. */
  recess?: number;
  bay?: number;
  transom?: number;
  frame?: HeroSurface;
  jamb?: HeroSurface;
  /** Fascia over the opening. */
  fascia?: number;
  board?: Hex;
  name?: string;
  ink?: Hex;
  font?: HeroSign['font'];
  /** Door position as a share of the width. */
  door?: number;
  light?: Hex;
  room?: HeroRoom;
  /** Leave the opening unglazed. */
  open?: boolean;
  /** Which return faces arriving traffic. */
  approach?: -1 | 1;
  furnish?: boolean;
  seed?: number;
}

/** Mullions, sill, head and transom over an opening. */
export function mullions(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, bay = 1.6, tr = 2.6, m: HeroSurface = FRAME) {
  if (!k.near) return;
  const n = Math.max(1, Math.round((s1 - s0) / bay));
  k.use(m);
  for (let i = 0; i <= n; i++) { const c = s0 + ((s1 - s0) * i) / n; k.box(f, c - 0.04, h0, d - 0.08, c + 0.04, h1, d + 0.07, 13); }
  k.box(f, s0, h0, d - 0.08, s1, h0 + 0.12, d + 0.08, 17);
  k.box(f, s0, h1 - 0.1, d - 0.08, s1, h1, d + 0.07, 33);
  if (tr && h0 + tr < h1 - 0.3) k.box(f, s0, h0 + tr, d - 0.08, s1, h0 + tr + 0.07, d + 0.06, 49);
}

/** A room behind an opening, lined with one interior photograph folded round its returns. */
export function lined(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, dep: number, o: Shop) {
  const g = o.gain ?? 1, w = s1 - s0, H = h1 - h0, asp = o.aspect ?? 1.78, b = d - dep;
  const n = Math.max(1, Math.round(w / (H * asp))), cw = w / n;
  const fa = Math.min(0.4, (dep / (H * asp)) * 1.1), fb = Math.min(0.25, fa * 0.6);
  const [fl, frr] = (o.approach ?? -1) < 0 ? [fa, fb] : [fb, fa];
  const col = o.light ?? WARM;
  for (let i = 0; i < n; i++) {
    const a = s0 + i * cw, e = a + cw, flip = (i % 2 === 1) !== !!o.flip, U = (u: number) => (flip ? 1 - u : u);
    const u0 = i === 0 ? fl : 0.08, u1 = i === n - 1 ? 1 - frr : 0.92;
    k.use(photo(o.tile, g)).pic(f, a, h0, e, h1, b, [U(u0), 0.06, U(u1), 0.94]);
    const P = (s: number, h: number, q: number) => k.p(f, s, h, q);
    if (i === 0) k.use(photo(o.tile, g * 0.9)).uvq([P(a, h0, d), P(a, h0, b), P(a, h1, b), P(a, h1, d)], [[U(0), 0], [U(u0), 0.06], [U(u0), 0.94], [U(0), 1]], [f.t[0], 0, f.t[1]]);
    if (i === n - 1) k.use(photo(o.tile, g * 0.9)).uvq([P(e, h0, b), P(e, h0, d), P(e, h1, d), P(e, h1, b)], [[U(u1), 0.06], [U(1), 0], [U(1), 1], [U(u1), 0.94]], [-f.t[0], 0, -f.t[1]]);
    k.use(photo(o.tile, g * 0.8));
    k.uvq([P(a, h0, d), P(e, h0, d), P(e, h0, b), P(a, h0, b)], [[U(0), 0], [U(1), 0], [U(u1), 0.14], [U(u0), 0.14]], [0, 1, 0]);
    k.uvq([P(a, h1, b), P(e, h1, b), P(e, h1, d), P(a, h1, d)], [[U(u0), 0.86], [U(u1), 0.86], [U(1), 1], [U(0), 1]], [0, -1, 0]);
    if (i > 0) k.use(inner('paint', '#2e2a26', 0.05, col)).box(f, a - 0.12, h0, b, a + 0.12, h1, b + Math.min(0.5, dep * 0.5), 13);
  }
}

/** A shopfront or lobby entrance in the opening [s0, s1] of the wall at depth d. */
export function shop(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, o: Shop) {
  const g = o.gain ?? 1, rec = o.recess ?? 0.3, dep = o.depth ?? 1.4, fa = o.fascia ?? (o.name ? 0.6 : 0), top = h1 - fa, gd = d - rec;
  const col = o.light ?? WARM, w = s1 - s0, c = (s0 + s1) / 2, asp = o.aspect ?? 1.78;
  if (k.far) { k.pane(f, s0, h0, s1, h1, d, { room: o.room ?? 'restaurant', tint: '#34363a', lit: +(0.25 * g).toFixed(2), kelvin: 3300, seed: o.seed ?? 3, reflect: 0.4, bars: [Math.max(1, Math.round(w / 1.8)), 1], frameColor: '#2a2c2e' }); return; }
  if (fa > 0) {
    k.use(paint(o.board ?? '#26272a', { rough: 0.45, metal: 0.2, glow: 0.02, glowColor: col })).box(f, s0, top, gd - 0.05, s1, h1, d + 0.08, 33);
    if (o.name) {
      const hh = Math.min(fa * 0.62, 0.42), sw = Math.min(w - 0.6, o.name.length * hh * 0.68 + 0.3), y = top + (fa - hh) / 2;
      k.sign(f, c - sw / 2, y, c + sw / 2, y + hh, d + 0.1, o.name, { color: o.ink ?? '#f4ecdc', glow: 0.7, font: o.font ?? 'sans' });
    }
  }
  if (!k.near) {
    const n = Math.max(1, Math.round(w / ((top - h0) * asp)));
    k.use(photo(o.tile, g * 0.8));
    for (let i = 0; i < n; i++) k.pic(f, s0 + (i * w) / n, h0, s0 + ((i + 1) * w) / n, top, d, (i % 2 === 1) !== !!o.flip ? [1, 0, 0, 1] : [0, 0, 1, 1]);
    return;
  }
  if (rec > 0.02) k.use(o.jamb ?? paint('#3a3a3c', { glow: 0.03, glowColor: col })).reveal(f, s0, h0, s1, top, gd, d);
  lined(k, f, s0, h0, s1, top, gd, dep, o);
  if (o.furnish && dep >= 1.6) {
    const R = new Rng((o.seed ?? 1) * 13 + 1), n = Math.max(1, Math.floor(w / 2.6));
    for (let i = 0; i < n; i++) {
      const x = s0 + ((i + 0.5) * w) / n + R.range(-0.3, 0.3), q = gd - dep * 0.45;
      k.use(inner('timber', '#8a6a4c', 0.18 * g, col)).box(f, x - 0.4, h0 + 0.72, q - 0.35, x + 0.4, h0 + 0.77, q + 0.35, 63);
      k.use(inner('paint', '#1e1c1a', 0.02, col)).box(f, x - 0.04, h0, q - 0.04, x + 0.04, h0 + 0.72, q + 0.04, 13);
      for (const e of [-0.7, 0.7]) k.box(f, x + e - 0.2, h0, q - 0.2, x + e + 0.2, h0 + 0.45, q + 0.2, 29);
      k.use({ ...lamp(col, 0.9 * g), indoor: 1 }).cyl(f, x, q, 0.14, h0 + 2.2, h0 + 2.45, 8, 0.06);
    }
  }
  if (!o.open) {
    mullions(k, f, s0, h0, s1, top, gd, o.bay ?? 1.6, o.transom ?? 2.6, o.frame ?? FRAME);
    if (o.door !== undefined) {
      const x = s0 + w * o.door, dh = Math.min(2.5, top - h0 - 0.1);
      k.use(o.frame ?? FRAME);
      for (const e of [-0.95, 0, 0.95]) k.box(f, x + e - 0.05, h0, gd, x + e + 0.05, h0 + dh, gd + 0.1, 13);
      k.box(f, x - 1, h0 + dh - 0.08, gd, x + 1, h0 + dh + 0.04, gd + 0.1, 49);
      k.use(STEEL); for (const e of [-0.14, 0.14]) k.box(f, x + e - 0.02, h0 + 0.8, gd + 0.1, x + e + 0.02, h0 + 1.8, gd + 0.16, 13);
    }
  }
  k.light(f, c, top - 0.4, d + 0.8, col, 0.9 * g, 7);
}

/** Flat canopy with downlights. */
export function canopy(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d0: number, d1: number, t: number, edge: HeroSurface, under: HeroSurface, col: Hex = WARM, pitch = 2.4) {
  k.use(edge).box(f, s0, h, d0, s1, h + t, d1, 29);
  k.use(under).floor(f, s0, d0, s1, d1, h, true);
  if (!k.near) return;
  const n = Math.max(1, Math.round((s1 - s0) / pitch)), m = (d0 + d1) / 2;
  k.use(lamp(col, 1.1));
  for (let i = 0; i < n; i++) { const x = s0 + ((i + 0.5) * (s1 - s0)) / n; k.floor(f, x - 0.12, m - 0.12, x + 0.12, m + 0.12, h - 0.02, true); }
}

/** Sloping canvas awning. */
export function awning(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, out: number, drop: number, tint: Hex, d = 0) {
  if (k.far) return;
  const m = S('fabric', tint, { rough: 0.9, wear: 0.2, bounce: 0.3, glow: 0.03, glowColor: WARM });
  const A: Vec3 = [s0, h, d], B: Vec3 = [s1, h, d], C: Vec3 = [s1, h - drop, d + out], D: Vec3 = [s0, h - drop, d + out];
  k.use(m).q(f, [D, C, B, A], [0, 1, 1]);
  k.use({ ...m, tint: shadeHex(tint, 0.8), glow: 0.08 }).q(f, [D, C, B, A], [0, -1, -1]);
  k.use(m).rect(f, s0, h - drop - 0.25, s1, h - drop, d + out);
  if (k.near) {
    k.back(f, s0, h - drop - 0.25, s1, h - drop, d + out - 0.01);
    for (const [x, dir] of [[s0, -1], [s1, 1]]) k.q(f, [[x, h, d], [x, h - drop, d + out], [x, h - drop, d]], [dir, 0, 0]);
  }
}

/** Sign blade standing out from the wall, readable along the street. */
export function blade(k: Kit, f: HeroFrame, s: number, h0: number, h1: number, d: number, len: number, text: string, board: Hex = '#1e1e20', ink: Hex = '#f4ecdc') {
  if (k.far) return;
  k.use(paint(board, { rough: 0.5 })).box(f, s - 0.06, h0, d + 0.15, s + 0.06, h1, d + 0.15 + len, 63);
  const vert = h1 - h0 > len * 1.5;
  for (const g of [across(f, s + 0.07, d + 0.15 + len, len, 1), across(f, s - 0.07, d + 0.15, len, -1)])
    k.sign(g, 0.08, h0 + 0.08, len - 0.08, h1 - 0.08, 0, text, { color: ink, glow: 0.7, ...(vert ? { vertical: true } : {}) });
}

const LEAVES: Hex[] = ['#3a5228', '#465e2e', '#30482a', '#52683a'];
/** Clump of shrubs. */
export function shrub(k: Kit, f: HeroFrame, s: number, h: number, d: number, r: number, ht: number, seed: number) {
  if (k.far) return;
  const R = new Rng(seed * 31 + 7), leaf = (t: Hex) => S('foliage', t, { rough: 0.8, bounce: 0.3, glow: 0.015, glowColor: '#e8e0c0' });
  k.use(leaf('#2c4024')).blob(f, s, h + ht * 0.45, d, r * 0.85, ht * 0.55, r * 0.85, k.near ? 8 : 6, 0.35, seed);
  if (!k.near) return;
  for (let i = 0; i < 5; i++) {
    const a = R.range(0, 6.28), q = r * R.range(0.35, 0.6);
    k.use(leaf(LEAVES[(i + seed) % 4])).blob(f, s + Math.cos(a) * q, h + ht * R.range(0.45, 0.75), d + Math.sin(a) * q, r * 0.5, ht * 0.35, r * 0.5, 6, 0.4, seed + i);
  }
}

/** Raised planting bed along a frontage. */
export function bed(k: Kit, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number, wall: HeroSurface, seed = 1, ht = 0.7) {
  if (k.far) return;
  k.use(wall).box(f, s0, -0.3, d0, s1, h, d1, 15);
  k.use(S('foliage', '#2c3e24', { rough: 0.9, bounce: 0.3 })).floor(f, s0, d0, s1, d1, h - 0.05);
  const r = Math.min(0.8, (d1 - d0) * 0.55), n = Math.max(1, Math.round((s1 - s0) / (r * 1.3)));
  for (let i = 0; i < n; i++) shrub(k, f, s0 + ((i + 0.5) * (s1 - s0)) / n, h - 0.1, (d0 + d1) / 2, r, ht * (0.8 + 0.4 * hash(i, seed)), seed * 50 + i);
}
