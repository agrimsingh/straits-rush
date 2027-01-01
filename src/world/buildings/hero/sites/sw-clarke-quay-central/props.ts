// Furniture, planting and small fittings.
import { Rng } from '../../../core/geom';
import type { Hex, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { skin, tquad } from './glaze';
import { Kit, turned } from './kit';
import { I, lamp, M, S } from './look';

const fin = (inside: boolean) => (mat: HeroSurface['mat'], t: Hex, o: Partial<HeroSurface> = {}): HeroSurface => (inside ? I(mat, t, { rough: 0.6, ...o }) : S(mat, t, { rough: 0.6, wear: 0.15, ...o }));

/** Chair facing -s when `dir` is 1 (back on the +s side). */
function chair(q: Kit, f: HeroFrame, x: number, z: number, dir: number, seat: HeroSurface, leg: HeroSurface) {
  q.use(seat);
  q.box(f, x - 0.21, 0.43, z - 0.21, x + 0.21, 0.47, z + 0.21, 31);
  const b0 = x + dir * 0.2, b1 = x + dir * 0.27;
  const out: Vec3 = [dir, 0, 0];
  q.quadT(q.p(f, b0, 0.6, z - 0.2), q.p(f, b0, 0.6, z + 0.2), q.p(f, b1, 0.88, z + 0.2), q.p(f, b1, 0.88, z - 0.2), out);
  q.quadT(q.p(f, b0, 0.6, z - 0.2), q.p(f, b0, 0.6, z + 0.2), q.p(f, b1, 0.88, z + 0.2), q.p(f, b1, 0.88, z - 0.2), [-dir, 0, 0]);
  q.use(leg);
  for (const e of [-0.18, 0.18]) {
    q.rod(q.p(f, x - dir * 0.2, 0, z + e), q.p(f, x - dir * 0.17, 0.43, z + e), 0.02, 3);
    q.rod(q.p(f, x + dir * 0.24, 0, z + e), q.p(f, b0, 0.62, z + e), 0.02, 3);
  }
}

const SETS: [Hex, Hex, boolean][] = [['#d8d8d4', '#e2e2de', true], ['#6e5440', '#8a7a64', true], ['#b0a898', '#7a4c3c', true], ['#7c6a58', '#4e5e58', false], ['#b08a68', '#5a4030', false]];

/** Dining set. */
export function table(k: Kit, f: HeroFrame, s: number, h: number, d: number, v: number, inside: boolean, twist = 0) {
  if (!k.near) return;
  const [top, seat, round] = SETS[v % 5], c = fin(inside);
  const mod = k.mod(`table${v % 5}${inside}`, (q, g) => {
    const leg = c('paint', '#34322f');
    q.use(c('timber', top));
    if (round) q.lathe(0, 0, [[0.42, 0.72], [0.42, 0.76]], 8); else q.box(g, -0.4, 0.72, -0.6, 0.4, 0.76, 0.6, 31);
    q.use(leg); q.lathe(0, 0, [[0.25, 0.01], [0.05, 0.05], [0.04, 0.72]], 5);
    const st = c('fabric', seat);
    for (const o of [-1, 1]) for (const z of round ? [0] : [-0.3, 0.3]) chair(q, g, o * 0.68, z, o, st, leg);
  });
  k.place(mod, turned(f, s, d, twist), 0, h);
}

export function stool(k: Kit, f: HeroFrame, s: number, h: number, d: number) {
  const mod = k.mod('stool', (q) => {
    q.use(I('paint', '#34322f')); q.lathe(0, 0, [[0.2, 0.01], [0.03, 0.05], [0.03, 0.7]], 5);
    q.use(I('timber', '#7a5c44')); q.lathe(0, 0, [[0.18, 0.7], [0.18, 0.76]], 6);
  });
  k.place(mod, f, s, h, d);
}

export function pendant(k: Kit, f: HeroFrame, s: number, h: number, top: number, d: number, glow: Hex, v = 0) {
  const brass = v % 2 === 1 && v !== 9;
  const mod = k.mod(`pend${v === 9 ? 9 : v % 2}${glow}`, (q) => {
    q.use(I(brass ? 'bronze' : 'paint', v === 9 ? '#4e6a50' : brass ? '#a08050' : '#3a3632'));
    q.lathe(0, 0, v === 9 ? [[0.3, 0], [0.22, 0.18], [0.04, 0.27]] : brass ? [[0.12, 0], [0.16, 0.14], [0.03, 0.3]] : [[0.24, 0], [0.16, 0.14], [0.04, 0.24]], 6);
    q.use(lamp(glow, 0.9, '#f4e6cc', 1)); q.lathe(0, 0, [[0.01, -0.01], [brass ? 0.1 : 0.2, -0.01]], 6);
  });
  k.place(mod, f, s, h, d);
  k.use(I('paint', '#2a2a2a')); k.box(f, s - 0.012, h + 0.22, d - 0.012, s + 0.012, top, d + 0.012, 5);
}

/** Clump of strap leaves. */
function clump(q: Kit, o: Vec3, n: number, L: number, inside: boolean, wid = 0.09, seg = 2) {
  const r = q.rng;
  for (let i = 0; i < n; i++) {
    const lf = i % 2 ? M.leaf : M.leaf2;
    q.use(inside ? { ...lf, indoor: 1 } : lf);
    const up = r.range(0.2, 1), a = i * 2.4 + r.next();
    q.frond([o[0] + Math.cos(a) * 0.05, o[1], o[2] + Math.sin(a) * 0.05], a, L * (1.0 - up * 0.55), L * wid, L * (0.9 + up * 0.9), L * (1.1 - up * 0.6), seg);
  }
}

export function potPlant(k: Kit, f: HeroFrame, s: number, h: number, d: number, v = 0, inside = false, scale = 1) {
  if (!k.near) return;
  const c = fin(inside);
  const mod = k.mod(`pot${v % 3}${inside}`, (q) => {
    const tall = v % 3 === 2, ph = tall ? 0.55 : 0.42, pr = 0.26;
    q.use(c('plaster', ['#8e5440', '#b8b2a6', '#8a6a54'][v % 3])); q.lathe(0, 0, [[pr * 0.72, 0], [pr * 1.05, ph]], 8);
    q.use(c('soil', '#4a3d30')); q.cyl(0, 0, pr, ph - 0.05, ph - 0.04, 8);
    clump(q, [0, ph - 0.04, 0], tall ? 14 : 10, tall ? 0.9 : 0.6, inside, tall ? 0.18 : 0.3);
  });
  k.place(mod, turned(f, s, d, v * 1.3), 0, h, 0, { scale: [scale, scale, scale] });
}

/** Raised planter with leafy clumps. */
export function planter(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d0: number, d1: number, r: Rng, dense = 1) {
  if (k.far) return;
  k.use(M.concrete); k.bevel(f, s0, h, d0, s1, h + 0.55, d1, 0.06, 31); k.box(f, s0, h, d0, s1, h + 0.55, d1, 2);
  if (!k.near) { k.use(M.hedge); k.box(f, s0 + 0.15, h + 0.55, d0 + 0.15, s1 - 0.15, h + 1.0, d1 - 0.15, 31); return; }
  k.use(M.hedge); k.box(f, s0 + 0.2, h + 0.55, d0 + 0.2, s1 - 0.2, h + 0.9, d1 - 0.2, 31);
  const mods = [0, 1].map((v) => k.mod(`clump${v}`, (q) => clump(q, [0, 0, 0], 8, 0.75 + v * 0.15, false, 0.2)));
  for (let s = s0 + 0.5; s < s1 - 0.3; s += 1.6 / dense) {
    const sc = r.range(0.85, 1.25);
    k.place(r.pick(mods), turned(f, s, (d0 + d1) / 2 + r.range(-0.15, 0.15), r.next() * 6), 0, h + 0.6, 0, { scale: [sc, sc, sc] });
  }
}

export function bin(k: Kit, f: HeroFrame, s: number, h: number, d: number) {
  if (!k.near) return;
  k.place(k.mod('bin', (q) => {
    q.use(M.steel); q.lathe(0, 0, [[0.26, 0], [0.26, 0.85], [0.16, 1.0]], 8);
    q.use(M.dark); q.cyl(0, 0, 0.265, 0.68, 0.8, 8, 0.265, false);
  }), f, s, h, d);
}

/** A-frame menu board. */
export function menuBoard(k: Kit, f: HeroFrame, s: number, h: number, d: number, v: number, twist = 0) {
  if (!k.near) return;
  const mod = k.mod(`menu${v % 8}`, (q, g) => {
    for (const e of [1, -1]) {
      const P = (x: number, y: number, o = 0) => q.p(g, x, y, e * (0.28 - y * 0.25 + o));
      const face = (x0: number, y0: number, x1: number, y1: number, o = 0) => q.quadT(P(x0, y0, o), P(x1, y0, o), P(x1, y1, o), P(x0, y1, o), [0, 0.2, e]);
      q.use(M.timber); face(-0.3, 0.05, 0.3, 1.05);
      const c = (v % 8) % 4, r = Math.floor((v % 8) / 4), x = 0.26 * e;
      q.use(skin(true)); tquad(q, [P(-x, 0.25, 0.01), P(x, 0.25, 0.01), P(x, 0.98, 0.01), P(-x, 0.98, 0.01)], 'menus', c / 4, r / 2, (c + 1) / 4, (r + 1) / 2);
    }
  });
  k.place(mod, turned(f, s, d, twist), 0, h);
}

/** Dome camera under a soffit. */
export function cctv(k: Kit, f: HeroFrame, s: number, h: number, d: number) {
  if (!k.near) return;
  k.place(k.mod('cctv', (q) => {
    q.use(M.white); q.lathe(0, 0, [[0.14, -0.3], [0.14, -0.22], [0.03, 0]], 6);
    q.use(M.dark); q.lathe(0, 0, [[0.04, -0.42], [0.12, -0.3]], 6);
  }), f, s, h, d);
}

/** Wall cabinet with conduit. */
export function cabinet(k: Kit, f: HeroFrame, s: number, h: number, d: number, top: number, red = false) {
  if (!k.near) return;
  k.use(S('paint', red ? '#8e3a32' : '#8e9290', { rough: 0.6, wear: 0.3 })); k.bevel(f, s - 0.4, h + 0.7, d, s + 0.4, h + 1.9, d + 0.22, 0.03, 61);
  k.use(M.dark); k.rect(f, s - 0.01, h + 0.75, s + 0.01, h + 1.85, d + 0.23); k.box(f, s + 0.06, h + 1.2, d + 0.22, s + 0.1, h + 1.4, d + 0.26, 13);
  k.use(M.plant); k.post(f, s - 0.2, d + 0.08, 0.04, h + 1.9, top, 6);
}

export function bench(k: Kit, f: HeroFrame, s: number, h: number, d: number) {
  if (!k.near) return;
  k.place(k.mod('bench', (q, g) => {
    q.use(M.timber); for (let i = 0; i < 4; i++) q.box(g, -1, 0.42, -0.25 + i * 0.13, 1, 0.47, -0.14 + i * 0.13, 31);
    q.use(M.dark); for (const x of [-0.8, 0.8]) q.box(g, x - 0.04, 0, -0.22, x + 0.04, 0.42, 0.22, 15);
  }), f, s, h, d);
}
