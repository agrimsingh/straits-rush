// 247-253 South Bridge Road: the two blue classical houses and the On Cheong jewellery pair.
import type { HeroFrame, HeroSurface } from '../../api';
import { arcade, body, front, home, pier, worn } from './common';
import { cctv, meter, panel, recess, ring4 } from './detail';
import { OUTB, ROW, shift } from './kit';
import type { Hole, Kit } from './kit';
import { C, M, P, R, T, shade, vary } from './look';
import { ARC, HU, U, WINS, mid } from './plan';
import { WALK, awning, bin, board, casement, counter, framed, glazing, hinge, lion, pendant, pipe, plant, shell, showcase, stool, vase } from './props';

const f = ROW;

/** Arched opening through the party wall inside the arcade. */
function arcadeArch(k: Kit, s: number, top: number, wall: HeroSurface) {
  for (const dir of [-1, 1] as const) {
    const g = k.side(f, s + dir * 0.2, -ARC, -0.5, dir), L = g.len, r = (L - 0.5) / 2;
    k.use(wall); k.rect(g, 0, 0, 0.25, top); k.rect(g, L - 0.25, 0, L, top); k.spandrel(g, L / 2, 2.1, r, 0.7, top, -0.2, 0, 8);
    k.jambs(g, 0.25, 0, L - 0.25, 2.1, -0.2, 0, false);
  }
}

/** Pair of panelled timber doors; glazed leaves carry small panes. */
function leaves(k: Kit, p: number, q: number, r: number, t: number, d: number, surf: HeroSurface, glazed: boolean) {
  const m = (p + r) / 2, n = 5, st = (t - q - 0.16) / n;
  k.use({ ...surf, ao: 0.85 }); k.rect(f, p, q, r, t, d);
  k.use(surf); ring4(k, f, p, q, r, t, 0.08, d, d + 0.1); k.box(f, m - 0.05, q, d, m + 0.05, t, d + 0.1, 13);
  for (const [x0, x1] of [[p + 0.08, m - 0.05], [m + 0.05, r - 0.08]]) for (let i = 0; i < n; i++) {
    const y = q + 0.08 + i * st;
    if (glazed && i > 1) { k.use(C('#5c6670', { rough: 0.15 })); k.rect(f, x0 + 0.09, y + 0.07, x1 - 0.09, y + st - 0.07, d + 0.01); k.use(surf); ring4(k, f, x0 + 0.05, y + 0.03, x1 - 0.05, y + st - 0.03, 0.04, d, d + 0.04); }
    else panel(k, f, x0, y, x1, y + st, d, surf);
  }
}
function swung(k: Kit, s: number, q: number, t: number, w: number, ang: number, dir: 1 | -1, surf: HeroSurface) {
  const dx = dir * Math.cos(ang), dd = Math.sin(ang);
  const g = dir > 0 ? hinge(f, s, -0.05, dx, dd) : hinge(f, s + dx * w, -0.05 + dd * w, -dx, -dd);
  k.use(surf); k.box(g, 0, q, -0.02, w, t, 0.02, 63);
  const n = (t - q - 0.1) / 5;
  k.use({ ...surf, tint: shade(surf.tint!, 1.08) });
  for (let i = 0; i < 5; i++) { const y = q + 0.05 + i * n; k.box(g, 0.1, y + 0.06, -0.04, w - 0.1, y + n - 0.06, 0.04, 61); }
}

