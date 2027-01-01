// Arcade and interior furniture, authored once and placed many times.
import type { Hex, Vec3 } from '../../../core/types';
import { LOCAL as F } from '../../api';
import type { HeroFrame, HeroModule, HeroSurface } from '../../api';
import type { Kit } from './kit';
import { C, cloth, inner, lamp, M, paint, wood } from './look';

const mat = (ind: boolean, c: Hex, kind: 'paint' | 'timber' | 'fabric' = 'paint'): HeroSurface =>
  ind ? inner(kind, c, 0.05) : kind === 'timber' ? wood(c) : kind === 'fabric' ? cloth(c, 0.1) : paint(c, { rough: 0.6, wear: 0.1 });

/** Curved back of a chair facing +d. */
function back(q: Kit, span: number, y0: number, y1: number, drop: number, r0: number, lean: number, th: number, N = 6) {
  const row = (i: number, inset: number): Vec3[] => Array.from({ length: N + 1 }, (_, j) => {
    const a = -span + (2 * span * j) / N, e = Math.abs(a) / span, y = i ? y1 - drop * e * e : y0, r = r0 + (y - 0.45) * lean - inset;
    return [Math.sin(a) * r, y, -Math.cos(a) * r];
  });
  q.grid([row(0, 0), row(1, 0)], [0, 0, -1], false);
  q.grid([row(1, 0), row(1, th), row(0, th)], [0, 0.2, 1], false);
}

/** Rattan bistro chair with a hoop back, facing +d. */
export function rattan(k: Kit): HeroModule {
  return k.mod('rattan', (q) => {
    q.use({ ...cloth('#b4aea6', 0.1), bounce: 0.4, joints: [0.03, 0.03, 0.01, 0.35] });
    q.turn(0, 0, [[0.001, 0.43], [0.23, 0.43], [0.23, 0.46], [0.001, 0.47]], 10);
    back(q, 1.2, 0.54, 0.92, 0.18, 0.22, 0.25, 0.025, 7);
    q.use(paint('#a09a92', { rough: 0.7, bounce: 0.4 }));
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) q.rod([x * 0.23, 0, z * 0.23], [x * 0.15, 0.44, z * 0.15], 0.022, 4);
    for (const x of [-1, 1]) {
      q.rod([x * 0.15, 0.44, -0.13], [x * 0.25, 0.76, -0.12], 0.02, 4);
      q.rod([x * 0.24, 0.66, -0.11], [x * 0.25, 0.63, 0.15], 0.018, 4); q.rod([x * 0.25, 0.63, 0.15], [x * 0.16, 0.45, 0.13], 0.018, 4);
      q.rod([x * 0.2, 0.18, -0.2], [x * 0.2, 0.18, 0.2], 0.015, 3); q.rod([-0.2, 0.18, x * 0.2], [0.2, 0.18, x * 0.2], 0.015, 3);
    }
    // Hoop along the top of the back.
    const hoop = (j: number): Vec3 => { const a = -1.2 + (2.4 * j) / 6, e = Math.abs(a) / 1.2, y = 0.92 - 0.18 * e * e, r = 0.21 + (y - 0.45) * 0.25; return [Math.sin(a) * r, y, -Math.cos(a) * r]; };
    for (let j = 0; j < 6; j++) q.rod(hoop(j), hoop(j + 1), 0.02, 3);
  });
}

/** Upholstered tub chair facing +d. */
export function tub(k: Kit, c: Hex): HeroModule {
  return k.mod(`tub${c}`, (q) => {
    q.use(mat(true, c, 'fabric'));
    q.turn(0, 0, [[0.27, 0.12], [0.27, 0.42], [0.24, 0.47], [0.001, 0.48]], 8);
    back(q, 2.0, 0.4, 0.9, 0.28, 0.28, 0.12, 0.07, 7);
    q.use(mat(true, '#3a241c', 'timber')); q.turn(0, 0, [[0.25, 0], [0.27, 0.12]], 8);
  });
}

