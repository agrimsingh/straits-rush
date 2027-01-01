// Plan, palette and modelling helpers for Frasers Tower. Helpers partly adapted from the singland kit.
import { Rng, hashStr, orient } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn } from '../../api';
import type { HeroCtx, HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';
import { TILES } from './regions';

// ---------- plan ----------
// u runs along the south-west front toward Cecil Street; v points out of that front.
const O: Vec2 = [-653.9, 477.6];
const OL = Math.hypot(42.7, 25.2), OU: Vec2 = [42.7 / OL, 25.2 / OL], OV: Vec2 = [-OU[1], OU[0]];
export const W = (u: number, v: number): Vec2 => [O[0] + OU[0] * u + OV[0] * v, O[1] + OU[1] * u + OV[1] * v];
export const lf = (u0: number, v0: number, u1: number, v1: number) => frameOn(W(u0, v0), W(u1, v1));
export const ringOf = (p: [number, number][]): Vec2[] => orient(p.map(([u, v]) => W(u, v)));

/** Shaft outline in plan. The Cecil side sits back from the source edge, which reaches the kerb. */
export const U0 = 1.0, U1 = 44.6, V0 = -1.6, V1 = -56.6;
export const SW = lf(U0, V0, U1, V0), SE = lf(U1, V0, U1, V1), NE = lf(U1, V1, U0, V1), NW = lf(U0, V1, U0, V0);
export const SHAFT = ringOf([[U0, V0], [U1, V0], [U1, V1], [U0, V1]]);

/** Heights above ground. */
export const F0 = 12.4, FH = 4.5, NF = 40, ROOF = F0 + NF * FH, TOP = 228;
export const fl = (i: number) => F0 + i * FH;

export const GLASS: Hex = '#44627a', REFL = 0.95;
export const VEIL: Hex = '#52646e', VEIL_REFL = 0.92;
export const SIDE: Hex = '#3e4e60', SIDE_REFL = 0.7;

const S = (mat: HeroSurface['mat'], tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
/** Coated cladding that takes a little weathering. */
const clad = (tint: Hex, o: Partial<HeroSurface> = {}) => S('aluminium', tint, { rough: 0.5, metal: 0.2, wear: 0.3, ...o });
export const M = {
  alu: clad('#b4b7ba', { metal: 0.12 }),
  alu2: clad('#a9acb0', { rough: 0.54, metal: 0.12 }),
  aluWorn: clad('#929496', { rough: 0.58, wear: 0.7 }),
  aluGrey: clad('#7c8085', { rough: 0.55, metal: 0.15 }),
  aluDark: clad('#565a5f', { rough: 0.58, metal: 0.15, wear: 0.4 }),
  mullion: S('panel', '#48505a', { rough: 0.5, metal: 0.25 }),
  mullionLight: S('paint', '#b0b4b8', { rough: 0.55, wear: 0.2 }),
  trim: S('paint', '#c8cbcd', { rough: 0.5, wear: 0.15, detail: 0.3, glow: 0.04, glowColor: '#dfe8f4' }),
  louvre: S('louvre', '#969a9e', { wear: 0.4, metal: 0.3 }),
  louvreDark: S('louvre', '#4c4f53', { wear: 0.45 }),
  blade: S('paint', '#c6c9cb', { rough: 0.52, wear: 0.3 }),
  dust: S('paint', '#8f8b84', { rough: 0.85, wear: 0.6 }),
  shadow: S('steel-dark', '#26282b', { rough: 0.7, metal: 0.2 }),
  steel: S('steel-brushed', '#b4b6b7', { rough: 0.4, wear: 0.3 }),
  steelPol: S('steel-brushed', '#b8babc', { rough: 0.28, metal: 1, detail: 0.6 }),
  dark: S('steel-dark', '#383b3f', { rough: 0.55, wear: 0.3 }),
  clear: S('glass-clear', '#d6e0e2', { rough: 0.06 }),
  smoke: S('glass-clear', '#0c1012', { rough: 0.06, frost: 0.22 }),
  frost: S('glass-clear', '#dfe6e6', { frost: 0.8 }),
  granite: S('granite', '#b5b1aa', { wear: 0.35, scale: 1.5, rough: 0.68 }),
  granite2: S('granite', '#aca9a3', { wear: 0.4, scale: 1.5, rough: 0.72 }),
  graniteFoot: S('granite', '#9d9993', { wear: 0.8, scale: 1.5, rough: 0.78 }),
  graniteDark: S('granite-polished', '#3c3e41', { rough: 0.36, wear: 0.3 }),
  paving: S('paving', '#8f8f8c', { wear: 0.5 }),
  paving2: S('granite', '#85878a', { wear: 0.5, rough: 0.72 }),
  roof: S('roof', '#85847f', { wear: 0.6 }),
  concrete: S('concrete', '#9a9893', { wear: 0.55 }),
  board: S('concrete-board', '#9b978f', { wear: 0.55 }),
  soffit: S('paint', '#b4b5b5', { rough: 0.6, wear: 0.25 }),
  soffitDark: clad('#4a4c4e', { rough: 0.65, metal: 0.1 }),
  soffitPale: S('plaster', '#c4c1bb', { wear: 0.25 }),
  plaster: S('plaster-rough', '#b8b2a8', { wear: 0.4 }),
  sheet: S('corrugated', '#9ea3a5', { wear: 0.55 }),
  sheetPaint: S('corrugated', '#7d8285', { metal: 0, wear: 0.5 }),
  leaf: S('foliage', '#34521f', { ao: 1.3, scale: 0.6, rough: 0.95 }),
  leaf2: S('foliage', '#44622a', { ao: 1.3, scale: 0.6, rough: 0.95 }),
  leaf3: S('foliage', '#2c4220', { ao: 1.3, scale: 0.6, rough: 0.95 }),
  leafy: S('foliage', '#2f4a1e', { ao: 1.2, rough: 0.9, scale: 0.5 }),
  lawn: S('foliage', '#56683c', { scale: 2 }),
  bark: S('timber', '#5c5046'),
  soil: S('soil', '#4a3e34'),
  timber: S('timber', '#84644c', { rough: 0.58 }),
  timberDark: S('timber', '#56402f', { rough: 0.58 }),
  deck: S('timber', '#7a6856', { wear: 0.55, rough: 0.7 }),
  marble: S('marble', '#a29d94', { scale: 3, rough: 0.4, detail: 0.45 }),
  marbleFloor: S('granite-polished', '#a39e96', { scale: 2.5, rough: 0.3 }),
  ceiling: S('plaster', '#c6c2ba', { wear: 0 }),
  lamp: S('emissive', '#e9e3d8', { glow: 0.9, glowColor: '#ffd9a8', indoor: 0.6 }),
  lampOut: S('emissive', '#d8d6d0', { glow: 0.85, glowColor: '#ffe6c8' }),
  lampCool: S('emissive', '#d9dde2', { glow: 0.75, glowColor: '#e4ecf6' }),
  red: S('emissive', '#a02020', { glow: 0.8, glowColor: '#ff3020' }),
} satisfies Record<string, HeroSurface>;

/** Scale a colour's brightness, with an optional warm (+) or cool (-) shift. */
export function tone(c: Hex, k: number, warm = 0): Hex {
  const v = parseInt(c.slice(1), 16), ch = (x: number) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0');
  return `#${ch((v >> 16) * k + warm)}${ch(((v >> 8) & 255) * k)}${ch((v & 255) * k - warm)}` as Hex;
}
const variants = new Map<HeroSurface, HeroSurface[]>();
/** One of five slight variations of a surface, for panel-to-panel differences. */
export function vary(s: HeroSurface, i: number): HeroSurface {
  let v = variants.get(s);
  if (!v) {
    const r = s.rough ?? 0.6, w = s.wear ?? 0.15;
    v = [[1, 0, 0, 0], [0.96, 2, 0.06, 0.1], [1.03, -2, -0.04, -0.05], [0.98, -3, 0.03, 0.15], [1.01, 3, 0.08, 0.05]].map(([k, wm, dr, dw]) => ({ ...s, tint: tone(s.tint ?? '#888888', k, wm), rough: Math.min(0.95, r + dr), wear: Math.max(0, Math.min(1, w + dw)) }));
    variants.set(s, v);
  }
  return v[(Math.imul(Math.floor(i) + 7, 2654435761) >>> 8) % 5];
}

export interface K { m: HeroMesh; lod: 0 | 1 | 2; g: number; rng: Rng; indoor?: number }
export const kit = (c: HeroCtx, seed: number): K => ({ m: c.m, lod: c.lod, g: c.b[0].groundY, rng: new Rng(seed) });
export const frames = (ring: Vec2[]): HeroFrame[] => { const r = orient(ring); return r.map((a, i) => frameOn(a, r[(i + 1) % r.length])); };
export const xz = (f: HeroFrame, s: number, d = 0): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
export const rectRing = (f: HeroFrame, s0: number, d0: number, s1: number, d1: number): Vec2[] => orient([xz(f, s0, d0), xz(f, s1, d0), xz(f, s1, d1), xz(f, s0, d1)]);

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Polygon wound to face along `dir`. */
export function face(m: HeroMesh, p: Vec3[], dir: Vec3) {
  const n = cross(sub(p[1], p[0]), sub(p[2], p[0]));
  if (Math.hypot(n[0], n[1], n[2]) < 1e-8) return;
  const q = dot(n, dir) < 0 ? p.slice().reverse() : p;
  if (q.length === 4) m.quad(q[0], q[1], q[2], q[3]); else m.poly(q);
}
export function both(m: HeroMesh, p: Vec3[]) {
  const n = cross(sub(p[1], p[0]), sub(p[2], p[0]));
  face(m, p, n); face(m, p, [-n[0], -n[1], -n[2]]);
}

/** Straight member of square section between two points. */
export function beam(m: HeroMesh, a: Vec3, b: Vec3, w: number, sides = 4) {
  const t = norm(sub(b, a)), u = norm(cross(t, Math.abs(t[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), v = cross(t, u);
  const ring: Vec3[] = [];
  for (let i = 0; i < sides; i++) { const q = ((i + 0.5) / sides) * Math.PI * 2; ring.push(add(add([0, 0, 0], u, Math.cos(q) * w * 0.7), v, Math.sin(q) * w * 0.7)); }
  for (let i = 0; i < sides; i++) {
    const p = ring[i], q = ring[(i + 1) % sides];
    face(m, [add(a, p), add(a, q), add(b, q), add(b, p)], add(p, q));
  }
}

/** Vertical wall along a polyline; faces right of travel when `out` is 1. */
export function wall(m: HeroMesh, pts: Vec2[], y0: number | number[], y1: number | number[], out: 1 | -1 | 0 = 1) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], f = frameOn(a, b);
    const A = typeof y0 === 'number' ? y0 : y0[i], B = typeof y0 === 'number' ? y0 : y0[i + 1];
    const C = typeof y1 === 'number' ? y1 : y1[i + 1], D = typeof y1 === 'number' ? y1 : y1[i];
    const p: Vec3[] = [[a[0], A, a[1]], [b[0], B, b[1]], [b[0], C, b[1]], [a[0], D, a[1]]];
    if (out >= 0) face(m, p, [f.n[0], 0, f.n[1]]);
    if (out <= 0) face(m, p, [-f.n[0], 0, -f.n[1]]);
  }
}
/** Horizontal strip between two polylines of equal length. */
export function strip(m: HeroMesh, a: Vec2[], b: Vec2[], y: number, down = false) {
  for (let i = 0; i + 1 < a.length; i++) face(m, [[a[i][0], y, a[i][1]], [a[i + 1][0], y, a[i + 1][1]], [b[i + 1][0], y, b[i + 1][1]], [b[i][0], y, b[i][1]]], [0, down ? -1 : 1, 0]);
}

/** Box with chamfered vertical front edges. */
export function chamfer(m: HeroMesh, f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, c = 0.05, top = true) {
  const r: Vec2[] = [xz(f, s0, d0), xz(f, s1, d0), xz(f, s1, d1 - c), xz(f, s1 - c, d1), xz(f, s0 + c, d1), xz(f, s0, d1 - c)];
  m.prism(r, h0, h1, top);
}

/** Box whose front edges are bevelled. `sides` takes the bits of `box`; `top` optionally overrides the upper face. */
export function bev(m: HeroMesh, f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, c = 0.03, sides = 29, top?: HeroSurface) {
  c = Math.min(c, (s1 - s0) / 3, (h1 - h0) / 3, (d1 - d0) / 2);
  const P = (s: number, h: number, d: number) => at(f, s, h, d), e = d1 - c, a = s0 + c, b = s1 - c;
  const lo = sides & 32 ? h0 + c : h0, hi = sides & 16 ? h1 - c : h1, o: Vec3 = [f.n[0], 0, f.n[1]], t: Vec3 = [f.t[0], 0, f.t[1]];
  m.rect(f, a, lo, b, hi, d1);
  const keep = m.current;
  m.box(f, s0, h0, d0, s1, h1, e, sides & (top ? 46 : 62));
  face(m, [P(s0, lo, e), P(a, lo, d1), P(a, hi, d1), P(s0, hi, e)], sub(o, t));
  face(m, [P(b, lo, d1), P(s1, lo, e), P(s1, hi, e), P(b, hi, d1)], add(o, t));
  for (const [bit, y, z, k] of [[16, hi, h1, 1], [32, lo, h0, -1]]) {
    if (!(sides & bit)) continue;
    face(m, [P(a, y, d1), P(b, y, d1), P(b, z, e), P(a, z, e)], [o[0], k, o[2]]);
    face(m, [P(s0, y, e), P(a, y, d1), P(a, z, e)], sub([o[0], k, o[2]], t));
    face(m, [P(s1, y, e), P(b, y, d1), P(b, z, e)], add([o[0], k, o[2]], t));
  }
  if (top && sides & 16) { m.use(top).box(f, s0, h0, d0, s1, h1, e, 16); m.use(keep); }
}

/** Long member along s with both front arrises bevelled. */
export function rail(m: HeroMesh, f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, c = 0.03, sides = 49, top?: HeroSurface) {
  const P = (s: number, h: number, d: number) => at(f, s, h, d), keep = m.current;
  m.rect(f, s0, h0 + c, s1, h1 - c, d1);
  face(m, [P(s0, h1 - c, d1), P(s1, h1 - c, d1), P(s1, h1, d1 - c), P(s0, h1, d1 - c)], [f.n[0], 1, f.n[1]]);
  face(m, [P(s0, h0, d1 - c), P(s1, h0, d1 - c), P(s1, h0 + c, d1), P(s0, h0 + c, d1)], [f.n[0], -1, f.n[1]]);
  m.box(f, s0, h0, d0, s1, h1, d1 - c, sides & (top ? 46 : 62));
  if (top) { m.use(top).box(f, s0, h0, d0, s1, h1, d1 - c, 16); m.use(keep); }
}

/** Run of cladding panels, each with its own tone and a recessed joint. */
export function panels(k: K, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, s: HeroSurface, w = 1.8, seed = 0) {
  if (k.lod) { k.m.use(s).rect(f, s0, h0, s1, h1, d); return; }
  const n = Math.max(1, Math.round((s1 - s0) / w)), p = (s1 - s0) / n;
  k.m.use(M.shadow).rect(f, s0, h0, s1, h1, d - 0.03);
  for (let i = 0; i < n; i++) k.m.use(vary(s, seed * 31 + i)).rect(f, s0 + i * p + 0.012, h0, s0 + (i + 1) * p - 0.012, h1, d);
}

/** Faint run-off marks hanging from a sill or eave. */
export function streaks(k: K, f: HeroFrame, s0: number, s1: number, h: number, d: number, s: HeroSurface, len = 1.2, seed = 1) {
  if (k.lod) return;
  const r = new Rng(seed * 977 + Math.round(s0 * 13)), c = s.tint ?? '#888888';
  const a: HeroSurface = { ...s, tint: tone(c, 0.93, 2), wear: 0.9 }, b: HeroSurface = { ...s, tint: tone(c, 0.965, 1), wear: 0.8 };
  k.m.use(b).rect(f, s0, h - 0.18, s1, h, d + 0.006);
  for (let x = s0 + r.range(0.05, 0.6); x < s1 - 0.3; x += r.range(0.5, 1.6)) {
    const w = r.range(0.08, 0.3), l = len * r.range(0.35, 1), P = (u: number, v: number) => at(f, u, v, d + 0.01);
    face(k.m.use(r.chance(0.5) ? a : b), [P(x, h), P(x + w * 0.4, h - l), P(x + w * 0.6, h - l), P(x + w, h)], [f.n[0], 0, f.n[1]]);
  }
}

/** Room shell seen from inside, open toward +d. */
export function shell(m: HeroMesh, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d0: number, d1: number, fl: HeroSurface, wl: HeroSurface, cl: HeroSurface, openRight = false) {
  const P = (s: number, h: number, d: number) => at(f, s, h, d);
  m.use(fl).quad(P(s0, h0, d1), P(s1, h0, d1), P(s1, h0, d0), P(s0, h0, d0));
  m.use(cl).quad(P(s0, h1, d0), P(s1, h1, d0), P(s1, h1, d1), P(s0, h1, d1));
  m.use(wl).rect(f, s0, h0, s1, h1, d0);
  m.quad(P(s0, h0, d1), P(s0, h0, d0), P(s0, h1, d0), P(s0, h1, d1));
  if (!openRight) m.quad(P(s1, h0, d0), P(s1, h0, d1), P(s1, h1, d1), P(s1, h1, d0));
}

/** Horizontal louvre blades filling an opening. `fine` keeps the blades shallow and close, as on a curtain wall. */
export function louvres(k: K, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, pitch = 0.25, fine = false) {
  const m = k.m;
  if (k.lod > 0) { m.use(fine ? M.blade : M.louvre).rect(f, s0, h0, s1, h1, d); return; }
  const dep = 0.16, n = Math.max(1, Math.round((h1 - h0) / pitch)), p = (h1 - h0) / n;
  if (fine) {
    // Shallow sawtooth slats, so the band stays pale when seen from the street.
    m.use(M.blade);
    for (let i = 0; i < n; i++) {
      const y = h0 + i * p;
      m.quad(at(f, s0, y, d - 0.03), at(f, s1, y, d - 0.03), at(f, s1, y + p * 0.25, d), at(f, s0, y + p * 0.25, d));
      m.quad(at(f, s0, y + p * 0.25, d), at(f, s1, y + p * 0.25, d), at(f, s1, y + p, d - 0.03), at(f, s0, y + p, d - 0.03));
    }
    return;
  }
  m.use(M.shadow).rect(f, s0, h0, s1, h1, d - dep - 0.03);
  m.use(M.louvre);
  for (let i = 0; i < n; i++) {
    const y = h0 + i * p;
    m.quad(at(f, s0, y, d), at(f, s1, y, d), at(f, s1, y + p * 0.9, d - dep), at(f, s0, y + p * 0.9, d - dep));
    m.quad(at(f, s0, y + p * 0.9, d - dep - 0.02), at(f, s1, y + p * 0.9, d - dep - 0.02), at(f, s1, y - 0.02, d), at(f, s0, y - 0.02, d));
    m.rect(f, s0, y - 0.02, s1, y, d);
  }
}

export function railing(k: K, pts: Vec2[], y: number, h = 1.1) {
  const m = k.m;
  if (k.lod === 2) return;
  if (k.lod === 1) { wall(m.use(M.steel), pts, y + h - 0.12, y + h, 0); return; }
  wall(m.use(M.clear), pts, y + 0.08, y + h - 0.06, 1);
  m.use(M.steel);
  for (let i = 0; i + 1 < pts.length; i++) {
    const f = frameOn(pts[i], pts[i + 1]), n = Math.max(1, Math.round(f.len / 1.6));
    m.box(f, 0, y + h - 0.07, -0.035, f.len, y + h, 0.035, 51);
    for (let j = 0; j <= n; j++) { const s = (j / n) * f.len; m.box(f, s - 0.03, y, -0.03, s + 0.03, y + h, 0.03, 5); }
  }
}

/** Collects many small triangles into one raw face. */
export class Batch {
  pos: Vec3[] = []; nrm: Vec3[] = []; uv: Vec2[] = []; idx: number[] = [];
  tri(a: Vec3, b: Vec3, c: Vec3, n?: Vec3) {
    const g = norm(cross(sub(b, a), sub(c, a))), i = this.pos.length;
    // Keep the shading normal on the visible side, or the leaf catches a white grazing sheen.
    const d = n ? dot(n, g) : 1, q = n ? norm(add(n, g, Math.max(0.35, 0.6 - d))) : g;
    this.pos.push(a, b, c); this.nrm.push(q, q, q);
    for (const p of [a, b, c]) this.uv.push([p[0] + p[2] * 0.7, p[1] + p[2] * 0.4]);
    this.idx.push(i, i + 1, i + 2);
  }
  /** Two-sided leaf with a shared shading normal. */
  leaf(c: Vec3, dir: Vec3, len: number, n: Vec3, rng: Rng, two = true) {
    const side = norm(cross(dir, norm(add(n, [rng.range(-0.7, 0.7), rng.range(-0.4, 0.6), rng.range(-0.7, 0.7)]))));
    const a = add(c, dir, -len * 0.45), b = add(c, dir, len * 0.55), l = add(a, side, len * 0.3), r = add(a, side, -len * 0.3);
    if (two) { this.tri(l, b, r, n); this.tri(r, b, l, n); }
    else if (dot(cross(sub(b, l), sub(r, l)), n) > 0) this.tri(l, b, r, n); else this.tri(r, b, l, n);
  }
  /** Arching strap leaf. */
  frond(o: Vec3, a: number, reach: number, rise: number, droop: number, w: number, seg = 3) {
    const dx = Math.cos(a), dz = Math.sin(a), n = norm([dx * 0.5, 1, dz * 0.5]);
    let prev: Vec3 = o;
    for (let i = 1; i <= seg; i++) {
      const t = i / seg, p: Vec3 = [o[0] + dx * reach * t, o[1] + rise * Math.sin(t * 2.2) - droop * t * t, o[2] + dz * reach * t];
      const w0 = w * Math.sin(((i - 1) / seg) * 2.6 + 0.3), w1 = i === seg ? 0.005 : w * Math.sin(t * 2.6 + 0.3);
      const q: Vec3[] = [[prev[0] - dz * w0, prev[1], prev[2] + dx * w0], [prev[0] + dz * w0, prev[1], prev[2] - dx * w0], [p[0] + dz * w1, p[1], p[2] - dx * w1], [p[0] - dz * w1, p[1], p[2] + dx * w1]];
      this.tri(q[0], q[1], q[2], n); this.tri(q[0], q[2], q[3], n); this.tri(q[2], q[1], q[0], n); this.tri(q[3], q[2], q[0], n);
      prev = p;
    }
  }
  flush(m: HeroMesh, s: HeroSurface) { if (this.idx.length) m.use(s).raw(this.pos, this.nrm, this.uv, this.idx); }
}

function blob(m: HeroMesh, c: Vec3, r: number, ry: number, rng: Rng, seg: number) {
  const rows = Math.max(2, seg >> 1), pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i < seg; i++) {
    const v = (j / rows) * Math.PI, u = (i / seg) * Math.PI * 2, q = rng.range(0.85, 1.12);
    const n: Vec3 = [Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u)];
    pos.push([c[0] + n[0] * r * q, c[1] + n[1] * ry * q, c[2] + n[2] * r * q]); nrm.push(n); uv.push([u * r, v * r]);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) {
    const a = j * seg + i, b = j * seg + ((i + 1) % seg), d = a + seg, e = b + seg;
    if (j > 0) idx.push(a, b, e);
    if (j < rows - 1) idx.push(a, e, d);
  }
  m.raw(pos, nrm, uv, idx);
}

