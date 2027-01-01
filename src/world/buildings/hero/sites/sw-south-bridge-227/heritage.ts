// 227-231 South Bridge Road: Heritage Collection over Dome Bakery and Daylight Coffee, with the lane flank.
import { art, cloth, disc, fascia, field, room, signT, standee, wallT } from './art';
import type { HeroFrame, HeroSurface } from '../../api';
import { cctv, cornice, recess, ring4, sash } from './detail';
import { F, OUTB, ROW, shift } from './kit';
import type { Hole, Kit } from './kit';
import { C, Fab, G, M, PT, R, T, clay, vary } from './look';
import { ARC, BACK, HU, U, mid } from './plan';
import { aBoard, arcade, body, door, front, home, openLeaf, pier, striped } from './common';
import { WALK, awning, bin, casement, counter, gable, glazing, pipe, shelves, shell, shutters } from './props';

const f = ROW;
const WALLS = [M.w227, M.w229, M.w231];
export const SILL = 4.55, HEAD = 6.15, SILL0 = 4.2;
/** Depths of the four windows on the lane flank. */
export const LANE_WINS = [3.3, 5.8, 8.3, 10.8];
const EDGE = '#d8d6d0';
/** Pier half-widths at each party wall. */
const PW = [0.5, 0.42, 0.4, 0.3];
const span = (i: number): [number, number] => [U[i] + PW[i], U[i + 1] - PW[i + 1]];

/** Stepped parapet outline of one unit. */
export function crown(i: number): [number, number][] {
  const a = U[i], b = U[i + 1], c = mid(i), t = HU[i].top;
  if (i === 0) return [[a, t], [b - 0.5, t], [b - 0.5, t + 0.3], [b, t + 0.3]];
  return [[a, t + 0.3], [a + 0.5, t + 0.3], [a + 0.5, t], [c - 1.1, t], [c - 1.1, t + 0.6], [c + 1.1, t + 0.6], [c + 1.1, t], [b - 0.5, t], [b - 0.5, t + 0.3], [b, t + 0.3]];
}

/** The H monogram. */
function mono(k: Kit, g: HeroFrame, s: number, h: number, z: number, d: number, surf: HeroSurface) {
  k.use(surf); const w = z * 0.09, e = k.near ? d + 0.03 : d;
  for (const x of [-0.42, -0.22, 0.22, 0.42]) k.trace(g, [[s + x * z, h - 0.5 * z], [s + x * z, h + 0.5 * z]], w, d, e);
  for (const y of [-0.12, 0.08]) k.trace(g, [[s - 0.22 * z, h + (y + 0.1) * z], [s + 0.22 * z, h + (y - 0.1) * z]], w, d, e);
}