/** Classical three-storey front shared by 245-249. */
function classical(k: Kit, i: 0 | 1, W: HeroSurface, Tr: HeroSurface, Sh: HeroSurface) {
  const a = U[i], b = U[i + 1], c = mid(i), { open, top } = HU[i], dep = -0.3, w = 0.55, wins = WINS[i];
  k.use(W); k.wall(f, a, open, b, 7.6, 0, wins); k.use(vary(W, i + 3)); k.wall(f, a, 7.6, b, top, 0, wins);
  wins.forEach(([p, q, r, t], j) => {
    const m = (p + r) / 2, up = j > 1, sp = t - 0.3, tr = up ? sp - 0.2 : t - 0.5;
    if (up) {
      k.use(W); k.jambs(f, p, q, r, sp, dep, 0); k.spandrel(f, m, sp, w, 0.28, t, dep, 0, 8);
      k.use(C('#5a6068', { rough: 0.2 })); k.shape(f, [[p, tr], [r, tr], ...k.oval(m, sp, w, 0.28, 8, 0, Math.PI)], dep);
      k.use(Sh); k.arch(f, m, sp, w - 0.06, 0.22, 0.06, dep, dep + 0.06, 8); k.bar(f, p, sp, r, sp, 0.04, dep, dep + 0.05);
      for (const e of [-0.27, 0, 0.27]) k.bar(f, m + e, tr, m + e, sp + (e ? 0.22 : 0.25), 0.04, dep, dep + 0.05);
      k.use(Tr); k.arch(f, m, sp, w, 0.28, 0.14, 0, 0.08, 8); k.arch(f, m, sp, w + 0.14, 0.42, 0.08, 0, 0.14, 8);
      for (const x of [p - 0.16, r]) k.box(f, x, q, 0, x + 0.16, sp, 0.1, 13);
    } else {
      recess(k, f, [p, q, r, t], dep, 0, W);
      casement(k, f, p, tr, r, t, dep, Sh, home(2470 + i * 10 + j, 0), 5, 1);
      k.use(Tr); k.box(f, p - 0.2, t, 0, r + 0.2, t + 0.15, 0.12, OUTB); for (const x of [p - 0.14, r]) k.box(f, x, q, 0, x + 0.14, t, 0.06, 13);
    }
    k.use(Sh); k.box(f, p, tr - 0.06, dep, r, tr, dep + 0.1, 49);
    if (i === 0 && j === 1) {
      k.pane(f, p, q, r, tr, dep, home(2475, 0.3, 0.2));
      swung(k, p, q, tr, w, 1.3, 1, Sh); swung(k, r, q, tr, w, 1.45, -1, Sh);
      k.use(M.iron); k.bar(f, p, q + 0.9, r, q + 0.9, 0.05, -0.2, -0.15); for (let x = p + 0.16; x < r - 0.05; x += 0.16) k.bar(f, x, q, x, q + 0.9, 0.04, -0.19, -0.16);
    } else leaves(k, p, q, r, tr - 0.06, dep, Sh, i === 1);
  });
  for (const y of [7.6, 11.6]) {
    k.use(Tr); k.mould(f, a, b, [[0, y], [0.08, y], [0.08, y + 0.12], [0.16, y + 0.2], [0.16, y + 0.32], [0.24, y + 0.38], [0.24, y + 0.48], [0, y + 0.48]]);
    k.use(M.flute); for (let x = a + 0.1; x < b - 0.1; x += 0.2) k.box(f, x, y - 0.12, 0, x + 0.1, y, 0.08, 45);
  }
  k.use(Tr); k.box(f, a, 4.5, 0, b, 4.6, 0.1, OUTB);
  for (const [x, hw] of [[a + 0.2, 0.2], [c, 0.22], [b - 0.2, 0.2]]) for (const [y0, y1] of [[4.6, 7.45], [8.1, 11.45]]) {
    k.use(Tr); k.box(f, x - hw, y0, 0, x + hw, y1, 0.1, 13);
    k.use(M.flute);
    if (y0 < 5) for (let s = x - hw + 0.06; s < x + hw - 0.05; s += 0.1) k.box(f, s, y0 + 0.3, 0.1, s + 0.05, y1 - 0.45, 0.14, 13);
    else k.box(f, x - 0.07, y0 + 0.5, 0.1, x + 0.07, y1 - 0.6, 0.14, OUTB);
    k.use(Tr); k.box(f, Math.max(a, x - hw - 0.04), y1 - 0.4, 0, Math.min(b, x + hw + 0.04), y1, 0.2, OUTB);
    if (y0 > 5) k.box(f, Math.max(a, x - hw - 0.05), y0 - 0.5, 0, Math.min(b, x + hw + 0.05), y0, 0.28, OUTB);
    if (y0 > 5) for (const e of [-1, 1]) k.blob(k.p(f, x + e * hw * 0.5, y1 - 0.2, 0.2), 0.08, 0.1, 0.08, 6);
  }
  k.use(Tr); k.box(f, a, top - 0.1, -0.35, b, top + 0.08, 0.12, 61);
  for (const x of [c, b - 0.2]) { k.box(f, x - 0.2, top, -0.3, x + 0.2, top + 0.3, 0.05, 31); k.turn(f, x, -0.12, [[0.18, top + 0.3], [0.12, top + 0.45], [0.02, top + 0.6]], 8); }
  body(k, i, W);
}