const LEAVES = [M.leaf, M.leaf2, M.leaf3];
function clump(bs: Batch[], c: Vec3, r: number, count: number, len: number, rng: Rng, two = true) {
  for (let i = 0; i < count; i++) {
    const n = norm([rng.range(-1, 1), rng.range(-0.6, 1), rng.range(-1, 1)]), q = r * rng.range(0.7, 1.1);
    const p: Vec3 = [c[0] + n[0] * q, c[1] + n[1] * q * 0.75, c[2] + n[2] * q];
    const t0 = norm([rng.range(-1, 1), rng.range(-1, 0.6), rng.range(-1, 1)]), dir = norm(add(t0, n, 0.35 - dot(t0, n)));
    bs[n[1] > 0.4 ? (rng.chance(0.6) ? 1 : 0) : n[1] < 0 ? 2 : 0].leaf(p, dir, len * rng.range(0.75, 1.3), norm(add(n, [0, 0.5, 0])), rng, two);
  }
}
const turned = (x: number, z: number, a: number): HeroFrame => frameOn([x, z], [x + Math.cos(a), z + Math.sin(a)]);

export function shrub(k: K, x: number, y: number, z: number, r: number) {
  const rng = new Rng(Math.round(x * 31 + z * 17) >>> 0);
  if (k.lod > 0) { blob(k.m.use(M.leaf), [x, y + r * 0.4, z], r, r * 0.7, rng, 6); return; }
  const v = rng.int(0, 2);
  const mod = k.m.module(`shrub${v}`, (q) => {
    const g = new Rng(50 + v), bs = LEAVES.map(() => new Batch());
    blob(q.use(M.leafy), [0, 0.4, 0], 0.8, 0.6, g, 8);
    for (let i = 0; i < 4; i++) clump(bs, [g.range(-0.35, 0.35), g.range(0.35, 0.55), g.range(-0.35, 0.35)], 0.62, 26, 0.25, g, i === 0);
    bs.forEach((b, i) => b.flush(q, LEAVES[i]));
  });
  k.m.place(mod, turned(x, z, rng.range(0, 6.28)), 0, y, 0, { scale: [r, r, r], surf: k.indoor ? { indoor: k.indoor } : undefined });
}