/** Round timber top on a white splayed pedestal. */
export function bistro(k: Kit, v = 0): HeroModule {
  return k.mod(`bistro${v}`, (q) => {
    q.use({ ...wood('#8e6848'), bounce: 0.35 }); q.turn(0, 0, [[0.001, 0.71], [0.4, 0.71], [0.41, 0.75], [0.001, 0.75]], 14);
    q.use(paint('#dcd8d0')); q.cyl(0, 0, 0.035, 0.25, 0.71, 6, 0.035, false);
    for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.6; q.rod([Math.cos(a) * 0.26, 0, Math.sin(a) * 0.26], [0, 0.32, 0], 0.02, 4); }
    if (v === 0) { q.use(paint('#e8e4dc')); for (const x of [-0.2, 0.2]) q.turn(x, 0.05, [[0.1, 0.768], [0.001, 0.758]], 8); q.use(paint('#b8c0bc', { rough: 0.2 })); q.cyl(0.12, 0.2, 0.03, 0.75, 0.86, 6, 0.035); }
    else { q.use(lamp('#ffb060', 1.3)); q.cyl(0, 0, 0.04, 0.75, 0.84, 6); q.use(paint('#4a2a20')); q.box(F, 0.12, 0.75, -0.1, 0.28, 0.77, 0.12, 31); }
  });
}

/** Dining table with a table lamp, laid for two. */
export function dining(k: Kit, top: Hex, v = 0): HeroModule {
  return k.mod(`dining${top}${v}`, (q) => {
    q.use(mat(true, '#2e2420')); q.cyl(0, 0, 0.04, 0, 0.72, 4, 0.04, false);
    q.use(mat(true, top, v ? 'fabric' : 'timber'));
    if (v) q.turn(0, 0, [[0.5, 0.5], [0.46, 0.75], [0.001, 0.76]], 10); else q.box(F, -0.4, 0.71, -0.4, 0.4, 0.76, 0.4, 63);
    q.use(mat(true, '#ece8e0')); for (const z of [-0.25, 0.25]) q.turn(0, z, [[0.12, 0.775], [0.001, 0.765]], 7);
    q.use(mat(true, '#a88a50')); q.cyl(0.1, 0, 0.015, 0.76, 0.98, 4, 0.015, false);
    q.use({ ...lamp(C.warm, 1.3, '#e8d8b8'), indoor: 1 }); q.turn(0.1, 0, [[0.09, 0.95], [0.05, 1.08], [0.001, 1.09]], 7);
  });
}

/** A table with chairs, each nudged a little out of line. */
export function setting(k: Kit, f: HeroFrame, s: number, h: number, d: number, top: HeroModule, seat: HeroModule, n = 2, turn = 0, gap = 0.62) {
  const r = k.rng;
  k.place(top, f, s, h, d, turn + r.range(-0.06, 0.06));
  for (let i = 0; i < n; i++) {
    const a = turn + (i * Math.PI * 2) / n + r.range(-0.08, 0.08), g = gap + r.range(-0.04, 0.08);
    const ox = -Math.sin(a) * g, oz = Math.cos(a) * g;
    const x = f.o[0] + f.t[0] * s + f.n[0] * d + f.t[0] * ox - f.t[1] * oz, z = f.o[1] + f.t[1] * s + f.n[1] * d + f.t[1] * ox + f.t[0] * oz;
    k.place(seat, { o: [x, z], t: f.t, n: [-f.t[1], f.t[0]], len: 1 }, 0, h, 0, a + Math.PI + r.range(-0.2, 0.2));
  }
}

const cord = (k: Kit, f: HeroFrame, s: number, d: number, h0: number, h1: number) => { k.use(M.iron); k.post(f, s, d, 0.012, h0, h1, 3, 0.012, false); };

