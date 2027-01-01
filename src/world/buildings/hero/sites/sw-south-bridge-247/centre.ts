// 255-259 South Bridge Road: Heng Fatt pawnshop, Kim Joo Guan and Madame Ooze under the Atelier hostel.
import { arcade, body, canopy, front, home, pier, relief } from './common';
import { cctv, cornice, louvres, panel, recess, ring4, sash } from './detail';
import { OUTB, ROW, shift } from './kit';
import type { Hole, Kit } from './kit';
import { C, Fab, G, M, P, T, vary } from './look';
import { ARC, HU, U, WINS, crown257, crown259, mid } from './plan';
import { WALK, awning, bin, bistro, board, casement, counter, framed, glazing, hinge, lion, pendant, plant, shelves, shell, showcase, shutters, stool } from './props';

const f = ROW;

function u255(k: Kit) {
  const a = U[4], b = U[5], c = mid(4), { open, top } = HU[4], W = M.w255, dep = -0.3;
  k.use(W); k.wall(f, a, open, b, top, 0, WINS[4]);
  WINS[4].forEach((o, j) => {
    const [p, q, r, t] = o;
    recess(k, f, o, dep, 0, W);
    casement(k, f, p, t - 0.5, r, t, dep, M.red255, home(2550 + j, 0), 3, 1);
    shutters(k, f, p, q, r, t - 0.5, dep + 0.08, M.red255, 0, j === 1 ? 0.08 : 0);
  });
  // deep projecting parapet
  k.use(vary(W, 7)); k.box(f, a, 7.15, 0, b, top, 0.3, OUTB);
  k.use(P('#d8d2c0', 0.4)); k.box(f, a, top, -0.3, b, top + 0.1, 0.36, 61);
  for (const x of [a, b - 0.4]) { pier(k, x, x + 0.4, open, M.maroon, -0.7, 0.1); k.use(W); k.box(f, x, open, 0, x + 0.4, 7.15, 0.12, 13); }
  arcade(k, 4, '#ffd8b0', 0.6);
  awning(k, f, a + 0.3, b - 0.3, open - 0.02, 0.7, 0.4, Fab('#3a3032', { wear: 0.3 }), 0.22, -0.3, false, C('#3a3032'), ['', 'hengval', 0.1]);
  // recessed entrance flanked by heavy doors swung open
  const g = front(k, a, b, open, M.maroon, [[a + 0.5, 0, b - 0.5, 3.1]]);
  const L = hinge2(a + 0.5, c - 0.8), Rr = hinge2(c + 0.8, b - 0.5, true);
  for (const [q, len] of [L, Rr]) {
    k.use(M.maroon); k.wall(q, 0, 0, len, 3.1, 0, [[0.45, 1.1, len - 0.45, 2.3]]); k.reveal(q, 0.45, 1.1, len - 0.45, 2.3, -0.1, 0);
    casement(k, q, 0.45, 1.1, len - 0.45, 2.3, -0.1, M.alu, { room: 'shop', lit: 0.25, kelvin: 4000, seed: 255, reflect: 0.5 }, 2, 1);
    k.use(M.alu); for (let x = 0.55; x < len - 0.5; x += 0.12) k.bar(q, x, 1.15, x, 2.25, 0.02, -0.05, -0.03);
    if (q === Rr[0]) continue;
    k.use(C('#cfc4b4')); k.arch(q, len / 2, 0.6, 0.28, 0.28, 0.035, 0, 0.01, 14, 0.001, Math.PI * 2);
    k.sign(q, len / 2 - 0.18, 0.42, len / 2 + 0.18, 0.78, 0.02, '當', '#cfc4b4', 0.05, 'serif');
  }
  for (const q of [hinge(g, a + 0.55, 0.75, 0.45, -0.9), hinge(g, b - 0.55 - 0.38, 0, 0.45, 0.9)]) {
    k.use(C('#3e2424')); k.box(q, 0, WALK, -0.1, 0.85, 2.6, 0, 62); k.art(q, 'dangdoor', 0.02, WALK + 0.05, 0.83, 2.55, 0.008, 0.05);
  }
  k.use(M.soffit); k.flat(g, a + 0.5, -1.2, b - 0.5, 0, 3.1, true); k.use(M.walk); k.flat(g, a + 0.5, -1.2, b - 0.5, 0, WALK);
  board(k, g, c - 0.8, 2.5, c + 0.8, 3.05, -1.2, -1.05, 'hengplaque', 0.8, C('#1a1616'), '#ffd890');
  k.use(C('#5a2424')); k.rect(g, c - 0.8, 3.05, c + 0.8, 3.1, -1.2);
  k.use(C('#b02a26', { rough: 0.8 }));
  for (const e of [-0.85, 0.85]) { k.box(g, c + e - 0.03, 1.9, -1.1, c + e + 0.03, 3.1, -1.02, 13); k.blob(k.p(g, c + e, 2.35, -1.0), 0.08, 0.12, 0.08, 6); }
  k.use(C('#b02a26')); k.box(g, c - 0.88, 3.05, -1.1, c + 0.88, 3.12, -1.02, 33);
  const back = shell(k, g, c - 1.6, c + 1.6, -1.2, 2.8, { wall: '#a8a094', floor: '#8a8680', depth: 4.5, light: '#fff0e0', power: 0.9, amb: 0.2 });
  k.use({ mat: 'plaster', tint: '#a8a094' }); for (const [p, r] of [[c - 0.8, c - 1.6], [c + 1.6, c + 0.8]]) k.quad(k.p(g, p, 0.15, -1.21), k.p(g, r, 0.15, -1.21), k.p(g, r, 2.8, -1.21), k.p(g, p, 2.8, -1.21));
  k.quad(k.p(g, c + 0.8, 2.5, -1.21), k.p(g, c - 0.8, 2.5, -1.21), k.p(g, c - 0.8, 2.8, -1.21), k.p(g, c + 0.8, 2.8, -1.21));
  counter(k, g, c - 1.6, c + 1.6, back + 1.2, back + 1.7, T('#5a3a2c'), M.alu, 1.05);
  k.use(M.alu); for (let x = c - 1.5; x < c + 1.6; x += 0.15) k.bar(g, x, 1.25, x, 2.8, 0.025, back + 1.6, back + 1.63);
  framed(k, shift(g, 0, back), 'lockers', c - 1.2, 0.6, c + 1.2, 2.6, 0.6);
  k.indoor = 0;
  glazing(k, g, c - 0.8, WALK, c + 0.8, 2.5, -1.2, M.iron, 2);
  body(k, 4, W);
}
function hinge2(s0: number, s1: number, right = false) {
  const dd = right ? 1.2 : -1.2;
  return [hinge(f, s0, -ARC + (right ? -1.2 : 0), s1 - s0, dd), Math.hypot(s1 - s0, dd)] as const;
}

