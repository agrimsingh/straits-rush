// Surfaces and the shared architectural vocabulary of Parliament House (1999).
import { Rng, hashStr } from '../../../core/geom';
import type { Hex, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroRoom, HeroSurface, HeroWindow } from '../../api';
import { ALL, Kit, OUTB, W, dir, faces, rectR, shift } from './kit';
import type { Hole, Side } from './kit';

export const STONE_HEX = '#d2d2cf';
export const STONE: HeroSurface = { mat: 'granite', tint: STONE_HEX, scale: 1.4, wear: 0.16, rough: 0.68 };
/** Slightly varied stone for secondary masses, and the grimier foot of walls. */
export const STONE_B: HeroSurface = { ...STONE, tint: '#cfcfcc', wear: 0.2 };
export const STONE_C: HeroSurface = { ...STONE, tint: '#d3d1cc', wear: 0.18 };
export const FOOT: HeroSurface = { ...STONE, tint: '#c8c7c3', wear: 0.5, rough: 0.8 };
export const TRIM: HeroSurface = { mat: 'paint', tint: '#d1d1cd', wear: 0.18, rough: 0.72 };
export const BAND: HeroSurface = { mat: 'paint', tint: '#c6c6c2', wear: 0.22, rough: 0.75 };
export const GROOVE: HeroSurface = { mat: 'paint', tint: '#a3a3a0', wear: 0.3, rough: 0.8 };
export const SHADE: HeroSurface = { mat: 'paint', tint: '#cccdc9', wear: 0.15, rough: 0.75 };
export const CARVE: HeroSurface = { mat: 'paint', tint: '#c2c1bd', wear: 0.3, rough: 0.8 };
export const PLINTH: HeroSurface = { mat: 'granite', tint: '#b4b4b1', scale: 1.4, wear: 0.5, rough: 0.8 };
export const PAVE: HeroSurface = { mat: 'paving', tint: '#9c8a82', wear: 0.3 };
export const TERRACE: HeroSurface = { mat: 'terracotta-floor', tint: '#9a6a55', wear: 0.3, rough: 0.6 };;
export const DECK: HeroSurface = { mat: 'roof', tint: '#5c5c5b', wear: 0.35 };
export const FRAME: HeroSurface = { mat: 'panel', tint: '#5d6368', rough: 0.35, metal: 0.4 };
export const SPANDREL: HeroSurface = { mat: 'spandrel', tint: '#262c31', rough: 0.12 };
export const STEEL: HeroSurface = { mat: 'steel-brushed', tint: '#b8babc', rough: 0.3 };
export const WHITE: HeroSurface = { mat: 'paint', tint: '#d8d8d4', rough: 0.45 };
export const BRASS: HeroSurface = { mat: 'bronze', tint: '#a8844a', rough: 0.3 };
export const GLASS: HeroSurface = { mat: 'glass-clear', tint: '#7d8a8e', rough: 0.05 };
export const LAMP: HeroSurface = { mat: 'emissive', tint: '#e8e0d0', glow: 1.3, glowColor: '#ffd9a6' };
export const LEAF: HeroSurface = { mat: 'foliage', tint: '#2c4419', scale: 0.7 };
export const BLOOM: HeroSurface = { mat: 'foliage', tint: '#7d4462' };

export const CLAY_TILE: HeroSurface = { mat: 'clay-roof', tint: '#a35f48', wear: 0.22, rough: 0.78, glow: 0.025, glowColor: '#ffb070' };
export const CLAY_RIDGE: HeroSurface = { mat: 'paint', tint: '#a9684f', wear: 0.2, rough: 0.8, glow: 0.05, glowColor: '#ffb070' };
export const CLAY_LIP: HeroSurface = { mat: 'paint', tint: '#8c5240', wear: 0.2, rough: 0.85, glow: 0.02, glowColor: '#ffb070' };

export const WARM = '#ffd7a3';
export const FLOOD = '#ffc890';
const GLASS_TINT = '#2c343a';

let counter = 0;
export const resetSeed = (n: number) => { counter = n * 1000; };

/** One room behind glazing; most stay dark at night. */
export function win(w: number, h: number, o: { share?: number; room?: HeroRoom; lit?: number; k?: number } = {}): HeroWindow {
  const r = new Rng(hashStr(`p${counter++}`));
  const room = o.room ?? r.pick<HeroRoom>(['office', 'office', 'meeting', 'office']);
  const lit = o.lit ?? (r.chance(o.share ?? 0.12) ? +r.range(0.2, 0.55).toFixed(2) : 0);
  const kelvin = o.k ?? r.pick([2800, 3000, 3200, 3500, 4000, 4500]);
  const blind = r.chance(0.4) ? +r.range(0.15, 0.8).toFixed(2) : 0;
  const cw = Math.min(1, w / (Math.max(h, 3) * 1.5)), u0 = r.range(0, 1 - cw);
  return { room, tint: GLASS_TINT, lit, kelvin, blind, seed: r.int(1, 9999), reflect: 0.5, crop: [u0, 0.05, u0 + cw, 0.95] };
}

