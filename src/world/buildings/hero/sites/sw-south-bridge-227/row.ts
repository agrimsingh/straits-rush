// 233, 235 and 245 South Bridge Road: Cheers, a KTV bar and the three-storey house beside 247.
import { art, bladeT, fascia, field, room, standee, wallT } from './art';
import { F, OUTB, ROW, shift } from './kit';
import type { Hole, Kit } from './kit';
import { cctv, cornice, louvres, lantern, meter, panel, recess, ring4, sash } from './detail';
import { C, G, M, P, PT, R, T, vary } from './look';
import { ARC, HU, U, mid } from './plan';
import { arcade, body, door, front, home, pier, worn } from './common';
import { WALK, bin, blade, board, casement, counter, glazing, hinge, pipe, shelves, shell } from './props';

const f = ROW;
const BLUE = '#46528a';

export function crown233(): [number, number][] {
  const a = U[3], b = U[4], c = mid(3), t = HU[3].top;
  return [[a, t], [c - 1.3, t], [c - 1.3, t + 0.3], [c - 0.8, t + 0.3], [c - 0.8, t + 0.6], [c + 0.8, t + 0.6], [c + 0.8, t + 0.3], [c + 1.3, t + 0.3], [c + 1.3, t], [b, t]];
}
/** Curved gable of 235: two shoulders either side of a notched centre post. */
export function crown235(n = 10): [number, number][] {
  const a = U[4], b = U[5], c = mid(4), t = HU[4].top, L: [number, number][] = [[a, t + 0.45], [a + 0.5, t + 0.45], [a + 0.5, t + 0.05]];
  const s0 = a + 0.6, s1 = c - 0.3;
  for (let i = 0; i <= n; i++) {
    const u = i / n, m = 0.7, rise = u < m ? 1.0 * (0.5 - 0.5 * Math.cos((u / m) * Math.PI)) : 1.0 - 0.25 * (1 - Math.sqrt(Math.max(0, 1 - ((u - m) / (1 - m)) ** 2)));
    L.push([s0 + (s1 - s0) * u, t + 0.05 + rise]);
  }
  L.push([c - 0.25, t + 0.6]);
  return [...L, ...L.slice().reverse().map(([s, h]): [number, number] => [2 * c - s, h])];
}
export const wins235 = (): Hole[] => [-1.35, 0, 1.35].map((e): Hole => [mid(4) + e - 0.55, 4.35, mid(4) + e + 0.55, 6.8]);
export const xs245 = () => [mid(9) - 1.05, mid(9) + 1.05];
export const wins233 = (): Hole[] => [-1.1, 1.1].map((e): Hole => [mid(3) + e - 0.75, 5.3, mid(3) + e + 0.75, 7.35]);

