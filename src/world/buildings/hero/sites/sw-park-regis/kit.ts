// Site grid, palette and small solids for Park Regis and 21 Merchant Road.
import { at, frameOn, LOCAL } from '../../api';
import type { HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';
import { triangulate } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { BEDS, P, POTS } from './layout';

export { at, P };
export interface K { m: HeroMesh; lod: 0 | 1 | 2; g: number }

export const P3 = (s: number, o: number, h: number): Vec3 => { const p = P(s, o); return [p[0], h, p[1]]; };
/** Frame from (s0, o0) to (s1, o1); its front is on the right of travel. */
export const F = (s0: number, o0: number, s1: number, o1: number) => frameOn(P(s0, o0), P(s1, o1));
/** Frame facing Merchant Road, its s running north-west from s1. */
export const front = (s0: number, s1: number, o: number) => F(s1, o, s0, o);
/** Frame facing away from Merchant Road, its s running south-east from s0. */
export const rear = (s0: number, s1: number, o: number) => F(s0, o, s1, o);
/** Frame facing south-east, its s running toward Merchant Road. */
export const se = (s: number, o0: number, o1: number) => F(s, o0, s, o1);
/** Frame facing north-west, its s running away from Merchant Road. */
export const nw = (s: number, o0: number, o1: number) => F(s, o1, s, o0);
/** Four outward frames of a grid rectangle: front, north-west, rear, south-east. */
export const ring = (s0: number, s1: number, o0: number, o1: number) => [front(s0, s1, o1), nw(s0, o0, o1), rear(s0, s1, o0), se(s1, o0, o1)];
export const outline = (pts: Vec2[]): Vec2[] => pts.map(([s, o]) => P(s, o));
export const rectRing = (s0: number, s1: number, o0: number, o1: number) => outline([[s0, o0], [s1, o0], [s1, o1], [s0, o1]]);

const S = (mat: HeroSurface['mat'], tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, wear: 0.15, ...o });
const coat = (tint: Hex, o: Partial<HeroSurface> = {}) => S('panel', tint, { rough: 0.4, metal: 0.1, ...o });
export const WHITE: Hex = '#d4d3cd', TEAL: Hex = '#2a6c74', GREEN: Hex = '#3e6a64', DARKBAR: Hex = '#2c3436';
export const M = {
  wall: S('plaster', WHITE, { wear: 0.25, rough: 0.8 }),
  wall2: S('plaster', '#cfcec7', { wear: 0.25, rough: 0.8 }),
  wall3: S('plaster', '#d8d6cf', { wear: 0.2, rough: 0.8 }),
  /** Weathered plaster under sills and at wall feet. */
  stain: S('plaster-rough', '#c6c4bc', { wear: 0.6, detail: 0.6 }),
  foot: S('plaster-rough', '#b9b7af', { wear: 0.75 }),
  clad: coat('#d2d1cb'),
  clad2: coat('#cecdc6'),
  clad3: coat('#d6d4cd'),
  cladFoot: S('paint', '#c2c0b9', { rough: 0.5, wear: 0.6 }),
  joint: S('paint', '#a3a29c', { rough: 0.7 }),
  fascia: coat('#d6d5cf', { rough: 0.5, metal: 0.05, joints: [1.2, 2.4, 0.012, 0.4] }),
  pot: S('terracotta-floor', '#5e3e32', { rough: 0.5, wear: 0.3, bounce: 0.2 }),
  soffit: S('paint', '#7c7c78', { rough: 0.8, wear: 0.05, detail: 0.3, weather: 0.2, bounce: 0.05 }),
  /** Walls in the shade of the porte-cochère. */
  under: S('paint', '#55585a', { rough: 0.8, wear: 0.1, detail: 0.2, weather: 0.2 }),
  beam: S('paint', '#cfcdc7', { rough: 0.7, wear: 0, detail: 0.15, weather: 0, bounce: 0.3 }),
  trim: S('aluminium', '#b4b8b8', { rough: 0.35 }),
  mullion: coat('#2c3e40', { rough: 0.4, metal: 0.3, mullion: true }),
  darkMullion: coat('#2b3133', { rough: 0.38, metal: 0.25 }),
  spandrel: S('spandrel', '#6d98a2', { rough: 0.08, metal: 0.35 }),
  spandrel2: S('spandrel', '#6a95a0', { rough: 0.08, metal: 0.35 }),
  spandrelG: S('spandrel', '#587a72', { rough: 0.1, metal: 0.3 }),
  whiteSteel: S('paint', '#d8d8d4', { rough: 0.4, wear: 0.2 }),
  frame: coat('#7a6454', { rough: 0.4, metal: 0.3 }),
  sill: S('concrete', '#bdb8ae', { wear: 0.45 }),
  void: S('paint', '#2a2c2e', { rough: 0.9 }),
  roof: S('roof', '#8a8984', { wear: 0.45 }),
  plant: S('paint', '#a3a5a4', { wear: 0.4, rough: 0.55 }),
  sheet: S('corrugated', '#a4a8a8', { wear: 0.35 }),
  louvre: S('aluminium', '#9a9c9c', { rough: 0.45, wear: 0.3 }),
  louvreTex: S('louvre', '#7c7e7e', { wear: 0.3 }),
  fin: coat('#cfd0cc', { rough: 0.45 }),
  black: S('steel-dark', '#2e3033', { rough: 0.4, wear: 0.2 }),
  steel: S('steel-brushed', '#b8bcbe', { rough: 0.28 }),
  bronze: S('bronze', '#7e664c', { rough: 0.32 }),
  paving: S('paving', '#7e7f80', { wear: 0.4 }),
  drive: S('paving', '#55575a', { wear: 0.4, scale: 0.7 }),
  granite: S('granite', '#6a6a6a', { rough: 0.55, wear: 0.35 }),
  stone: S('granite-polished', '#3c3b3a', { rough: 0.16, wear: 0.2 }),
  beige: S('limestone', '#b4a99c', { wear: 0.3 }),
  cream: S('limestone', '#cfc6b2', { wear: 0.35 }),
  creamFoot: S('limestone', '#bdb4a0', { wear: 0.7 }),
  glass: S('glass-clear', '#8fb8ac', { rough: 0.06, transmit: '#4c5e58' }),
  glassG: S('glass-clear', '#6fa494', { rough: 0.06, transmit: '#56786e' }),
  glassClear: S('glass-clear', '#dce6e6', { rough: 0.05 }),
  blind: S('fabric', '#b4b2aa', { indoor: 1, rough: 0.85 }),
  blind2: S('fabric', '#aaa9a2', { indoor: 1, rough: 0.85 }),
  yellow: S('paint', '#c9a43a', { rough: 0.6, wear: 0.5 }),
  leaf: S('foliage', '#45623a'), leaf2: S('foliage', '#587040'), leaf3: S('foliage', '#38522f'),
  ti: S('foliage', '#5e2e36'), ti2: S('foliage', '#6e3a40'), ti3: S('foliage', '#4a2830'),
  soil: S('soil', '#4a3c30'),
  gravel: S('concrete', '#6e6c68', { wear: 0.5 }),
  water: S('spandrel', '#4f8a96', { rough: 0.06, metal: 0.1, glow: 0.2, glowColor: '#70c0d0' }),
  deckWood: S('timber', '#8a7662', { wear: 0.4 }),
  canvas: S('fabric', '#d6d0c4', { wear: 0.25 }),
  redCanvas: S('fabric', '#8e3a30', { wear: 0.25 }),
  maroon: S('paint', '#7e2440', { rough: 0.4, glow: 0.25, glowColor: '#ff6080' }),
  signDark: S('paint', '#2a3236', { rough: 0.45, wear: 0.2 }),
  lamp: S('emissive', '#e8e0d2', { glow: 1.0, glowColor: '#ffdcb4' }),
};
export const I = (mat: HeroSurface['mat'], tint: Hex, glow = 0): HeroSurface => (glow ? { mat, tint, indoor: 1, glow, glowColor: '#ffe2c2' } : { mat, tint, indoor: 1 });
export const bulb = (glowColor: Hex, glow = 1): HeroSurface => ({ mat: 'emissive', tint: '#e8e2d8', glow: +(glow * 0.7).toFixed(2), glowColor, indoor: 0.7 });
export const OUT = 13, BOX = 61, ALL = 63;