type SlotOpts = { dep?: number; tr?: number; tr2?: number; share?: number; room?: HeroRoom; lit?: number; lamp?: boolean; cheap?: boolean };

/** A facade under construction: openings are registered first, then the wall is filled around them. */
export class Face {
  holes: Hole[] = [];
  later: (() => void)[] = [];
  deep = new Set<number>();
  constructor(public k: Kit, public f: HeroFrame, public h0 = -0.6, public h1 = 16, public s0 = 0, public s1 = f.len, public surf = STONE) {}
  get len() { return this.f.len; }
  get mid() { return (this.s0 + this.s1) / 2; }
  open(o: Hole, fill: () => void) { this.holes.push(o); this.later.push(fill); return this; }
  add(fn: () => void) { this.later.push(fn); return this; }

  /** Narrow recessed window with a stone transom near the head, as used across the complex. */
  slot(c: number, h0: number, h1: number, w = 1.0, o: SlotOpts = {}) {
    const k = this.k, f = this.f, a = c - w / 2, b = c + w / 2, dep = o.dep ?? 0.45, H = h1 - h0;
    const g = win(w, H, o);
    return this.open([a, h0, b, h1], () => {
      if (!k.near) { k.pane(f, a, h0, b, h1, 0.06, g); return; }
      k.use(SHADE); k.reveal(f, a, h0, b, h1, -dep, 0);
      k.pane(f, a, h0, b, h1, -dep, g);
      const trs: number[] = [];
      if (o.tr !== 0 && H > 2.2) trs.push(h1 - (o.tr ?? Math.min(1.0, H * 0.24)));
      if (o.tr2) trs.push(h0 + o.tr2);
      k.use(TRIM);
      for (const t of trs) k.box(f, a, t - 0.14, -dep, b, t + 0.14, -0.03, 49);
      if (o.cheap) return;
      k.box(f, a - 0.04, h0 - 0.1, -dep, b + 0.04, h0, 0.06, 49);
      k.use(FRAME);
      k.rect(f, a, h0, a + 0.07, h1, -dep + 0.03); k.rect(f, b - 0.07, h0, b, h1, -dep + 0.03);
      if (w > 1.3) k.box(f, c - 0.04, h0, -dep, c + 0.04, h1, -dep + 0.07, 13);
      if (H > 4.5) k.box(f, a, h0 + H * 0.5, -dep, b, h0 + H * 0.5 + 0.08, -dep + 0.06, 17);
      if (o.lamp !== false && H > 2.2) {
        k.use(LAMP); k.box(f, c - w * 0.25, h1 - 0.04, -dep * 0.6, c + w * 0.25, h1, -0.08, 32);
        k.light(k.p(f, c, h1 - 0.35, -0.15), WARM, 0.7, 2.4);
      }
    });
  }
  slots(c: number, n: number, pitch: number, h0: number, h1: number, w = 1.0, o: SlotOpts = {}) {
    if (this.k.far && n > 1) {
      const k = this.k, f = this.f, hw = (n * pitch) / 2, g = win(w, h1 - h0, o);
      return this.add(() => k.pane(f, c - hw, h0, c + hw, h1, 0.06, { room: g.room, tint: GLASS_TINT, lit: 0.4, kelvin: 3200, reflect: 0.5, seed: g.seed, cell: [pitch, h1 - h0], litShare: o.share ?? 0.12, frame: [1 - w / pitch, 0], frameColor: STONE_HEX }));
    }
    for (let i = 0; i < n; i++) this.slot(c + (i - (n - 1) / 2) * pitch, h0, h1, w, o);
    return this;
  }
  /** Group of thin vertical slits. */
  slits(c: number, h0: number, h1: number, n = 3, pitch = 0.75, w = 0.36) {
    const k = this.k, f = this.f;
    if (!k.near) {
      const hw = (n * pitch) / 2, g = win(1, h1 - h0);
      return this.add(() => k.pane(f, c - hw, h0, c + hw, h1, 0.06, { ...g, crop: undefined, cell: [pitch, h1 - h0], litShare: 0.1, lit: 0.4, frame: [1 - w / pitch, 0], frameColor: STONE_HEX }));
    }
    for (let i = 0; i < n; i++) this.slot(c + (i - (n - 1) / 2) * pitch, h0, h1, w, { dep: 0.35, tr: 0, lamp: false, share: 0.2 });
    return this;
  }
  /** Vertical fluting on the end of a pier. */
  flutes(c: number, n: number, h0: number, h1: number, pitch = 0.6, w = 0.28) {
    const k = this.k, f = this.f;
    if (!k.near) return this;
    for (let i = 0; i < n; i++) {
      const s = c + (i - (n - 1) / 2) * pitch;
      this.open([s - w / 2, h0, s + w / 2, h1], () => { k.use(GROOVE); k.reveal(f, s - w / 2, h0, s + w / 2, h1, -0.25, 0); k.rect(f, s - w / 2, h0, s + w / 2, h1, -0.25); });
    }
    return this;
  }
  /** Horizontal string course, interrupted by openings. */
  band(h: number, t = 0.22, out = 0.07, e0 = 1, e1 = 1) {
    const k = this.k, f = this.f;
    if (!k.near) return this;
    return this.add(() => {
      const cut = this.holes.filter((o) => o[1] < h + t && o[3] > h).sort((p, q) => p[0] - q[0]);
      const spans: [number, number][] = []; let x = this.s0;
      for (const o of cut) { if (o[0] > x + 0.05) spans.push([x, o[0]]); x = Math.max(x, o[2]); }
      if (this.s1 > x + 0.05) spans.push([x, this.s1]);
      k.use(BAND);
      for (const [a, b] of spans) {
        const c = Math.min(0.08, t * 0.3);
        k.mould(f, a, b, [[0, h], [out, h + c], [out, h + t - c], [0, h + t]], a === this.s0 ? e0 : 0, b === this.s1 ? e1 : 0);
      }
    });
  }
  plinth(h = 0.6) {
    const k = this.k, f = this.f;
    if (!k.near) return this;
    return this.add(() => {
      const cut = this.holes.filter((o) => o[1] < h).sort((p, q) => p[0] - q[0]);
      let x = this.s0; k.use(PLINTH);
      const run = (a: number, b: number) => { if (b - a > 0.05) k.mould(f, a, b, [[0.08, -0.6], [0.08, h - 0.06], [0, h]], a === this.s0 ? 1 : 0, b === this.s1 ? 1 : 0); };
      for (const o of cut) { run(x, o[0]); x = Math.max(x, o[2]); }
      run(x, this.s1);
    });
  }
  /** Recessed bay with glazing at the back. */
  bay(a: number, h0: number, b: number, h1: number, dep: number, fill?: (back: HeroFrame) => void) {
    const k = this.k, f = this.f;
    return this.open([a, h0, b, h1], () => {
      if (k.far) { k.pane(f, a, h0, b, h1, 0.06, { room: 'lobby', tint: GLASS_TINT, lit: 0.4, kelvin: 3200, reflect: 0.5, cell: [Math.min(3, b - a), Math.min(4, h1 - h0)], litShare: 0.3, bars: [2, 2] }); return; }
      k.use(SHADE); k.reveal(f, a, h0, b, h1, -dep, 0);
      if (fill) fill(shift(f, 0, -dep)); else curtain(k, f, a, h0, b, h1, -dep);
    });
  }
  /** Opening that stays recessed at LOD1 too. */
  recess(a: number, h0: number, b: number, h1: number, dep: number, fill?: (back: HeroFrame) => void) {
    this.deep.add(this.holes.length); return this.bay(a, h0, b, h1, dep, fill);
  }
  done() {
    const k = this.k;
    if (k.near && this.h0 < 0 && this.h1 > 3 && this.surf.mat === 'granite') {
      k.use({ ...FOOT, tint: this.surf === STONE ? FOOT.tint : '#c6c5c1' }); k.wall(this.f, this.s0, this.h0, this.s1, 1.3, 0, this.holes);
      k.use(this.surf); k.wall(this.f, this.s0, 1.3, this.s1, this.h1, 0, this.holes);
    } else {
      k.use(this.surf);
      k.wall(this.f, this.s0, this.h0, this.s1, this.h1, 0, k.near ? this.holes : k.far ? [] : this.holes.filter((_, i) => this.deep.has(i)));
    }
    for (const fn of this.later) fn();
  }
}

