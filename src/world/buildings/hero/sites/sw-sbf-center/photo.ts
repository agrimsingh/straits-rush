// Photographic facades shared by the buildings along lower Maxwell Road, Cecil Street and McCallum Street.
// Tiles come from atlas.py, kept with the site data; each site's sculpt atlas carries the ones it uses.
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at } from '../../api';
import type { HeroFrame, HeroMesh, HeroSurface } from '../../api';

export const PHOTO_ATLAS = 'st-gcecil-b-r1/sculpt.json';

export const hash = (a: number, b = 0, c = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };
export const WARM: Hex = '#ffdcb8', NEUTRAL: Hex = '#fff1e2', COOL: Hex = '#e6eeff';

/** Mean emission per unit of glow on an interior tile. */
const K = 1.6 * 0.2;
/** Rounds a level to steps of about 15 percent, so faces share surfaces. */
const step = (v: number) => +(Math.pow(1.15, Math.round(Math.log(Math.max(v, 1e-3)) / Math.log(1.15)))).toFixed(3);
/** Interior tile emitting a mean radiance `e`. */
export const photo = (tile: string, e: number, c: Hex = NEUTRAL, o: Partial<HeroSurface> = {}): HeroSurface =>
  ({ mat: 'paint', tint: '#4a4642', sculpt: tile, wear: 0, indoor: 0.35, glow: step(e / K), glowColor: c, ...o });
export const GLASS: HeroSurface = { mat: 'glass-clear', tint: '#a8b4b8', rough: 0.06 };
const FRAME: HeroSurface = { mat: 'steel-dark', tint: '#2c3034', rough: 0.45, metal: 0.4 };

export interface Ctx { m: HeroMesh; lod: number; g: number }

/** Quad showing a sub-rectangle of the current tile. */
export function uvq(m: HeroMesh, a: Vec3, b: Vec3, c: Vec3, d: Vec3, u0: number, v0: number, u1: number, v1: number) {
  const p: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], q: Vec3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  let n: Vec3 = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const l = Math.hypot(n[0], n[1], n[2]) || 1; n = [n[0] / l, n[1] / l, n[2] / l];
  m.raw([a, b, c, d], [n, n, n, n], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]] as Vec2[], [1, 2, 3, 1, 3, 0]);
}

/** A room photograph over a rectangle, cropped to keep its proportions. */
export function backdrop(c: Ctx, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, tile: string, e: number, col: Hex, seed = 0, aspect = 16 / 9) {
  const r = (s1 - s0) / (h1 - h0) / aspect, P = (s: number, h: number) => at(f, s, c.g + h, d);
  let u0 = 0, u1 = 1, v0 = 0, v1 = 1;
  if (r < 1) { u0 = (1 - r) * hash(seed, 3); u1 = u0 + r; } else { const v = Math.max(0.55, 1 / r); v0 = (1 - v) * 0.4; v1 = v0 + v; }
  if (hash(seed, 5) < 0.5) [u0, u1] = [u1, u0];
  c.m.use(photo(tile, e, col));
  uvq(c.m, P(s0, h0), P(s1, h0), P(s1, h1), P(s0, h1), u0, v0, u1, v1);
}

export interface RoomOpts { depth?: number; glass?: HeroSurface | null; seed?: number; props?: boolean; /** mullion pitch */ bars?: number; frame?: HeroSurface }

