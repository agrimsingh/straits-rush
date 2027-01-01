// Lettering, the emblem and small fittings of Great Eastern Centre.
import { Rng } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { frameOn, LOCAL } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import { GLYPHS, LION, MANE } from './glyphs';
import type { Hole, Kit } from './kit';
import { C, lamp, M } from './look';

export const out = (f: HeroFrame, k = 1): Vec3 => [f.n[0] * k, 0, f.n[1] * k];
export const xz = (f: HeroFrame, s: number, d: number): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
/** Frame perpendicular to f at s, covering d..d+len; faces +s when dir > 0. */
export const across = (f: HeroFrame, s: number, d: number, len: number, dir: number): HeroFrame =>
  dir > 0 ? frameOn(xz(f, s, d + len), xz(f, s, d)) : frameOn(xz(f, s, d), xz(f, s, d + len));

let seedN = 1;
export const reseed = () => { seedN = 1; };
export const rnd = () => new Rng(seedN++ * 977 + 2002);

const pts = (q: number[], x: (v: number) => number, y: (v: number) => number): [number, number][] => {
  const r: [number, number][] = []; for (let i = 0; i < q.length; i += 2) r.push([x(q[i]), y(q[i + 1])]); return r;
};

/** Raised shape with holes; outer contour counter-clockwise. */
export function raised(k: Kit, f: HeroFrame, rings: [number, number][][], d0: number, d1: number, sides = true) {
  k.fill(f, rings[0], d1, rings.slice(1));
  if (!sides) return;
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length];
    k.quad(k.p(f, a[0], a[1], d0), k.p(f, b[0], b[1], d0), k.p(f, b[0], b[1], d1), k.p(f, a[0], a[1], d1));
  }
}

const CAP: Record<string, number> = { bold: 714, sans: 700 };
/** Raised letters from x, baseline h, stretched to `width`. */
export function letters(k: Kit, f: HeroFrame, face: 'bold' | 'sans', t: string, x: number, h: number, cap: number, width: number, d0: number, d1: number, sides = true, even = false) {
  const G = GLYPHS[face], u = cap / CAP[face];
  const adv = (c: string) => (c === ' ' ? 280 : G[c][0]);
  let nat = 0; for (const c of t) nat += adv(c) * u;
  const ux = even ? u : (u * width) / nat, gap = even ? (width - nat) / (t.length - 1) : 0;
  let pen = x;
  for (const c of t) {
    const g = G[c];
    if (g) for (const grp of g[1]) raised(k, f, grp.map((q) => pts(q, (v) => pen + v * ux, (v) => h + v * u)), d0, d1, sides);
    pen += adv(c) * ux + gap;
  }
}

export function lion(k: Kit, f: HeroFrame, x: number, h: number, size: number, d0: number, d1: number, body: HeroSurface, mane: HeroSurface | null, sides = true, wide = 0.84) {
  const u = size / 1000, X = (v: number) => x + v * u * wide, Y = (v: number) => h + v * u;
  k.use(body); raised(k, f, [pts(LION, X, Y)], d0, d1, sides);
  if (mane) { k.use(mane); for (const q of MANE) k.fill(f, pts(q, X, Y), d1 + 0.012); }
}

export const LOGO_ASPECT = 2.9;
/** The "Great Eastern" lock-up. (x, h) is its bottom-left; it is LOGO_ASPECT times as wide as `H`. */
export function logo(k: Kit, f: HeroFrame, x: number, h: number, H: number, d: number, mono?: HeroSurface, cheap = false) {
  const dep = H * 0.12, sides = k.near && !cheap, sub = mono ?? M.sub;
  lion(k, f, x, h + H * 0.03, H * 0.95, d, d + dep, mono ?? M.red, mono || k.far ? null : M.mane, sides);
  const tx = x + H * 1.2, tw = H * 1.7;
  k.use(mono ?? M.blue);
  if (k.far) {
    // Distant stand-in: one block per word.
    k.rect(f, tx, h + H * 0.62, tx + tw * 0.72, h + H * 0.92, d + dep); k.rect(f, tx, h + H * 0.24, tx + tw, h + H * 0.52, d + dep);
    return;
  }
  letters(k, f, 'bold', 'Great', tx, h + H * 0.6, H * 0.39, tw * 0.73, d, d + dep, sides);
  letters(k, f, 'bold', 'Eastern', tx, h + H * 0.23, H * 0.36, tw, d, d + dep, sides);
  if (k.near) { k.use(sub); letters(k, f, 'sans', 'An OCBC Company', tx + H * 0.03, h + H * 0.04, H * 0.12, tw * 0.97, d, d + dep * 0.6, false); }
}

/** Splayed reveal around an opening: `w` wide on the face and `dep` deep. */
export function splay(k: Kit, f: HeroFrame, [s0, h0, s1, h1]: Hole, d: number, w: number, dep: number) {
  const o = [[s0 - w, h0 - w], [s1 + w, h0 - w], [s1 + w, h1 + w], [s0 - w, h1 + w]], i = [[s0, h0], [s1, h0], [s1, h1], [s0, h1]];
  for (let j = 0; j < 4; j++) {
    const n = (j + 1) % 4;
    k.quad(k.p(f, o[j][0], o[j][1], d), k.p(f, o[n][0], o[n][1], d), k.p(f, i[n][0], i[n][1], d - dep), k.p(f, i[j][0], i[j][1], d - dep));
  }
}