export function heritageSigns(k: Kit) {
  for (let i = 0; i < 3; i++) {
    const [a, b] = span(i), c = (a + b) / 2, y0 = 3.25, y1 = 3.95, d = 0.16;
    k.use(M.char); k.box(f, a, y0, -0.1, b, y1, d, 60); k.box(f, a + 0.3, y1, -0.1, b - 0.3, y1 + 0.22, d - 0.04, OUTB);
    k.use(C('#b8b8b4')); k.shape(f, [[c - 1.1, y1 + 0.1], [c, y1 + 0.05], [c + 1.1, y1 + 0.1], [c, y1 + 0.15]], d - 0.03);
    art(k, f, `s${i}`, a, y0, b, y1, d, 1.4, '#2a2c30', '#f4f6ff');
    cloth(k, f, 'stripe', a + 0.1, b - 0.1, y0 - 0.02, 0.5, 0.36, -0.25, 0.16, 0.35, '#707070');
    // hanging banner
    const s = i ? U[i + 1] - 0.5 : 0.2, h0 = i ? 4.35 : 5.15, h1 = h0 + 1.95, w = 0.85, d0 = 0.3;
    k.use(M.iron); k.box(f, s - 0.02, h1, 0, s + 0.02, h1 + 0.05, d0 + w + 0.05, 63); k.box(f, s - 0.02, h0 - 0.05, 0, s + 0.02, h0, d0 + w, 63);
    for (const dir of [-1, 1] as const) art(k, k.side(f, s + dir * 0.01, d0, d0 + w, dir), 'banner', 0, h0, w, h1, 0, 0.55, '#2e3036', '#fff0dc');
    // small uplights beside the banners
    if (k.near) for (const x of [U[i] + 0.6, U[i + 1] - 0.6]) {
      k.use(M.iron); k.box(f, x - 0.07, 4.12, 0, x + 0.07, 4.24, 0.16, 63);
      k.use(G('#ffe0b0', 3, { glowColor: '#ffc890' })); k.box(f, x - 0.05, 4.24, 0.04, x + 0.05, 4.27, 0.14, 29);
    }
  }
  // round Dome sign
  const s = 0.2, h = 4.6, r = 0.4, dc = 0.6;
  k.use(M.iron); for (const y of [h - 0.2, h + 0.2]) k.box(f, s - 0.02, y - 0.02, 0, s + 0.02, y + 0.02, dc - 0.3, 63);
  k.use(M.dome); k.rod(k.p(f, s - 0.07, h, dc), k.p(f, s + 0.07, h, dc), r, k.near ? 20 : 10);
  for (const dir of [-1, 1] as const) { k.tex(signT('dome', 0.55, '#c09a50', '#ffd890')); disc(k, k.side(f, s + dir * 0.075, dc - r, dc + r, dir), r, h, r, 0, k.near ? 20 : 10); }
  // lettering on 229
  const c = mid(1);
  k.use(M.w229); k.box(f, c - 1.25, 6.72, 0, c + 1.25, 7.12, 0.07, OUTB);
  mono(k, f, c, 8.6, 1.05, 0, M.coping);
  k.use(M.gold); k.trace(f, [[c - 0.25, 8.05], [c - 0.25, 8.3], [c, 8.48], [c + 0.25, 8.3], [c + 0.25, 8.05]], 0.07, 0.03, 0.07);
  k.sign(f, c - 1.05, 7.62, c + 1.05, 7.98, 0.04, 'HERITAGE', '#5a5c60', 0.5);
  k.sign(f, c - 1.35, 7.18, c + 1.35, 7.54, 0.04, 'COLLECTION', '#5a5c60', 0.5);
  k.sign(f, c - 1.0, 6.8, c + 1.0, 7.04, 0.09, 'APARTHOTEL', '#5a5c60', 0.5, 'serif');
}

function upper(k: Kit, i: number) {
  const a = U[i], b = U[i + 1], c = mid(i), { open, top } = HU[i], wall = WALLS[i], dep = -0.3;
  const wins: Hole[] = [-1.03, 1.03].map((e): Hole => [c + e - (i ? 0.56 : 0.7), i ? SILL : SILL0, c + e + (i ? 0.56 : 0.7), HEAD]);
  field(k, f, wallT(`w${i}`, wall.tint!, 0.45, '#ffcc90'), [a, open, b, top], wins);
  const frame = C('#3c3e42', { rough: 0.58, wear: 0.2 });
  wins.forEach((o, j) => {
    const [p, q, r, t] = o;
    recess(k, f, o, dep, 0, wall);
    const lit = ['', '', '', '', 'win2', ''][i * 2 + j];
    sash(k, f, o, dep, frame, lit || home(2270 + i * 2 + j, 0, 0.6), 2, 4);
    if (i === 0) {
      shutters(k, f, p, q, r, t, -0.04, M.blackSh, j ? 0.82 : 0.75, j ? 0.8 : 0.9, true);
      k.use(M.blackSh); k.box(f, p - 0.06, q - 0.08, 0, r + 0.06, q, 0.06, OUTB); k.box(f, p - 0.06, t, 0, r + 0.06, t + 0.08, 0.06, OUTB);
      k.use(M.iron); k.bar(f, p, q + 1.0, r, q + 1.0, 0.06, -0.15, -0.1);
      for (let x = p + 0.16; x < r - 0.05; x += 0.16) k.bar(f, x, q, x, q + 1.0, 0.04, -0.14, -0.11);
    } else if (i === 2 && j === 0) openLeaf(k, f, p + 0.1, q + 0.1, (r - p) / 2 - 0.12, t - q - 0.2, dep + 0.1, 0.6);
  });
  // shallow ledge under the windows of 231
  if (i === 2) { k.use(wall); cornice(k, f, a + 0.45, b - 0.3, SILL - 0.12, 0.1, 0.1); }
  const cr = crown(i);
  k.use(wall); k.skyline(f, cr, top, 0.32);
  k.use(M.coping); k.trace(f, cr, 0.16, -0.34, 0.1);
  for (const x of i === 0 ? [b - 0.2] : [a + 0.2, b - 0.2]) k.box(f, x - 0.08, top - 0.6, 0, x + 0.08, top + 0.3, 0.24, OUTB);
  // deco corbels
  for (const x of i === 0 ? [b - 0.65] : []) for (let j = 0; j < 4; j++) {
    const hw = 0.28 - j * 0.05, y = top - 0.5 - j * 0.18;
    k.use(M.coping); k.box(f, x - hw, y, 0, x + hw, y + 0.13, 0.38 - j * 0.07, OUTB);
  }
}