const CHINA = ['#dcdcd8', '#8a5a38', '#a8c0a0', '#3e5690', '#c8b060', '#d8d0c0'];

function u247(k: Kit) {
  const a = U[0], b = U[1], c = mid(0), { open } = HU[0], W = M.w247;
  classical(k, 0, W, M.t247, M.s247);
  pier(k, a, a + 0.4, open + 0.05, W, -0.6, 0.05); pier(k, b - 0.4, b, open + 0.05, W, -0.6, 0.05);
  arcade(k, 0, '#ffd0a0', 0.7);
  // raised step at the front of the walkway
  k.use(M.walk); k.box(f, a, -0.3, 0.05, b, WALK + 0.1, 0.3, 29);
  const o: Hole = [a + 0.7, 0, b - 0.6, 2.75];
  const g = front(k, a, b, open, P('#d8d2c4', 0.3), [o]);
  board(k, g, c - 0.5, 2.85, c + 0.5, 3.3, 0, 0.06, 'chenyi', 0.6, C('#2a2624'));
  glazing(k, g, o[0], WALK, o[0] + 1.3, o[3], -0.15, M.alu, 1, 2.3); glazing(k, g, o[2] - 1.2, WALK, o[2], o[3], -0.15, M.alu, 1, 2.3);
  const back = shell(k, g, a + 0.2, b - 0.2, -0.15, 3.2, { wall: '#d8c8ac', floor: '#9a8a7a', depth: 7, power: 1.4, amb: 0.35, lamps: 'spot' });
  const wood = T('#5a3a2c');
  // antique cabinets crowded with porcelain
  const cab = (q: HeroFrame, s0: number, s1: number, real: boolean) => {
    k.use(wood); k.box(q, s0, WALK, 0, s1, 0.8, 0.45);
    if (!real) { framed(k, q, 'china', s0, 0.84, s1, 2.64, 0.8, wood, 0.3); return; }
    k.use(C('#6a4a3a')); k.rect(q, s0, 0.8, s1, 2.6, 0.02);
    k.use(wood); for (const x of [s0, s1 - 0.05]) k.box(q, x, 0.8, 0, x + 0.05, 2.6, 0.4);
    for (let r = 0; r < 4; r++) {
      const h = 0.8 + r * 0.45;
      k.use(wood); k.box(q, s0, h + 0.41, 0, s1, h + 0.45, 0.4, OUTB);
      for (let s = s0 + 0.18; s < s1 - 0.15; s += k.rng.range(0.26, 0.36)) vase(k, q, s, h, 0.22, k.rng.pick(CHINA), k.rng.range(0.7, 1.05));
    }
  };
  const L = k.side(g, a + 0.2, back, -0.4, 1), Rt = k.side(g, b - 0.2, back, -0.4, -1);
  cab(L, 0.2, 2.6, true); cab(L, 3.0, 6.0, false); cab(Rt, Rt.len - 2.6, Rt.len - 0.2, true); cab(Rt, 0.6, 3.6, false);
  cab(shift(g, 0, back), a + 0.9, b - 0.9, false);
  showcase(k, g, a + 0.9, a + 1.6, -2.2, -0.6, wood, 0.8, 0.9, undefined, wood);
  for (let i = 0; i < 4; i++) vase(k, g, a + 1.25, 1.01, -0.85 - i * 0.37, CHINA[i], 1.3);
  counter(k, g, c - 0.3, c + 1.0, -3.8, -2.8, wood, C('#8a4a58'), 0.8);
  for (let i = 0; i < 8; i++) vase(k, g, c - 0.1 + (i % 4) * 0.3, 1.0, -3.05 - Math.floor(i / 4) * 0.45, CHINA[(i * 5) % 6], 1.0 + (i % 3) * 0.35);
  for (const [x, d] of [[b - 1.3, -1.0], [b - 1.1, -1.8], [c - 0.5, -5.2]]) vase(k, g, x, 0.15, d, CHINA[0], 2.6);
  pendant(k, g, c, -1.6, 3.2, 0.5); pendant(k, g, c + 0.3, -3.3, 3.2, 0.6, '#ffc880', 0.18, 0.8);
  k.indoor = 0;
  // potted garden along the step
  const P3: [number, number, 0 | 1 | 2, number][] = [[0.7, -0.8, 1, 1.0], [0.7, -0.25, 0, 1.2], [1.1, -0.6, 0, 1.3], [1.2, -0.2, 0, 0.8], [3.3, -0.2, 0, 0.9], [3.6, -0.9, 1, 1.15], [3.8, -0.3, 0, 1.4], [4.3, -1.1, 1, 1.1], [4.35, -0.4, 0, 1.4], [3.4, -1.4, 2, 1.3], [4.1, -1.7, 0, 1.3]];
  P3.forEach(([s, d, kind, sc], i) => plant(k, f, a + s, d, kind, i % 3, sc));
  lion(k, f, a + 1.75, -0.7, '#e4e2dc'); lion(k, f, a + 2.95, -0.6, '#e4e2dc', 1.1);
}