/** Small pyramid boss on the stone courses. */
export function boss(k: Kit, f: HeroFrame, s: number, h: number, d = 0) {
  if (!k.near) return;
  const m = k.mod('boss', (q) => {
    const r = 0.18, L = LOCAL, tip = q.p(L, 0, 0, 0.2);
    q.use(M.trim); q.box(L, -r - 0.03, -r - 0.03, 0, r + 0.03, r + 0.03, 0.04, 61);
    const c = [q.p(L, -r, -r, 0.04), q.p(L, r, -r, 0.04), q.p(L, r, r, 0.04), q.p(L, -r, r, 0.04)];
    for (let i = 0; i < 4; i++) q.m.poly([c[i], c[(i + 1) % 4], tip]);
  });
  k.put(m, f, s, h, d);
}

/** Wall lantern on a pier. */
export function sconce(k: Kit, f: HeroFrame, s: number, h: number, d = 0) {
  if (!k.near) return;
  const m = k.mod('sconce', (q) => {
    const L = LOCAL;
    q.use(M.bronze); q.box(L, -0.1, -0.25, 0, 0.1, 0.25, 0.04, 61); q.box(L, -0.03, -0.05, 0.04, 0.03, 0.02, 0.14, 61);
    q.box(L, -0.11, 0.16, 0.1, 0.11, 0.22, 0.32, 63); q.box(L, -0.1, -0.2, 0.11, 0.1, -0.16, 0.31, 63);
    q.use(lamp(C.warm, 1.6, '#d8d2c4')); q.box(L, -0.08, -0.16, 0.13, 0.08, 0.16, 0.29, 15);
  });
  k.put(m, f, s, h, d);
}

/** Downlight in a soffit. */
export function down(k: Kit, f: HeroFrame, s: number, h: number, d: number, c: Hex = C.warm) {
  if (!k.near) return;
  k.use(lamp(c, 1.8)); k.floor(f, s - 0.1, d - 0.1, s + 0.1, d + 0.1, h - 0.01, true);
}

export function contact(k: Kit, f: HeroFrame, s: number, d: number, r: number, h: number, a = 0.5) {
  if (!k.near) return;
  k.use({ mat: 'glass-clear', contact: [a, 0.45] }); k.floor(f, s - r, d - r, s + r, d + r, h + 0.012);
}

/** Rectangular raised frame around an opening. */
export function surround(k: Kit, f: HeroFrame, [s0, h0, s1, h1]: Hole, d: number, w: number, o: number, cheap = false) {
  if (k.far) return;
  const a = cheap ? 0 : 12, b = cheap ? 32 : 48;
  k.box(f, s0 - w, h0 - w, d, s0, h1 + w, d + o, 1 | a | b); k.box(f, s1, h0 - w, d, s1 + w, h1 + w, d + o, 1 | a | b);
  k.box(f, s0, h1, d, s1, h1 + w, d + o, 1 | b); k.box(f, s0, h0 - w, d, s1, h0, d + o, 1 | b);
}

/** Horizontal louvre blades over a dark backing. */
export function louvres(k: Kit, f: HeroFrame, [s0, h0, s1, h1]: Hole, d: number, pitch = 0.3, m: HeroSurface = M.louvre) {
  k.use(k.near ? M.void : { mat: 'louvre', tint: '#5e5a56', rough: 0.6 }); k.rect(f, s0, h0, s1, h1, d - (k.near ? 0.25 : 0));
  if (!k.near) return;
  k.use(m);
  const n = Math.max(2, Math.round((h1 - h0) / pitch)), p = (h1 - h0) / n;
  for (let i = 0; i < n; i++) {
    const y = h0 + i * p;
    k.quad(k.p(f, s0, y + 0.02, d), k.p(f, s1, y + 0.02, d), k.p(f, s1, y + p, d - 0.22), k.p(f, s0, y + p, d - 0.22));
    k.quad(k.p(f, s0, y + p - 0.02, d - 0.22), k.p(f, s1, y + p - 0.02, d - 0.22), k.p(f, s1, y, d), k.p(f, s0, y, d));
  }
}

/** One 'uv' tile spread over `r` with a rectangular hole. */
export function tileCut(k: Kit, f: HeroFrame, [s0, h0, s1, h1]: Hole, [a, b, c, e]: Hole, d: number) {
  const n = out(f), pos: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
  for (const [p0, q0, p1, q1] of [[s0, h0, s1, b], [s0, e, s1, h1], [s0, b, a, e], [c, b, s1, e]]) {
    const i = pos.length;
    for (const [s, h] of [[p0, q0], [p1, q0], [p1, q1], [p0, q1]]) { pos.push(k.p(f, s, h, d)); uv.push([(s - s0) / (s1 - s0), (h - h0) / (h1 - h0)]); }
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  k.m.raw(pos, pos.map(() => n), uv, idx);
}