/** Dark curtain glazing with modelled mullions. */
export function curtain(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, o: { px?: number; py?: number; share?: number; room?: HeroRoom; rows?: number; cols?: number } = {}) {
  const Wd = s1 - s0, H = h1 - h0, rows = o.rows ?? Math.max(1, Math.round(H / 4)), cols = o.cols ?? Math.max(1, Math.round(Wd / 4.2));
  const share = o.share ?? 0.16, room = o.room ?? 'meeting';
  if (!k.near) { k.pane(f, s0, h0, s1, h1, d, { room, tint: GLASS_TINT, lit: 0.4, kelvin: 3200, reflect: 0.5, cell: [Wd / cols, H / rows], litShare: share, bars: [3, 2], seed: Math.round(s0 * 7 + h0) }); return; }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = s0 + (i * Wd) / cols, b = s0 + ((i + 1) * Wd) / cols, y0 = h0 + (j * H) / rows, y1 = h0 + ((j + 1) * H) / rows;
    k.pane(f, a, y0, b, y1, d, { ...win(b - a, y1 - y0, { share, room }), crop: undefined });
  }
  k.use(FRAME);
  const nx = Math.max(1, Math.round(Wd / (o.px ?? 1.5))), ny = Math.max(1, Math.round(H / (o.py ?? 1.9)));
  for (let i = 1; i < nx; i++) { const s = s0 + (i * Wd) / nx; k.box(f, s - 0.04, h0, d, s + 0.04, h1, d + 0.1, 13); }
  for (let j = 1; j < ny; j++) { const y = h0 + (j * H) / ny; k.box(f, s0, y - 0.04, d, s1, y + 0.04, d + 0.08, 49); }
  if (rows > 1) { k.use(SPANDREL); for (let j = 1; j < rows; j++) { const y = h0 + (j * H) / rows; k.rect(f, s0, y - 0.2, s1, y + 0.2, d + 0.03); } }
}