function u249(k: Kit) {
  const a = U[1], b = U[2], { open } = HU[1], W = M.w249;
  classical(k, 1, W, M.t249, M.s249);
  pier(k, a, a + 0.45, open + 0.05, W, -0.6, 0.05);
  k.use(worn(W, 0.45)); k.bevel(f, b - 0.55, -0.3, -0.7, b, 1.2, 0.08, 0.2, 15); k.use(W); k.bevel(f, b - 0.55, 1.2, -0.7, b, open + 0.05, 0.08, 0.2, 15);
  arcadeArch(k, a, open, W); arcadeArch(k, b - 0.2, open, W);
  arcade(k, 1, '#ffe0c0', 0.6);
  const o: Hole = [a + 0.7, 0, b - 1.9, 2.5], dr: Hole = [b - 1.65, 0, b - 0.8, 2.5];
  const g = front(k, a, b, open, P('#e4e0d8', 0.25), [o, dr]);
  board(k, g, o[0], 2.55, o[2], 3.1, 0, 0.08, 'zifascia', 0.6, C('#7a3458'));
  const blk = C('#262426');
  board(k, g, dr[0] - 0.1, 2.6, dr[2] + 0.1, 3.15, 0, 0.06, 'zige', 0.6, blk);
  board(k, g, dr[0] - 0.22, 1.2, dr[0] - 0.04, 2.5, 0, 0.04, 'coupA', 0.4, blk); board(k, g, dr[2] + 0.04, 1.2, dr[2] + 0.22, 2.5, 0, 0.04, 'coupB', 0.4, blk);
  const back = shell(k, g, a + 0.5, b - 1.8, -0.15, 3.0, { wall: '#e0dcd4', floor: '#b0aca4', depth: 6, light: '#fff0e0', power: 1.2, amb: 0.4 });
  counter(k, g, a + 0.9, b - 2.2, -1.8, -1.3, C('#6a4a3a'), T('#a08060'), 0.8);
  k.use(C('#303034')); k.box(g, a + 1.3, 1.0, -1.6, a + 1.8, 1.35, -1.56, 63); k.art(g, 'screen', a + 1.32, 1.03, a + 1.78, 1.33, -1.55, 0.8);
  k.use(C('#e8e4dc')); k.box(g, a + 2.1, 1.0, -1.6, a + 2.4, 1.1, -1.4, 31);
  vase(k, g, b - 2.4, 1.0, -1.5, '#c8b060', 0.8);
  stool(k, g, a + 1.5, -2.2, '#3a3a3c', 0.45);
  framed(k, shift(g, 0, back), 'shrine', a + 0.7, 0.3, b - 2.0, 2.5, 0.9);
  framed(k, k.side(g, a + 0.5, back, -0.4, 1), 'books', 2.6, 0.3, 5.0, 2.1, 0.6, T('#c8b8a0'), 0.3);
  framed(k, k.side(g, b - 1.8, back, -0.4, -1), 'art3', 1.5, 1.1, 2.2, 2.5); framed(k, k.side(g, b - 1.8, back, -0.4, -1), 'notice', 3.4, 1.3, 4.6, 2.1);
  k.indoor = 0;
  glazing(k, g, o[0], WALK, o[2], o[3], -0.15, M.alu, 3);
  k.use({ ...M.glass, frost: 0.7 }); k.rect(g, o[0], 1.15, o[2], 1.4, -0.14); k.rect(g, o[0], 2.05, o[2], 2.15, -0.14);
  casement(k, g, dr[0], WALK, dr[2], dr[3], -0.15, M.alu, { room: 'lobby', lit: 0.3, kelvin: 3500, seed: 249, reflect: 0.4 }, 1, 1);
  k.art(g, 'poster', dr[0] + 0.08, 1.6, dr[2] - 0.08, 2.42, -0.13, 0.1);
  bin(k, f, b - 0.95, -0.5);
}

