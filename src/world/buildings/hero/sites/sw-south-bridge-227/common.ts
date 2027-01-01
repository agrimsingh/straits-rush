// Parts shared by every unit of the row.
import { inner, pierSkin, way } from './art';
import type { Hex, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { F, OUTB, ROW, shift } from './kit';
import type { Hole, Kit } from './kit';
import { cctv } from './detail';
import { C, G, M, PT, R, vary } from './look';
import { ARC, BACK, HU, U, WELL, mid } from './plan';
import { WALK, ac, firebreak, gable, hinge, pipe, walkway } from './props';

export const home = (seed: number, lit = 0, blind = 0.3): HeroWindow => ({ room: 'home', lit, kelvin: 2900 + (seed % 5) * 150, blind: +(blind + ((seed * 0.37) % 0.2)).toFixed(2), seed, reflect: 0.45 });
export const worn = (w: HeroSurface, wear = 0.6): HeroSurface => ({ ...w, wear });

/** A casement leaf swung out from a hinge at s. */
export function openLeaf(k: Kit, f: HeroFrame, s: number, h: number, w: number, hh: number, d: number, ang: number, surf: HeroSurface = M.blackSh) {
  const g = hinge(f, s, d, Math.cos(ang), Math.sin(ang));
  k.use(surf);
  for (const x of [0, w - 0.05]) k.box(g, x, h, -0.02, x + 0.05, h + hh, 0.02, 15);
  for (let i = 0; i <= 4; i++) { const y = h + (i * (hh - 0.04)) / 4; k.box(g, 0, y, -0.015, w, y + 0.04, 0.015, 51); }
  k.use(M.glass); k.box(g, 0.04, h + 0.04, -0.005, w - 0.04, h + hh - 0.04, 0.005, 3);
}

/** Square pier with a grimier foot. */
export function pier(k: Kit, s0: number, s1: number, top: number, wall: HeroSurface, back = -0.5, front = 0.03, skin = true) {
  back = Math.max(back, -0.55);
  k.use(worn(wall, 0.45)); k.bevel(ROW, s0, -0.3, back, s1, top, front, 0.03, 15);
  if (skin) pierSkin(k, ROW, s0, back, front - 0.03, top, wall.tint!);
}

/** Five-foot way of one unit with its ceiling lamp. */
export function arcade(k: Kit, i: number, col: Hex, pw: number, floor: HeroSurface = M.walk, ceil: HeroSurface = M.soffit) {
  const top = HU[i].open;
  if (ceil !== M.soffit) walkway(k, ROW, U[i], U[i + 1], ARC, top, floor, ceil);
  else way(k, ROW, U[i], U[i + 1], ARC, top, col, 0.25 + pw * 0.15, floor === M.floorGrey ? 'walkg' : 'walk');
  k.use(M.lamp); for (const e of [-0.9, 0.9]) k.flat(ROW, mid(i) + e - 0.1, -1.4, mid(i) + e + 0.1, -1.2, top - 0.01, true);
  k.light(k.p(ROW, mid(i), top - 0.5, -1.3), col, pw * 1.2, 6.5);
}

/** Shopfront wall at the back of the arcade. Returns its frame. */
export function front(k: Kit, a: number, b: number, top: number, wall: HeroSurface, holes: Hole[], dep = 0.15, lv = 0.3, col: Hex = '#ffdcb8'): HeroFrame {
  const g = shift(ROW, 0, -ARC);
  if (lv) inner(k, g, a, b, top, wall.tint!, holes, lv, col);
  else { k.use(worn(wall, 0.35)); k.wall(g, a, 0, b, top, 0, holes); }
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

/** Striped awning hanging inside the arcade opening. */
export function striped(k: Kit, a: number, b: number, h: number, n: number, c1: HeroSurface, c2: HeroSurface) {
  const d0 = -0.25, d1 = 0.22, h1 = h - 0.36, val = 0.16;
  for (let i = 0; i < n; i++) {
    const p = a + ((b - a) * i) / n, q = a + ((b - a) * (i + 1)) / n;
    k.use(i % 2 ? c2 : c1);
    const A = k.p(ROW, p, h1, d1), B = k.p(ROW, q, h1, d1), Cc = k.p(ROW, q, h, d0), D = k.p(ROW, p, h, d0);
    k.quadT(A, B, Cc, D, [0, 1, 0]); k.quadT(A, B, Cc, D, [0, -1, 0]);
    k.rect(ROW, p, h1 - val, q, h1, d1);
    if (k.near) k.quad(k.p(ROW, q, h1 - val, d1 - 0.005), k.p(ROW, p, h1 - val, d1 - 0.005), k.p(ROW, p, h1, d1 - 0.005), k.p(ROW, q, h1, d1 - 0.005));
  }
  if (k.near) { k.use(M.alu); for (const s of [a + 0.2, b - 0.2]) k.rod(k.p(ROW, s, h - 0.9, -0.5), k.p(ROW, s, h1 - 0.03, d1 - 0.03), 0.02, 4); }
}

/** High table with four bar stools. */
export function highTable(k: Kit, f: HeroFrame, s: number, d: number) {
  const mod = k.mod(`high${k.indoor}`, (q) => {
    q.use(C('#303032', { rough: 0.6 }));
    q.cyl(0, 0, 0.32, 1.02, 1.05, 16); q.cyl(0, 0, 0.03, 0, 1.02, 5, 0.03, false); q.cyl(0, 0, 0.24, 0, 0.03, 10);
    for (let n = 0; n < 4; n++) {
      const a = n * 1.5708 + 0.5, c = Math.cos(a), z = Math.sin(a);
      const Q = (u: number, y: number, v: number): Vec3 => [c * (0.58 + u) - z * v, y, z * (0.58 + u) + c * v];
      const o = Q(0, 0, 0);
      q.cyl(o[0], o[2], 0.2, 0.7, 0.78, 10);
      q.cap(Array.from({ length: 10 }, (_, i) => [o[0] + Math.cos(i * 0.6283) * 0.19, o[2] + Math.sin(i * 0.6283) * 0.2]), 0.7, true);
      for (const u of [-1, 1]) for (const v of [-1, 1]) q.rod(Q(u * 0.2, 0, v * 0.2), Q(u * 0.12, 0.73, v * 0.12), 0.026, 4);
      for (const v of [-1, 1]) { q.rod(Q(-0.17, 0.3, v * 0.17), Q(0.17, 0.3, v * 0.17), 0.016, 3); q.rod(Q(0.14, 0.75, v * 0.12), Q(0.2, 1.0, v * 0.14), 0.02, 3); }
      for (const e of [-1, 1]) q.quadT(Q(0.19, 0.86, -0.17), Q(0.19, 0.86, 0.17), Q(0.22, 1.06, 0.17), Q(0.22, 1.06, -0.17), [c * e, 0, z * e]);
    }
  });
  k.place(mod, f, s, WALK, d);
}

export function fan(k: Kit, f: HeroFrame, s: number, top: number, d: number) {
  const mod = k.mod('fan', (q) => {
    q.use(M.iron); q.cyl(0, 0, 0.02, -0.45, 0, 4, 0.02, false); q.cyl(0, 0, 0.12, -0.55, -0.45, 8);
    q.cap(Array.from({ length: 8 }, (_, i) => [Math.cos(i * 0.785) * 0.12, Math.sin(i * 0.785) * 0.12]), -0.55, true);
    for (let i = 0; i < 3; i++) {
      const a = i * 2.094 + 0.4, c = Math.cos(a), n = Math.sin(a), P3 = (r: number, w: number): Vec3 => [c * r - n * w, -0.5, n * r + c * w];
      for (const y of [1, -1]) q.quadT(P3(0.1, -0.05), P3(0.7, -0.07), P3(0.7, 0.07), P3(0.1, 0.05), [0, y, 0]);
    }
  });
  k.place(mod, f, s, top, d);
}

/** Printed poster: a picture block between a heading and a coloured foot. */
export function poster(k: Kit, g: HeroFrame, s: number, h: number, w: number, hh: number, bg: Hex, fg: Hex, text: string, d = 0.03, glow = 0.12) {
  const y = (v: number) => h + hh * v, x = (v: number) => s + w * v;
  k.use(G(bg, glow)); k.rect(g, x(-0.5), y(-0.5), x(0.5), y(0.5), d + 0.01);
  k.use(G('#d8c4ac', glow)); k.rect(g, x(-0.44), y(0.04), x(0.44), y(0.4), d + 0.02);
  k.use(G('#c8a488', glow)); k.rect(g, x(-0.44), y(0.04), x(0.44), y(0.16), d + 0.03);
  k.use(G('#b88a74', glow)); k.shape(g, [[x(-0.26), y(0.28)], [x(0.0), y(0.28)], [x(-0.11), y(0.2)], [x(-0.11), y(0.1)], [x(-0.15), y(0.1)], [x(-0.15), y(0.2)]], d + 0.04);
  k.use(G('#d0a878', glow)); k.shape(g, [[x(0.1), y(0.1)], [x(0.3), y(0.1)], [x(0.33), y(0.24)], [x(0.07), y(0.24)]], d + 0.04);
  k.use(G(fg, glow)); k.rect(g, x(-0.5), y(-0.5), x(0.5), y(-0.24), d + 0.02);
  k.use(G('#e0cfc0', glow)); for (const v of [-0.04, -0.1, -0.16]) k.rect(g, x(-0.3), y(v), x(v < -0.12 ? 0.15 : 0.3), y(v + 0.02), d + 0.02);
  k.use(G('#8a6a50', glow)); for (const v of [-0.34, -0.4]) k.rect(g, x(-0.3), y(v), x(0.3), y(v + 0.02), d + 0.03);
  if (text) k.sign(g, x(-0.36), y(0.42), x(0.36), y(0.48), d + 0.03, text, '#f0e6d8', 0.25, 'serif');
}

/** Folding A-board. */
export function aBoard(k: Kit, f: HeroFrame, s: number, d: number, col: Hex) {
  for (const e of [1, -1]) {
    const A = k.p(f, s - 0.3, WALK, d + e * 0.25), B = k.p(f, s + 0.3, WALK, d + e * 0.25), Cc = k.p(f, s + 0.3, WALK + 1.05, d), D = k.p(f, s - 0.3, WALK + 1.05, d);
    k.use(C(col)); k.quadT(A, B, Cc, D, [f.n[0] * e, 0.2, f.n[1] * e]);
    k.use(M.iron); k.rod(A, D, 0.02, 3); k.rod(B, Cc, 0.02, 3);
  }
  k.use(C('#5a5650')); for (let i = 0; i < 4; i++) { const y = 0.4 + i * 0.12, z = (v: number) => d + 0.25 * (1 - v / 1.05) + 0.01, w = 0.2 - (i % 2) * 0.06; k.quadT(k.p(f, s - 0.2, WALK + y, z(y)), k.p(f, s + w, WALK + y, z(y)), k.p(f, s + w, WALK + y + 0.04, z(y + 0.04)), k.p(f, s - 0.2, WALK + y + 0.04, z(y + 0.04)), [f.n[0], 0.2, f.n[1]]); }
}

/** Body behind the facade: party walls, front roof, air well and rear block. */
export function body(k: Kit, i: number, wall: HeroSurface, sides: [boolean, boolean] = [true, true]) {
  const a = U[i], b = U[i + 1], { open, eave, ridge, len, rear, tile } = HU[i], d1 = -len, d2 = d1 - WELL;
  k.use(R(wall.tint!, 0.45));
  for (const [on, g, rev] of [[sides[0], F(a, BACK, a, 0), true], [sides[1], F(b, 0, b, BACK), false]] as const) {
    if (!on) continue;
    const L = g.len, seg = (p: number, q: number, y0: number, y1: number) => (rev ? k.rect(g, L - q, y0, L - p, y1) : k.rect(g, p, y0, q, y1));
    seg(0, ARC, open, eave); seg(ARC, len, -0.3, eave); seg(len, len + WELL, -0.3, 6.2); seg(len + WELL, L, -0.3, rear);
  }
  k.use(wall); k.quad(k.p(ROW, b, eave - 0.2, -0.28), k.p(ROW, a, eave - 0.2, -0.28), k.p(ROW, a, HU[i].top, -0.28), k.p(ROW, b, HU[i].top, -0.28));
  gable(k, ROW, a, b, -0.28, d1, eave, ridge, wall, tile, false);
  const r1 = F(b, d1, a, d1); k.use(M.rear); k.rect(r1, 0, 3.6, r1.len, eave);
  k.use(M.roof); k.flat(ROW, a, d2, b, d1, 3.6);
  k.use(M.rear); k.rect(ROW, a, 3.6, b, rear, d2);
  k.pane(ROW, a + 1.2, 4.6, b - 1.2, 6.0, d2 + 0.02, { ...home(700 + i, i === 6 ? 0.3 : 0), bars: [3, 2] });
  k.pane(r1, 1.0, 5.0, 2.6, 6.4, 0.02, { ...home(720 + i), bars: [2, 2] });
  ac(k, r1, 3.6, 4.4);
  gable(k, ROW, a, b, d2 - 0.1, BACK, rear, rear + 1.7, M.rear, tile, false);
  if (i > 0 && i !== 6 && i !== 7 && i !== 8) firebreak(k, ROW, a, -0.28, -Math.min(len, HU[i - 1].len), Math.max(eave, HU[i - 1].eave), Math.max(ridge, HU[i - 1].ridge), M.party, 0.3);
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
    ac(k, g, s + 1.5, 3.2);
    if (i % 3 === 0) cctv(k, g, s - 1.2, 2.8);
    pipe(k, g, p + 0.3, 0, t, C('#9a9890'));
  }
}
