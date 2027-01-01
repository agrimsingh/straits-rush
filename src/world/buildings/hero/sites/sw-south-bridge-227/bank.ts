// 237-243 South Bridge Road: the 1932 OCBC South Branch, now BEAT. 1932 hostel over a cafe.
import { art, bladeT, cloth, disc, field, room, signT, standee, wallT } from './art';
import type { HeroWindow } from '../../api';
import { cctv, recess, ring4, sash } from './detail';
import { OUTB, ROW, shift } from './kit';
import type { Hole, Kit } from './kit';
import { C, Fab, G, M, P, T, vary } from './look';
import { B0, B1, BW, HB } from './plan';
import { arcade, body, door, fan, front, highTable, home, openLeaf, pier, poster } from './common';
import { WALK, awning, blade, casement, counter, glazing, pipe, shelves, shell, table } from './props';

const f = ROW;
const X = (i: number) => B0 + i * BW;
const MID = X(2);
const { open, sill, head, cornice, top, mid: MT, crown: CT } = HB;
const PANEL: Hole = [X(1) + 0.1, 3.85, X(3) - 0.1, sill];
const MED = 9.5;

/** Stepped outline around c: [half width, rise] from the outside in. */
function steps(c: number, a: number, b: number, base: number, st: [number, number][]): [number, number][] {
  const L: [number, number][] = [[a, base]]; let y = base;
  for (const [w, r] of st) { L.push([c - w, y], [c - w, base + r]); y = base + r; }
  const Rr = L.slice(1).reverse().map(([s, h]): [number, number] => [2 * c - s, h]);
  return [...L, ...Rr, [b, base]];
}
const END: [number, number][] = [[1.6, 0.35], [1.05, 0.7], [0.5, 1.2]];
const CENTRE: [number, number][] = [[3.55, 0.7], [2.15, 1.6]];
export function bankCrown(): [number, number][] {
  return [...steps(X(0.5), B0, X(1), top, END), ...steps(MID, X(1), X(3), MT, CENTRE), ...steps(X(3.5), X(3), B1, top, END)];
}
export const bankWins = (): Hole[] => [
  ...[0, 3].flatMap((i) => [-1.3, 1.3].map((e): Hole => [X(i + 0.5) + e - 0.48, sill, X(i + 0.5) + e + 0.48, head])),
  [X(1) + 0.6, sill, MID - 0.5, head], [MID + 0.5, sill, X(3) - 0.6, head],
];

const WB: Hole = [B0, open, B1, open + 8.2];
const skin = () => wallT('wbank', M.wBank.tint!, 0.45, '#ffd09a');

export function bankSigns(k: Kit) {
  const [p, q, r, t] = PANEL;
  k.use(M.wBank); k.box(f, p, q, 0, r, t, 0.08, 60);
  k.use(M.deco); k.trace(f, [[p, q], [r, q], [r, t], [p, t]], 0.1, 0.06, 0.14, true);
  k.tex(wallT('panel', M.wBank.tint!, 0.6, '#ffd09a')); k.crop(f, p, q, r, t, 0.08);
  const n = k.near ? 28 : 12;
  if (k.near) { k.use(C('#c8b088', { rough: 0.7 })); k.arch(f, MID, MED, 0.78, 0.78, 0.06, 0, 0.1, n, 0, Math.PI * 2 - 1e-3); }
  k.tex(signT('junk', 0.6, '#c0a868', '#ffd8a8')); disc(k, f, MID, MED, 0.8, 0.08, n);
  for (let i = 0; i < 4; i++) {
    cloth(k, f, 'cloth', X(i) + 0.47, X(i + 1) - 0.47, open - 0.02, 1.2, 0.5, -0.3, 0.2, 0.45, '#d2d4ce', 'valance');
    k.use(M.canvas); k.box(f, X(i) + 0.47, open - 0.1, -0.45, X(i + 1) - 0.47, open, -0.28, 35);
  }
  bladeT(k, f, 'hostel', X(3) + 0.15, 4.6, 7.4, 0.75, M.steel, 0.45, 0.3, '#c8d0d4');
  bladeT(k, f, 'event', B0 + 0.35, 4.3, 7.2, 1.0, M.steel, 0.4, 0.35, '#3a3c68', 0.02);
}