/** The flared cornice that caps every mass of the complex. `top` is the top of the coping. */
export function cornice(k: Kit, f: HeroFrame, top: number, e0 = 1, e1 = 1, sc = 1, s0 = 0, s1 = f.len) {
  k.use(TRIM);
  const P = (pts: [number, number][]) => pts.map(([d, h]) => [d * sc, top + h * sc] as [number, number]);
  if (k.far) { k.mould(f, s0, s1, P([[0.5, -0.9], [0.5, 0], [-0.3, 0]]), e0, e1); return; }
  // the LOD1 profile casts LOD0's shadow, so it stays inside the LOD0 profile
  if (!k.near) { k.mould(f, s0, s1, P([[0, -0.95], [0.12, -0.5], [0.5, -0.2], [0.5, -0.05], [-0.3, -0.05], [-0.3, -0.5]]), e0, e1); return; }
  k.mould(f, s0, s1, P([[0, -1.3], [0.08, -1.2], [0.08, -1.0], [0.14, -0.88], [0.17, -0.7], [0.26, -0.52], [0.4, -0.38], [0.6, -0.3], [0.6, 0], [-0.35, 0], [-0.35, -0.5]]), e0, e1);
}

/** Plain wall mass with cornice and flat roof. */
export function mass(k: Kit, u0: number, v0: number, u1: number, v1: number, top: number, o: { h0?: number; skip?: Side[]; dress?: Partial<Record<Side, (q: Face) => void>>; sc?: number; deck?: boolean; bottom?: boolean; noCornice?: Side[]; bands?: number[]; floor?: Partial<Record<Side, number>>; surf?: HeroSurface } = {}) {
  const fs = faces(u0, v0, u1, v1), h0 = o.h0 ?? -0.6;
  for (const s of ['S', 'E', 'N', 'W'] as Side[]) {
    if (o.skip?.includes(s)) continue;
    const y = o.floor?.[s] ?? h0;
    const q = new Face(k, fs[s], y, top - 0.1, 0, fs[s].len, o.surf ?? STONE);
    o.dress?.[s]?.(q);
    for (const b of o.bands ?? []) q.band(b);
    if (y < 0) q.plinth();
    q.done();
    if (!o.noCornice?.includes(s)) cornice(k, fs[s], top, 1, 1, o.sc ?? 1);
  }
  if (o.deck !== false) { k.use(DECK); k.cap(rectR(u0, v0, u1, v1), top - 0.45); }
  if (o.bottom) { k.use(SHADE); k.cap(rectR(u0, v0, u1, v1), h0, true); }
  return fs;
}

/** Plain round column: a smooth shaft on a low ring. */
export function column(k: Kit, u: number, v: number, h0: number, h1: number, r = 0.6) {
  const [x, z] = W(u, v);
  k.use(TRIM);
  if (k.far) { k.block(u - r, v - r, u + r, v + r, h0, h1, false); return; }
  if (!k.near) { k.cyl(x, z, r * 0.92, h0, h1, 8, r * 0.88, false); return; }
  k.cyl(x, z, r * 1.1, h0, h0 + 0.3, 16, r * 1.1, true);
  const H = h1 - h0 - 0.3, prof: [number, number][] = [];
  for (let i = 0; i <= 6; i++) { const t = i / 6; prof.push([r * (1 - 0.06 * t * t), h0 + 0.3 + H * t]); }
  k.shaft(x, z, prof, 16);
  k.cyl(x, z, r * 1.02, h1 - 0.22, h1, 16, r * 1.06, false);
}