/** Continuous clipped planting along a frame, centred on depth d. */
export function hedge(k: K, f: HeroFrame, s0: number, s1: number, y: number, d: number, w = 1, h = 0.8, dense = 6) {
  const m = k.m;
  if (k.lod === 2 || s1 - s0 < 0.5) return;
  if (k.lod) { m.use(M.leaf).box(f, s0, y, d - w / 2, s1, y + h * 0.85, d + w / 2, 17); return; }
  const r = new Rng(Math.round(f.o[0] * 7 + s0 * 3 + y * 11) >>> 0), n = Math.max(2, Math.round((s1 - s0) / 0.9));
  const prof: [number, number][] = [[0.42, 0], [0.5, 0.45], [0.3, 0.85], [0, 1], [-0.3, 0.85], [-0.5, 0.45], [-0.42, 0]];
  const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], hs: number[] = [];
  let hh = r.range(0.85, 1.1);
  for (let i = 0; i <= n; i++) {
    hh = Math.max(0.75, Math.min(1.2, hh + r.range(-0.15, 0.15)));
    const e = i === 0 || i === n ? 0.6 : 1, s = s0 + ((s1 - s0) * i) / n; hs.push(h * hh * e);
    for (const [o, t] of prof) {
      pos.push(at(f, s, y + t * hs[i], d + o * w * (0.6 + 0.4 * e)));
      nrm.push(norm([f.n[0] * o * 2, 0.3 + t, f.n[1] * o * 2])); uv.push([s, t * h + o * w]);
    }
    if (i) for (let j = 0; j < 6; j++) { const a = (i - 1) * 7 + j, b = a + 7; idx.push(a, b, b + 1, a, b + 1, a + 1); }
  }
  m.use(M.leafy).raw(pos, nrm, uv, idx);
  const bs = LEAVES.map(() => new Batch()), cnt = Math.round((s1 - s0) * dense);
  for (let i = 0; i < cnt; i++) {
    const t = r.next(), H = hs[Math.round(t * n)], o = r.range(-0.55, 0.6), up = Math.sqrt(Math.max(0.05, 1 - (o / 0.62) ** 2));
    const p = at(f, s0 + t * (s1 - s0), y + up * H * r.range(0.9, 1.08), d + o * w), nn: Vec3 = norm([f.n[0] * o * 2, 0.6 + up * 0.5, f.n[1] * o * 2]);
    bs[up > 0.8 && r.chance(0.5) ? 1 : up < 0.5 ? 2 : 0].leaf(p, norm([r.range(-1, 1), r.range(-0.5, 0.8), r.range(-1, 1)]), r.range(0.16, 0.26), nn, r, i % 3 === 0);
  }
  bs.forEach((b, i) => b.flush(m, LEAVES[i]));
}