/** Recessed room behind glazing, framed by the caller: photographic back wall, lit returns, ceiling and floor. */
export function room(c: Ctx, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, tile: string, e: number, col: Hex = NEUTRAL, o: RoomOpts = {}) {
  const { m } = c, P = (s: number, h: number, z: number) => at(f, s, c.g + h, z);
  if (c.lod === 2) { m.pane(f, s0, c.g + h0, s1, c.g + h1, d, { room: 'lobby', tint: '#4a4a48', lit: Math.min(1, e * 5), kelvin: 3600, seed: o.seed ?? 1 }); return; }
  const b = d - (c.lod ? 0 : o.depth ?? 2.5);
  backdrop(c, f, s0, h0, s1, h1, b, tile, e, col, o.seed ?? 0);
  if (c.lod) return;
  // returns carry the edges of the same photograph, so the room keeps its detail at grazing angles
  const q = Math.min(0.45, (d - b) / (h1 - h0) / (16 / 9));
  m.use(photo(tile, e * 0.7, col));
  uvq(m, P(s0, h0, d), P(s0, h0, b), P(s0, h1, b), P(s0, h1, d), q, 0, 0, 1);
  uvq(m, P(s1, h0, b), P(s1, h0, d), P(s1, h1, d), P(s1, h1, b), 1, 0, 1 - q, 1);
  const n = Math.max(1, Math.round((s1 - s0) / 3.5));
  m.use(photo('p_ceil', e * 0.6, col));
  for (let i = 0; i < n; i++) { const a = s0 + ((s1 - s0) * i) / n, z = a + (s1 - s0) / n; m.quad(P(a, h1, b), P(z, h1, b), P(z, h1, d), P(a, h1, d)); }
  m.use(photo('p_floor', e * 0.4, col));
  m.quad(P(s0, h0 + 0.01, d), P(s1, h0 + 0.01, d), P(s1, h0 + 0.01, b), P(s0, h0 + 0.01, b));
  if (o.props && s1 - s0 > 3) {
    // a counter or tables in front of the backdrop give parallax
    const w = s1 - s0, x = s0 + w * (0.3 + 0.4 * hash(o.seed ?? 0, 9)), z = b + (d - b) * 0.45;
    m.use({ mat: 'timber', tint: '#5a4434', indoor: 0.4, glow: 0.25, glowColor: col });
    m.box(f, x - w * 0.18, c.g + h0, z - 0.3, x + w * 0.18, c.g + h0 + 1.0, z + 0.3, 29);
  }
  const gl = o.glass === undefined ? GLASS : o.glass;
  if (gl) m.use(gl).rect(f, s0, c.g + h0, s1, c.g + h1, d);
  if (o.bars) {
    const k = Math.max(1, Math.round((s1 - s0) / o.bars));
    m.use(o.frame ?? FRAME);
    for (let i = 0; i <= k; i++) { const x = s0 + ((s1 - s0) * i) / k; m.box(f, x - 0.035, c.g + h0, d - 0.04, x + 0.035, c.g + h1, d + 0.05, 13); }
  }
}

/** Light colour for a colour temperature. */
export const toneOf = (kv: number): Hex => (kv > 8000 ? '#78aaff' : kv > 5400 ? COOL : kv > 4400 ? '#f4f4f8' : kv > 3500 ? NEUTRAL : WARM);

/** Strip of a tile that repeats along the face; `u` is the offset in metres. */
export function strip(c: Ctx, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, surf: HeroSurface, u = 0, v0 = 0, v1 = 1) {
  const P = (s: number, h: number) => at(f, s, c.g + h, d);
  c.m.use(surf);
  uvq(c.m, P(s0, h0), P(s1, h0), P(s1, h1), P(s0, h1), u, v0, u + s1 - s0, v1);
}

export interface RunOpts { depth?: number; /** pitch of cross partitions inside a deep run */ walls?: number; u?: number; glass?: HeroSurface | null; frame?: HeroSurface; bars?: number }

