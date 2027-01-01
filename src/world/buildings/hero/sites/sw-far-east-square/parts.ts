// Glazing, columns, louvres and fittings.
import { Rng } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import type { Kit } from './kit';
import { GAIN, lamp, M, NIGHT, paint, SMOKE, vary } from './look';
import { photo, sleeve } from './skin';
import { on } from './plan';

/** Frame perpendicular to f at s, covering depths d..d+len; faces +s when dir > 0. */
export function across(f: HeroFrame, s: number, d: number, len: number, dir: number): HeroFrame {
  return dir > 0 ? frameOn(on(f, s, d + len), on(f, s, d)) : frameOn(on(f, s, d), on(f, s, d + len));
}
/** Frame turned by `a` radians about (s, d), with s = 0 at the pivot. */
export function turned(f: HeroFrame, s: number, d: number, a: number): HeroFrame {
  const o = on(f, s, d), c = Math.cos(a), n = Math.sin(a), t: Vec2 = [f.t[0] * c - f.n[0] * n, f.t[1] * c - f.n[1] * n];
  return frameOn(o, [o[0] + t[0], o[1] + t[1]]);
}
export const sub = (g: HeroFrame, a: number, b: number, d = 0): HeroFrame => ({ ...g, o: on(g, a, d), len: b - a });