function shops(k: Kit) {
  const open = HU[0].open, inner = R('#e4e4e2', 0.2, { detail: 0.4 }), fr = C('#2e2f32', { rough: 0.58 });
  // 227 Dome Bakery
  let a = U[0], b = U[1];
  arcade(k, 0, '#ffd8a8', 1.2);
  let g = front(k, a, b, open, inner, [[a + 0.5, 0, b - 0.4, 2.7]]);
  fascia(k, g, 'i0', a + 0.5, 2.7, b - 0.4, 3.15, 0.12, fr, 1.0);
  const p0 = a + 0.5, p1 = b - 0.4, bw = (p1 - p0) / 3;
  glazing(k, g, p0, WALK, p1, 2.7, -0.15, fr, 3);
  k.use(fr); k.box(g, p0, 1.0, -0.18, p0 + 2 * bw, 1.06, -0.11, 49); k.box(g, p0, 1.85, -0.18, p0 + bw, 1.92, -0.11, 49);
  art(k, g, 'film', p0 + 0.03, 0.2, p0 + bw - 0.03, 2.63, -0.16, 0.45);
  art(k, g, 'film2', p0 + bw + 0.03, 0.2, p0 + 2 * bw - 0.03, 1.0, -0.16, 0.45);
  room(k, g, p0, p1, -0.17, 2.7, { tile: 'r_bakery', g: 0.9, col: '#ffe8cc', u: 0.8, depth: 2.4, lean: 0.85 });

  // 229 Daylight Coffee
  a = U[1]; b = U[2];
  arcade(k, 1, '#ffd8a8', 0.8);
  const kiosk: Hole = [a + 0.4, 0, a + 3.2, 2.7], dr: Hole = [a + 3.6, 0, b - 0.25, 2.5];
  g = front(k, a, b, open, inner, [kiosk, dr]);
  fascia(k, g, 'i1', kiosk[0], 2.7, kiosk[2], 3.15, 0.12, fr, 0.9);
  k.use(fr); k.box(g, kiosk[0], WALK, -0.15, kiosk[2], 1.0, -0.05, 17); k.box(g, kiosk[0] + 2.1, 1.0, -0.15, kiosk[2], 2.7, -0.1, 5);
  art(k, g, 'menu', kiosk[0] + 2.13, 1.25, kiosk[2] - 0.03, 2.5, -0.09, 0.6);
  door(k, g, dr, C('#c8c8c4'), -0.15, C('#9aa2a0', { rough: 0.4 }));
  room(k, g, kiosk[0], kiosk[0] + 2.1, -0.16, 2.7, { tile: 'r_coffee', g: 1.0, col: '#ffd8a8', aspect: 1.33, depth: 1.6, lean: 0.85, ceil: 'c_dark' });
  k.use(C('#8a6a4a')); k.box(g, kiosk[0], 1.0, -0.6, kiosk[0] + 2.1, 1.05, -0.02, OUTB);
  cctv(k, g, a + 3.4, 2.95);

  // 231 entrance
  a = U[2]; b = U[3];
  arcade(k, 2, '#fff0e0', 2.0);
  const d2: Hole = [a + 0.75, 0, a + 1.75, 2.6], w2: Hole = [a + 1.95, 1.25, b - 0.55, 2.7];
  g = front(k, a, b, open, inner, [d2, w2], 0.25);
  k.use(fr); k.box(g, a + 0.3, 2.75, 0, b - 0.3, 3.15, 0.1, OUTB);
  glazing(k, g, d2[0], WALK, d2[2], d2[3], -0.25, fr, 1);
  glazing(k, g, w2[0], w2[1], w2[2], w2[3], -0.25, fr, 3);
  room(k, g, d2[0], w2[2], -0.27, 2.7, { tile: 'r_lobby', g: 0.9, col: '#ffe2c0', floor: 'f_tile', depth: 2.2, lean: 0.85, lamps: 0 });
  k.use(M.gold); k.box(g, a + 0.3, 2.0, 0, a + 0.6, 2.35, 0.04, OUTB);
  k.use(M.char); k.box(g, a + 0.33, 1.5, 0, a + 0.58, 1.8, 0.03, OUTB);
  k.use(C('#b8b4a8')); k.box(g, d2[2] + 0.04, 1.4, 0, d2[2] + 0.22, 1.75, 0.08, OUTB);
  k.use(M.char); k.box(g, b - 0.5, 1.6, 0, b - 0.15, 1.95, 0.03, OUTB);
  standee(k, f, 'aboard', a + 0.9, -1.2, 0.65, 1.1, 0.05, 0.5);
  standee(k, f, 'totem', U[3] - 0.6, -1.9, 0.6, 1.8, 0.1, 0.5, 0.4);
  standee(k, f, 'totem', U[1] + 0.75, -1.2, 0.7, 1.9, 0.1, 0.5, 0.5);
}