function u257(k: Kit) {
  const a = U[5], b = U[6], c = mid(5), { open, top } = HU[5], W = M.w257, O = M.o257, S = M.s257, dep = -0.25;
  k.use(W); k.wall(f, a, open, b, top, 0, WINS[5]);
  WINS[5].forEach(([p, q, r, t], j) => {
    const m = (p + r) / 2, w = (r - p) / 2, sp = t - 0.25, tr = sp - 0.3;
    k.use(W); k.jambs(f, p, q, r, sp, dep, 0); k.spandrel(f, m, sp, w, 0.25, t, dep, 0, 8);
    k.pane(f, p, tr, r, sp, dep - 0.01, home(2570 + j, 0));
    k.use(C('#6a6e70', { rough: 0.2 })); k.shape(f, k.oval(m, sp, w, 0.25, 8, 0, Math.PI), dep);
    k.use(S); ring4(k, f, p, q, r, sp, 0.07, dep, dep + 0.1); k.box(f, m - 0.04, q, dep, m + 0.04, tr, dep + 0.1, 13); k.box(f, p, tr - 0.05, dep, r, tr + 0.03, dep + 0.1, 49);
    for (let i = 1; i < 6; i++) { const x = p + (i * 2 * w) / 6; k.bar(f, x, tr, x, sp + 0.24 * Math.sqrt(1 - ((x - m) / w) ** 2), 0.035, dep, dep + 0.05); }
    for (const [x0, x1] of [[p + 0.07, m - 0.04], [m + 0.04, r - 0.07]]) {
      panel(k, f, x0, q + 0.07, x1, q + 0.85, dep, M.white);
      louvres(k, f, x0, q + 0.95, x1, tr - 0.4, dep, C('#8a8470'), C('#5a5648'));
      panel(k, f, x0, tr - 0.35, x1, tr - 0.05, dep, M.white);
      k.use(S); ring4(k, f, x0, q + 0.07, x1, tr - 0.05, 0.05, dep, dep + 0.07); for (const y of [q + 0.85, tr - 0.4]) k.box(f, x0, y, dep, x1, y + (y < tr - 0.5 ? 0.1 : 0.05), dep + 0.07, 49);
    }
    k.use(O); k.arch(f, m, sp, w, 0.25, 0.14, 0, 0.08, 8); k.box(f, m - 0.1, t - 0.05, 0, m + 0.1, t + 0.25, 0.13, OUTB);
    for (const x of [p - 0.13, r]) k.box(f, x, q, 0, x + 0.13, sp, 0.07, 13);
  });
  for (const e of [-0.65, 0.65]) { k.use(M.trim); k.box(f, c + e - 0.1, 4.5, 0, c + e + 0.1, 6.6, 0.14, 13); relief(k, f, c + e, 6.6, 0.3, 0.14, O); }
  k.use(M.trim); cornice(k, f, a, b, 3.95, 0.4, 0.2); cornice(k, f, a, b, 3.5, 0.2, 0.1);
  canopy(k, a + 0.3, b - 0.3, 7.95);
  k.use(W); k.skyline(f, crown257(), top, 0.3);
  k.use(C('#5a5a58', { rough: 0.7 })); k.trace(f, crown257(), 0.1, -0.32, 0.05);
  k.use(M.trim); k.box(f, c - 0.2, top, 0, c + 0.2, top + 1.15, 0.08, 13);
  for (const x of [a, b - 0.45]) {
    pier(k, x, x + 0.45, 3.0, O, -0.6, 0.12);
    k.use(W); k.bevel(f, x, 3.0, -0.6, x + 0.45, open, 0.12, 0.03, 15); k.bevel(f, x, open, 0, x + 0.45, top + 0.5, 0.12, 0.03, 29);
    k.use(O); k.box(f, x, 4.4, 0, x + 0.45, 4.7, 0.16, OUTB); relief(k, f, x + 0.225, 7.2, 0.36, 0.12, O);
  }
  arcade(k, 5, '#ffcc98', 0.9);
  const blk = Fab('#2c2c30', { wear: 0.2 });
  awning(k, f, a + 0.5, b - 0.5, open + 0.15, 0.85, 0.95, blk, 0.36, -0.35, false, C('#3a3a3e'), ['kjgawn', 'kjgval', 0.18]);
  const o: Hole = [a + 0.6, 0, b - 0.6, 2.9];
  const g = front(k, a, b, open, P('#d0c4a8', 0.3), [o]);
  const back = shell(k, g, a + 0.3, b - 0.3, -0.15, 3.1, { wall: '#c8b494', floor: '#a87a60', depth: 7, power: 1.3, indoor: 0.8, amb: 0.3, lamps: 'spot' });
  const wood = T('#8a6444');
  showcase(k, g, a + 0.8, c + 0.5, -2.6, -2.0, wood, 0.85, 0.45, 'meat');
  k.art(g, 'menu3', a + 0.8, 2.3, a + 2.0, 2.8, -2.6, 0.4); k.use(M.iron); k.box(g, a + 0.78, 2.28, -2.66, a + 2.02, 2.82, -2.61, 62);
  shelves(k, k.side(g, b - 0.3, back, -0.4, -1), 4.4, 6.5, 0.3, 4, wood, ['#a8322c', '#c89a40', '#7a2420', '#d8c8a0']);
  framed(k, k.side(g, b - 0.3, back, -0.4, -1), 'gifts', 0.8, 0.5, 3.8, 2.3, 0.8, wood, 0.3);
  const L = k.side(g, a + 0.3, back, -0.4, 1);
  framed(k, L, 'gifts', 3.2, 0.5, 6.2, 2.3, 0.8, wood, 0.3); framed(k, L, 'art3', 1.0, 1.1, 1.7, 2.5);
  const B = shift(g, 0, back);
  framed(k, B, 'kjgwall', c - 0.4, 1.9, c + 1.2, 2.7, 0.9); framed(k, B, 'gifts', a + 0.9, 0.2, b - 0.9, 1.75, 0.6, wood, 0.2);
  counter(k, g, b - 1.6, b - 0.9, -4.2, -3.2, C('#a8322c'), wood, 0.8);
  for (let i = 0; i < 6; i++) { k.use(C(i % 2 ? '#c89a40' : '#a8322c')); const x = b - 1.55 + (i % 2) * 0.32, z = -4.1 + Math.floor(i / 2) * 0.3; k.box(g, x, 1.0, z, x + 0.28, 1.15 + (i % 3) * 0.1, z + 0.26, 31); }
  for (const d of [-1.4, -3.6, -5.4]) pendant(k, g, c + 0.9, d, 3.1, 0.45, '#ffd090', 0.15);
  k.indoor = 0;
  // roll-up banner
  k.use(M.alu); k.box(f, a + 1.0, WALK, -1.3, a + 1.74, WALK + 0.1, -1.15, 31); k.box(f, a + 1.02, 2.1, -1.24, a + 1.72, 2.12, -1.21, 63);
  k.use(C('#8a8a88')); k.box(f, a + 1.02, 0.2, -1.235, a + 1.72, 2.1, -1.225, 2);
  k.art(f, 'rollup', a + 1.02, 0.2, a + 1.72, 2.1, -1.22, 0.25);
  lion(k, f, a + 0.72, -0.4, '#a4a29c', 0.9); lion(k, f, b - 0.75, -0.4, '#a4a29c', 0.9);
  body(k, 5, W);
}