export function rowSigns(k: Kit) {
  let a = U[3], b = U[4];
  k.use(C('#b89a3a')); k.box(f, a + 0.45, 4.15, 0, b - 0.45, 5.0, 0.2, 60);
  art(k, f, 'cheers', a + 0.45, 4.15, b - 0.45, 5.0, 0.2, 0.5, '#d4bc5c', '#ffb000');
  bladeT(k, f, 'cheersb', b - 0.2, 4.05, 4.45, 1.0, M.alu, 0.5, 0.2, '#d4bc5c', 0.06, '#ffb000');
  a = U[4]; b = U[5]; const c = mid(4);
  fascia(k, f, 'bar', a + 0.45, 3.5, b - 0.45, 4.25, 0.3, M.iron, 1.2, '#26262a');
  bladeT(k, f, 'barb', a + 0.3, 4.4, 7.5, 1.05, M.iron, 1.3, 0.3, '#26262a');
  // carved name of the old Kwong Hing watch shop, read right to left
  const carve = (s: number, h: number, z: number, ch: string) => {
    k.sign(f, s - z / 2 + 0.015, h - z / 2 - 0.022, s + z / 2 + 0.015, h + z / 2 - 0.022, 0.01, ch, '#7e9aa8', 0.02, 'serif');
    k.sign(f, s - z / 2, h - z / 2, s + z / 2, h + z / 2, 0.03, ch, '#a6c2d0', 0.02, 'serif');
  };
  carve(c - 0.72, 9.05, 0.66, '興'); carve(c + 0.72, 9.05, 0.66, '廣');
  [...'行發錶鐘'].forEach((ch, i) => carve(c - 1.5 + i, i % 3 ? 8.3 : 8.12, 0.66, ch));
  [...'器機聲留錶鐘修精'].forEach((ch, i) => {
    const s = c - 1.68 + i * 0.48;
    if (ch !== '聲') { carve(s, 7.04, 0.4, ch); return; }
    k.use(C('#8eaab8')); for (const [x0, y0, x1, y1] of SHENG) k.trace(f, [[s - 0.16 + x0 * 0.32, 6.88 + y0 * 0.32], [s - 0.16 + x1 * 0.32, 6.88 + y1 * 0.32]], x0 === x1 ? 0.03 : 0.022, 0, 0.015);
  });
}
/** Strokes for 聲, which the sign font lacks. */
const SHENG = [[0.05, 0.9, 0.45, 0.9], [0.25, 1, 0.25, 0.78], [0.1, 0.78, 0.4, 0.78], [0.1, 0.66, 0.42, 0.66], [0.42, 0.66, 0.42, 0.54], [0.1, 0.54, 0.42, 0.54], [0.1, 0.66, 0.03, 0.42],
  [0.62, 0.95, 0.85, 0.95], [0.62, 0.95, 0.55, 0.75], [0.85, 0.95, 0.88, 0.78], [0.58, 0.68, 0.9, 0.68], [0.9, 0.68, 0.58, 0.48], [0.62, 0.64, 0.95, 0.48],
  [0.15, 0.42, 0.85, 0.42], [0.32, 0.42, 0.32, 0.1], [0.68, 0.42, 0.68, 0], [0.32, 0.31, 0.68, 0.31], [0.32, 0.21, 0.68, 0.21], [0.15, 0.08, 0.85, 0.13]];