export function tree(k: K, x: number, y: number, z: number, h: number, far = false) {
  const m = k.m, rng = new Rng(Math.round(x * 13 - z * 29) >>> 0);
  if (k.lod > 0) {
    m.use(M.bark).cyl(x, z, 0.03 * h, y, y + h * 0.6, 4, 0.02 * h, false);
    blob(m.use(M.leaf), [x, y + h * 0.72, z], h * 0.28, h * 0.24, rng, 7); return;
  }
  const v = rng.int(0, 2), H0 = 5;
  const mod = m.module(`tree${v}${far}`, (q) => {
    const g = new Rng(80 + v * 7), bs = LEAVES.map(() => new Batch());
    q.use(M.bark).cyl(0, 0, 0.14, 0, 2.6, 8, 0.08, false);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + g.range(0, 0.7), r = i === 6 ? 0.2 : g.range(0.75, 1.25);
      const s0: Vec3 = [0, g.range(1.7, 2.5), 0], e: Vec3 = [Math.cos(a) * r, i === 6 ? 4.4 : g.range(3.1, 4.0), Math.sin(a) * r];
      const mid: Vec3 = [e[0] * 0.5, (s0[1] + e[1]) / 2 + 0.2, e[2] * 0.5];
      if (far) beam(q.use(M.bark), s0, e, 0.08, 3); else { beam(q.use(M.bark), s0, mid, 0.09, 4); beam(q, mid, e, 0.06, 3); }
      blob(q.use(M.leafy), e, 0.85, 0.68, g, far ? 6 : 10);
      for (let j = 0; j < 2; j++) {
        const c: Vec3 = [e[0] + g.range(-0.4, 0.4), e[1] + g.range(-0.15, 0.35), e[2] + g.range(-0.4, 0.4)];
        clump(bs, c, 0.85, far ? 8 : 30, far ? 0.65 : 0.33, g, j === 0);
      }
    }
    bs.forEach((b, i) => b.flush(q, LEAVES[i]));
  });
  const sc = h / H0;
  m.place(mod, turned(x, z, rng.range(0, 6.28)), 0, y, 0, { scale: [sc, sc, sc], surf: k.indoor ? { indoor: k.indoor } : undefined });
}