/** On Cheong: white panels between olive pilasters, banded at each floor. */
function onCheong(k: Kit, i: 2 | 3, W: HeroSurface) {
  const a = U[i], b = U[i + 1], { open, top } = HU[i], dep = -0.25, wins = WINS[i], O = M.olive;
  k.use(W); k.wall(f, a, open, b, top, 0, wins);
  for (const x of [a, b - 0.4]) {
    pier(k, x, x + 0.4, open, M.granite, -0.7, 0.2);
    k.use(O); k.bevel(f, x, open + 0.4, 0, x + 0.4, top, 0.25, 0.03, 29); k.use(M.granite); k.box(f, x, open, 0, x + 0.4, open + 0.4, 0.25, 13);
    k.use(M.granite); k.box(f, x, open - 0.1, -0.7, x + 0.4, open + 0.05, 0.22, OUTB);
  }
  wins.forEach((o, j) => {
    const [p, q, r, t] = o, wide = r - p > 1;
    recess(k, f, o, dep, 0, W);
    casement(k, f, p, q, r, t, dep, M.frame251, { ...home(2510 + i * 20 + j, j === 4 ? 0.35 : 0, 0.1 + (j % 3) * 0.15), reflect: 0.55, tint: '#8a949c' }, wide ? 4 : 2, 6);
    k.use(O); k.box(f, p - 0.05, t, 0, r + 0.05, t + 0.12, 0.08, OUTB);
    if (j % 3 === 0) {
      k.box(f, a + 0.4, q - 0.16, 0, b - 0.4, q, 0.14, OUTB);
      if (i === 2) k.box(f, a + 0.4, t + 0.3, 0, b - 0.4, t + 0.46, 0.12, OUTB);
      k.use({ ...W, wear: 0.5 }); k.rect(f, a + 0.4, q - 0.7, b - 0.4, q - 0.16, 0.005);
    }
  });
  k.use(O); k.box(f, a, top - 0.5, 0, b, top, 0.27, OUTB);
  arcade(k, i, '#ffe4c8', 0.7, M.floorGrey);
  awning(k, f, a + 0.45, b - 0.45, open - 0.02, 0.9, 0.5, M.greenFab, 0.2, -0.35, true);
}

function u251(k: Kit) {
  const a = U[2], b = U[3], c = mid(2), { open } = HU[2];
  onCheong(k, 2, M.w251);
  k.sign(f, c - 1.2, 12.5, c - 0.5, 13.2, 0.03, '安', '#8a7a58', 0.02, 'serif'); k.sign(f, c + 0.5, 12.5, c + 1.2, 13.2, 0.03, '昌', '#8a7a58', 0.02, 'serif');
  const o: Hole = [a + 0.6, 0, b - 0.6, 2.9];
  const g = front(k, a, b, open, P('#d8d6d0', 0.3), [o]);
  k.use(M.steel); k.box(g, o[0], 2.9, 0, o[2], 3.2, 0.25, OUTB);
  const back = shell(k, g, a + 0.3, b - 0.3, -0.15, 3.1, { wall: '#e0d4c0', floor: '#c0b8a8', depth: 8, light: '#fff0dc', power: 1.5, indoor: 0.8, amb: 0.4 });
  // lit jewellery showcases
  const wood = T('#6a4a38');
  showcase(k, g, a + 0.9, a + 1.45, back + 2.2, -1.0, wood, 0.8, 0.25, 'tray'); showcase(k, g, b - 1.45, b - 0.9, back + 2.2, -1.0, wood, 0.8, 0.25, 'tray');
  showcase(k, g, a + 1.5, b - 1.5, back + 1.6, back + 2.1, wood, 0.8, 0.25, 'tray');
  const L = k.side(g, a + 0.3, back, -0.6, 1), Rt = k.side(g, b - 0.3, back, -0.6, -1);
  for (const q of [L, Rt]) framed(k, q, 'jewel', 2.2, 1.3, 5.2, 2.6, 0.8, wood, 0.15);
  framed(k, shift(g, 0, back), 'ocwall', c - 1.0, 1.35, c + 1.0, 2.75, 0.9, wood);
  for (const d of [-1.8, -3.4, -5.0]) { stool(k, g, a + 1.75, d, '#7a2a2a', 0.6); stool(k, g, b - 1.75, d - 0.5, '#7a2a2a', 0.6); }
  k.indoor = 0;
  cctv(k, g, a + 0.5, 3.3);
  plant(k, f, a + 0.75, -0.5, 0, 1, 0.9); plant(k, f, b - 0.75, -0.6, 2, 2, 1.0);
  body(k, 2, M.w251, R('#e0e0dc', 0.4));
}