/** Hipped clay roof over a plan rectangle. `run` is the horizontal inset; `hip` the inset at the short ends. */
export function hipRoof(k: Kit, u0: number, v0: number, u1: number, v1: number, eave: number, rise: number, o: { run?: number; hip?: number; flat?: boolean; glow?: number; wash?: Side[]; bare?: boolean } = {}) {
  const alongU = u1 - u0 >= v1 - v0, half = (alongU ? v1 - v0 : u1 - u0) / 2;
  const run = Math.min(half, o.run ?? half), hip = Math.min((alongU ? u1 - u0 : v1 - v0) / 2, o.hip ?? run);
  if (k.lod === 1) eave -= 0.12; // shadow proxy sits under the LOD0 surface
  const iu = alongU ? hip : run, iv = alongU ? run : hip, top = eave + rise;
  const B: [number, number][] = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  const T: [number, number][] = [[u0 + iu, v0 + iv], [u1 - iu, v0 + iv], [u1 - iu, v1 - iv], [u0 + iu, v1 - iv]];
  const sides: Side[] = ['S', 'E', 'N', 'W'], outs: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const G = (s: HeroSurface, m = 1): HeroSurface => (o.glow ? { ...s, glow: +(o.glow * m).toFixed(3) } : s);
  const base = G(CLAY_TILE), lip = G(CLAY_LIP, 0.8), ridge = G(CLAY_RIDGE, 1.6);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, out = dir(outs[i][0], outs[i][1], 2);
    const len = Math.hypot(B[j][0] - B[i][0], B[j][1] - B[i][1]), ins = i % 2 ? iu : iv, end = i % 2 ? iv : iu, slope = Math.hypot(ins, rise);
    const at = (t: number, e: number, lift = 0): Vec3 => {
      const a = e ? B[j] : B[i], b = e ? T[j] : T[i];
      return k.wp(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, eave + rise * t + lift);
    };
    const tri = Math.hypot(T[i][0] - T[j][0], T[i][1] - T[j][1]) < 0.01, tt = tri ? 0.995 : 1;
    const nrml = dir(outs[i][0] * rise, outs[i][1] * rise, ins);
    const lit = k.near && (o.wash ?? []).includes(sides[i]);
    // u runs along the eave and v up the slope, as the clay-roof texture expects
    k.use(base);
    k.grid(at(0, 0), at(0, 1), at(tt, 1), at(tt, 0), out, lit ? Math.max(2, Math.round(len / 1.5)) : 1, lit ? Math.max(4, Math.round(slope / 1.5)) : 1,
      (s, q) => { const t = tt * q; return [end * t + s * (len - 2 * end * t), t * slope]; }, nrml);
    if (k.near) { k.use(lip); k.quadT(at(0, 0, -0.1), at(0, 1, -0.1), at(0, 1), at(0, 0), dir(outs[i][0], outs[i][1], 0)); }
    if (lit) {
      const m = Math.max(1, Math.round(len / 9));
      for (let c = 0; c < m; c++) {
        const e = (c + 0.5) / m, u = B[i][0] + (B[j][0] - B[i][0]) * e, v = B[i][1] + (B[j][1] - B[i][1]) * e;
        k.light(k.wp(u + outs[i][0] * 0.6, v + outs[i][1] * 0.6, eave + 0.9), FLOOD, 1.3, 7, dir(-outs[i][0], -outs[i][1], 0.05), 0.7);
      }
    }
    if (k.near) { k.use(ridge); k.rod(at(0, 0, 0.05), at(1, 0, 0.05), 0.12, k.near ? 6 : 4); }
  }
  const flatTop = u1 - u0 - 2 * iu > 0.05 && v1 - v0 - 2 * iv > 0.05;
  if (flatTop) { if (!o.flat) { k.use(base); k.cap(rectR(u0 + iu, v0 + iv, u1 - iu, v1 - iv), top); } }
  else if (k.near) { k.use(ridge); k.rod(k.wp(T[0][0], T[0][1], top + 0.05), k.wp(T[2][0], T[2][1], top + 0.05), 0.13, k.near ? 6 : 4); }
  // upstand under the eave
  k.use(TRIM);
  if (o.bare) k.cap(rectR(u0, v0, u1, v1), k.near ? eave - 0.1 : eave, true);
  else k.prism(rectR(u0, v0, u1, v1, -0.1), eave - 0.8, eave, false);
}