/** Potted palm-like plant; `sc` 1 is about 1.8 m tall. */
export function pot(k: K, x: number, y: number, z: number, sc = 1) {
  if (k.lod) return;
  const v = Math.abs(Math.round(x * 3 + z)) % 2;
  const mod = k.m.module(`pot${v}`, (q) => {
    const g = new Rng(300 + v), bs = [new Batch(), new Batch()];
    q.use(v ? M.graniteDark : S('concrete', '#77746f', { wear: 0.4 }));
    q.cyl(0, 0, 0.24, 0, 0.5, 14, 0.33, false); q.cyl(0, 0, 0.34, 0.5, 0.56, 14, 0.34, false);
    q.use(M.soil).cyl(0, 0, 0.32, 0.52, 0.54, 10);
    for (let j = 0; j < 4; j++) {
      const a = j * 1.7, tip: Vec3 = [Math.cos(a) * 0.12, 0.55 + g.range(0.3, 0.9), Math.sin(a) * 0.12];
      beam(q.use(M.bark), [0, 0.5, 0], tip, 0.03, 3);
      for (let i = 0; i < 7; i++) bs[i % 3 ? 0 : 1].frond(tip, i * 2.4 + j, g.range(0.35, 0.65), g.range(0.25, 0.5), g.range(0.2, 0.45), 0.06);
    }
    bs[0].flush(q, { ...M.leaf, tint: '#46602f', ao: 1.3 }); bs[1].flush(q, { ...M.leaf2, tint: '#56703a', ao: 1.3 });
  });
  k.m.place(mod, turned(x, z, x * 1.3), 0, y, 0, { scale: [sc, sc, sc], surf: k.indoor ? { indoor: k.indoor } : undefined });
}