export function hash(a: number, b = 0, c = 0) {
  let h = Math.imul(Math.round(a * 10) | 0, 374761393) ^ Math.imul(Math.round(b * 10) | 0, 668265263) ^ Math.imul(Math.round(c * 10) | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export const q2 = (v: number) => Math.round(v * 50) / 50;

/** A facade patch whose side edges and depth may change with height. */
export interface Patch { f: HeroFrame; l: (h: number) => number; r: (h: number) => number; d: (h: number) => number }
export const flat = (v: number) => () => v;
export const patch = (f: HeroFrame, s0: number, s1: number, d = 0): Patch => ({ f, l: flat(s0), r: flat(s1), d: flat(d) });
export const P = (k: Kit, p: Patch, s: number, h: number, o = 0): Vec3 => k.p(p.f, s, h, p.d(h) + o);

/** Glazing clipped to the patch. Returns false when nothing is left. */
export function clip(k: Kit, p: Patch, s0: number, h0: number, s1: number, h1: number, w: HeroWindow, o = 0) {
  const a = Math.max(s0, p.l(h0)), b = Math.min(s1, p.r(h0)), c = Math.min(s1, p.r(h1)), e = Math.max(s0, p.l(h1));
  let A = a, B = b, C = c, E = e;
  if (B - A < 0.02 && C - E < 0.02) return false;
  if (B - A < 0.02) { if (p.l(h0) > s0) A = B - 0.02; else B = A + 0.02; }
  if (C - E < 0.02) { if (p.l(h1) > s0) E = C - 0.02; else C = E + 0.02; }
  k.m.window(P(k, p, A, h0, o), P(k, p, B, h0, o), P(k, p, C, h1, o), P(k, p, E, h1, o), { ...w, lit: +(w.lit * NIGHT.lit).toFixed(3) });
  return true;
}
/** Opaque strip across the whole patch. */
export function band(k: Kit, p: Patch, h0: number, h1: number, o = 0) {
  k.quad(P(k, p, p.l(h0), h0, o), P(k, p, p.r(h0), h0, o), P(k, p, p.r(h1), h1, o), P(k, p, p.l(h1), h1, o));
}
/** Vertical member on a patch, trimmed to its edges. */
export function post(k: Kit, p: Patch, s: number, h0: number, h1: number, w: number, t: number, solid = true) {
  const inside = (h: number) => s > p.l(h) + w && s < p.r(h) - w;
  let a = h0, b = h1;
  if (!inside(a) && !inside(b)) return;
  while (!inside(a) && a < b) a += 0.1;
  while (!inside(b) && b > a) b -= 0.1;
  if (b - a < 0.1) return;
  beam(k, p, s, a, s, b, w, t, solid);
}
/** Member between two points of a patch. */
export function beam(k: Kit, p: Patch, s0: number, h0: number, s1: number, h1: number, w: number, t: number, solid = true) {
  const l = Math.hypot(s1 - s0, h1 - h0) || 1, ns = ((h1 - h0) / l) * w / 2, nh = (-(s1 - s0) / l) * w / 2;
  const c: [number, number][] = [[s0 - ns, h0 - nh], [s0 + ns, h0 + nh], [s1 + ns, h1 + nh], [s1 - ns, h1 - nh]];
  const O = c.map(([s, h]) => P(k, p, s, h, t));
  k.quad(O[0], O[1], O[2], O[3]);
  if (!solid) return;
  const I = c.map(([s, h]) => P(k, p, s, h, 0)), n: Vec3 = [p.f.t[0] * ns, nh, p.f.t[1] * ns];
  k.quadT(I[1], I[2], O[2], O[1], n); k.quadT(I[0], I[3], O[3], O[0], [-n[0], -n[1], -n[2]]);
}

/** Horizontal panelling laid out along the frame, one tile every `T` metres. */
export function decking(k: Kit, f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number, m: HeroSurface, plain: HeroSurface, T: number, down = false) {
  if (s1 - s0 < 0.01 || d1 - d0 < 0.01) return;
  if (k.far || (!k.near && !down)) { k.use(plain); k.floor(f, s0, d0, s1, d1, h, down); return; }
  k.use(m);
  for (let i = Math.floor(s0 / T + 1e-6); i * T < s1 - 1e-6; i++) for (let j = Math.floor(d0 / T + 1e-6); j * T < d1 - 1e-6; j++) {
    const a = Math.max(s0, i * T), b = Math.min(s1, (i + 1) * T), c = Math.max(d0, j * T), e = Math.min(d1, (j + 1) * T);
    if (b - a < 0.01 || e - c < 0.01) continue;
    const U = (s: number, d: number): Vec2 => [s / T - i, 1 - (d / T - j)];
    const A = k.p(f, a, h, e), B = k.p(f, b, h, e), C = k.p(f, b, h, c), D = k.p(f, a, h, c);
    if (down) k.uvq(D, C, B, A, [U(a, c), U(b, c), U(b, e), U(a, e)], [0, -1, 0]);
    else k.uvq(A, B, C, D, [U(a, e), U(b, e), U(b, c), U(a, c)], [0, 1, 0]);
  }
}
export const soffit = (k: Kit, f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number, hotel = false) =>
  decking(k, f, s0, d0, s1, d1, h, hotel ? M.soffitH : M.soffit, hotel ? M.soffitHF : M.soffitF, 4, true);

/** Round metal-clad column with sleeve joints. */
export function column(k: Kit, f: HeroFrame, s: number, d: number, r: number, h0: number, h1: number, m: HeroSurface = M.col, joints: number[] = [], tile?: string) {
  if (k.far) { k.use(m); k.post(f, s, d, r, h0, h1, 6, r, false); return; }
  k.m.use(photo(tile ?? (m === M.colH ? 'colmH' : 'colm'), m.tint ?? '#a4acb2', GAIN.col));
  sleeve(k, f, s, d, r, h0, h1, k.near ? 28 : 12);
  if (!k.near) return;
  // Base collar, head ring and sleeve joints.
  k.use(m); k.lathe2(f, s, d, [[r + 0.012, h0], [r + 0.012, h0 + 0.1], [r, h0 + 0.12]], 28);
  k.use(M.ring); k.post(f, s, d, r + 0.01, h1 - 0.08, h1, 28, r + 0.01, false);
  for (const j of joints) k.post(f, s, d, r + 0.006, h0 + j, h0 + j + 0.022, 28, r + 0.006, false);
  k.use({ mat: 'glass-clear', contact: [0.55, 0.5] }); k.floor(f, s - r * 1.9, d - r * 1.9, s + r * 1.9, d + r * 1.9, h0 + 0.02);
}

/** Recessed louvre with modelled blades. */
export function louvre(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, m: HeroSurface = M.slat, rec = 0.12, pitch = 0.14, cheap = false) {
  if (!k.near || cheap) { k.use({ ...M.louvre, tint: m.tint }); k.rect(f, s0, h0, s1, h1, k.near ? d - rec : d); if (k.near) { k.use(M.edge); k.reveal(f, s0, h0, s1, h1, d - rec, d); } return; }
  k.use({ ...M.edge, ao: 0.75 }); k.reveal(f, s0, h0, s1, h1, d - rec, d);
  k.use(M.void); k.rect(f, s0, h0, s1, h1, d - rec);
  k.use(m);
  const n = Math.max(2, Math.round((h1 - h0) / pitch)), p = (h1 - h0) / n, a = d - rec, b = d - 0.03;
  for (let i = 0; i < n; i++) {
    const y = h0 + i * p;
    k.quad(k.p(f, s0, y + p * 0.1, b), k.p(f, s1, y + p * 0.1, b), k.p(f, s1, y + p * 0.95, a), k.p(f, s0, y + p * 0.95, a));
    k.quad(k.p(f, s0, y + p * 0.8, a), k.p(f, s1, y + p * 0.8, a), k.p(f, s1, y + p * 0.1, b), k.p(f, s0, y + p * 0.1, b));
  }
  const cols = Math.max(1, Math.round((s1 - s0) / 1.5));
  for (let i = 1; i < cols; i++) { const c = s0 + ((s1 - s0) * i) / cols; k.box(f, c - 0.03, h0, a, c + 0.03, h1, d - 0.02, 13); }
}

export function downlight(k: Kit, f: HeroFrame, s: number, d: number, ceil: number, p = 0, col: Hex = '#ffd6a8', range = 8) {
  if (!k.near) return;
  k.use(lamp(col, 1.3, '#b8b6b0')); k.lathe2(f, s, d, [[0.001, ceil - 0.03], [0.13, ceil - 0.02], [0.14, ceil]], 8);
  if (p) k.light(k.p(f, s, ceil - 0.8, d), col, p, range, [0, -1, 0], 1.15);
}

export function cctv(k: Kit, f: HeroFrame, s: number, h: number, d = 0) {
  if (!k.near) return;
  k.use({ mat: 'paint', tint: '#d8d8d4', rough: 0.5 }); k.box(f, -0.02 + s, h - 0.02, d, s + 0.02, h + 0.02, d + 0.15, 60);
  const g = turned(f, s, d + 0.2, 0.5); k.soft(g, -0.05, h - 0.05, -0.12, 0.05, h + 0.05, 0.12, 0.02, 63);
  k.use(M.void); k.rect(g, -0.03, h - 0.03, 0.03, h + 0.03, 0.125);
}

export function bollard(k: Kit, f: HeroFrame, s: number, d: number, h: number) {
  if (!k.near) return;
  k.inst('bollard', f, s, h, d, (q, L) => { q.use(M.steel); q.lathe2(L, 0, 0, [[0.075, 0], [0.075, 0.82], [0.05, 0.87], [0.001, 0.88]], 10); });
}

/** Terracotta planter with a leafy shrub or a taller clipped plant. */
export function planter(k: Kit, f: HeroFrame, s: number, d: number, h: number, v = 0) {
  if (!k.near) return;
  const q3 = v % 3;
  k.inst(`planter${q3}`, turned(f, s, d, v * 1.3), 0, h, 0, (q, L) => {
    q.use(paint('#6e4a3c', { rough: 0.85, wear: 0.4 })); q.lathe2(L, 0, 0, [[0.3, 0], [0.42, 0.55], [0.46, 0.57], [0.46, 0.66], [0.4, 0.66], [0.4, 0.6]], 14);
    q.use({ mat: 'soil' }); q.post(L, 0, 0, 0.4, 0.55, 0.61, 10);
    if (q3 === 2) { q.use(paint('#4a3a2c')); q.post(L, 0, 0, 0.04, 0.6, 1.6, 5, 0.03, false); shrub(q, L, 0, 0.6, 0, 0.45, 1.5, 7); }
    else shrub(q, L, 0, 0.6, 0, 0.58, 0.7 + q3 * 0.3, q3);
  });
  k.use({ mat: 'glass-clear', contact: [0.5, 0.4] }); k.floor(f, s - 0.8, d - 0.8, s + 0.8, d + 0.8, h + 0.02);
}
/** Clump of leaves around a dark core. */
export function shrub(k: Kit, f: HeroFrame, s: number, h: number, d: number, r: number, ht: number, seed: number, inside?: number) {
  const R = new Rng(seed * 71 + 5), cols: Hex[] = ['#3e5a2c', '#4c6a32', '#34502a', '#56743a'];
  const leaf = (tint: Hex): HeroSurface => ({ mat: 'foliage', tint, rough: 0.7, ...(inside ? { indoor: inside } : { bounce: 0.3 }) });
  for (let c = 0; c < 4; c++) {
    k.use(leaf(cols[c]));
    for (let i = 0; i < 22; i++) {
      const a = R.range(0, 6.28), t = R.range(0.1, 1), rr = r * (0.55 + 0.4 * Math.sin(t * 3.1)) * R.range(0.7, 1.05), y = h + ht * t;
      const cx = s + Math.cos(a) * rr, cz = d + Math.sin(a) * rr, L = r * R.range(0.16, 0.28), b = a + R.range(-0.8, 0.8), up = R.range(-0.5, 0.6) * L;
      const ux = Math.cos(b) * L, uz = Math.sin(b) * L, wx = -uz * 0.45, wz = ux * 0.45;
      k.sheet(f, [cx - ux, y - up, cz - uz], [cx + wx, y + 0.04, cz + wz], [cx + ux, y + up, cz + uz], [cx - wx, y - 0.02, cz - wz]);
    }
  }
  k.use(leaf('#2e4426')); k.blob(k.p(f, s, h + ht * 0.5, d), r * 0.68, ht * 0.46, r * 0.68, 10, 0.25);
}

export const mapped = (room: HeroWindow['room'], seed: number, lit: number, o: Partial<HeroWindow> = {}): HeroWindow =>
  ({ room, seed, lit, kelvin: 3600, depth: 8, reflect: 0.4, tint: SMOKE, mullion: false, grade: { gain: 0.7, chroma: 0.3, steady: 0.4 }, ...o });

/** Run of glazing with modelled mullions. */
export function glaze(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow, o: { bay?: number; rows?: number[]; frame?: HeroSurface; per?: number; cheap?: boolean; door?: number; vary?: number } = {}) {
  const W = s1 - s0; if (W < 0.1) return;
  const n = Math.max(1, Math.round(W / (o.bay ?? 1.8))), bw = W / n, ys = [h0, ...(o.rows ?? []), h1];
  if (!k.near || o.cheap) {
    const per = o.per ?? 3;
    if (o.vary) {
      const R = new Rng((w.seed ?? 1) * 13 + 7);
      for (let i = 0; i < n; i += per) {
        const c = Math.min(per, n - i);
        k.pane(f, s0 + i * bw, h0, s0 + (i + c) * bw, h1, d, { ...w, lit: R.chance(o.vary) ? w.lit : 0, seed: (w.seed ?? 1) * 17 + i, bars: [c, ys.length - 1], frameColor: o.frame?.tint ?? '#2c3236', grade: { ...w.grade, bar: 0.07 } });
      }
      return;
    }
    k.pane(f, s0, h0, s1, h1, d, { ...w, bars: [n, ys.length - 1], frameColor: o.frame?.tint ?? '#2c3236', grade: { ...w.grade, bar: 0.07 } });
    return;
  }
  const per = o.per ?? 3, R = new Rng((w.seed ?? 1) * 13 + 7);
  for (let i = 0; i < n; i += per) {
    const c = Math.min(per, n - i), lv = o.vary ? (R.chance(o.vary) ? w.lit : 0) : w.lit, seed = (w.seed ?? 1) * 17 + i;
    for (let j = 0; j < c; j++) for (let y = 0; y + 1 < ys.length; y++)
      k.pane(f, s0 + (i + j) * bw, ys[y], s0 + (i + j + 1) * bw, ys[y + 1], d, { ...w, lit: lv, seed, crop: [j / c, (ys[y] - h0) / (h1 - h0), (j + 1) / c, (ys[y + 1] - h0) / (h1 - h0)] });
  }
  k.use(o.frame ?? M.mull);
  for (let i = 0; i <= n; i++) { const c = Math.min(s1 - 0.03, Math.max(s0 + 0.03, s0 + i * bw)); k.box(f, c - 0.03, h0, d, c + 0.03, h1, d + 0.06, 13); }
  for (const y of ys) k.box(f, s0, Math.max(h0, y - 0.03), d, s1, Math.min(h1, y + 0.03), d + 0.05, 49);
  if (o.door !== undefined) door(k, f, o.door, h0, d);
}
export function door(k: Kit, f: HeroFrame, c: number, h0: number, d: number, m: HeroSurface = M.steel) {
  if (!k.near) return;
  k.use(m);
  for (const o of [-1.1, 0, 1.1]) k.box(f, c + o - 0.04, h0, d, c + o + 0.04, h0 + 2.45, d + 0.08, 13);
  k.box(f, c - 1.2, h0 + 2.45, d, c + 1.2, h0 + 2.62, d + 0.16, 61);
  for (const o of [-0.15, 0.15]) k.box(f, c + o - 0.015, h0 + 0.8, d + 0.08, c + o + 0.015, h0 + 1.7, d + 0.12, 61);
}

/** Wall of modelled cassettes, each set at its own slight depth and tone; plain jointed wall further off. */
export function cassettes(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, m: HeroSurface, pw = 1.5, ph = 1.2) {
  const W = s1 - s0, H = h1 - h0; if (W < 0.05 || H < 0.05) return;
  k.use(m);
  if (!k.near) { k.rect(f, s0, h0, s1, h1, d); return; }
  const nx = Math.max(1, Math.round(W / pw)), ny = Math.max(1, Math.round(H / ph)), w = W / nx, h = H / ny;
  const tones = [0.9, 1, 1.08].map((t) => vary(m, t));
  k.use({ ...m, sculpt: undefined, ao: 0.4, tint: '#1c1a1a' }); k.rect(f, s0, h0, s1, h1, d - 0.06);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const q = hash(i, j, s0), o = d - 0.015 * hash(j, i, h0);
    k.use(tones[Math.floor(q * 3)]);
    k.box(f, s0 + i * w + 0.012, h0 + j * h + 0.012, d - 0.06, s0 + (i + 1) * w - 0.012, h0 + (j + 1) * h - 0.012, o, 61);
  }
}