/** Lane wall carrying the painted trishaw mural. */
export const laneSkin = () => wallT('wlane', '#e6e8ea', 0.55, '#ffcc90');

/** Mohamed Ali Lane flank. */
function lane(k: Kit) {
  const { eave, ridge, len, rear, tile } = HU[0], g = F(0, BACK, 0, 0), L = g.len, X = (dep: number) => L - dep;
  const wall = R('#e6e8ea', 0.32, { detail: 0.5, rough: 0.85 }), low = vary(wall, 7);
  const side: Hole = [X(ARC), -0.3, X(0.7), 2.9];
  const wins: Hole[] = LANE_WINS.map((d): Hole => [X(d + 1.3), 4.8, X(d), 6.5]);
  const dr: Hole = [X(13.6), -0.3, X(12.5), 2.6];
  const lb: Hole = [X(len), 0, L, ridge], ls = laneSkin();
  field(k, g, ls, lb, [...wins, dr, side], 0, [X(len), -0.3, L, eave]);
  k.use(wall); k.reveal(g, side[0], 0, side[2], side[3], -0.3, 0);
  k.use(M.kerb); k.box(g, side[0], -0.3, -0.3, side[2], WALK, 0.05, 29);
  wins.forEach(([p, q, r, t], j) => {
    recess(k, g, [p, q, r, t], -0.35, 0, wall);
    sash(k, g, [p, q, r, t], -0.35, M.blackSh, home(900 + j, 0, 0.5), 2, 4);
    if (j === 0 || j === 3) openLeaf(k, g, p + 0.1, q + 0.1, 0.55, t - q - 0.2, -0.25, 0.9);
    k.use(C('#4c5258')); k.box(g, p - 0.25, t, 0, r + 0.25, t + 0.2, 0.16, OUTB);
  });
  k.use(wall); k.reveal(g, dr[0], 0, dr[2], dr[3], -0.2, 0);
  casement(k, g, dr[0], 0.1, dr[2], dr[3], -0.2, M.blackSh, { room: 'lobby', lit: 0.3, kelvin: 3200, seed: 910, reflect: 0.5 }, 2, 5);
  k.use(M.coping); k.box(g, dr[0] - 0.2, dr[3], 0, dr[2] + 0.2, dr[3] + 0.2, 0.1, OUTB);
  awning(k, g, dr[0] - 0.5, dr[2] + 0.5, 3.75, 1.0, 0.6, M.greenFab, 0.25);
  k.use(M.kerb); k.box(g, dr[0] - 0.1, -0.3, 0, dr[2] + 0.1, 0.1, 0.3);
  k.use(M.char); k.box(g, dr[2] + 0.3, 1.3, 0, dr[2] + 0.8, 1.9, 0.03, OUTB);
  // gable end with dark coping
  const dm = (0.28 + len) / 2;
  k.tex(ls); k.mapped(g, [[X(len), eave], [X(0.28), eave], [X(dm), ridge]], 0, lb);
  k.use(M.coping); k.trace(g, [[X(len), eave], [X(dm), ridge], [X(0.28), eave]], 0.14, -0.1, 0.06);
  k.use(wall); k.rect(g, X(0.28), eave, L, HU[0].top);
  k.use(C('#c8c8c4')); k.box(g, X(11.7), 3.0, 0, X(11.1), 3.5, 0.3, OUTB);
  for (const d of [3.9, 6.6, 9.4]) {
    k.use(M.coping); k.box(g, X(d) - 0.8, 3.85, 0, X(d) + 0.8, 3.92, 0.18, 61);
    k.use(M.lamp); k.flat(g, X(d) - 0.75, 0.04, X(d) + 0.75, 0.16, 3.84, true);
    k.light(k.p(g, X(d), 3.4, 0.6), '#ffcc90', 0.5, 3.5);
  }
  k.spill(g, X(5.5), 3.6, '#ffd0a0', 0.7); k.m.light({ pos: k.p(g, X(1.6), 2.6, 1.2), color: '#ffe8d0', intensity: 1.2, range: 8, dir: [g.n[0] * 0.3, -0.95, g.n[1] * 0.3], cone: 1.2 });
  pipe(k, g, X(0.9), 0, 8.3, C('#d0d0cc'), 0.07, 0.1);
  k.rod(k.p(g, X(0.9), 8.3, 0.1), k.p(g, X(1.6), 8.6, 0.1), 0.07, 8);
  k.use(C('#c8c8c4')); k.rod(k.p(g, X(len), 3.95, 0.04), k.p(g, X(1), 3.95, 0.04), 0.02, 4);
  // rear part of the flank
  const r0 = 0, m1 = X(len), m2 = X(20.5);
  k.use(C('#3a3c3e')); k.box(g, m2 + 0.5, 1.9, 0, m2 + 1.1, 2.6, 0.06, OUTB); k.use(M.void); for (let y = 2.0; y < 2.5; y += 0.1) k.rect(g, m2 + 0.58, y, m2 + 1.02, y + 0.05, 0.065);
  const o1: Hole = [r0 + 0.6, -0.3, m2 - 0.5, 3.3], u1: Hole = [r0 + 2.0, 4.8, m2 - 2.0, 6.1];
  k.use(low); k.wall(g, r0, -0.3, m1, rear, 0, [o1, u1]);
  for (const [p, q, r, t] of [u1]) { recess(k, g, [p, q, r, t], -0.3, 0, wall); casement(k, g, p, q, r, t, -0.3, M.blackSh, home(920 + Math.round(p), 0, 0.4), 5, 4); }
  for (const [p, , r, t] of [o1]) {
    k.use(wall); k.reveal(g, p, 0, r, t, -0.2, 0);
    k.use(M.void); k.rect(g, p, 2.7, r, t, -0.2);
    k.use(M.coping); k.box(g, p - 0.1, t, 0, r + 0.1, t + 0.3, 0.08, OUTB); k.box(g, p, 2.65, -0.2, r, 2.75, -0.12, 49);
    for (let x = p + 0.2; x < r; x += 0.25) k.bar(g, x, 2.75, x, t, 0.05, -0.18, -0.15);
    k.use(PT('#d4d4ce', { wear: 0.35 })); k.rect(g, p, 0, r, 2.65, -0.2);
    k.use(M.shutter); for (let x = p; x < r - 0.1; x += 0.4) k.box(g, x, 0, -0.2, x + 0.05, 2.65, -0.16, 13);
    for (const y of [0.8, 1.8]) k.box(g, p, y, -0.2, r, y + 0.05, -0.17, 49);
  }
  awning(k, g, o1[0] - 0.1, o1[2] + 0.1, 3.75, 0.9, 0.45, M.greenFab);
  pipe(k, g, m2, 0, rear, C('#d0d0cc'), 0.08); pipe(k, g, m2 - 0.2, 2.6, rear, C('#d0d0cc'), 0.08); k.box(g, m2 - 0.35, 2.4, 0, m2 + 0.15, 2.7, 0.25, OUTB); pipe(k, g, 0.25, 0, rear, C('#d0d0cc'));
  k.use(C('#55575a')); k.box(g, r0, rear - 0.1, -0.2, m1, rear + 0.15, 0.35, OUTB);
  // roofs of 227
  const a = U[0], b = U[1];
  gable(k, f, a + 0.01, b, -0.28, -len, eave, ridge, wall, tile, false);
  k.use(wall); k.quad(k.p(f, b, eave - 0.2, -0.28), k.p(f, a, eave - 0.2, -0.28), k.p(f, a, HU[0].top, -0.28), k.p(f, b, HU[0].top, -0.28));
  const s = F(b, 0, b, BACK); k.use(M.party); k.rect(s, ARC, -0.3, len, eave); k.rect(s, 0, HU[0].open, ARC, eave); k.rect(s, len, -0.3, L, rear);
  const r1 = F(b, -len, a, -len); k.use(wall); k.rect(r1, 0, rear - 0.1, r1.len, eave);
  k.use(clay(tile)); k.quad(k.p(f, a - 0.3, rear + 0.15, BACK), k.p(f, a - 0.3, rear + 0.15, -len), k.p(f, b, rear + 1.6, -len), k.p(f, b, rear + 1.6, BACK));
  k.use(M.party); k.rect(s, len, rear, L, rear + 1.6);
  k.polyT([k.p(f, a, rear, BACK), k.p(f, b, rear, BACK), k.p(f, b, rear + 1.6, BACK)], [-f.n[0], 0, -f.n[1]]);
}