export function table(k: K, x: number, y: number, z: number, chairs = 3) {
  if (k.lod > 0) return;
  const v = Math.abs(Math.round(x * 5 + z * 3)) % 3;
  const mod = k.m.module(`table${chairs}${v}${k.indoor ? 'i' : ''}`, (m) => {
    const g = new Rng(v * 17 + chairs);
    m.use(M.dark).cyl(0, 0, 0.04, 0, 0.72, 6, 0.04, false); m.cyl(0, 0, 0.25, 0, 0.03, 8);
    m.use(v === 2 ? M.marble : M.timber).cyl(0, 0, 0.45, 0.72, 0.76, 14);
    if (k.indoor) { m.use(S('paint', '#d8d4cc', { rough: 0.4 })).cyl(0.18, 0.05, 0.1, 0.76, 0.775, 8); m.use(M.dark).cyl(-0.05, -0.1, 0.04, 0.76, 0.9, 6); }
    for (let i = 0; i < chairs; i++) {
      const a = (i / chairs) * Math.PI * 2 + g.range(-0.2, 0.2), R = g.range(0.7, 0.85), cx = Math.cos(a) * R, cz = Math.sin(a) * R, b = a + g.range(-0.25, 0.25);
      // +d of this frame points toward the table.
      const f = frameOn([cx + Math.sin(b) * 0.22, cz - Math.cos(b) * 0.22], [cx - Math.sin(b) * 0.22, cz + Math.cos(b) * 0.22]);
      m.use(v === 1 ? M.timberDark : { mat: 'fabric', tint: v ? '#5f625c' : '#6d5a48' });
      m.box(f, 0, 0.42, -0.21, 0.44, 0.47, 0.21, 63);
      // Raked backrest.
      const P = (s: number, h: number, d: number) => at(f, s, h, d);
      both(m, [P(0.03, 0.6, -0.21), P(0.41, 0.6, -0.21), P(0.4, 0.86, -0.27), P(0.04, 0.86, -0.27)]);
      m.use(M.dark);
      for (const s of [0.04, 0.4]) { m.box(f, s - 0.015, 0, 0.17, s + 0.015, 0.42, 0.2, 9); beam(m, P(s, 0, -0.26), P(s, 0.84, -0.27), 0.03, 3); }
    }
  });
  k.m.place(mod, turned(x, z, x), 0, y, 0, { surf: k.indoor ? { indoor: k.indoor } : undefined });
}