/** Raised plaster ornament: a boss ringed by petals and scrolls. */
function relief(k: Kit, s: number, h: number, z: number, d = 0, surf = M.w235) {
  const rot = Math.atan2(f.t[1], f.t[0]);
  k.use(surf); k.blob(k.p(f, s, h, d), z * 0.17, z * 0.17, 0.05, 8, 0, rot);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 6.2832 + 0.4, c = Math.cos(a), n = Math.sin(a), L = i % 2 ? 0.4 : 0.52;
    const Q = (r: number, w: number): [number, number] => [s + (c * r - n * w) * z, h + (n * r + c * w) * z];
    k.slab(f, [Q(0.17, 0), Q(0.3, -0.1), Q(L, 0), Q(0.3, 0.1)], d, d + (i % 2 ? 0.025 : 0.04));
  }
}
function u233(k: Kit) {
  const a = U[3], b = U[4], { open, top } = HU[3], wins = wins233(), W = M.w233;
  const pw = 0.42, bay = -0.2, dep = -0.5, fr = C('#e2e2de', { rough: 0.65, wear: 0.25 });
  // lower band carrying the sign
  k.use(vary(W, 31)); k.rect(f, a + pw, open, b - pw, 5.15, 0.04);
  k.use(W); k.flat(f, a + pw, 0, b - pw, 0.04, open, true);
  // recessed window bay between deep pilasters
  field(k, f, wallT('w3', W.tint!, 0.45, '#ffd8a0'), [a + pw, 5.15, b - pw, 7.5], wins, bay);
  k.use(worn(W, 0.55)); k.mould(f, a + pw, b - pw, [[0.04, 5.12], [0.2, 5.12], [0.2, 5.26], [0.04, 5.3], [bay, 5.3]]);
  wins.forEach((o, j) => {
    const [p, q, r, t] = o, m = (p + r) / 2, tr = t - 0.55;
    recess(k, f, o, dep, bay, W);
    const w = home(2330 + j, 0, 0);
    sash(k, f, [p, q, r, tr], dep, fr, w, 2, 1, 0.09);
    k.pane(f, p, tr, r, t, dep, w);
    k.use(fr); ring4(k, f, p, tr, r, t, 0.07, dep, dep + 0.1);
    const y = (tr + t) / 2;
    k.arch(f, m, y, 0.13, 0.13, 0.04, dep, dep + 0.06, 12, 0, Math.PI * 2 - 1e-3);
    for (const e of [-1, 1]) {
      k.bar(f, m + e * 0.16, y, m + e * 0.68, y, 0.04, dep, dep + 0.06);
      for (const v of [-1, 1]) { k.bar(f, m + e * 0.12, y + v * 0.1, m + e * 0.45, y + v * 0.21, 0.04, dep, dep + 0.06); k.bar(f, m + e * 0.4, y, m + e * 0.68, y + v * 0.2, 0.04, dep, dep + 0.06); }
    }
    if (j) { k.use(M.alu); k.box(f, m + 0.1, q + 0.8, dep + 0.05, m + 0.13, q + 0.95, dep + 0.1); }
  });
  // fascia over the bay and cornice
  k.use(vary(W, 32)); k.box(f, a + pw, 7.5, bay, b - pw, 8.25, 0.06, 33);
  k.use(M.trim); cornice(k, f, a + pw, b - pw, 8.25, 0.3, 0.18, 0.06); k.rect(f, a + pw, 8.55, b - pw, top, 0.06);
  k.use(W); k.skyline(f, crown233(), top, 0.34, 0.06);
  k.use(M.trim); k.trace(f, crown233(), 0.14, -0.3, 0.18);
  k.use(C('#b8b8b4')); k.box(f, a + pw, 7.9, 0.06, b - pw, 7.96, 0.11, 49);
  for (const x of [a, b - pw]) {
    pier(k, x, x + pw, open + 0.05, W, -0.7, 0.12, x > a);
    k.use(W); k.bevel(f, x, open, bay, x + pw, top, 0.12, 0.04, 29);
    k.use(M.trim); k.box(f, x, 8.25, 0, x + pw, 8.55, 0.2, OUTB); k.box(f, x, open, -0.55, x + pw, open + 0.18, 0.17, OUTB);
    lantern(k, f, x + pw / 2, 5.4, 0.12);
  }
  arcade(k, 3, '#fff0e0', 1.6);
  const o: Hole = [a + 0.45, 0, b - 1.5, 2.7], dr: Hole = [b - 1.25, 0, b - 0.3, 2.9], sd = -0.25;
  const g = front(k, a, b, open, R('#d4d2cc', 0.25, { detail: 0.5 }), [o, dr], 0.25, 0.35, '#fff0e0');
  k.use({ mat: 'granite', tint: '#8a7068', rough: 0.4, wear: 0.2 }); k.box(g, a + 0.1, WALK, 0, o[0], 3.4, 0.04, 13);
  glazing(k, g, o[0], WALK, o[2], o[3], sd, M.alu, 3);
  k.use(M.iron); k.box(g, o[0], 2.5, sd, o[2], 2.7, sd + 0.08, 33);
  fascia(k, g, 'cheers2', o[0] + 0.2, 2.8, o[2] - 0.2, 3.3, 0.12, M.alu, 0.5, '#d4bc5c', 0, '#ffb000');
  k.use(C('#8aa8b4', { wear: 0.3 })); k.box(g, dr[0] - 0.18, WALK, 0, dr[0], 3.08, 0.08, 13); k.box(g, dr[0] - 0.18, 2.9, 0, dr[2] + 0.12, 3.08, 0.08, OUTB); k.box(g, dr[2], WALK, 0, dr[2] + 0.12, 2.9, 0.08, 13);
  door(k, g, dr, C('#d4d4d0'), sd);
  k.use(C('#b8b4a8')); k.box(g, o[2] + 0.03, 1.0, 0, o[2] + 0.11, 1.4, 0.1);
  standee(k, g, 'rollup', o[2] - 0.5, 0.6, 0.65, 1.85, 0.08, 0.6);
  art(k, g, 'cpromo', o[0] + 0.08, 1.3, o[0] + 0.88, 2.4, sd - 0.02, 0.6);
  room(k, g, o[0], o[2], sd - 0.03, 2.7, { tile: 'r_cheers', g: 1.0, col: '#fff6ec', floor: 'f_tile', u: 0.3, lamps: 0, depth: 2.4, lean: 0.85 });
  bin(k, f, a + 0.8, -0.4);
  body(k, 3, W);
}