/** Glazed entrance screen with doors. */
export function screen(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, doors = 1, pitch = 1.5) {
  if (!k.near) { k.pane(f, s0, h0, s1, h1, d, { room: 'lobby', tint: '#3a3a38', lit: 0.55, kelvin: 3200, seed: 7, reflect: 0.25, bars: [Math.round((s1 - s0) / pitch), 2] }); return; }
  k.use(GLASS); k.rect(f, s0, h0, s1, h1, d);
  k.use(FRAME);
  const n = Math.max(1, Math.round((s1 - s0) / pitch)), tr = Math.min(h1, h0 + 2.8);
  const dc = Array.from({ length: doors }, (_, i) => s0 + ((i + 0.5) * (s1 - s0)) / doors);
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n, over = dc.some((c) => Math.abs(c - s) < 1.1);
    k.box(f, s - 0.05, over ? tr : h0, d - 0.06, s + 0.05, h1, d + 0.07, 15);
  }
  for (const c of dc) for (const g of [-1, 1]) if (Math.abs(c + g - (s0 + s1) / 2) < (s1 - s0) / 2 - 0.1) k.box(f, c + g * 1.05 - 0.05, h0, d - 0.06, c + g * 1.05 + 0.05, tr, d + 0.07, 15);
  k.box(f, s0, h1 - 0.1, d - 0.06, s1, h1, d + 0.07, 49); k.box(f, s0, h0, d - 0.06, s1, h0 + 0.12, d + 0.07, 49);
  if (h1 - tr > 0.4) k.box(f, s0, tr - 0.06, d - 0.06, s1, tr + 0.06, d + 0.07, 49);
  for (let i = 0; i < doors; i++) {
    const c = s0 + ((i + 0.5) * (s1 - s0)) / doors, dw = 1.0;
    for (const sg of [-1, 1]) {
      const a = sg < 0 ? c - dw : c + 0.01, b = sg < 0 ? c - 0.01 : c + dw;
      k.use(FRAME); k.box(f, a, h0, d, a + 0.1, tr, d + 0.11, 13); k.box(f, b - 0.1, h0, d, b, tr, d + 0.11, 13);
      k.box(f, a, h0, d, b, h0 + 0.25, d + 0.11, 17); k.box(f, a, tr - 0.15, d, b, tr, d + 0.11, 33);
      k.use(BRASS); const hs = c + sg * 0.2; k.rod(k.p(f, hs, h0 + 0.8, d + 0.2), k.p(f, hs, h0 + 1.8, d + 0.2), 0.025);
      for (const y of [0.9, 1.7]) k.box(f, hs - 0.015, h0 + y, d + 0.1, hs + 0.015, h0 + y + 0.03, d + 0.2, ALL);
    }
  }
}

const ind = (mat: HeroSurface['mat'], tint: Hex, glow = 0.08): HeroSurface => ({ mat, tint, indoor: 0.16, glow: +(glow * 0.75).toFixed(3), glowColor: '#ffdcb0', wear: 0.03 });

/** Modelled interior behind an entrance screen. */
export function interior(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d1: number, depth: number, kind: 'foyer' | 'lounge' | 'gallery' = 'foyer') {
  if (!k.near) return;
  const d0 = d1 - depth, Wd = s1 - s0, c = (s0 + s1) / 2;
  const wall = ind('plaster', '#a89f90', 0.1), ceil = ind('plaster', '#b8b2a6', 0.14), wood = ind('timber', '#7a4e32'), stone = ind('marble', '#c4bcac');
  k.use(wall); k.reveal(f, s0, h0, s1, h1, d0, d1); k.rect(f, s0, h0, s1, h1, d0);
  k.use(ind('marble', kind === 'lounge' ? '#6a3434' : '#a89e8e', 0.06)); k.box(f, s0, h0 - 0.1, d0, s1, h0 + 0.02, d1, 16);
  k.use(ceil); k.box(f, s0, h1 - 0.02, d0, s1, h1, d1, 32);
  const nx = Math.max(1, Math.round(Wd / 3)), nz = Math.max(1, Math.round(depth / 3));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const a = s0 + (i + 0.5) * (Wd / nx), b = d0 + (j + 0.5) * (depth / nz);
    k.use({ ...LAMP, indoor: 0.35 }); k.box(f, a - 0.4, h1 - 0.06, b - 0.4, a + 0.4, h1, b + 0.4, 32);
    k.use(kind === 'foyer' ? wood : ceil);
    if (i > 0 && j === 0) k.box(f, s0 + (i * Wd) / nx - 0.15, h1 - 0.35, d0, s0 + (i * Wd) / nx + 0.15, h1, d1, 44);
    if (j > 0 && i === 0) k.box(f, s0, h1 - 0.35, d0 + (j * depth) / nz - 0.15, s1, h1, d0 + (j * depth) / nz + 0.15, 35);
  }
  k.use(wood); k.box(f, s0, h0, d0, s1, h0 + 1.1, d0 + 0.08, 17);
  const np = Math.max(1, Math.floor(Wd / 3.5));
  for (let i = 0; i < np; i++) {
    const s = s0 + ((i + 0.5) * Wd) / np;
    if (kind === 'foyer' && Math.abs(s - c) < 3) continue;
    k.use(ind('bronze', '#a8844a')); k.box(f, s - 0.7, h0 + 1.5, d0, s + 0.7, h0 + 3.0, d0 + 0.08);
    k.use(ind('fabric', ['#5a6a58', '#7a5a48', '#4a5a70', '#8a7a5a'][i % 4])); k.rect(f, s - 0.6, h0 + 1.6, s + 0.6, h0 + 2.9, d0 + 0.09);
  }
  if (kind === 'foyer') {
    k.use(wood); k.box(f, c - 3, h0, d0, c + 3, h1 - 0.4, d0 + 0.15, 13);
    crest(k, f, c, h0 + 3.0, 1.8, d0 + 0.15, true);
    const cd = d0 + 2.4;
    k.use(ind('granite-polished', '#4a4642')); k.box(f, c - 2.2, h0, cd - 0.7, c + 2.2, h0 + 1.05, cd, ALL);
    k.use(stone); k.box(f, c - 2.25, h0 + 1.05, cd - 0.75, c + 2.25, h0 + 1.12, cd + 0.08, ALL);
    for (let i = 1; i < 6; i++) {
      if (i === 3) continue;
      const p = k.p(f, s0 + (i * Wd) / 6, 0, d1 - depth * 0.45);
      k.use(stone); k.cyl(p[0], p[2], 0.45, h0, h1, 14, 0.45, false);
    }
    k.use(ind('fabric', '#6e2a2c')); k.box(f, c - 1.4, h0, cd + 0.3, c + 1.4, h0 + 0.04, d1 - 0.2, 16);
  } else {
    const n = Math.max(1, Math.floor(Wd / 5));
    for (let i = 0; i < n; i++) {
      const s = s0 + ((i + 0.5) * Wd) / n, dd = d0 + depth * 0.45;
      if (kind === 'lounge') {
        k.use(ind('fabric', '#6e2626')); k.box(f, s - 1.1, h0, dd - 1.6, s + 1.1, h0 + 0.45, dd - 0.8, ALL); k.box(f, s - 1.1, h0, dd - 1.8, s + 1.1, h0 + 0.9, dd - 1.55, ALL);
        k.use(wood); k.box(f, s - 0.6, h0 + 0.38, dd - 0.3, s + 0.6, h0 + 0.45, dd + 0.4, ALL); k.box(f, s - 0.5, h0, dd - 0.2, s + 0.5, h0 + 0.38, dd + 0.3, 15);
      } else {
        k.use(stone); k.box(f, s - 0.4, h0, dd - 0.4, s + 0.4, h0 + 1.1, dd + 0.4, ALL);
        const p = k.p(f, s, h0 + 1.45, dd); k.use(ind('bronze', '#a8844a')); k.blob(p, 0.25, 0.35, 0.22, 8);
      }
    }
  }
  const nl = Math.max(1, Math.round(Wd / 8));
  for (let i = 0; i < nl; i++) k.light(k.p(f, s0 + ((i + 0.5) * Wd) / nl, h1 - 0.8, d1 - depth * 0.45), WARM, 1.3, 9);
}