/** Glass bell lantern hung on three chains. `h` is its rim. */
export function bell(k: Kit, f: HeroFrame, s: number, h: number, d: number, top: number, red = false) {
  const m = k.mod(`bell${+red}`, (q) => {
    const prof: [number, number][] = [[0.001, -0.32], [0.08, -0.28], [0.13, -0.18], [0.15, -0.08], [0.15, 0]];
    q.use(red ? { mat: 'paint', tint: '#a8322a', glow: 1.4, glowColor: '#ff4a2a', rough: 0.25, indoor: 0.3 } : { mat: 'glass-clear', tint: '#e0d6c4', rough: 0.1, frost: 0.15 });
    q.turn(0, 0, prof, 10);
    q.use(M.iron); q.turn(0, 0, [[0.15, -0.01], [0.165, 0], [0.165, 0.035], [0.15, 0.035]], 10);
    q.turn(0, 0, [[0.001, -0.38], [0.03, -0.34], [0.02, -0.31]], 5);
    for (let i = 0; i < 3; i++) { const a = i * 2.094; q.rod([Math.cos(a) * 0.15, 0.03, Math.sin(a) * 0.15], [0, 0.35, 0], 0.01, 3); }
    if (red) return;
    for (let i = 0; i < 4; i++) {
      const a = i * 1.5708 + 0.4, P = (r: number, y: number): Vec3 => [Math.cos(a) * r, y, Math.sin(a) * r];
      q.rod(P(0.155, 0), P(0.135, -0.18), 0.008, 3); q.rod(P(0.135, -0.18), P(0.02, -0.32), 0.008, 3);
    }
    q.rod([0, 0, 0], [0, -0.2, 0], 0.012, 3);
    q.use(lamp('#ffd098', 2.4, '#e8dcc4'));
    for (let i = 0; i < 3; i++) { const a = i * 2.094; q.turn(Math.cos(a) * 0.06, Math.sin(a) * 0.06, [[0.001, -0.21], [0.025, -0.18], [0.02, -0.1], [0.001, -0.07]], 5); }
  });
  k.place(m, f, s, h, d); cord(k, f, s, d, h + 0.34, top);
}

/** Broad alabaster bowl pendant. */
export function bowl(k: Kit, f: HeroFrame, s: number, h: number, d: number, top: number, sc = 1) {
  const m = k.mod('bowl', (q) => {
    q.use({ ...lamp(C.warm, 1.3, '#e8d4b0'), indoor: 1 }); q.turn(0, 0, [[0.001, -0.2], [0.25, -0.15], [0.42, -0.06], [0.48, 0]], 14);
    q.use(inner('bronze', '#8a6a40', 0.05)); q.turn(0, 0, [[0.48, -0.01], [0.5, 0], [0.5, 0.05], [0.001, 0.05]], 14);
    for (let i = 0; i < 3; i++) { const a = i * 2.094; q.rod([Math.cos(a) * 0.46, 0.04, Math.sin(a) * 0.46], [0, 0.5, 0], 0.012, 3); }
  });
  k.place(m, f, s, h, d, 0, sc); cord(k, f, s, d, h + 0.48 * sc, top);
}

/** Pleated drum shade. */
export function drum(k: Kit, f: HeroFrame, s: number, h: number, d: number, top: number) {
  const m = k.mod('drum', (q) => {
    q.use({ ...lamp(C.warm, 1.1, '#e6d8c0'), indoor: 1 }); q.turn(0, 0, [[0.001, 0.02], [0.26, 0], [0.2, 0.3], [0.001, 0.3]], 10);
  });
  k.place(m, f, s, h, d); cord(k, f, s, d, h + 0.3, top);
}