function u235(k: Kit) {
  const a = U[4], b = U[5], c = mid(4), { open, top } = HU[4], dep = -0.3, wins = wins235(), W = M.w235, Tr = M.t235;
  const fr = C('#34363a', { rough: 0.6, wear: 0.25 }), wh = C('#f0f0ec', { rough: 0.68, wear: 0.1 }), sh = C('#c4c4c0', { rough: 0.75 });
  field(k, f, wallT('w4', W.tint!, 0.45, '#e8e0ff'), [a, open, b, top], wins);
  wins.forEach((o, j) => {
    const [p, q, r, t] = o, m = (p + r) / 2;
    recess(k, f, o, dep, 0, W);
    k.pane(f, p, t - 0.5, r, t, dep, home(2350 + j, j === 1 ? 0.25 : 0, 0.2));
    k.use(fr); ring4(k, f, p, q, r, t, 0.08, dep, dep + 0.12); k.box(f, m - 0.05, q, dep, m + 0.05, t, dep + 0.11, 13);
    for (const y of [q + 1.0, t - 0.52]) k.box(f, p + 0.08, y - 0.05, dep, r - 0.08, y + 0.05, dep + 0.1, 49);
    for (const [x0, x1] of [[p + 0.08, m - 0.05], [m + 0.05, r - 0.08]]) {
      panel(k, f, x0, q + 0.08, x1, q + 0.95, dep, wh);
      louvres(k, f, x0, q + 1.05, x1, t - 0.57, dep, wh, sh);
      k.use(fr); k.box(f, (x0 + x1) / 2 - 0.02, t - 0.47, dep, (x0 + x1) / 2 + 0.02, t - 0.08, dep + 0.05, 13); k.box(f, x0, t - 0.29, dep, x1, t - 0.25, dep + 0.05, 49);
    }
  });
  // double cornice and gable
  const line = C('#7c98a4', { rough: 0.8 });
  k.use(line); for (const y of [7.3, 7.5]) k.box(f, a + 0.45, y, 0, b - 0.45, y + 0.08, 0.08, OUTB);
  k.use(W); k.skyline(f, crown235(), top, 0.32);
  k.use(line); k.trace(f, crown235().slice(2, -2), 0.1, -0.34, 0.05);
  k.use(W); k.box(f, c - 0.17, top + 0.5, -0.4, c + 0.17, top + 1.25, -0.1, 15);
  for (const x of [a + 0.25, c, b - 0.25]) {
    const y = x === c ? top + 1.25 : top + 0.45, d = x === c ? -0.25 : -0.12;
    k.use(line); k.box(f, x - 0.24, y, d - 0.24, x + 0.24, y + 0.1, d + 0.24, 63);
    k.use(Tr); k.turn(f, x, d, [[0.1, y + 0.1], [0.19, y + 0.28], [0.1, y + 0.42], [0.02, y + 0.68]], 10);
  }
  for (const x of [a, b - 0.45]) {
    const in0 = x > c ? 0.07 : 0, in1 = x < c ? 0.07 : 0;
    pier(k, x, x + 0.45, open + 0.05, W, -0.7, 0.16, x > a);
    k.use(W); k.bevel(f, x, open, 0, x + 0.45, top, 0.16, 0.04, 29);
    k.use(Tr);
    for (const [y, h, e] of [[open - 0.35, 0.1, 0.2], [open - 0.25, 0.25, 0.25], [7.3, 0.12, 0.24]]) k.box(f, x - in0, y, y < open ? -0.55 : 0, x + 0.45 + in1, y + h, e, OUTB);
    for (let j = 0; j < 3; j++) relief(k, x + 0.225, 1.1 + j * 0.75, 0.34, 0.16);
  }
  arcade(k, 4, '#f0d8f0', 1.3, M.walk, P('#3a3a3e', 0.1, { glow: 0.15, glowColor: '#e0c0ff' }));
  // blue beam along the left of the arcade
  k.use(W); k.box(f, a, open - 0.6, -ARC, a + 0.25, open, -0.55, 40);
  const dr: Hole = [a + 0.35, 0, a + 1.2, 2.5], vest: Hole = [a + 2.85, 0, b - 0.3, 2.65];
  const dark = C('#2c2c32', { rough: 0.6 });
  const g = front(k, a, b, open, dark, [dr, vest], 0.12, 0);
  door(k, g, dr, PT('#d0d0cc'), -0.12);
  fascia(k, g, 'bar', a + 1.3, 2.72, b - 0.3, 3.36, 0.1, M.iron, 1.1);
  // backlit poster wall
  art(k, g, 'barp', a + 1.3, 0.3, vest[0] - 0.08, 2.62, 0.04, 1.0);
  // open entrance into the bar
  room(k, g, vest[0], vest[2], -0.13, vest[3], { tile: 'r_bar', aspect: 1.33, g: 1.0, col: '#ffd0e0', depth: 2.0, lean: 0.9, ceil: 'c_dark', lamps: 1 });
  glazing(k, g, vest[0], WALK, vest[0] + 0.7, vest[3], -0.1, M.alu, 1);
  k.light(k.p(g, vest[0] + 0.9, 2.3, 0.6), '#f0c8ff', 0.8, 4);
  standee(k, f, 'kstand', a + 1.5, -1.3, 0.7, 1.75, 0.1, 0.7, 0.5);
  cctv(k, g, a + 0.8, 2.9);
  body(k, 4, W);
}

