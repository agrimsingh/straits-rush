// Site grid, palette and small solids for OUE Downtown Tower 1 and Downtown Gallery.
import { at, frameOn } from '../../api';
import type { HeroFrame, HeroMesh, HeroSurface } from '../../api';
import { triangulate } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';

export { at };
export interface K { m: HeroMesh; lod: 0 | 1 | 2; g: number }

/** Site grid on the Shenton Way edge of the podium: s runs north-east from the Maxwell Road corner, d points at the road. */
export const GRID: HeroFrame = frameOn([-538, 738.3], [-400.5, 514.8]);
export const LEN = 262.4, DEEP = 29.3, SPLIT = 133;
export const P = (s: number, d: number): Vec2 => { const p = at(GRID, s, 0, d); return [p[0], p[2]]; };
export const F = (s0: number, d0: number, s1: number, d1: number) => frameOn(P(s0, d0), P(s1, d1));
/** Four outward frames of a grid rectangle: front, north-east end, rear, south-west end. */
export const ring = (s0: number, s1: number, d0: number, d1: number) => [F(s0, d1, s1, d1), F(s1, d1, s1, d0), F(s1, d0, s0, d0), F(s0, d0, s0, d1)];

/** Heights above ground. */
export const H = { walk: 0.15, soffit: 4.7, storey: 4.8, roof: 19.1, parapet: 19.5, deck: 26 };

const S = (mat: HeroSurface['mat'], tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, wear: 0.15, ...o });
/** Coated aluminium cladding: smooth, with a little metallic sheen. */
const coat = (tint: Hex, o: Partial<HeroSurface> = {}) => S('panel', tint, { rough: 0.45, metal: 0.15, ...o });
export const M = {
  pier: coat('#56595e'),
  pierDark: coat('#34363a', { rough: 0.55 }),
  /** Lower courses of piers and walls, splashed from the pavement. */
  foot: S('paint', '#585b5f', { rough: 0.5, wear: 0.55 }),
  fascia: coat('#56595f'),
  fascia2: coat('#53565c'),
  fascia3: coat('#5a5c60'),
  mullion: coat('#4a4f56'),
  soffit: S('timber', '#7c6452', { rough: 0.6, glow: 0.08, glowColor: '#ffd0a0' }),
  soffitRib: S('timber', '#68564a', { rough: 0.6, glow: 0.07, glowColor: '#ffd0a0' }),
  void: S('paint', '#26282b', { rough: 0.9 }),
  roof: S('roof', '#6c6e70', { wear: 0.4 }),
  plant: S('paint', '#94979a', { wear: 0.4, rough: 0.55 }),
  sheet: S('corrugated', '#8e9294', { wear: 0.35 }),
  sheetPainted: S('corrugated', '#5a5e62', { wear: 0.4, metal: 0, rough: 0.55 }),
  louvre: S('aluminium', '#6d7074', { rough: 0.45, wear: 0.3 }),
  louvreTex: S('louvre', '#55585c', { wear: 0.3 }),
  clad: S('paint', '#4c4f53', { rough: 0.5, wear: 0.2 }),
  clad2: S('paint', '#484b4f', { rough: 0.5, wear: 0.2 }),
  clad3: S('paint', '#505256', { rough: 0.5, wear: 0.2 }),
  joint: S('steel-dark', '#2c2e31'),
  frame: coat('#4c5056', { rough: 0.36, metal: 0.35 }),
  black: S('steel-dark', '#2e3033', { rough: 0.4, wear: 0.2 }),
  steel: S('steel-brushed', '#b8bcbe', { rough: 0.28 }),
  bronze: S('bronze', '#7e664c', { rough: 0.32 }),
  paving: S('paving', '#8a8884', { wear: 0.35 }),
  granite: S('granite', '#77787a', { rough: 0.55, wear: 0.3 }),
  graniteFoot: S('granite', '#6e6f70', { rough: 0.6, wear: 0.7 }),
  stone: S('granite-polished', '#4a4a4c', { rough: 0.14, wear: 0.2 }),
  ceiling: S('paint', '#5c5e60', { rough: 0.6, wear: 0.2, detail: 0.6 }),
  ceilingWood: S('timber', '#86705a', { wear: 0.2 }),
  glass: S('glass-clear', '#d2dcdd', { rough: 0.06 }),
  glassUp: S('glass-clear', '#b4c0c6', { rough: 0.06 }),
  blind: S('fabric', '#a8acae', { indoor: 1, rough: 0.85 }),
  blind2: S('fabric', '#a0a3a4', { indoor: 1, rough: 0.85 }),
  yellow: S('paint', '#d8b23a', { rough: 0.5, wear: 0.4 }),
  leaf: S('foliage', '#45623a'), leaf2: S('foliage', '#587040'), leaf3: S('foliage', '#38522f'),
  soil: S('soil', '#4a3c30'),
  water: S('spandrel', '#4f8a96', { rough: 0.06, metal: 0.1, glow: 0.25, glowColor: '#70c0d0' }),
  deckWood: S('timber', '#8a7662', { wear: 0.35 }),
  canvas: S('fabric', '#d6d0c4', { wear: 0.25 }),
  lamp: S('emissive', '#e8e0d2', { glow: 1.1, glowColor: '#ffdcb4' }),
  strip: S('emissive', '#8a8c90', { glow: 0.6, glowColor: '#ffe4c4' }),
  red: S('emissive', '#c85a50', { glow: 1.4, glowColor: '#ff4030' }),
};
export const GLASS: Hex = '#62728a', BAR: Hex = '#444a52';
/** Sign yellow of Downtown Gallery. */
export const GOLD: Hex = '#ecc21c';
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