function u259(k: Kit) {
  const a = U[6], b = U[7], c = mid(6), { open, top } = HU[6], W = M.w259, dep = -0.22, fr = C('#d8d0c0');
  k.use(W); k.wall(f, a, open, b, top, 0, WINS[6]);
  WINS[6].forEach((o, j) => {
    const [p, q, r, t] = o, tall = t - q > 1;
    recess(k, f, o, dep, 0, W);
    sash(k, f, o, dep, fr, { ...home(2590 + j, j === 2 ? 0.4 : 0, 0.15), tint: '#8a98a4', reflect: 0.55 }, 2, tall ? 4 : 2, 0.07);
    k.use(M.trim); k.box(f, p - 0.2, t + 0.08, 0, r + 0.2, t + 0.18, 0.35, OUTB); k.box(f, p - 0.08, q - 0.08, 0, r + 0.08, q, 0.1, OUTB);
    k.use({ ...W, wear: 0.55 }); k.rect(f, p, q - 0.5, r, q - 0.08, 0.005);
  });
  k.use(M.trim); k.box(f, a, 4.4, 0, b, 4.55, 0.12, OUTB); k.box(f, c - 0.3, 4.55, 0, c + 0.3, top + 1.2, 0.1, 29);
  k.use(W); k.skyline(f, crown259(), top, 0.3);
  for (const x of [a, b - 0.5]) { pier(k, x, x + 0.5, open, M.p259, -0.6, 0.15); k.use(M.p259); k.bevel(f, x, open, 0, x + 0.5, top + 0.5, 0.15, 0.04, 29); }
  arcade(k, 6, '#ffc890', 1.1);
  const fab = Fab('#7a726c', { wear: 0.25 });
  awning(k, f, a + 0.4, b - 0.4, open - 0.02, 0.8, 0.95, fab, 0.28, -0.3, true, C('#6a645e'), ['oozeawn', 'oozeval', 0.05]);
  const o: Hole = [a + 0.5, 0, b - 0.5, 2.9];
  const g = front(k, a, b, open, P('#8a7c6c', 0.3), [o]);
  const back = shell(k, g, a + 0.3, b - 0.3, -0.15, 3.1, { wall: '#b09a80', floor: '#7a6654', ceil: '#6a5c50', depth: 7, light: '#ffc088', power: 1.6, indoor: 0.8, amb: 0.45, lamps: 'none' });
  const wood = T('#5a4030');
  const y = showcase(k, g, a + 0.7, c + 0.4, -2.4, -1.8, wood, 0.9, 0.5, undefined, M.iron);
  for (let i = 0; i < 7; i++) { k.use(C(['#e8d8b8', '#6a4a3a', '#d89a90', '#e0b860'][i % 4])); k.post(g, a + 0.9 + i * 0.28, -2.1, 0.1, y + 0.01, y + 0.13, 8, 0.1, true); }
  k.use(M.glass); k.flat(g, a + 0.72, -2.38, c + 0.38, -1.82, y + 0.25);
  k.use(G('#8aa0ff', 2.5, { glowColor: '#5a78ff', indoor: 1 }));
  const nx = a + 1.2; k.trace(g, [[nx, 2.4], [nx + 0.3, 2.4], [nx + 0.25, 1.95], [nx + 0.05, 1.95]], 0.025, -1.0, -1.0, true);
  k.trace(g, [[nx + 0.15, 2.2], [nx + 0.22, 2.6], [nx + 0.32, 2.62]], 0.025, -1.0, -1.0);
  k.art(g, 'menu2', a + 2.0, 2.2, a + 3.4, 2.82, -2.4, 0.9);
  for (const x of [a + 1.1, c, b - 1.1]) for (const d of [-1.2, -3.4]) pendant(k, g, x, d, 3.1, 0.6 + ((x * 7) % 0.3), '#ffb870', 0.14, d < -3 && x === c ? 1 : 0);
  const B = shift(g, 0, back);
  framed(k, B, 'bar', a + 0.8, 1.2, b - 0.8, 2.7, 1.1, wood, 0.15, '#ffc080');
  counter(k, g, a + 0.8, b - 0.8, back + 1.0, back + 1.5, wood, C('#c8c0b4'), 1.0);
  for (let i = 0; i < 4; i++) stool(k, g, a + 1.1 + i * 0.8, back + 1.9, '#3a2c24', 0.7);
  const L = k.side(g, a + 0.3, back, -0.4, 1), Rt = k.side(g, b - 0.3, back, -0.4, -1);
  framed(k, L, 'art1', 0.5, 1.4, 1.3, 2.4, 0.6); framed(k, L, 'art2', 3.2, 1.5, 4.4, 2.3, 0.6);
  framed(k, Rt, 'art2', 4.6, 1.5, 5.8, 2.3, 0.6); framed(k, Rt, 'fridge', 2.6, 0.2, 3.4, 2.1, 0.8, M.iron, 0.5);
  bistro(k, g, b - 1.3, -1.3, 0.4); bistro(k, g, a + 1.3, -3.9, 1.2);
  k.indoor = 0;
  glazing(k, g, o[0], WALK, o[0] + 1.0, o[3], -0.15, M.iron, 1);
  bistro(k, f, a + 1.4, -1.2, 0.05); bistro(k, f, c + 0.5, -1.45, 0.2);
  plant(k, f, a + 0.8, -2.2, 2, 0, 1.2); plant(k, f, b - 0.8, -2.15, 0, 1, 1.0);
  cctv(k, f, b - 0.25, 4.1, 0.15);
  bin(k, f, b - 0.85, -0.48);
  body(k, 6, W);
}

export function centre(k: Kit) { u255(k); u257(k); u259(k); }