/** Timber leaf of four raised panels, hinged at s and swung out by ang. */
function leaf(k: Kit, s: number, q: number, t: number, w: number, d: number, ang: number, dir: 1 | -1) {
  const dx = dir * Math.cos(ang), dd = Math.sin(ang);
  const g = dir > 0 ? hinge(f, s, d, dx, dd) : hinge(f, s + dx * w, d + dd * w, -dx, -dd);
  k.use(M.shutter); k.box(g, 0, q, -0.02, w, t, 0.02, 63);
  const n = (t - q - 0.1) / 4;
  k.use(C('#f2f2ee', { rough: 0.65 }));
  for (let i = 0; i < 4; i++) { const y = q + 0.05 + i * n; k.box(g, 0.1, y + 0.06, -0.04, w - 0.1, y + n - 0.06, 0.04, 61); }
}

function u245(k: Kit) {
  const a = U[9], b = U[10], c = mid(9), { open, top } = HU[9], dep = -0.3, w = 0.55;
  const xs = xs245();
  const lo: Hole[] = xs.map((x): Hole => [x - w, 4.5, x + w, 7.0]), hi: Hole[] = xs.map((x): Hole => [x - w, 8.3, x + w, 10.9]);
  field(k, f, wallT('w9', M.w245.tint!, 0.4), [a, open, b, top], [...lo, ...hi]);
  lo.forEach(([p, q, r, t], j) => {
    recess(k, f, [p, q, r, t], dep, 0, M.w245);
    casement(k, f, p, t - 0.5, r, t, dep, M.shutter, home(2450 + j, 0), 4, 1);
    if (j) {
      k.pane(f, p, q, r, t - 0.5, dep, home(2452, 0.25));
      leaf(k, p, q, t - 0.5, w, dep + 0.05, 0, 1); leaf(k, r, q, t - 0.5, w, -0.05, 1.9, -1);
      k.use(M.iron); k.bar(f, p + w, q + 0.9, r, q + 0.9, 0.04, -0.2, -0.16);
    } else {
      k.use(M.shutter); ring4(k, f, p, q, r, t - 0.5, 0.08, dep, dep + 0.1); k.box(f, (p + r) / 2 - 0.05, q, dep, (p + r) / 2 + 0.05, t - 0.5, dep + 0.1, 13);
      for (const [x0, x1] of [[p + 0.08, (p + r) / 2 - 0.05], [(p + r) / 2 + 0.05, r - 0.08]]) for (let i = 0; i < 4; i++) panel(k, f, x0, q + 0.08 + i * 0.46, x1, q + 0.54 + i * 0.46, dep, M.shutter);
    }
    k.use(M.t245); k.box(f, p - 0.18, t, 0, r + 0.18, t + 0.15, 0.1, OUTB); for (const x of [p - 0.14, r]) k.box(f, x, q, 0, x + 0.14, t, 0.06, 13);
  });
  hi.forEach(([p, q, r, t], j) => {
    const m = (p + r) / 2, sp = t - 0.3, tr = sp - 0.2;
    k.use(M.w245); k.jambs(f, p, q, r, sp, dep, 0); k.spandrel(f, m, sp, w, 0.28, t, dep, 0, 8);
    k.use(C('#5a6064', { rough: 0.2 })); k.shape(f, [[p, tr], [r, tr], ...k.oval(m, sp, w, 0.28, 8, 0, Math.PI)], dep);
    k.use(M.shutter); k.arch(f, m, sp, w - 0.06, 0.22, 0.06, dep, dep + 0.06, 8); k.bar(f, p, sp, r, sp, 0.04, dep, dep + 0.05);
    for (const e of [-0.27, 0, 0.27]) k.bar(f, m + e, tr, m + e, sp + (e ? 0.22 : 0.25), 0.04, dep, dep + 0.05);
    const red = C('#9a3c3a', { rough: 0.6, wear: 0.2 });
    sash(k, f, [p, q, r, tr], dep + 0.01, red, home(2454 + j, 0), 2, 1, 0.1);
    k.use(red); k.bar(f, p, q + 0.95, r, q + 0.95, 0.07, -0.14, -0.08); for (let x = p + 0.18; x < r - 0.05; x += 0.18) k.bar(f, x, q, x, q + 0.95, 0.05, -0.13, -0.09);
    leaf(k, p, q, tr, w, -0.05, j ? 1.75 : 2.2, 1); leaf(k, r, q, tr, w, -0.05, j ? 1.95 : 0.7, -1);
    k.use(M.t245); k.arch(f, m, sp, w, 0.28, 0.14, 0, 0.08, 8); k.arch(f, m, sp, w + 0.14, 0.42, 0.08, 0, 0.14, 8); for (const x of [p - 0.16, r]) k.box(f, x, q, 0, x + 0.16, sp, 0.1, 13);
  });
  // cornices and dentils
  for (const y of [4.0, 7.6, 11.6]) {
    k.use(M.t245); k.mould(f, a, b, [[0, y], [0.08, y], [0.08, y + 0.12], [0.16, y + 0.2], [0.16, y + 0.32], [0.24, y + 0.38], [0.24, y + 0.48], [0, y + 0.48]]);
    if (y > 5) for (let x = a + 0.1; x < b - 0.1; x += 0.2) k.box(f, x, y - 0.12, 0, x + 0.1, y, 0.08, 45);
  }
  // fluted pilasters with capitals
  for (const [x, hw] of [[a + 0.2, 0.2], [c, 0.22], [b - 0.2, 0.2]]) for (const [y0, y1] of [[4.5, 7.45], [8.1, 11.45]]) {
    k.use(M.t245); k.box(f, x - hw, y0, 0, x + hw, y1, 0.1, 13);
    if (y0 < 5) for (let s = x - hw + 0.06; s < x + hw - 0.05; s += 0.11) k.box(f, s, y0 + 0.3, 0.1, s + 0.05, y1 - 0.4, 0.14, 13);
    k.box(f, Math.max(a, x - hw - 0.04), y1 - 0.4, 0, Math.min(b, x + hw + 0.04), y1, 0.2, OUTB);
    if (y0 > 5) for (const e of [-1, 1]) k.box(f, x + e * hw * 0.5 - 0.07, y1 - 0.32, 0.2, x + e * hw * 0.5 + 0.07, y1 - 0.1, 0.26, OUTB);
  }
  k.use(M.t245); k.box(f, a, top - 0.1, -0.35, b, top + 0.08, 0.12, 61);
  for (const x of [a + 0.2, b - 0.2]) k.box(f, x - 0.2, top, -0.3, x + 0.2, top + 0.4, 0.05, 31);
  pipe(k, f, a + 0.6, 3.95, top + 0.1, C('#cfc8b4'), 0.06, 0.3); k.rod(k.p(f, a + 0.6, 3.95, 0.3), k.p(f, a + 0.45, 3.6, 0.1), 0.06, 8); pipe(k, f, a + 0.45, 0, 3.6, C('#cfc8b4'), 0.06, 0.1);
  // square pier, and a rounded pier beside 247
  pier(k, a, a + 0.5, open + 0.05, M.w245, -0.8, 0.05, false);
  k.use(worn(M.w245)); k.post(f, b - 0.7, -0.7, 0.7, -0.3, 0.6, 16);
  k.use(M.w245); k.post(f, b - 0.7, -0.7, 0.7, 0.6, open, 16); k.post(f, b - 0.7, -0.7, 0.75, open - 0.3, open, 16);
  arcade(k, 9, '#ffd8b0', 0.6);
  const o: Hole = [a + 0.5, 0, b - 2.5, 2.95], sm: Hole = [b - 2.25, 1.6, b - 1.7, 2.5];
  const g = front(k, a, b, open, M.w245, [o, sm], 0.15, 0.15);
  const shop = { room: 'shop' as const, lit: 0.3, kelvin: 3200, seed: 245, reflect: 0.5, tint: '#5a7074' };
  casement(k, g, o[0], WALK, o[2], 2.3, -0.15, C('#4a5a5c'), shop, 2, 1);
  casement(k, g, o[0], 2.3, o[2], 2.95, -0.15, T('#8a6a44'), shop, 6, 2);
  casement(k, g, sm[0], sm[1], sm[2], sm[3], -0.15, C('#4a5a5c'), shop, 2, 2);
  meter(k, g, b - 2.25, 1.0, 1.55); k.use(C('#b8b4a8')); k.box(g, b - 2.0, 0.9, 0, b - 1.7, 1.4, 0.12, OUTB);
  bin(k, f, a + 0.3, 0.1);
  body(k, 9, M.w245, [true, false]);
  // party wall on the shared OSM edge with 247
  const s = F(b, 0, 48.97, -27.58); k.use(R('#c8c0ac', 0.45));
  k.rect(s, ARC, -0.3, HU[9].len, HU[9].eave); k.rect(s, 0, open, ARC, HU[9].eave); k.rect(s, HU[9].len, -0.3, s.len, HU[9].rear);
}

export function row(k: Kit) { u233(k); u235(k); u245(k); rowSigns(k); }