/** Glazed double door in a frame. */
export function door(k: K, f: HeroFrame, s: number, y: number, d: number, w = 2.2, h = 2.7) {
  const m = k.m;
  if (k.lod > 0) return;
  m.use({ ...M.steel, tint: '#8c8e90', metal: 0.6 });
  for (const q of [s - w / 2, s, s + w / 2]) m.box(f, q - 0.04, y, d - 0.05, q + 0.04, y + h, d + 0.05, 15);
  m.box(f, s - w / 2, y + h, d - 0.06, s + w / 2, y + h + 0.14, d + 0.06, 51);
  m.box(f, s - w / 2, y, d - 0.05, s + w / 2, y + 0.15, d + 0.05, 19);
  for (const q of [-0.15, 0.15]) m.box(f, s + q - 0.02, y + 0.8, d + 0.06, s + q + 0.02, y + 1.7, d + 0.1, 15);
}

export const coated = (seed: number, tint: Hex = GLASS, reflect = REFL): HeroWindow => ({ room: 'dark', tint, lit: 0, reflect, seed, depth: 0.6 });

/** Surface showing a tile of the site atlas. */
export const art = (tile: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', atlas: { region: tile, scan: 0 }, rough: TILES[tile][0], metal: 0, wear: 0.1, ...o });
/** Atlas tile that glows at night in proportion to its colour. */
export const lit = (tile: string, glow: number, glowColor: Hex, o: Partial<HeroSurface> = {}): HeroSurface => art(tile, { glow: +(glow * TILES[tile][1]).toFixed(2), glowColor, ...o });

/** Everything emitted by `fn` is a modelled interior lit by baked lights. */
export function indoors(k: K, fn: () => void, level = 0.6) {
  const m = k.m, use = m.use.bind(m);
  k.indoor = level;
  m.use = (s) => { const v: HeroSurface = typeof s === 'string' ? { mat: s } : s; return use(v.mat === 'glass-clear' || v.indoor !== undefined ? v : { ...v, indoor: level }); };
  try { fn(); } finally { m.use = use; k.indoor = undefined; }
}

export const FIN = 13, LEDGE = 49;
export const UP: Vec3 = [0, 1, 0], DOWN: Vec3 = [0, -1, 0];
export const out = (f: HeroFrame, k = 1): Vec3 => [f.n[0] * k, 0, f.n[1] * k];
export const along = (f: HeroFrame, k = 1): Vec3 => [f.t[0] * k, 0, f.t[1] * k];

/** Member between two points of a facade, `w` wide across and running from depth d0 to d1. */
export function strut(m: HeroMesh, f: HeroFrame, a: Vec2, b: Vec2, w: number, d0: number, d1: number, back = false) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, px = (-(b[1] - a[1]) / l) * w / 2, py = ((b[0] - a[0]) / l) * w / 2;
  const P = (q: Vec2, k: number, d: number) => at(f, q[0] + px * k, q[1] + py * k, d);
  const side: Vec3 = [f.t[0] * px, py, f.t[1] * px];
  face(m, [P(a, -1, d1), P(b, -1, d1), P(b, 1, d1), P(a, 1, d1)], out(f));
  face(m, [P(a, 1, d0), P(b, 1, d0), P(b, 1, d1), P(a, 1, d1)], side);
  face(m, [P(a, -1, d0), P(b, -1, d0), P(b, -1, d1), P(a, -1, d1)], [-side[0], -side[1], -side[2]]);
  if (back) face(m, [P(a, -1, d0), P(b, -1, d0), P(b, 1, d0), P(a, 1, d0)], out(f, -1));
}

/** Rectangular member between two world points, `w` across `side` and `t` thick. `c` bevels its long edges. */
export function bar(m: HeroMesh, a: Vec3, b: Vec3, side: Vec3, w: number, t: number, caps = false, c = 0) {
  const ax = norm(sub(b, a)), u = norm(sub(side, add([0, 0, 0], ax, dot(side, ax)))), v = cross(ax, u);
  const P = (p: Vec3, i: number, j: number) => add(add(p, u, i), v, j), x = w / 2, y = t / 2;
  const R: [number, number][] = c ? [[x, y - c], [x - c, y], [-x + c, y], [-x, y - c], [-x, -y + c], [-x + c, -y], [x - c, -y], [x, -y + c]] : [[x, y], [-x, y], [-x, -y], [x, -y]];
  R.forEach(([p, q], i) => {
    const [r, s] = R[(i + 1) % R.length];
    face(m, [P(a, p, q), P(a, r, s), P(b, r, s), P(b, p, q)], add(add([0, 0, 0], u, s - q), v, p - r));
  });
  if (caps) { face(m, R.map(([i, j]) => P(b, i, j)), ax); face(m, R.map(([i, j]) => P(a, i, j)), [-ax[0], -ax[1], -ax[2]]); }
}

