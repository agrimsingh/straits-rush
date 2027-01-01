// Parts shared by every unit of the row.
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { F, OUTB, ROW, shift } from './kit';
import type { Hole, Kit } from './kit';
import { C, M, PT, R, clay, vary } from './look';
import { ARC, BACK, HU, U, WELL, mid } from './plan';
import { WALK, ac, firebreak, gable, pipe, walkway } from './props';

export const home = (seed: number, lit = 0, blind = 0.3): HeroWindow => ({ room: 'home', lit, kelvin: 2900 + (seed % 5) * 150, blind: +(blind + ((seed * 0.37) % 0.2)).toFixed(2), seed, reflect: 0.45 });
export const worn = (w: HeroSurface, wear = 0.6): HeroSurface => ({ ...w, wear });

/** Square pier with a grimier foot. */
export function pier(k: Kit, s0: number, s1: number, top: number, wall: HeroSurface, back = -0.5, front = 0.03) {
  k.use(worn(wall, 0.45)); k.bevel(ROW, s0, -0.3, back, s1, top, front, 0.03, 15);
}

/** Five-foot way of one unit with its ceiling lamp. */
export function arcade(k: Kit, i: number, col: Hex, pw: number, floor: HeroSurface = M.walk, ceil: HeroSurface = M.soffit) {
  const top = HU[i].open;
  walkway(k, ROW, U[i], U[i + 1], ARC, top, floor, ceil);
  for (const e of [-0.9, 0.9]) {
    k.use(C('#c8c6c0')); k.flat(ROW, mid(i) + e - 0.14, -1.54, mid(i) + e + 0.14, -1.26, top - 0.01, true);
    k.use(M.lamp); k.flat(ROW, mid(i) + e - 0.09, -1.49, mid(i) + e + 0.09, -1.31, top - 0.02, true);
  }
  k.light(k.p(ROW, mid(i), top - 0.5, -1.4), col, pw, 5.5);
}

/** Shopfront wall at the back of the arcade. Returns its frame. */
export function front(k: Kit, a: number, b: number, top: number, wall: HeroSurface, holes: Hole[], dep = 0.15): HeroFrame {
  const g = shift(ROW, 0, -ARC);
  k.use(worn(wall, 0.35)); k.wall(g, a, 0, b, top, 0, holes);
  k.use(wall); for (const [p, q, r, t] of holes) k.reveal(g, p, Math.max(q, WALK), r, t, -dep, 0);
  return g;
}

/** Solid door in an opening. */
export function door(k: Kit, g: HeroFrame, [p, , r, t]: Hole, surf: HeroSurface, d = -0.15, glazed?: HeroSurface) {
  k.use(glazed ?? { ...surf, ao: 0.8 }); k.rect(g, p, WALK, r, t, d);
  k.use(surf); k.box(g, p, WALK, d, p + 0.12, t, d + 0.05, 9); k.box(g, r - 0.12, WALK, d, r, t, d + 0.05, 5);
  k.box(g, p + 0.12, WALK, d, r - 0.12, 0.4, d + 0.05, 17); k.box(g, p + 0.12, t - 0.12, d, r - 0.12, t, d + 0.05, 33);
  if (!glazed) for (const [y0, y1] of [[0.5, 1.1], [1.3, t - 0.25]]) k.box(g, p + 0.2, y0, d, r - 0.2, y1, d + 0.03, OUTB);
  k.use(M.alu); k.box(g, r - 0.2, 0.95, d + 0.05, r - 0.16, 1.4, d + 0.1, 63);
}

/** Raised plaster ornament: a boss ringed by petals. */
export function relief(k: Kit, f: HeroFrame, s: number, h: number, z: number, d: number, surf: HeroSurface) {
  k.use(surf); k.blob(k.p(f, s, h, d), z * 0.17, z * 0.17, 0.05, 8, 0, Math.atan2(f.t[1], f.t[0]));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 6.2832 + 0.4, c = Math.cos(a), n = Math.sin(a), L = i % 2 ? 0.4 : 0.52;
    const Q = (r: number, w: number): [number, number] => [s + (c * r - n * w) * z, h + (n * r + c * w) * z];
    k.slab(f, [Q(0.17, 0), Q(0.3, -0.1), Q(L, 0), Q(0.3, 0.1)], d, d + (i % 2 ? 0.025 : 0.04));
  }
}

/** Round double-sided projecting sign. */
export function disc(k: Kit, f: HeroFrame, s: number, h: number, r: number, tile: string, glow: number, edge: HeroSurface, gap = 0.2) {
  const c = gap + r;
  k.use(M.iron); for (const y of [h - r * 0.5, h + r * 0.5]) k.box(f, s - 0.02, y, 0, s + 0.02, y + 0.04, c, 60);
  k.use(edge); k.rod(k.p(f, s - 0.06, h, c), k.p(f, s + 0.06, h, c), r + 0.03, 18);
  for (const dir of [-1, 1] as const) {
    const g = k.side(f, s + dir * 0.06, c - r, c + r, dir);
    k.use(edge); k.shape(g, k.oval(r, h, r + 0.03, r + 0.03, 18), 0.005);
    k.disc(g, tile, r, h, r - 0.01, 0.015, glow);
  }
}