/** Small two-sided leaves scattered over an ellipsoid, so foliage keeps a broken outline. */
function leaves(q: Kit, c: Vec3, r: Vec3, n: number, size: number, tones: Hex[]) {
  const R = q.rng, per = Math.ceil(n / tones.length);
  for (const t of tones) {
    q.use(paint(t, { rough: 0.75, wear: 0, bounce: 0.3, weather: 0 }));
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: [number, number][] = [], idx: number[] = [];
    for (let i = 0; i < per; i++) {
      const y = R.range(-0.9, 1), a = R.range(0, 6.283), h = Math.sqrt(1 - y * y), d = R.range(0.75, 1.05);
      const o: Vec3 = [Math.cos(a) * h, y, Math.sin(a) * h], p: Vec3 = [c[0] + o[0] * r[0] * d, c[1] + o[1] * r[1] * d, c[2] + o[2] * r[2] * d];
      const L = size * R.range(0.7, 1.3), b = a + R.range(-1, 1), up = R.range(-0.4, 0.8), cb = Math.cos(b), sb = Math.sin(b);
      const m: Vec3 = [p[0] + cb * L * 0.5, p[1] + up * L * 0.5, p[2] + sb * L * 0.5], w = L * 0.4, tw = R.range(-1, 1) * w, v = pos.length;
      pos.push(p, [m[0] - sb * w, m[1] + tw, m[2] + cb * w], [p[0] + cb * L, p[1] + up * L, p[2] + sb * L], [m[0] + sb * w, m[1] - tw, m[2] - cb * w]);
      const N: Vec3 = [o[0] * 0.8, o[1] * 0.6 + 0.4, o[2] * 0.8], l = Math.hypot(...N);
      for (let j = 0; j < 4; j++) { nn.push([N[0] / l, N[1] / l, N[2] / l]); uv.push([j * 0.05, 0]); }
      idx.push(v, v + 1, v + 2, v, v + 2, v + 3, v, v + 2, v + 1, v, v + 3, v + 2);
    }
    q.m.raw(pos, nn, uv, idx);
  }
}
const GREENS: Hex[] = ['#34482a', '#42582f', '#52683a'];

/** Clipped topiary in a cream pot. */
export function topiary(k: Kit, f: HeroFrame, s: number, h: number, d: number, sc = 1) {
  const m = k.mod('topiary', (q) => {
    q.use(paint('#d4ccbc', { wear: 0.25, rough: 0.7, bounce: 0.3 })); q.turn(0, 0, [[0.2, 0], [0.29, 0.08], [0.33, 0.3], [0.31, 0.6], [0.28, 0.62]], 14);
    q.use(paint('#3a3028', { rough: 0.95 })); q.turn(0, 0, [[0.28, 0.59], [0.001, 0.59]], 10);
    q.use(wood('#4a3a2c')); q.cyl(0, 0, 0.03, 0.58, 0.85, 5, 0.03, false);
    q.use({ mat: 'foliage', tint: '#2a3a20', scale: 0.5, rough: 0.9 });
    q.blob([0, 1.2, 0], 0.25, 0.45, 0.25, 8, 0.2); q.blob([0, 1.8, 0], 0.16, 0.35, 0.16, 6, 0.2);
    leaves(q, [0, 1.2, 0], [0.29, 0.5, 0.29], 120, 0.15, GREENS); leaves(q, [0, 1.8, 0], [0.19, 0.4, 0.19], 70, 0.13, GREENS);
  });
  k.place(m, f, s, h, d, s, sc);
}

/** Loose shrub in a square planter. */
export function shrub(k: Kit, f: HeroFrame, s: number, h: number, d: number) {
  const m = k.mod('shrub', (q) => {
    q.use(paint('#cfc6b6', { wear: 0.25, bounce: 0.3 })); q.box(F, -0.24, 0, -0.24, 0.24, 0.5, 0.24, 15);
    q.use(paint('#3a3028', { rough: 0.95 })); q.floor(F, -0.24, -0.24, 0.24, 0.24, 0.5);
    const tips: Vec3[] = [[0.24, 1.1, 0.1], [-0.22, 1.2, -0.1], [0.02, 1.38, 0.05], [-0.05, 1.0, 0.26], [0.1, 1.05, -0.26]];
    q.use(wood('#5a4a3a')); for (const t of tips) q.rod([0, 0.5, 0], t, 0.015, 3);
    for (const t of tips) leaves(q, t, [0.22, 0.18, 0.22], 45, 0.16, ['#3e562c', '#4e6836', '#5e7640']);
  });
  k.place(m, f, s, h, d, s);
}

export function stool(k: Kit): HeroModule {
  return k.mod('stool', (q) => {
    q.use(mat(true, '#7a2a24', 'fabric')); q.turn(0, 0, [[0.001, 0.72], [0.19, 0.72], [0.19, 0.8], [0.001, 0.82]], 8);
    q.use(mat(true, '#8a6a40')); q.cyl(0, 0, 0.03, 0, 0.72, 4, 0.03, false); q.cyl(0, 0, 0.18, 0, 0.04, 6, 0.05, false);
  });
}