/** Horizontal slab over a grid rectangle, split so lighting stays even. */
export function slabY(m: HeroMesh, s0: number, s1: number, d0: number, d1: number, h: number, down = false) { flat(m, GRID, s0, s1, d0, d1, h, down); }

/** Solid block in grid space. */
export function block(m: HeroMesh, s0: number, s1: number, d0: number, d1: number, h0: number, h1: number, sides = 31) { m.box(GRID, s0, h0, d0, s1, h1, d1, sides); }

/** Shrub of folded two-sided leaves. */
export function shrub(m: HeroMesh, c: Vec3, r: number, n: number, seed: number, tall = 1, inside = false) {
  const cols = [M.leaf, M.leaf2, M.leaf3];
  for (let i = 0; i < n; i++) {
    const a = hash(seed, i, 1) * 6.283, e = 0.15 + hash(seed, i, 2) * 1.2, l = r * (0.6 + hash(seed, i, 3) * 0.6), w = l * 0.24;
    const dx = Math.cos(a), dz = Math.sin(a), hz = Math.cos(e) * l, vy = Math.sin(e) * l * tall;
    const mid: Vec3 = [c[0] + dx * hz * 0.55, c[1] + vy * 0.8, c[2] + dz * hz * 0.55], tip: Vec3 = [c[0] + dx * hz, c[1] + vy * 0.9, c[2] + dz * hz];
    const L: Vec3 = [mid[0] - dz * w, mid[1] - w * 0.3, mid[2] + dx * w], R: Vec3 = [mid[0] + dz * w, mid[1] - w * 0.3, mid[2] - dx * w];
    const col = cols[i % 3];
    m.use(inside ? I('foliage', col.tint!) : col);
    m.quad(c, L, tip, R); m.quad(c, R, tip, L);
  }
}

/** Lumpy canopy blob for rooftop trees. */
export function blob(m: HeroMesh, c: Vec3, r: number, seed: number, seg = 6) {
  const rings = [[-0.8, 0.45], [-0.2, 1], [0.45, 0.8], [0.85, 0.25]];
  const q = (j: number, k: number): Vec3 => {
    const kk = k % seg, a = ((kk + (j % 2) * 0.5) / seg) * 6.283, j1 = 0.8 + hash(seed, j, kk) * 0.4, rr = r * rings[j][1] * j1;
    return [c[0] + Math.cos(a) * rr, c[1] + r * rings[j][0] * (0.85 + hash(seed, kk, j + 9) * 0.3), c[2] - Math.sin(a) * rr];
  };
  for (let j = 0; j < 3; j++) for (let k = 0; k < seg; k++) { const a = q(j, k), b = q(j, k + 1); face(m, a, b, q(j + 1, k + 1), q(j + 1, k), sub3(a, c)); }
  m.poly(Array.from({ length: seg }, (_, k) => q(3, k)));
}