/** A lit run of offices photographed behind the glazing. With depth it sits back under a modelled ceiling. */
export function officeRun(c: Ctx, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, e: number, col: Hex, seed: number, o: RunOpts = {}) {
  const { m } = c, tile = `p_off${Math.floor(hash(seed, 1) * 4)}`, u = o.u ?? Math.floor(hash(seed, 2) * 12) * 1.5, io = { indoor: 0.15 };
  const b = d - (c.lod ? 0 : o.depth ?? 0);
  strip(c, f, s0, h0, s1, h1, b, photo(tile, e, col, io), u);
  if (b < d) {
    const P = (s: number, h: number, z: number) => at(f, s, c.g + h, z), dep = d - b;
    m.use(photo('p_oceil', e * 0.45, col, io));
    uvq(m, P(s0, h1, b), P(s1, h1, b), P(s1, h1, d), P(s0, h1, d), u, 0, u + s1 - s0, 1);
    m.use(photo('p_floor', e * 0.25, col, io)).quad(P(s0, h0, d), P(s1, h0, d), P(s1, h0, b), P(s0, h0, b));
    m.use(photo(tile, e * 0.35, col, io));
    uvq(m, P(s0, h0, d), P(s0, h0, b), P(s0, h1, b), P(s0, h1, d), u - dep, 0, u, 1);
    uvq(m, P(s1, h0, b), P(s1, h0, d), P(s1, h1, d), P(s1, h1, b), u + s1 - s0, 0, u + s1 - s0 + dep, 1);
    if (o.walls) {
      // partitions show the interior at grazing angles
      m.use(photo(tile, e * 0.6, col, io));
      const n = Math.round((s1 - s0) / o.walls), z = d - dep * 0.3;
      for (let i = 1; i < n; i++) {
        const x = s0 + ((s1 - s0) * i) / n, w = u + x - s0;
        uvq(m, P(x, h0, b), P(x, h0, z), P(x, h1, z), P(x, h1, b), w, 0, w + dep * 0.7, 1);
        uvq(m, P(x, h0, z), P(x, h0, b), P(x, h1, b), P(x, h1, z), w + dep * 0.7, 0, w, 1);
      }
    }
    const gl = o.glass === undefined ? GLASS : o.glass;
    if (gl) m.use(gl).rect(f, s0, c.g + h0, s1, c.g + h1, d);
  }
  if (c.lod === 0 && o.bars !== 0) {
    m.use(o.frame ?? FRAME);
    const n = Math.max(1, Math.round((s1 - s0) / (o.bars ?? 1.5)));
    for (let j = 0; j < n; j++) { const x = s0 + ((s1 - s0) * j) / n + (j ? 0 : 0.04); m.rect(f, x - 0.04, c.g + h0, x + 0.04, c.g + h1, d + 0.02); }
  }
}

/** Unlit curtain glass with a faint photographed interior and reflection. */
export function darkRun(c: Ctx, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, e: number, seed: number, col: Hex = '#d8e4ff', u = s0) {
  strip(c, f, s0, h0, s1, h1, d, photo(`p_gl${Math.floor(hash(seed, 7) * 3)}`, e, col, { indoor: 0.1 }), Math.floor(hash(seed, 8) * 12) * 1.5 + u);
}

/** A photographed casement window, whole or cropped to its left lights. */
export function casement(c: Ctx, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, lit: number, seed: number, col: Hex = NEUTRAL) {
  const r = (s1 - s0) / (h1 - h0), P = (s: number, h: number) => at(f, s, c.g + h, d);
  const on = lit > 0.1;
  const tile = on ? `p_lcas${Math.floor(hash(seed, 11) * 3)}` : `p_cas${[0, 0, 2, 1, 0, 3, 2, 0][Math.floor(hash(seed, 12) * 8)]}`;
  c.m.use(on ? photo(tile, lit * 0.26, col, { indoor: 0.2 }) : photo(tile, hash(seed, 13) < 0.5 ? 0.012 : 0.017, '#dce6ff', { indoor: 0.1 }));
  let u0 = 0, u1 = r < 0.75 ? 0.5 : 1, v0 = 0, v1 = 1;
  if (r > 1.5) { v0 = 0.05; v1 = 0.75; }
  if (!on && hash(seed, 14) < 0.5) [u0, u1] = [u1, u0];
  uvq(c.m, P(s0, h0), P(s1, h0), P(s1, h1), P(s0, h1), u0, v0, u1, v1);
}
