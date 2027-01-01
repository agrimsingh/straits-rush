// 261-265 South Bridge Road: Butter Town, Coller hostel and the tower end of the 1910 Eu Yan Sang building.
import type { Vec2 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { arcade, body, canopy, front, home, pier, relief, worn } from './common';
import { cornice, louvres, panel, ring4, sash } from './detail';
import { OUTB, ROW, W as plan, shift } from './kit';
import type { Hole, Kit } from './kit';
import { C, Fab, M, P, R, T, clay } from './look';
import { ARC, HU, REC265, U, WINS, crown261, mid } from './plan';
import { WALK, bistro, board, casement, counter, framed, glazing, pendant, pipe, plant, shell, showcase, shutters } from './props';

const f = ROW;

/** Light from a spot under the canopy of 261 falls down its upper front. */
export const wash261 = (k: Kit, s: HeroSurface): HeroSurface => ({ ...s, glow: 0.3, glowColor: '#ffc040', wash: [k.g + 7.2, 1.2] });

function u261(k: Kit) {
  const a = U[7], b = U[8], c = mid(7), { open, top } = HU[7], W = M.w261, dep = -0.3;
  const lit = wash261(k, W), tr261 = wash261(k, M.trim);
  k.use(W); k.wall(f, a, open, b, 4.7, 0); k.use(lit); k.wall(f, a, 4.7, b, 8.0, 0, WINS[7]); k.use(W); k.wall(f, a, 8.0, b, top, 0);
  WINS[7].forEach(([p, q, r, t], j) => {
    const m = (p + r) / 2, w = (r - p) / 2, sp = t - 0.3, tr = sp - 0.3;
    k.use(W); k.jambs(f, p, q, r, sp, dep, 0); k.spandrel(f, m, sp, w, 0.3, t, dep, 0, 8);
    k.pane(f, p, tr, r, sp, dep - 0.01, home(2610 + j, j === 1 ? 0.35 : 0));
    k.use(C('#6a7074', { rough: 0.2 })); k.shape(f, k.oval(m, sp, w, 0.3, 8, 0, Math.PI), dep);
    k.use(M.s261); k.arch(f, m, sp, w - 0.06, 0.24, 0.06, dep, dep + 0.07, 8); k.box(f, p, tr, dep, r, tr + 0.08, dep + 0.1, 49); k.bar(f, p, sp, r, sp, 0.04, dep, dep + 0.05);
    for (let i = 1; i < 5; i++) { const x = p + (i * 2 * w) / 5; k.bar(f, x, tr, x, sp + 0.28 * Math.sqrt(1 - ((x - m) / w) ** 2), 0.04, dep, dep + 0.05); }
    sash(k, f, [p, q, r, tr], dep, M.white, { ...home(2610 + j, j === 1 ? 0.35 : 0, 0.1), reflect: 0.55 }, 2, 4, 0.07);
    k.use(C('#c8c8c4', { rough: 0.5 })); k.bar(f, p, q + 0.9, r, q + 0.9, 0.05, -0.15, -0.1); for (let x = p + 0.15; x < r - 0.05; x += 0.15) k.bar(f, x, q, x, q + 0.9, 0.035, -0.14, -0.11);
    shutters(k, f, p, q, r, tr, 0.02, wash261(k, j === 2 ? C('#b8b4a8') : M.s261), 0.75 + j * 0.06, 0.85 - j * 0.07);
    k.use(tr261); k.arch(f, m, sp, w, 0.3, 0.13, 0, 0.08, 8); k.box(f, m - 0.09, t - 0.04, 0, m + 0.09, t + 0.22, 0.12, OUTB);
    for (const x of [p - 0.13, r]) k.box(f, x, q, 0, x + 0.13, sp, 0.07, 13);
  });
  for (const e of [-0.65, 0.65]) relief(k, f, c + e, 6.65, 0.3, 0.07, tr261);
  k.use(tr261); k.box(f, a, 4.68, 0, b, 4.8, 0.12, OUTB);
  canopy(k, a + 0.2, b - 0.2, 8.1);
  k.use(M.lamp); k.flat(f, c - 0.1, 0.3, c + 0.1, 0.45, 7.86, true);
  k.use(W); k.skyline(f, crown261(), top, 0.3);
  k.use(C('#8a5a4c', { rough: 0.7 })); k.trace(f, crown261(), 0.1, -0.32, 0.05);
  for (const x of [a, b - 0.4]) { k.use(W); k.bevel(f, x, open, 0, x + 0.4, 4.7, 0.12, 0.03, 13); k.use(lit); k.bevel(f, x, 4.7, 0, x + 0.4, 8.0, 0.12, 0.03, 13); k.use(W); k.bevel(f, x, 8.0, 0, x + 0.4, top + 0.4, 0.12, 0.03, 29); relief(k, f, x + 0.2, 6.9, 0.34, 0.12, tr261); k.use(tr261); k.box(f, x, 4.68, 0, x + 0.4, 5.0, 0.16, OUTB); }
  pipe(k, f, b - 0.45, 0, 7.8, C('#d8c080'), 0.06, 0.2);
  pier(k, a, a + 0.4, open, W, -0.6, 0.08);
  // rounded pier on the right
  k.use(worn(W, 0.45)); k.post(f, b - 0.55, -0.55, 0.6, -0.3, 0.6, 16); k.use(W); k.post(f, b - 0.55, -0.55, 0.6, 0.6, open, 16);
  k.use(W); k.box(f, b - 0.55, -0.3, -ARC, b, open, -0.55, 4);
  const lw = k.side(f, a + 0.2, -ARC, -0.6, 1); k.rect(lw, 0, 0, lw.len, open);
  k.use(C('#b8302a', { rough: 0.5 })); k.box(lw, 1.3, 1.0, 0, 1.65, 1.35, 0.12, 61);
  k.art(lw, 'num261', 1.35, 1.5, 1.59, 1.68, 0.01, 0);
  arcade(k, 7, '#ffd8a8', 0.9, M.walk, P('#d8c48c', 0.1, { bounce: 0.2 }));
  const o: Hole = [a + 0.5, 0, b - 0.7, 3.2], sp = o[0] + 0.8;
  const g = front(k, a, b, open, W, [o]);
  const s0 = o[0] - 0.1, s1 = b - 0.3;
  const back = shell(k, g, s0, s1, -0.15, 3.3, { wall: '#ece6d8', floor: '#b4b0a8', depth: 9, light: '#ffe4c0', power: 1.6, indoor: 0.85, amb: 0.45, lamps: 'none', right: { mat: 'brick', tint: '#b06a50' } });
  const L = k.side(g, s0, back, -0.15, 1), Rt = k.side(g, s1, back, -0.15, -1), oak = T('#b08458');
  k.art(L, 'bwall', 0.4, 2.7, 2.8, 3.2, 0.01); framed(k, L, 'notice', 0.6, 1.2, 1.8, 2.0, 0.6, M.iron, 0.03);
  framed(k, L, 'chalk', 3.4, 1.9, 6.4, 2.9, 0.8, M.iron);
  counter(k, L, 3.2, 6.6, 0.02, 0.6, oak, C('#d8d4cc'), 0.9);
  k.use(M.alu); k.box(L, 4.0, 1.1, 0.1, 4.7, 1.5, 0.5, 31); k.use(M.iron); k.box(L, 5.2, 1.1, 0.1, 5.5, 1.55, 0.45, 31);
  k.use({ mat: 'paint', sculpt: 'checker' }); k.quad(k.p(g, s0 + 2.0, 0.16, -3.2), k.p(g, s0 + 2.0, 0.16, -8.0), k.p(g, s0, 0.16, -8.0), k.p(g, s0, 0.16, -3.2));
  // bakery cases down the middle
  const cx = s0 + 1.9;
  let y = showcase(k, g, cx - 0.3, cx + 0.4, -2.6, -1.5, C('#e8e4dc'), 0.8, 0.35);
  const buns = ['#5a3a2a', '#c8904a', '#8aa060', '#d8a860'];
  for (let i = 0; i < 12; i++) { k.use(C(buns[(i * 7) % 4])); k.blob(k.p(g, cx - 0.15 + (i % 3) * 0.2, y + 0.06, -1.65 - Math.floor(i / 3) * 0.26), 0.07, 0.05, 0.07, 5); }
  y = showcase(k, g, cx - 0.3, cx + 0.4, -6.2, -3.4, oak, 0.85, 0.6, undefined, oak);
  k.use(oak); k.flat(g, cx - 0.28, -6.18, cx + 0.38, -3.42, y + 0.3);
  k.use(C('#c88a40'));
  for (let d = -3.6; d > -6.1; d -= 0.28) for (const [x, h] of [[cx - 0.1, 0.06], [cx + 0.2, 0.06], [cx + 0.05, 0.35]]) k.blob(k.p(g, x, y + h, d), 0.09, 0.05, 0.09, 5);
  for (const d of [-3.8, -5.0, -6.2]) pendant(k, g, cx + 0.05, d, 3.3, 0.8, '#ffc070', 0.22, d === -5.0 ? 1.2 : 0);
  pendant(k, g, cx + 0.6, -1.8, 3.3, 0.5, '#ffd8a0', 0.15, 1.0);
  // trolley rack
  k.use(M.alu); for (let h = 0.3; h < 1.3; h += 0.15) k.box(g, s0 + 0.2, h, -3.0, s0 + 0.8, h + 0.02, -2.5, 19);
  for (const x of [s0 + 0.2, s0 + 0.78]) k.box(g, x, 0.15, -2.52, x + 0.02, 1.4, -2.5, 15);
  framed(k, Rt, 'menu2', Rt.len - 3.4, 1.6, Rt.len - 2.0, 2.2, 0.6, M.iron, 0.03);
  board(k, g, s1 - 0.75, 2.4, s1 - 0.05, 2.7, -5.05, -4.95, 'crema', 1.4, M.white);
  const B = shift(g, 0, back);
  framed(k, B, 'kitchen', s0 + 0.5, 1.3, s0 + 2.4, 2.55, 0.6, M.alu); framed(k, B, 'fridge', s1 - 1.1, 0.2, s1 - 0.3, 2.1, 0.9, M.iron, 0.4);
  counter(k, g, s0 + 0.4, s1 - 1.3, back + 1.0, back + 1.5, oak, C('#d8d4cc'), 1.0); k.art(g, 'tiles', s0 + 0.4, 0.25, s1 - 1.3, 1.15, back + 1.51);
  plant(k, g, s1 - 0.35, -0.6, 2, 1, 1.2, 0.15);
  k.indoor = 0;
  // black steel shopfront
  glazing(k, g, o[0], WALK, sp, 2.6, -0.15, M.iron, 1); glazing(k, g, sp, WALK, sp + 1.5, 2.6, -0.15, M.iron, 2); glazing(k, g, o[2] - 0.5, WALK, o[2], 2.6, -0.15, M.iron, 1);
  k.use(M.iron); k.rect(g, o[0], 2.6, sp, 3.2, -0.15);
  k.disc(g, 'butterdisc', o[0] + 0.4, 2.9, 0.24, -0.13, 0.6, 20, '#ffc040');
  board(k, g, sp, 2.6, o[2], 3.2, -0.2, -0.1, 'butter', 0.45, M.iron, '#ffb020');
  body(k, 7, W, R('#dcc888', 0.3));
}

function u263(k: Kit) {
  const a = U[8], b = U[9], c = mid(8), { open, top } = HU[8], W = M.w263, dep = -0.25, D = M.dark263;
  k.use(W); k.wall(f, a, open, b, top, 0, WINS[8]);
  for (const [p, q, r, t] of WINS[8]) {
    const m = (p + r) / 2, w = (r - p) / 2, sp = t - w;
    k.use(W); k.jambs(f, p, q, r, sp, dep, 0); k.spandrel(f, m, sp, w, w, t, dep, 0, 12);
    k.use(D); k.shape(f, k.oval(m, sp, w, w, 12, 0, Math.PI), dep); ring4(k, f, p, q, r, sp, 0.1, dep, dep + 0.1); k.box(f, m - 0.06, q, dep, m + 0.06, sp, dep + 0.1, 13);
    k.use(M.white); k.arch(f, m, sp + 0.08, w - 0.2, w - 0.2, 0.05, dep, dep + 0.04, 10);
    for (let i = 1; i < 6; i++) { const an = (i / 6) * Math.PI; k.bar(f, m + Math.cos(an) * 0.12, sp + 0.08 + Math.sin(an) * 0.12, m + Math.cos(an) * (w - 0.18), sp + 0.08 + Math.sin(an) * (w - 0.18), 0.04, dep, dep + 0.04); }
    k.bar(f, m - w + 0.2, sp + 0.1, m + w - 0.2, sp + 0.1, 0.05, dep, dep + 0.04);
    for (const [x0, x1] of [[p + 0.1, m - 0.06], [m + 0.06, r - 0.1]]) {
      panel(k, f, x0, q + 0.1, x1, q + 0.8, dep, M.white);
      k.use(D); k.box(f, x0, q + 0.8, dep, x1, q + 0.9, dep + 0.08, 49);
      louvres(k, f, x0 + 0.04, q + 0.92, x1 - 0.04, sp - 0.12, dep, M.white, C('#8a8c8c'));
    }
    k.use(M.trim); k.arch(f, m, sp, w, w, 0.16, 0, 0.08, 12); for (const x of [p - 0.16, r]) k.box(f, x, q, 0, x + 0.16, sp, 0.08, 13);
  }
  k.use(P('#8cb4cc', 0.2)); k.rect(f, a, open, b, 3.65, 0.01);
  k.use(M.trim); cornice(k, f, a, b, 3.65, 0.35, 0.18); cornice(k, f, a, b, top - 0.2, 0.2, 0.2);
  for (const x of [a, b - 0.4]) { pier(k, x, x + 0.4, open, M.trim, -0.6, 0.1); k.use(M.trim); k.bevel(f, x, open, 0, x + 0.4, top, 0.1, 0.03, 13); }
  pipe(k, f, a + 0.5, 0, top, C('#dcdcd8'), 0.06, 0.25);
  // overhanging eave and a small clerestory on the ridge
  k.use(M.soffit); k.flat(f, a, 0, b, 0.4, top - 0.02, true);
  k.use(C('#6a5a50')); k.rect(f, a, top - 0.1, b, top, 0.4);
  k.use(R('#c8c4bc', 0.4)); k.box(f, a + 0.8, 8.0, -6.2, b - 0.8, 9.4, -4.4, 15);
  k.use(M.void); k.rect(f, a + 1.1, 8.9, b - 1.1, 9.3, -4.38);
  k.use(clay('#8a6658')); k.quad(k.p(f, a + 0.6, 9.4, -4.1), k.p(f, b - 0.6, 9.4, -4.1), k.p(f, b - 0.6, 9.9, -5.3), k.p(f, a + 0.6, 9.9, -5.3)); k.quad(k.p(f, b - 0.6, 9.4, -6.5), k.p(f, a + 0.6, 9.4, -6.5), k.p(f, a + 0.6, 9.9, -5.3), k.p(f, b - 0.6, 9.9, -5.3));
  arcade(k, 8, '#ffd0a0', 0.8);
  const o: Hole = [a + 0.6, 0, b - 0.6, 2.8];
  const g = front(k, a, b, open, P('#4a5a66', 0.3), [o]);
  const back = shell(k, g, a + 0.4, b - 0.4, -0.15, 3.0, { wall: '#b8a890', floor: '#7a6450', depth: 6, light: '#ffc890', power: 1.1, indoor: 0.7, amb: 0.25, lamps: 'none' });
  const wood = T('#8a6444'), B = shift(g, 0, back);
  counter(k, g, a + 0.8, c + 0.4, -3.4, -2.8, wood, C('#e0dcd4'), 1.05);
  k.use(C('#303034')); k.box(g, a + 1.4, 1.25, -3.1, a + 1.9, 1.6, -3.06, 63);
  framed(k, B, 'lockers', a + 0.7, 0.6, c + 0.5, 2.5, 0.7, wood, 0.2); k.art(B, 'stairs', b - 1.8, 0.15, b - 0.6, 2.75, 0.02, 0.5);
  const L = k.side(g, a + 0.4, back, -0.4, 1), Rt = k.side(g, b - 0.4, back, -0.4, -1);
  framed(k, L, 'art2', 0.8, 1.4, 2.0, 2.2, 0.6); framed(k, Rt, 'notice', 3.6, 1.3, 4.8, 2.1, 0.6); framed(k, Rt, 'art1', 1.5, 1.3, 2.3, 2.3, 0.6);
  // sofa and rug
  k.use(Fab('#4a6a78')); k.box(L, 0.5, 0.15, 0.05, 2.3, 0.6, 0.85, 31); k.box(L, 0.5, 0.6, 0.05, 2.3, 1.0, 0.3, 31);
  for (const x of [0.5, 2.15]) k.box(L, x, 0.6, 0.3, x + 0.15, 0.78, 0.85, 31);
  k.use(Fab('#d8a060')); k.box(L, 0.8, 0.6, 0.3, 1.2, 0.95, 0.42, 31);
  k.use({ mat: 'fabric', sculpt: 'rug' }); k.flat(g, a + 1.4, -2.4, a + 3.0, -1.0, 0.16);
  bistro(k, g, b - 1.4, -1.6, 1.0);
  plant(k, g, a + 0.8, -0.6, 0, 2, 1.0, 0.15);
  for (const [x, d] of [[a + 1.5, -1.6], [c - 0.3, -3.1], [b - 1.4, -1.6]]) pendant(k, g, x, d, 3.0, 0.55, '#ffc080', 0.16, x < c && d < -3 ? 1 : 0);
  k.indoor = 0;
  glazing(k, g, o[0], WALK, o[2], o[3], -0.15, C('#3a4650'), 4, 2.4);
  k.sign(g, o[0] + 0.15, 1.6, o[0] + 0.8, 1.85, -0.13, 'coller', '#d87060', 0.8); k.sign(g, o[2] - 0.8, 1.6, o[2] - 0.15, 1.85, -0.13, 'Hostel', '#d87060', 0.8);
  body(k, 8, W);
}

/** Curved bay of 265: plan points from left to right. */
export function bay265(n = 14): Vec2[] {
  const c = mid(9), hw = 1.95;
  return Array.from({ length: n + 1 }, (_, i) => { const t = Math.PI * (1 - i / n); return [c + Math.cos(t) * hw, REC265 + 1.0 * Math.sin(t)]; });
}
export const BAY = [8.4, 12.2];

function u265(k: Kit) {
  const a = U[9], b = U[10], c = mid(9), { open, top } = HU[9], W = M.w265, g0 = shift(f, 0, REC265), o = WINS[9][0];
  const [p, q, r, t] = o, arch: Hole = [p, q, r, t + 0.6];
  k.use(W); k.wall(g0, a, open, b, top, 0, [arch]);
  // shallow arched niche over the five-leaf window
  k.jambs(g0, p, q, r, t, -0.35, 0); k.spandrel(g0, c, t, 1.6, 0.6, t + 0.6, -0.35, 0, 12);
  k.use({ ...W, ao: 0.9 }); k.shape(g0, k.oval(c, t, 1.6, 0.6, 12, 0, Math.PI), -0.35);
  k.use(M.red265);
  casement(k, g0, p, q, r, t, -0.35, M.red265, { ...home(2650, 0.4, 0.1), kelvin: 2400, reflect: 0.5 }, 5, 3);
  for (const x of [a, b - 0.6]) { pier(k, x, x + 0.6, open, W, REC265 - 0.1, 0.05); k.use(W); k.bevel(f, x, open, REC265 - 0.1, x + 0.6, top, 0.05, 0.05, 29); }
  // curved upper bay
  const pts = bay265(), [y0, y1] = BAY, ring = pts.map(([s, d]) => plan(s, d));
  k.use({ ...W, ao: 0.85 }); k.cap(ring, y0, true); k.use(M.roof); k.cap(ring, y1);
  const hole = (i: number) => i === 3 || i === 4 || i === 6 || i === 7 || i === 9 || i === 10;
  for (let i = 0; i + 1 < pts.length; i++) {
    const A = pts[i], B = pts[i + 1], l = Math.hypot(B[0] - A[0], B[1] - A[1]), tx = (B[0] - A[0]) / l, td = (B[1] - A[1]) / l;
    const wx = f.t[0] * tx + f.n[0] * td, wz = f.t[1] * tx + f.n[1] * td;
    const g: HeroFrame = { o: ring[i], t: [wx, wz], n: [-wz, wx], len: l };
    k.use(W);
    if (!hole(i)) { k.rect(g, 0, y0, l, y1); continue; }
    k.rect(g, 0, y0, l, 9.7); k.rect(g, 0, 11.7, l, y1);
    k.flat(g, 0, -0.5, l, 0, 9.7); k.flat(g, 0, -0.5, l, 0, 11.7, true);
    if (!hole(i - 1)) k.quad(k.p(g, 0, 9.7, 0), k.p(g, 0, 9.7, -0.5), k.p(g, 0, 11.7, -0.5), k.p(g, 0, 11.7, 0));
    if (!hole(i + 1)) k.quad(k.p(g, l, 9.7, -0.5), k.p(g, l, 9.7, 0), k.p(g, l, 11.7, 0), k.p(g, l, 11.7, -0.5));
    k.use({ mat: 'plaster', tint: '#8a847a', glow: 0.5, glowColor: '#ffb070' }); k.rect(g, -0.02, 9.7, l + 0.02, 11.7, -0.5);
  }
  k.light(k.p(g0, c, 8.0, 0.9), '#ffc890', 2.0, 5);
  k.use(M.void); k.rect(g0, a + 0.8, 12.6, b - 0.8, 13.2, 0.02);
  k.use(clay('#8a6658')); k.quad(k.p(g0, a + 0.6, 13.2, 0.6), k.p(g0, b - 0.6, 13.2, 0.6), k.p(g0, b - 0.6, 13.6, 0), k.p(g0, a + 0.6, 13.6, 0));
  k.use(M.soffit); k.flat(g0, a + 0.6, 0, b - 0.6, 0.6, 13.2, true);
  // side window facing 263
  const side = k.side(f, a, -6, 0, -1);
  k.use(M.w265); ring4(k, side, 2.4, 9.8, 3.8, 11.6, 0.15, 0, 0.12);
  casement(k, side, 2.55, 9.95, 3.65, 11.45, 0.02, M.red265, home(2652, 0), 3, 4);
  arcade(k, 9, '#fff0e0', 0.7, M.floorGrey);
  const dr: Hole = [a + 0.8, 0, a + 2.8, 2.9];
  const g = front(k, a, b, open, C('#e0d6c0', { rough: 0.7, wear: 0.1, weather: 0.2 }), [dr]);
  const back = shell(k, g, a + 0.6, a + 3.4, -0.15, 3.1, { wall: '#b8b0a4', floor: '#6a6864', depth: 5, light: '#fff0e0', power: 1.0, amb: 0.2 });
  k.art(g, 'lift', a + 1.2, 0.15, a + 2.8, 2.55, back + 0.02, 0.5);
  framed(k, k.side(g, a + 3.4, back, -0.4, -1), 'art2', 2.0, 1.3, 3.4, 2.2, 0.6);
  plant(k, g, a + 1.1, -2.5, 1, 0, 0.9, 0.15);
  k.indoor = 0;
  glazing(k, g, dr[0], WALK, dr[2], dr[3], -0.15, M.iron, 2, 2.5);
  k.use(M.alu); for (const e of [-0.1, 0.08]) k.box(g, a + 1.8 + e, 0.9, -0.12, a + 1.8 + e + 0.03, 1.5, -0.08, 13);
  k.use(C('#a83a34')); k.box(g, b - 1.5, 0.9, 0, b - 1.0, 1.3, 0.08, 61); k.use(C('#2a2a2a')); k.rect(g, b - 1.42, 0.98, b - 1.08, 1.22, 0.085);
  k.use(M.alu); k.box(g, a + 3.05, 0.9, 0, a + 3.25, 1.8, 0.04, 61);
  k.use(C('#d8d2c4')); k.post(g, b - 0.75, 0.05, 0.035, WALK, open, 6);
  body(k, 9, W, R('#e0d8c8', 0.35));
}

export function south(k: Kit) { u261(k); u263(k); u265(k); }