export function heritage(k: Kit) {
  for (let i = 0; i < 3; i++) upper(k, i);
  pier(k, 0.02, PW[0], HU[0].open + 0.05, M.w227, -0.7, 0.04, false);
  for (let i = 1; i < 3; i++) {
    pier(k, U[i] - PW[i], U[i] + PW[i], HU[i].open + 0.05, WALLS[i], -0.9, 0.14);
    k.use(vary(WALLS[i], i)); k.box(f, U[i] - 0.45, HU[i].open, 0, U[i] + 0.45, HU[i].top, 0.07, 29); k.bevel(f, U[i] - 0.32, HU[i].open, 0, U[i] + 0.32, HU[i].top + 0.2, 0.16, 0.04, 29);
    k.box(f, U[i] - 0.48, 3.0, -0.58, U[i] + 0.48, 3.12, 0.19, OUTB);
    if (i === 2) {
      for (const e of [-1, 1]) { pipe(k, f, U[i] + e * 0.52, 4.2, 6.7, C('#dcdcd8'), 0.07, 0.12); k.rod(k.p(f, U[i] + e * 0.52, 4.2, 0.12), k.p(f, U[i], 3.6, 0.26), 0.07, 8); }
      k.box(f, U[i] - 0.2, 3.3, 0.14, U[i] + 0.2, 3.65, 0.38, OUTB); pipe(k, f, U[i], 0, 3.3, C('#dcdcd8'), 0.08, 0.24);
    }
  }
  pier(k, U[3] - PW[3], U[3], HU[2].open + 0.05, M.w231);
  shops(k);
  bin(k, f, U[1] + 0.1, 0.25);
  heritageSigns(k);
  lane(k);
  body(k, 1, M.w229); body(k, 2, M.w231);
}