/**
 * Glazing on any four corners of one room rectangle [s0, h0, s1, h1], so clipped and raking panes keep level interiors.
 * `depth` gives the offset at each height; `upright` keeps the room box level behind leaning glass.
 */
export function pane4(m: HeroMesh, f: HeroFrame, q: Vec2[], R: [number, number, number, number], depth: (h: number) => number, w: HeroWindow, upright = false) {
  const i = m.pos.length / 3, P = (c: Vec2) => at(f, c[0], c[1], depth(c[1]));
  const p = q.map(P), W = R[2] - R[0], H = R[3] - R[1];
  m.window(p[0], p[1], p[2], p[3], { ...w, crop: [0, 0, 1, 1] });
  m.faces[m.faces.length - 1].size = [W, H];
  const sl = (depth(R[3]) - depth(R[1])) / H, n: Vec3 = upright ? out(f) : norm([f.n[0], -sl, f.n[1]]);
  q.forEach((c, k) => {
    m.uv[(i + k) * 2] = (c[0] - R[0]) / W; m.uv[(i + k) * 2 + 1] = (c[1] - R[1]) / H;
    m.nrm.splice((i + k) * 3, 3, n[0], n[1], n[2]);
  });
}

/** Quad with its own 0..1 UVs, for mirrored or cropped atlas tiles. */
export function uvQuad(m: HeroMesh, p: Vec3[], uv: Vec2[]) {
  const i = m.uv.length;
  m.quad(p[0], p[1], p[2], p[3]);
  uv.forEach((c, k) => { m.uv[i + k * 2] = c[0]; m.uv[i + k * 2 + 1] = c[1]; });
  // A reordered diagonal keeps the baker from stretching the tile over the quad.
  const I = m.idx, e = I.length - 6, a = I[e];
  I.splice(e, 6, a + 1, a + 2, a + 3, a + 1, a + 3, a);
}

/** Quad showing part [u0, v0, u1, v1] of the current atlas tile; swap u0 and u1 to mirror it. */
export function crop(m: HeroMesh, p: Vec3[], u0 = 0, v0 = 0, u1 = 1, v1 = 1) { uvQuad(m, p, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]); }
export const cropRect = (m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, u0 = 0, v0 = 0, u1 = 1, v1 = 1) =>
  crop(m, [at(f, s0, h0, d), at(f, s1, h0, d), at(f, s1, h1, d), at(f, s0, h1, d)], u0, v0, u1, v1);

// ---------- occupancy ----------
/** Seeds that pick one variant of a four-image room set, mirroring the baker's hash. */
const picks: number[][] = [[], [], [], []];
for (let s = 1; picks.some((p) => p.length < 40); s++) {
  const sd = Math.abs(Math.floor(s * 7919) % 9973) + 1, v = Math.sin(sd * 127.1 + 311.7) * 43758.5453, r = v - Math.floor(v);
  const l = Math.floor(r * 4);
  if (Math.abs(r * 4 - Math.round(r * 4)) > 0.02) picks[l].push(s);
}
export const variant = (v: number, i: number) => picks[v][Math.abs(Math.floor(i)) % 40];
/** Open-plan offices without the red service pipes of the other two variants. */
export const openSeed = (i: number) => variant(Math.abs(Math.floor(i)) % 2 ? 3 : 0, i / 2);

export interface Tenant { on: number; kelvin: number; level: number }
const tenants = new Map<number, Tenant>();
/** Occupancy of one floor. Tenants span a few floors and light them in long runs; the top of the shaft is darker. */
export function tenant(i: number): Tenant {
  let t = tenants.get(i);
  if (t) return t;
  const grp = new Rng(hashStr(`ft-t-${Math.floor((i + 1) / 3)}`)), r = new Rng(hashStr(`ft-f-${i}`));
  const busy = grp.chance(i > 30 ? 0.35 : 0.68), roll = r.next();
  const on = busy ? (roll < 0.8 ? r.range(0.75, 1) : 0.25) : roll < 0.3 ? r.range(0.4, 0.7) : roll < 0.5 ? 0.12 : 0;
  t = { on, kelvin: grp.pick([4600, 5000, 5200, 5600, 4300, 6000]), level: r.range(0.5, 0.75) };
  tenants.set(i, t);
  return t;
}
const q2 = (v: number) => Math.round(v * 100) / 100;
/** One room of a floor. Values are quantised so the baker shares slots. */
export function room(i: number, key: number, tint: Hex = GLASS, reflect = REFL): HeroWindow {
  const t = tenant(i), cl = new Rng(hashStr(`ft-c-${i}-${Math.floor((key + i) / 4)}`)), r = new Rng(hashStr(`ft-r-${i}-${key}`));
  const on = cl.next() < t.on && r.chance(0.95);
  return { room: 'office-open', tint, lit: on ? Math.round(t.level * r.range(0.85, 1.1) * 20) / 20 : 0, kelvin: t.kelvin, depth: 5, seed: openSeed(i * 7 + key), reflect };
}
/** A run of floors as one celled quad for distant LODs. */
export function cells(i0: number, n: number, seed: number, cw: number, o: Partial<HeroWindow> = {}): HeroWindow {
  let on = 0, lv = 0, kv = 4000;
  for (let i = i0; i < i0 + n; i++) { const t = tenant(i); on += t.on; if (t.level > lv && t.on > 0.1) { lv = t.level; kv = t.kelvin; } }
  return { room: 'office-open', tint: GLASS, lit: lv || 0.6, kelvin: kv, reflect: REFL, cell: [cw, FH], litShare: q2((on / n) * 0.9), seed, ...o };
}