/** Concealed strip that washes the parapet at night. */
function wash(k: Kit, a: number, b: number, y: number, d: number) {
  k.use(G('#e8e6e2', 2.2, { glowColor: '#ffd8a8' })); k.rect(f, a, y, b, y + 0.05, d + 0.01);
  for (let s = a + 0.8; s < b; s += 1.6) k.m.light({ pos: k.p(f, s, y + 0.1, d + 0.45), color: '#ffd8a8', intensity: 0.5, range: 3.0, dir: [-f.n[0] * 0.5, 0.87, -f.n[1] * 0.5], cone: 1.2, spill: false });
}

function deco(k: Kit) {
  const cr = bankCrown();
  k.tex(skin(), WB); k.skyline(f, cr, top); k.map = null;
  k.use(M.deco); k.trace(f, cr, 0.12, -0.32, 0.06);
  for (const i of [0, 3]) {
    const c = X(i + 0.5), y = head + 0.5;
    k.use(M.deco);
    k.trace(f, steps(c, c - 1.95, c + 1.95, y + 1.3, [[1.4, 0.3], [0.7, 0.45]]).concat([[c + 1.95, y], [c - 1.95, y]]), 0.11, 0, 0.06, true);
    for (const e of [-1, 0, 1]) {
      const x = c + e * 0.24, o = e ? 0.15 : 0;
      k.box(f, x - 0.06, y + 0.35 + o, 0, x + 0.06, y + 1.4 - o, 0.07, OUTB);
      k.box(f, x - 0.06, y + 1.9 + o, 0, x + 0.06, top + 1.45 - o, 0.09, 63);
    }
    k.use(M.steelWin); k.box(f, X(i) + 0.25, head + 0.12, 0, X(i + 1) - 0.25, head + 0.2, 0.16, OUTB);
    wash(k, X(i) + 0.4, X(i + 1) - 0.4, head + 0.22, 0);
    k.use(M.wBank2); k.box(f, X(i) + 0.4, open + 0.25, 0, X(i + 1) - 0.4, sill - 0.15, 0.05, 60);
    field(k, f, skin(), WB, [], 0.05, [X(i) + 0.4, open + 0.25, X(i + 1) - 0.4, sill - 0.15]);
  }
  // cornice over the middle bays
  k.use(M.deco); k.mould(f, X(1) + 0.1, X(3) - 0.1, [[0, cornice - 0.15], [0.1, cornice - 0.15], [0.1, cornice], [0.2, cornice + 0.05], [0.2, cornice + 0.15], [0, cornice + 0.15]]);
  for (const x of [X(1) + 0.05, X(3) - 0.45]) k.box(f, x, cornice - 0.15, 0, x + 0.4, cornice + 0.25, 0.3, OUTB);
  wash(k, X(1) + 0.6, X(3) - 0.6, cornice + 0.17, 0);
  wash(k, PANEL[0] + 0.1, PANEL[2] - 0.1, PANEL[1] + 0.07, 0.08);
  for (const [a, b] of [[X(1) + 0.6, MID - 0.5], [MID + 0.5, X(3) - 0.6]]) { k.use(M.deco); k.box(f, a, head + 0.12, 0, b, head + 0.22, 0.08, OUTB); }
  // flagpole brackets
  for (const e of [-1, 1]) {
    const x = MID + e * 2.7;
    for (let j = 0; j < 3; j++) { const hw = 0.3 - j * 0.06, y = 9.5 - j * 0.25; k.use(M.deco); k.bevel(f, x - hw, y, 0, x + hw, y + 0.16, 0.4 - j * 0.08, 0.08, OUTB); }
    k.use(M.wBank); k.bevel(f, x - 0.12, 8.85, 0, x + 0.12, 9.75, 0.22, 0.05, OUTB);
    k.use(M.alu); k.post(f, x, 0.18, 0.04, 9.7, CT + 2.4, 6);
  }
  // pilasters
  for (let i = 0; i <= 4; i++) {
    const hw = i === 2 ? 0.45 : 0.35, a = Math.max(B0, X(i) - hw), b = Math.min(B1, X(i) + hw);
    pier(k, a, b, open + 0.05, M.wBank, -1.1, 0.05, i > 0);
    k.use(M.wBank2); k.box(f, a - (i ? 0.04 : 0), 0.9, -0.58, b + (i < 4 ? 0.04 : 0), 1.0, 0.09, OUTB);
    if (i !== 2) {
      const p = Math.max(B0, X(i) - 0.2), q = Math.min(B1, X(i) + 0.2);
      k.use(M.wBank); k.box(f, p, open, 0, q, top + 0.3, 0.12, 29);
      k.use(M.deco); k.box(f, p, top - 0.06, -0.3, q, top + 0.06, 0.16, OUTB);
    }
    if (i === 0 || i === 4) {
      const px = i === 4 ? X(i) - 0.3 : X(i) + 0.3;
      pipe(k, f, px, 0.5, head + 0.3, C('#d4d4d0'), 0.07, 0.14);
      k.rod(k.p(f, px, 0.5, 0.14), k.p(f, px, 0.1, 0.35), 0.07, 8);
    }
  }
}