function u253(k: Kit) {
  const a = U[3], b = U[4], c = mid(3), { open, top } = HU[3];
  onCheong(k, 3, M.w253);
  k.sign(f, c - 1.0, 12.6, c - 0.4, 13.2, 0.03, '安', '#8a7a58', 0.02, 'serif'); k.sign(f, c + 0.4, 12.6, c + 1.0, 13.2, 0.03, '昌', '#8a7a58', 0.02, 'serif');
  pipe(k, f, a + 0.2, 0, top, C('#4e5a48'), 0.06, 0.32);
  // roof balustrade and telecom masts
  k.use(M.w253); k.box(f, a, top + 0.9, -0.25, b, top + 1.05, 0.05, 61);
  for (const x of [a, c - 0.15, b - 0.3]) k.box(f, x, top, -0.3, x + 0.3, top + 0.9, 0, 15);
  for (let x = a + 0.5; x < b - 0.4; x += 0.3) k.box(f, x, top, -0.18, x + 0.1, top + 0.9, -0.08, 15);
  // the balustrade returns along the exposed side over 255
  const sd = k.side(f, b, -HU[3].len, 0, 1);
  k.box(sd, 0.3, top + 0.9, -0.25, sd.len, top + 1.05, 0, 61);
  for (let x = 0.5; x < sd.len - 0.2; x += 0.3) k.box(sd, x, top, -0.18, x + 0.1, top + 0.9, -0.08, 15);
  for (let x = 4; x < sd.len; x += 4) k.box(sd, x - 0.3, top, -0.3, x, top + 0.9, 0, 15);
  for (const [x, d] of [[a + 1.0, -3], [a + 2.6, -4.5], [b - 1.0, -3.2], [a + 1.8, -7]]) {
    k.use(M.alu); k.post(f, x, d, 0.07, top, top + 3.6, 6);
    k.use(C('#c8c8c4', { wear: 0.3 })); for (const e of [-0.25, 0.25]) k.box(f, x + e - 0.14, top + 1.8, d - 0.08, x + e + 0.14, top + 3.4, d + 0.08, 63);
  }
  k.use(R('#d0d0cc', 0.4)); k.box(f, a + 1, top, -12, b - 1, top + 2.4, -9, 31);
  const sh: Hole = [a + 0.8, 0, b - 1.9, 2.7], dr: Hole = [b - 1.7, 0, b - 0.7, 2.5];
  const g = front(k, a, b, open, P('#d4d0c8', 0.3), [sh, dr]);
  k.art(g, 'shutter', sh[0], WALK, sh[2], sh[3], -0.15, 0);
  k.use(C('#c8b48c', { rough: 0.6 })); k.rect(g, dr[0], WALK, dr[2], dr[3], -0.15); ring4(k, g, dr[0], WALK, dr[2], dr[3], 0.08, -0.15, -0.08);
  k.use(M.alu); k.box(g, dr[0] + 0.15, 1.0, -0.15, dr[0] + 0.19, 1.3, -0.08, 63);
  meter(k, g, a + 0.5, 1.6, open);
  bin(k, f, a + 0.8, -0.5, '#6a7070'); bin(k, f, a + 1.5, -0.6, '#6a7070'); bin(k, f, b - 0.8, -0.5);
  body(k, 3, M.w253, R('#e2e2de', 0.4));
}

export function north(k: Kit) { u247(k); u249(k); u251(k); u253(k); }