/** Carved coat of arms in a square panel: shield, lion and tiger supporters, palm sprays and motto scroll. */
export function crest(k: Kit, f: HeroFrame, c: number, h: number, size: number, d: number, inside = false) {
  const q = size / 2, z = q * 1.18, S = (x: number, y: number): [number, number] => [c + x * z, h + y * z + 0.04 * q];
  const body = inside ? ind('bronze', '#c09a50', 0.2) : CARVE, hi = inside ? ind('bronze', '#d0aa60', 0.2) : TRIM;
  const back = inside ? ind('fabric', '#8a1c20', 0.15) : { ...GROOVE, tint: '#b9b8b4' };
  k.use(back); k.rect(f, c - q, h - q, c + q, h + q, d + 0.02);
  if (k.far) return;
  k.use(hi);
  const t = size * 0.06, o = size * 0.025;
  k.box(f, c - q - t, h - q - t, d, c - q, h + q + t, d + o, OUTB); k.box(f, c + q, h - q - t, d, c + q + t, h + q + t, d + o, OUTB);
  k.box(f, c - q, h + q, d, c + q, h + q + t, d + o, 49); k.box(f, c - q, h - q - t, d, c + q, h - q, d + o, 49);
  const e = d + size * 0.018, rot = Math.atan2(f.t[1], f.t[0]);
  const lump = (x: number, y: number, rx: number, ry: number, w = 1) => {
    if (k.near) k.blob(k.p(f, ...S(x, y), d + 0.02), rx * z, ry * z, size * 0.022 * w, 10, 0, rot);
    else k.slab(f, [S(x - rx * 0.8, y - ry * 0.8), S(x + rx * 0.8, y - ry * 0.8), S(x + rx * 0.8, y + ry * 0.8), S(x - rx * 0.8, y + ry * 0.8)], d, e);
  };
  k.use(body);
  k.slab(f, [S(-0.3, 0.44), S(0.3, 0.44), S(0.3, -0.02), S(0.19, -0.27), S(0, -0.38), S(-0.19, -0.27), S(-0.3, -0.02)], d, e + size * 0.01);
  for (const g of [-1, 1]) {
    lump(g * 0.47, 0.1, 0.16, 0.32);            // torso
    lump(g * 0.52, -0.2, 0.17, 0.17);           // haunch
    lump(g * 0.4, -0.36, 0.08, 0.15, 0.9);      // legs
    lump(g * 0.62, -0.36, 0.08, 0.15, 0.9);
    lump(g * 0.46, 0.48, g < 0 ? 0.2 : 0.15, g < 0 ? 0.21 : 0.16, 1.2); // mane / head
    lump(g * 0.33, 0.5, 0.1, 0.08, 1.3);        // muzzle
    lump(g * 0.33, 0.27, 0.12, 0.06, 1.2);      // forepaws
    lump(g * 0.34, 0.06, 0.12, 0.06, 1.2);
    if (k.near) {
      if (g < 0) for (let i = 0; i < 7; i++) { const an = -1.6 + i * 0.6; lump(-0.46 - Math.cos(an) * 0.17, 0.48 + Math.sin(an) * 0.18, 0.06, 0.07, 1.1); }
      else for (let i = 0; i < 4; i++) k.bar(f, ...S(0.4, 0.25 - i * 0.1), ...S(0.58, 0.2 - i * 0.1), 0.025 * z, d, e + size * 0.01);
      lump(g * 0.7, -0.12, 0.04, 0.16, 0.8); lump(g * 0.74, 0.12, 0.04, 0.16, 0.8); lump(g * 0.73, 0.3, 0.06, 0.08, 0.9);
      for (let i = 0; i < 5; i++) lump(g * (0.1 + i * 0.14), -0.53 + i * 0.025, 0.12, 0.07, 0.9); // palm sprays
    } else k.slab(f, [S(0, -0.58), S(g * 0.7, -0.5), S(g * 0.7, -0.42), S(0, -0.48)], d, e);
  }
  k.slab(f, [S(-0.55, -0.76), S(0.55, -0.76), S(0.6, -0.63), S(-0.6, -0.63)], d, e);
  if (k.near) {
    k.use(hi);
    k.slab(f, [S(-0.18, 0.02), S(0.18, 0.02), S(0.11, -0.09), S(0, -0.12), S(-0.11, -0.09)], e, e + size * 0.025);
    for (let i = 0; i < 5; i++) { const an = (i / 5) * 6.283 + 1.57, x = Math.cos(an) * 0.12, y = 0.21 + Math.sin(an) * 0.12; k.slab(f, [S(x, y - 0.04), S(x + 0.04, y), S(x, y + 0.04), S(x - 0.04, y)], e, e + size * 0.025); }
  }
}