function ground(k: Kit) {
  const inner = P('#e6e4e0', 0.1), gt = 3.15, tr = 2.5;
  for (let i = 0; i < 4; i++) { arcade(k, 5 + i, '#ffd4a8', 1.1, M.floorGrey); fan(k, f, X(i + 0.5), open, -1.1); }
  // end bays are mirrored: a stair door beside a narrower front
  const ops: Hole[] = [[B0 + 1.0, 0, B0 + 2.0, 2.9], [B0 + 2.25, 0, X(1) - 0.3, gt], [X(1) + 0.75, 0, X(2) - 0.75, gt], [X(2) + 0.75, 0, X(3) - 0.75, gt], [X(3) + 0.3, 0, X(4) - 2.25, gt], [X(4) - 2.0, 0, X(4) - 1.0, 2.9]];
  const g = front(k, B0, B1, open, inner, ops, 0.15, 0.35, '#ffd4a8');
  for (const o of [ops[0], ops[5]]) {
    door(k, g, o, C('#8c8e90'), -0.15);
    k.use(M.void); for (const x of [o[0] + 0.3, o[2] - 0.38]) k.rect(g, x, 1.0, x + 0.08, 1.6, -0.11);
  }
  ops.slice(1, 5).forEach(([p, , r, t], i) => {
    const c = (p + r) / 2, wide = r - p > 2;
    if (i < 3) { k.use(M.mustard); for (const x of [p, r - 0.07]) k.box(g, x, WALK, -0.18, x + 0.07, tr, -0.1, 13); k.box(g, r - 0.3, WALK, -0.1, r, tr, 0.3, 29); }
    else { glazing(k, g, p, WALK, r, tr, -0.15, M.mustard, 2); k.use(M.mustard); k.box(g, p, WALK, -0.18, r, 0.32, -0.12, 17); }
    k.use(M.mustard); k.box(g, p, tr, -0.18, r, tr + 0.25, -0.1, 49);
    k.sign(g, c - 0.45, tr + 0.05, c + 0.45, tr + 0.2, -0.08, 'BEAT. 1932', '#f4f0e4', 2.4);
    glazing(k, g, p, tr + 0.25, r, t, -0.15, M.mustard, wide ? 3 : 2);
    if (i === 1 || i === 2) for (const e of [-1, 1]) { const x = e < 0 ? p - 0.5 : r + 0.25; k.use(C('#e8e4dc')); k.rect(g, x, 1.5, x + 0.22, 1.8, 0.01); k.use(C('#a04a44')); k.rect(g, x + 0.05, 1.58, x + 0.17, 1.72, 0.015); }
  });
  // paired pilasters between the bays
  for (let i = 1; i < 4; i++) for (const e of i === 1 ? [0.35] : i === 3 ? [-0.35] : [-0.35, 0.35]) {
    const x = X(i) + e; k.use({ ...inner, glow: 0.12, glowColor: '#ffd4a8' });
    k.box(g, x - 0.17, WALK, 0, x + 0.17, open, 0.18, 13); k.box(g, x - 0.21, 1.0, 0, x + 0.21, 1.1, 0.22, OUTB); k.box(g, x - 0.2, WALK, 0, x + 0.2, 0.4, 0.21, 29);
  }
  blade(k, g, X(1) + 0.35, 2.5, 2.72, 0.5, G('#e8e6e0', 0.4), M.alu, (h, w) => k.sign(h, 0.06, 2.55, w - 0.06, 2.67, 0.02, 'fernweh', '#2a2a2a', 0.2, 'serif'), 0.2);
  art(k, f, 'fw0', MID - 0.42, 1.05, MID + 0.42, 3.05, 0.07, 0.5);
  art(k, f, 'fw1', X(3) - 0.32, 1.1, X(3) + 0.32, 2.7, 0.07, 0.55);
  art(k, f, 'fw2', X(1) - 0.32, 1.1, X(1) + 0.32, 2.7, 0.07, 0.55);
  standee(k, f, 'fw1', X(1) + 1.0, -1.3, 0.7, 1.6, 0.1, 0.55, 0.5);
  for (let i = 0; i < 4; i++) cctv(k, g, X(i) + 0.75, 3.3);
  for (const [s, d] of [[X(1) - 1.4, -0.5], [MID - 1.3, -0.5], [X(3) + 1.4, -0.5]]) highTable(k, f, s, d);
  k.use(C('#cfcac0', { wear: 0.4 })); k.box(f, B0 + 0.6, WALK, -0.8, B0 + 1.5, 1.2, -0.4, 31);
  // Fernweh: terracotta tiles, green banquettes, mint tables and a plaid-tiled bar
  ops.slice(1, 5).forEach(([p, , r, t], i) => room(k, g, p, r, -0.17, t, { tile: i === 2 ? 'r_fern2' : 'r_fern', g: 1.0, col: '#ffe0c0', floor: 'f_terra', u: [0, 0.4, 0.5, 1][i], fit: i === 1 ? 'table' : 'none', top: '#a8b8ac', seat: '#c8a878', depth: 2.6, lean: 0.85, lamps: 1 }));
}