/** Glazed green-tile canopy over the upper windows, on brackets. */
export function canopy(k: Kit, a: number, b: number, h: number, proj = 0.6) {
  const f = ROW, lo = h - 0.28;
  k.use(clay('#4e5e56')); k.quad(k.p(f, a, lo, proj), k.p(f, b, lo, proj), k.p(f, b, h, 0), k.p(f, a, h, 0));
  if (!k.near) return;
  k.use(C('#3a3e3c')); k.quadT(k.p(f, a, lo - 0.08, proj), k.p(f, b, lo - 0.08, proj), k.p(f, b, h - 0.12, 0), k.p(f, a, h - 0.12, 0), [0, -1, 0]);
  k.rect(f, a, lo - 0.1, b, lo, proj);
  for (const [x, e] of [[a, -1], [b, 1]]) k.polyT([k.p(f, x, lo - 0.1, proj), k.p(f, x, lo, proj), k.p(f, x, h, 0), k.p(f, x, h - 0.12, 0)], [f.t[0] * e, 0, f.t[1] * e]);
  k.use(C('#5a6c62', { rough: 0.5 }));
  for (let x = a + 0.1; x < b - 0.05; x += 0.2) k.rod(k.p(f, x, lo + 0.02, proj + 0.03), k.p(f, x, h + 0.02, 0), 0.05, 4);
  k.use(C('#3a3e3c')); for (let i = 0; i < 4; i++) { const x = a + 0.3 + ((b - a - 0.6) * i) / 3; k.rod(k.p(f, x, h - 0.55, 0), k.p(f, x, lo - 0.1, proj - 0.1), 0.04, 4); }
}

/** Party wall at the ends of the row, following the shared OSM edge. */
export const endWall = (i: 0 | 1): HeroFrame => (i ? F(U[10], 0, U[10] - 0.14, BACK) : F(-0.18, BACK, 0, 0));

/** Body behind the facade: party walls, front roof, air well and rear block. */
export function body(k: Kit, i: number, wall: HeroSurface, side: HeroSurface = R('#d8d6d0', 0.45)) {
  const a = U[i], b = U[i + 1], { open, top, eave, ridge, len, rear, tile } = HU[i], d1 = -len, d2 = d1 - WELL, flat = ridge === eave;
  k.use(side);
  for (const [g, rev] of [[i === 0 ? endWall(0) : F(a, BACK, a, 0), true], [i === 9 ? endWall(1) : F(b, 0, b, BACK), false]] as const) {
    const L = g.len, seg = (p: number, q: number, y0: number, y1: number) => (rev ? k.rect(g, L - q, y0, L - p, y1) : k.rect(g, p, y0, q, y1));
    seg(0, ARC, open, Math.max(eave, flat ? top : 0)); seg(ARC, len, -0.3, Math.max(eave, flat ? top : 0)); seg(len, len + WELL, -0.3, 6.2); seg(len + WELL, L, -0.3, rear);
  }
  const r1 = F(b, d1, a, d1);
  if (flat) {
    k.use(M.roof); k.flat(ROW, a, d1, b, -0.28, eave);
    k.use(side); k.rect(r1, 0, 3.6, r1.len, top);
    if (top > eave) { k.rect(ROW, a, eave, b, top, d1 + 0.25); for (const [x, dir] of [[a + 0.25, 1], [b - 0.25, -1]] as const) { const g = k.side(ROW, x, d1, 0, dir); k.rect(g, 0, eave, g.len, top); } }
    k.use(M.ac); k.box(ROW, a + 1, eave, -9, a + 2.6, eave + 0.8, -8);
  } else {
    gable(k, ROW, a, b, i === 8 ? 0.4 : -0.28, d1, eave, ridge, side, tile, i >= 4);
    k.use(M.rear); k.rect(r1, 0, 3.6, r1.len, eave);
    if (i === 1 || (i > 5 && i < 8)) firebreak(k, ROW, a, -0.28, d1, eave, ridge, M.party, 0.3);
  }
  if (top > eave && i !== 8) { k.use(wall); k.quad(k.p(ROW, b, eave - 0.2, -0.28), k.p(ROW, a, eave - 0.2, -0.28), k.p(ROW, a, top, -0.28), k.p(ROW, b, top, -0.28)); }
  k.use(M.roof); k.flat(ROW, a, d2, b, d1, 3.6);
  k.use(M.rear); k.rect(ROW, a, 3.6, b, rear, d2);
  k.pane(ROW, a + 1.2, 4.6, b - 1.2, 6.0, d2 + 0.02, { ...home(700 + i, i === 6 ? 0.3 : 0), bars: [3, 2] });
  k.pane(r1, 1.0, 5.0, 2.6, 6.4, 0.02, { ...home(720 + i), bars: [2, 2] });
  if (eave > 12) k.pane(r1, 1.2, 9.0, r1.len - 1.2, 10.6, 0.02, { ...home(740 + i), bars: [3, 2] });
  if (i % 3 === 1) ac(k, r1, 3.6, 4.4);
  gable(k, ROW, a, b, d2 - 0.1, BACK, rear, rear + 1.7, M.rear, tile, false);
}

/** Rear walls on the back lane. */
export function rear(k: Kit) {
  const g = F(U[10], BACK, U[0], BACK), at = (u: number) => U[10] - u;
  for (let i = 0; i < 10; i++) {
    const t = HU[i].rear, p = at(U[i + 1]), q = at(U[i]), s = (p + q) / 2;
    const rw = vary(M.rear, i); k.use(rw); k.rect(g, p, -0.3, q, t);
    k.use(PT(i % 2 ? '#5a6a60' : '#8a8a84')); k.box(g, s - 0.6, 0, 0, s + 0.6, 2.3, 0.05);
    k.pane(g, s - 0.8, 4.5, s + 0.8, 5.9, 0.02, { ...home(500 + i, i === 3 ? 0.35 : 0), bars: [2, 2] });
    if (t > 9) k.pane(g, s - 0.8, 8.0, s + 0.8, 9.4, 0.02, { ...home(600 + i), bars: [2, 2] });
    if (i % 3 === 1) ac(k, g, s + 1.5, 3.2 + (i % 2) * 0.3);
    if (i % 2 === 0) pipe(k, g, p + 0.3, 0, t, C('#9a9890'));
  }
}