export const add3 = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub3 = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross3 = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len3 = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const norm3 = (a: Vec3): Vec3 => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export const hash = (a: number, b = 0, c = 0) => {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul((b | 0) + 0x165667b1, 0x85ebca6b) ^ Math.imul((c | 0) + 0x9e3779b9, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

/** Quad wound to face `toward`. */
export function face(m: HeroMesh, a: Vec3, b: Vec3, c: Vec3, d: Vec3, toward: Vec3) {
  const n = cross3(sub3(b, a), sub3(d, a));
  if (dot3(n, toward) >= 0) m.quad(a, b, c, d); else m.quad(b, a, d, c);
}
export function facePoly(m: HeroMesh, p: Vec3[], toward: Vec3) {
  let n: Vec3 = [0, 0, 0];
  for (let i = 1; i < p.length - 1 && len3(n) < 1e-7; i++) n = cross3(sub3(p[i], p[0]), sub3(p[i + 1], p[0]));
  m.poly(dot3(n, toward) >= 0 ? p : p.slice().reverse());
}
/** Rectangle in a frame facing inward. */
export function back(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) {
  m.quad(at(f, s1, h0, d), at(f, s0, h0, d), at(f, s0, h1, d), at(f, s1, h1, d), [-s1, h0]);
}
/** Horizontal rectangle in a frame. */
export function flat(m: HeroMesh, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number, down = false) {
  if (down) m.quad(at(f, s0, h, d0), at(f, s1, h, d0), at(f, s1, h, d1), at(f, s0, h, d1), [s0, d0]);
  else m.quad(at(f, s0, h, d1), at(f, s1, h, d1), at(f, s1, h, d0), at(f, s0, h, d0), [s0, -d1]);
}
/** Side wall in a frame at s, facing +s (dir 1) or -s (dir -1). */
export function side(m: HeroMesh, f: HeroFrame, s: number, h0: number, h1: number, d0: number, d1: number, dir: 1 | -1) {
  const [a, b] = dir > 0 ? [d1, d0] : [d0, d1];
  m.quad(at(f, s, h0, a), at(f, s, h0, b), at(f, s, h1, b), at(f, s, h1, a), [0, h0]);
}

/** Tube between two points. */
export function tube(m: HeroMesh, a: Vec3, b: Vec3, r: number, seg = 6, r1 = r, caps = false) {
  const ax = sub3(b, a), l = len3(ax); if (l < 1e-5) return;
  const t = norm3(ax), ref: Vec3 = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const x = norm3(cross3(ref, t)), y = cross3(t, x);
  const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], ca: Vec3[] = [], cb: Vec3[] = [];
  for (let k = 0; k <= seg; k++) {
    const g = (k / seg) * Math.PI * 2, n = add3([x[0] * Math.cos(g), x[1] * Math.cos(g), x[2] * Math.cos(g)], y, Math.sin(g));
    const p0 = add3(a, n, r), p1 = add3(b, n, r1);
    pos.push(p0, p1); nrm.push(n, n); uv.push([g * r, 0], [g * r, l]);
    if (k < seg) { const i = k * 2; idx.push(i, i + 2, i + 3, i, i + 3, i + 1); ca.push(p0); cb.push(p1); }
  }
  m.raw(pos, nrm, uv, idx);
  if (caps) { m.poly(cb); m.poly(ca.reverse()); }
}

/** Square-section beam between two points. */
export function beam(m: HeroMesh, a: Vec3, b: Vec3, w: number, hgt = w, caps = false, up?: Vec3) {
  const t = norm3(sub3(b, a)), ref: Vec3 = up ?? (Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
  const x = norm3(cross3(t, ref)), y = cross3(x, t);
  const c = (p: Vec3, i: number, j: number) => add3(add3(p, x, i * w / 2), y, j * hgt / 2);
  const q: [number, number][] = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  for (let k = 0; k < 4; k++) {
    const [i0, j0] = q[k], [i1, j1] = q[(k + 1) % 4];
    face(m, c(a, i0, j0), c(a, i1, j1), c(b, i1, j1), c(b, i0, j0), add3([x[0] * (i0 + i1), x[1] * (i0 + i1), x[2] * (i0 + i1)], y, j0 + j1));
  }
  if (caps) {
    facePoly(m, q.map(([i, j]) => c(b, i, j)), t);
    facePoly(m, q.map(([i, j]) => c(a, i, j)), [-t[0], -t[1], -t[2]]);
  }
}

/** Slanted member in a facade plane: `w` across the face, `dp` through it. */
export function strut(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: number, dp: number, caps = false) {
  beam(m, at(f, s0, h0, d), at(f, s1, h1, d), w, dp, caps, [f.n[0], 0, f.n[1]]);
}

/** Frame across a facade at s, facing back along it (-s) or forward (+s). Its s runs along the facade's d axis. */
export function across(f: HeroFrame, s: number, d: number, dir: 1 | -1): HeroFrame {
  const a = at(f, s, 0, d);
  return frameOn([a[0], a[2]], [a[0] - f.n[0] * dir, a[2] - f.n[1] * dir]);
}

/** Vertical prism with chamfered corners, centred in a frame. */
export function post(m: HeroMesh, f: HeroFrame, s: number, d: number, w: number, dp: number, h0: number, h1: number, ch = 0.04, top = false) {
  const a = w / 2, b = dp / 2, c = Math.min(ch, a / 2, b / 2);
  const ring: Vec2[] = c > 0 ? [[-a + c, b], [a - c, b], [a, b - c], [a, -b + c], [a - c, -b], [-a + c, -b], [-a, -b + c], [-a, b - c]] : [[-a, b], [a, b], [a, -b], [-a, -b]];
  const ctr = at(f, s, h0, d);
  for (let k = 0; k < ring.length; k++) {
    const p = ring[k], q = ring[(k + 1) % ring.length];
    const A = at(f, s + p[0], h0, d + p[1]), B = at(f, s + q[0], h0, d + q[1]);
    face(m, A, B, [B[0], h1, B[2]], [A[0], h1, A[2]], [(A[0] + B[0]) / 2 - ctr[0], 0, (A[2] + B[2]) / 2 - ctr[2]]);
  }
  if (top) facePoly(m, ring.map((p) => at(f, s + p[0], h1, d + p[1])), [0, 1, 0]);
}

/** Cladding panel standing proud of depth d0, with chamfered edges. */
export function panel(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number, bv = 0.02, edges = 15) {
  const A = (s: number, h: number) => at(f, s, h, d1), B = (s: number, h: number) => at(f, s, h, d0);
  const a0 = s0 + bv, a1 = s1 - bv, b0 = h0 + bv, b1 = h1 - bv;
  m.rect(f, a0, b0, a1, b1, d1);
  if (edges & 1) m.quad(B(s0, h0), B(s1, h0), A(a1, b0), A(a0, b0));
  if (edges & 2) m.quad(A(a0, b1), A(a1, b1), B(s1, h1), B(s0, h1));
  if (edges & 4) m.quad(B(s0, h0), A(a0, b0), A(a0, b1), B(s0, h1));
  if (edges & 8) m.quad(A(a1, b0), B(s1, h0), B(s1, h1), A(a1, b1));
}

/** Extrude a (d, h) profile along a frame. Profile runs bottom to top on the outside. */
export function extrude(m: HeroMesh, f: HeroFrame, s0: number, s1: number, prof: Vec2[], caps = false) {
  for (let k = 0; k < prof.length - 1; k++) {
    const [d0, h0] = prof[k], [d1, h1] = prof[k + 1];
    m.quad(at(f, s0, h0, d0), at(f, s1, h0, d0), at(f, s1, h1, d1), at(f, s0, h1, d1), [s0, h0]);
  }
  if (caps) {
    const t = triangulate(prof);
    for (const [s, dir] of [[s0, -1], [s1, 1]] as const) {
      const tw: Vec3 = [f.t[0] * dir, 0, f.t[1] * dir];
      for (let k = 0; k < t.idx.length; k += 3) facePoly(m, [0, 1, 2].map((j) => { const q = t.pts[t.idx[k + j]]; return at(f, s, q[1], q[0]); }), tw);
    }
  }
}

/** Bank of angled louvre blades. */
export function louvres(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, pitch = 0.16, depth = 0.14) {
  const n = Math.max(1, Math.round((h1 - h0) / pitch)), p = (h1 - h0) / n;
  for (let k = 0; k < n; k++) {
    const h = h0 + k * p;
    m.quad(at(f, s0, h, d), at(f, s1, h, d), at(f, s1, h + p * 0.9, d - depth), at(f, s0, h + p * 0.9, d - depth), [s0, h]);
    m.quad(at(f, s0, h + p * 0.9 - 0.02, d - depth), at(f, s1, h + p * 0.9 - 0.02, d - depth), at(f, s1, h - 0.02, d), at(f, s0, h - 0.02, d));
  }
}

/** Upright cylinder split into separate facets so each bakes its own light. */
export function cyl(m: HeroMesh, f: HeroFrame, s: number, d: number, r: number, h0: number, h1: number, seg = 8, r1 = r, top = true) {
  const [x, , z] = at(f, s, 0, d);
  const q = (k: number, rr: number, h: number): Vec3 => { const a = (k / seg) * Math.PI * 2; return [x + Math.cos(a) * rr, h, z - Math.sin(a) * rr]; };
  for (let k = 0; k < seg; k++) m.quad(q(k, r, h0), q(k + 1, r, h0), q(k + 1, r1, h1), q(k, r1, h1));
  if (top) m.poly(Array.from({ length: seg }, (_, k) => q(k, r1, h1)));
}

/** Horizontal slab over a grid rectangle. */
export function slabY(m: HeroMesh, s0: number, s1: number, o0: number, o1: number, h: number, down = false) { flat(m, rear(s0, s1, o1), 0, s1 - s0, 0, o1 - o0, h, down); }
/** Solid block in grid space; `sides` as for a box facing south-west. */
export function block(m: HeroMesh, s0: number, s1: number, o0: number, o1: number, h0: number, h1: number, sides = 31) { m.box(rear(s0, s1, o1), 0, h0, 0, s1 - s0, h1, o1 - o0, sides); }

/** Shrub of folded two-sided leaves. */
export function shrub(m: HeroMesh, c: Vec3, r: number, n: number, seed: number, tall = 1, inside = false, cols: HeroSurface[] = [M.leaf, M.leaf2, M.leaf3]) {
  for (let i = 0; i < n; i++) {
    const a = hash(seed, i, 1) * 6.283, e = 0.15 + hash(seed, i, 2) * 1.2, l = r * (0.6 + hash(seed, i, 3) * 0.6), w = l * 0.24;
    const dx = Math.cos(a), dz = Math.sin(a), hz = Math.cos(e) * l, vy = Math.sin(e) * l * tall;
    const mid: Vec3 = [c[0] + dx * hz * 0.55, c[1] + vy * 0.8, c[2] + dz * hz * 0.55], tip: Vec3 = [c[0] + dx * hz, c[1] + vy * 0.9, c[2] + dz * hz];
    const L: Vec3 = [mid[0] - dz * w, mid[1] - w * 0.3, mid[2] + dx * w], R: Vec3 = [mid[0] + dz * w, mid[1] - w * 0.3, mid[2] - dx * w];
    const col = cols[i % cols.length];
    m.use(inside ? I('foliage', col.tint!) : col);
    m.quad(c, L, tip, R); m.quad(c, R, tip, L);
  }
}

/** Planted beds and pots along Merchant Road. */
export function beds(k: K) {
  const { m, lod, g } = k;
  if (lod === 2) return;
  for (const [s0, s1, o0, o1, kind] of BEDS) {
    m.use(M.granite); block(m, s0, s1, o0, o1, g - 0.4, g + 0.16, 15);
    m.use(M.leaf3); block(m, s0 + 0.1, s1 - 0.1, o0 + 0.1, o1 - 0.1, g + 0.16, g + 0.9);
    if (lod === 0) for (let s = s0 + 0.6; s < s1 - 0.4; s += 1.3) shrub(m, P3(s, (o0 + o1) / 2, g + 0.7), 0.8, 8, Math.round(s * 10), 1.1, false, kind === 'ti' ? [M.ti, M.ti2, M.leaf] : [M.leaf, M.leaf2, M.ti]);
  }
  if (lod > 0) return;
  const pot = m.module('urn', (q) => {
    q.use(M.pot); cyl(q, LOCAL, 0, 0, 0.24, 0, 0.7, 8, 0.34);
    shrub(q, [0, 0.65, 0], 0.8, 10, 3, 1.5);
  });
  for (const [s, o] of POTS) m.place(pot, rear(s, s + 1, o), 0, g + 0.06, 0);
}

/** Living wall: a generated foliage texture. */
export function greenWall(k: K, f: HeroFrame, s0: number, s1: number, h0: number, h1: number) {
  const { m, lod } = k;
  m.use(lod > 1 ? { mat: 'foliage', tint: '#4a6e30' } : { mat: 'paint', tint: '#4a6e30', sculpt: 'green', wear: 0, bounce: 0.5, glow: 0.12, glowColor: '#e8ffe0' });
  m.rect(f, s0, h0, s1, h1, 0.2);
}

/** White clad pier with panel joints over a weathered foot. */
export function pier(k: K, f: HeroFrame, c: number, d: number, w: number, dp: number, h0: number, h1: number) {
  const { m, lod } = k, a = c - w / 2, b = c + w / 2, e = d - dp / 2, o = d + dp / 2;
  if (lod > 0) { m.use(M.clad); m.box(f, a, h0, e, b, h1, o, lod === 1 ? 15 : OUT); return; }
  m.use(M.cladFoot); post(m, f, c, d, w, dp, h0, h0 + 1.2, 0.03);
  m.use({ ...M.clad, joints: [0, 1.4, 0.02, 0.5] }); post(m, f, c, d, w, dp, h0 + 1.2, h1, 0.03);
}

/** Grid of cladding panels at d. */
export function cladding(k: K, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0, pw = 1.5, ph = 1.9, _seed = 0) {
  const { m, lod } = k;
  m.use(lod > 0 ? M.clad : { ...M.clad, joints: [pw, ph, 0.02, 0.5] }); m.rect(f, s0, h0, s1, h1, d);
}

/** Wall with rectangular openings [s0, h0, s1, h1]. */
export function holed(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, holes: number[][], d = 0) {
  const hs = [...new Set([h0, h1, ...holes.flatMap((q) => [q[1], q[3]])])].filter((v) => v >= h0 && v <= h1).sort((a, b) => a - b);
  for (let j = 0; j < hs.length - 1; j++) {
    const a = hs[j], b = hs[j + 1];
    if (b - a < 1e-3) continue;
    let x = s0;
    for (const q of holes.filter((q) => q[1] < b - 1e-3 && q[3] > a + 1e-3).sort((p, r) => p[0] - r[0])) {
      if (q[0] > x + 1e-3) m.rect(f, x, a, q[0], b, d);
      x = Math.max(x, q[2]);
    }
    if (s1 > x + 1e-3) m.rect(f, x, a, s1, b, d);
  }
}

/** Recessed punched window with frame, mullions and a weathered sill. */
export function punched(m: HeroMesh, f: HeroFrame, q: number[], w: HeroWindow, lights = 1, depth = 0.25, d = 0) {
  const [s0, h0, s1, h1] = q, e = d - depth;
  m.use(M.wall2); m.reveal(f, s0, h0, s1, h1, e, d);
  m.pane(f, s0, h0, s1, h1, e, w);
  m.use(M.darkMullion);
  for (let i = 1; i < lights; i++) { const s = s0 + ((s1 - s0) * i) / lights; m.box(f, s - 0.04, h0, e, s + 0.04, h1, e + 0.07, OUT); }
  m.box(f, s0, h0, e, s1, h0 + 0.07, e + 0.07, 1 | 16); m.box(f, s0, h1 - 0.07, e, s1, h1, e + 0.07, 1 | 32);
  m.use(M.sill); m.box(f, s0 - 0.05, h0 - 0.08, e, s1 + 0.05, h0, d + 0.06, BOX);
}

/** Frameless glass balustrade. */
export function balustrade(k: K, f: HeroFrame, s0: number, s1: number, h: number, d = -0.1, hgt = 1.15) {
  const { m, lod } = k;
  if (lod === 2) return;
  if (lod === 1) { m.use(M.spandrelG); m.rect(f, s0, h, s1, h + hgt * 0.8, d); return; }
  const n = Math.max(1, Math.round((s1 - s0) / 1.8)), w = (s1 - s0) / n;
  m.use(M.glassG);
  for (let i = 0; i < n; i++) { const a = s0 + i * w + 0.03, b = a + w - 0.06; m.rect(f, a, h, b, h + hgt, d); back(m, f, a, h, b, h + hgt, d - 0.01); }
  m.use(M.steel); m.box(f, s0, h + hgt, d - 0.03, s1, h + hgt + 0.05, d + 0.02, 1 | 2 | 16 | 32);
  m.box(f, s0, h, d - 0.05, s1, h + 0.1, d + 0.04, 1 | 2 | 16);
}



/** Flat emblem of filled polygons in a frame, points relative to (c, h). */
export function emblem(m: HeroMesh, f: HeroFrame, c: number, h: number, d: number, sc: number, shapes: Vec2[][]) {
  for (const sh of shapes) {
    const t = triangulate(sh.map(([x, y]) => [x * sc, y * sc] as Vec2));
    for (let i = 0; i < t.idx.length; i += 3) facePoly(m, [0, 1, 2].map((j) => { const q = t.pts[t.idx[i + j]]; return at(f, c + q[0], h + q[1], d); }), [f.n[0], 0, f.n[1]]);
  }
}
const petal = (a: number, l: number, w: number): Vec2[] => {
  const c = Math.cos(a), s = Math.sin(a), r = (x: number, y: number): Vec2 => [x * c - y * s, x * s + y * c];
  return [r(0, -0.35), r(l * 0.55, -0.35 + w), r(l, -0.35), r(l * 0.55, -0.35 - w)];
};
/** Five-petal Park Regis mark, about one unit tall. */
export function lotus(m: HeroMesh, f: HeroFrame, c: number, h: number, d: number, size: number, surf: HeroSurface = M.maroon) {
  m.use(surf);
  emblem(m, f, c, h, d, size, [[1.571, 0.85], [1.0, 0.72], [2.14, 0.72], [0.45, 0.58], [2.69, 0.58]].map(([a, l]) => petal(a, l, 0.13)));
}

/** Roof trellis of slats on posts over a grid rectangle. */
export function trellis(k: K, s0: number, s1: number, o0: number, o1: number, h0: number, h1: number) {
  const { m, lod } = k;
  if (lod === 2) return;
  m.use(M.fin);
  if (lod === 1) { block(m, s0, s1, o0, o1, h1 - 0.3, h1, 63); return; }
  for (let s = s0 + 0.2; s < s1; s += 1.6) block(m, s, s + 0.08, o0, o1, h1 - 0.25, h1, 4 | 8 | 16 | 32);
  for (const o of [o0, o1 - 0.2]) block(m, s0, s1, o, o + 0.2, h1 - 0.55, h1 - 0.25, 63);
  const n = Math.max(1, Math.round((s1 - s0) / 6));
  for (let i = 0; i <= n; i++) for (const o of [o0, o1 - 0.2]) { const s = s0 + ((s1 - s0 - 0.2) * i) / n; block(m, s, s + 0.2, o, o + 0.2, h0, h1 - 0.55, 15); }
}

/** Rooftop plant: condenser units and a louvred enclosure. */
export function plantRoom(k: K, s0: number, s1: number, o0: number, o1: number, h: number, hgt: number) {
  const { m, lod } = k;
  m.use(M.plant); block(m, s0, s1, o0, o1, h, h + hgt, 31);
  if (lod === 2) return;
  m.use(M.louvreTex);
  for (const f of ring(s0, s1, o0, o1)) m.rect(f, 0.5, h + 0.5, f.len - 0.5, h + hgt - 0.4, 0.03);
  if (lod === 0) {
    m.use(M.sheet); block(m, s0 - 0.15, s1 + 0.15, o0 - 0.15, o1 + 0.15, h + hgt, h + hgt + 0.15, 63);
    for (let s = s0 + 1.2; s < s1 - 0.8; s += 2.2) {
      m.use(M.plant); cyl(m, rear(s, s + 1, (o0 + o1) / 2), 0, 0, 0.7, h + hgt + 0.15, h + hgt + 0.6, 10);
      m.use(M.void); cyl(m, rear(s, s + 1, (o0 + o1) / 2), 0, 0, 0.55, h + hgt + 0.6, h + hgt + 0.62, 10);
    }
  }
}

/** Strong fitting outside an entrance that spills onto the pavement. */
export function spill(k: K, f: HeroFrame, s: number, h: number, d: number, live = false, color: Hex = '#ffdcb4') {
  if (k.lod === 0) k.m.light({ pos: at(f, s, h, d), color, intensity: live ? 1.0 : 1.4, range: 14, ...(live ? { live: true } : {}) });
}