/** Clipped hedge along a frame: a rounded, slightly uneven run. */
export function hedge(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d: number, ht = 0.8, w = 0.8, bloom = false) {
  if (k.far) return;
  k.use(LEAF);
  if (!k.near) { k.box(f, s0 + 0.1, h, d - w + 0.12, s1 - 0.1, h + ht * 0.75, d - 0.12, 29); return; }
  const n = Math.max(2, Math.round((s1 - s0) / 0.6));
  const sec: [number, number][] = [[0.05, 0], [0, 0.5], [0.08, 0.85], [0.3, 1], [0.7, 1], [0.92, 0.85], [1, 0.5], [0.95, 0]];
  const pos: Vec3[] = [], nn: Vec3[] = [], uv: [number, number][] = [], idx: number[] = [], m = sec.length;
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n, endk = i === 0 || i === n ? 0.75 : 1;
    sec.forEach(([a, b], j) => {
      const jit = (k.rng.next() - 0.5) * 0.12, aa = 0.5 + (a - 0.5) * endk, bb = b * (i === 0 || i === n ? 0.8 : 1);
      pos.push(k.p(f, s, h + bb * ht + (b > 0 ? jit : 0), d - aa * w + (b > 0 ? jit : 0)));
      const od = (0.5 - a) * 2, ou = Math.max(0, b - 0.4) * 1.6, l = Math.hypot(od, ou) || 1;
      nn.push([(f.n[0] * od) / l, ou / l, (f.n[1] * od) / l]); uv.push([s, (j / (m - 1)) * (2 * ht + w)]);
      if (i < n && j < m - 1) { const p = i * m + j, q = p + m; idx.push(p, q, q + 1, p, q + 1, p + 1); }
    });
  }
  k.m.raw(pos, nn, uv, idx);
  k.polyT(pos.slice(0, m), [-f.t[0], 0, -f.t[1]]); k.polyT(pos.slice(n * m), [f.t[0], 0, f.t[1]]);
  if (bloom) {
    k.use(BLOOM);
    for (let i = 0; i < n; i++) k.blob(k.p(f, s0 + ((i + k.rng.next()) * (s1 - s0)) / n, h + ht * (0.75 + k.rng.next() * 0.25), d - w * k.rng.next() * 0.6), 0.22, 0.16, 0.22, 5, 0.3);
  }
}

/** Downlights in a soffit. */
export function downlights(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d: number, pitch: number, power = 0) {
  if (!k.near) return;
  const n = Math.max(1, Math.round((s1 - s0) / pitch));
  for (let i = 0; i < n; i++) {
    const s = s0 + ((i + 0.5) * (s1 - s0)) / n;
    k.use(LAMP); k.box(f, s - 0.15, h - 0.03, d - 0.15, s + 0.15, h, d + 0.15, 32);
    if (power) k.light(k.p(f, s, h - 0.4, d), WARM, power, 8);
  }
}