export function bank(k: Kit) {
  const wins = bankWins();
  field(k, f, skin(), WB, wins, 0, [B0, open, B1, top]);
  wins.forEach(([p, q, r, t], j) => {
    const wide = r - p > 2, dep = wide ? -0.35 : -0.3, w: HeroWindow | string = ['', 'win0', '', '', 'bw0', ''][j] || { ...home(2370 + j, 0, 0.15 + (j % 3) * 0.15), room: 'hotel' };
    recess(k, f, [p, q, r, t], dep, 0, M.wBank);
    if (wide) { casement(k, f, p, q, r, t, dep, M.steelWin, w, 8, 6); ring4(k, f, p, q, r, t, 0.1, dep, dep + 0.1); }
    else sash(k, f, [p, q, r, t], dep, M.steelWin, w, 2, 6);
    if (wide) {
      k.use(M.steelWin); k.box(f, p, t - 0.5, dep, r, t - 0.42, dep + 0.07, 49);
      const bw = (r - p) / 8; openLeaf(k, f, p + bw * (j === 4 ? 2 : 4), q + 0.1, bw - 0.04, t - q - 0.64, dep + 0.1, j === 4 ? 0.8 : 0.55, M.steelWin);
    } else if (j === 2) openLeaf(k, f, p + 0.1, q + 0.1, 0.38, t - q - 0.2, dep + 0.1, 0.6, M.steelWin);
  });
  deco(k); ground(k); bankSigns(k);
  for (let i = 5; i < 9; i++) body(k, i, M.wBank, [i === 5, i === 8]);
}
