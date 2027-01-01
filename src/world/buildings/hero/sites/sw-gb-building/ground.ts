// Ground storey of GB Building: the open passage under the tower, the double-height glass lobby and the shaded frontage.
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroWindow } from '../../api';
import type { Kit } from './kit';
import { M, paint, wood } from './look';
import { block, cctv, clad, decking, downlight, hash, louvre, turned } from './parts';
import { C0, C1, CD, DEP, END, F, FL, fr, L0, LOW0, LOW1, LOWD, on, OUTD, SOF } from './plan';
import { table } from './props';

const G0 = 11, G1 = 30, GD = -3.6, GB = -DEP + 3.6;
const WARM: Hex = '#ffd2a0', COOL: Hex = '#e4ecff', HALL: Hex = '#f4e6cc';

const mapped = (room: HeroWindow['room'], seed: number, lit: number, o: Partial<HeroWindow> = {}): HeroWindow =>
  ({ room, seed, lit, kelvin: 3600, depth: 8, reflect: 0.35, tint: '#4a5458', grade: { gain: 0.7, chroma: 0.3, steady: 0.4 }, ...o });
const sub = (g: HeroFrame, a: number, b: number, d = 0): HeroFrame => ({ ...g, o: on(g, a, d), len: b - a });

/** Structural glazing with slim seams. `lobby` gives the green, reflective frameless wall of the entrance hall. */
function curtain(k: Kit, g: HeroFrame, h0: number, h1: number, win: HeroWindow, door = -1, hall = false) {
  const L = g.len, n = Math.max(1, Math.round(L / 2.0)), w = L / n;
  if (!k.near) {
    k.pane(g, 0, h0, L, h1, 0, { ...win, bars: [n, 2] as [number, number], frameColor: '#3a3e44' as Hex });
    return;
  }
  if (hall) {
    // Separate panes so each catches the street a little differently; rooms span about three panes.
    const rows = h1 - h0 > 5 ? [h0, h0 + 3.4, h1] : [h0, h1];
    for (let i = 0; i < n; i++) for (let j = 0; j + 1 < rows.length; j++) {
      const r = hash(i, j, win.seed ?? 0);
      k.pane(g, i * w, rows[j], (i + 1) * w, rows[j + 1], 0, { ...win, seed: (win.seed ?? 0) * 10 + Math.floor(i / 3), reflect: +((win.reflect ?? 0.5) + (r - 0.5) * 0.06).toFixed(2) });
    }
  } else k.pane(g, 0, h0, L, h1, 0, win);
  k.use(hall ? paint('#33463f', { rough: 0.5, detail: 0 }) : M.mull);
  const t = hall ? 0.016 : 0.03;
  for (let i = 0; i <= n; i++) { const c = Math.min(L - t, Math.max(t, i * w)); k.box(g, c - t, h0, -0.04, c + t, h1, 0.025, 13); }
  for (const y of [h0 + 0.04, h0 + 3.4, h1 - 0.04]) if (y < h1) k.box(g, 0, y - t, -0.04, L, y + t, 0.025, 49);
  if (door >= 0) {
    k.use(M.steel);
    for (const o of [-1.1, 0, 1.1]) k.box(g, door + o - 0.03, h0, 0, door + o + 0.03, h0 + 2.8, 0.06, 13);
    k.box(g, door - 1.2, h0 + 2.8, 0, door + 1.2, h0 + 3.0, 0.12, 61);
    for (const o of [-0.15, 0.15]) k.box(g, door + o - 0.015, h0 + 0.8, 0.06, door + o + 0.015, h0 + 1.7, 0.1, 61);
  }
}

function lobby(k: Kit) {
  // Green-tinted structural glass; from the street its reflections outweigh the hall behind.
  const w = (seed: number, room: HeroWindow['room'] = 'lobby') => mapped(room, seed, 0.35, { kelvin: 3800, tint: '#56867a', reflect: 0.65, depth: 10, grade: { gain: 0.75, chroma: 0.35, steady: 0.35 } });
  curtain(k, fr(G0, GD, LOW0, GD), FL, SOF, w(5), -1, true);
  curtain(k, fr(LOW0, GD, G1, GD), FL, L0, w(6, 'cafe'), 3.6, true);
  curtain(k, fr(G0, GB, G0, GD), FL, SOF, w(7), (GD - GB) / 2, true);
  curtain(k, fr(LOW0, GB, G0, GB), FL, SOF, w(8), 6, true);
  curtain(k, fr(G1, GB, LOW0, GB), FL, L0, w(9), -1, true);
}

/** Covered passage between the core and the lobby. */
function passage(k: Kit) {
  const w = fr(C1, -CD, C1, -DEP + CD);
  clad(k, w, 0, -0.5, w.len, SOF, 0, { rich: true, nx: 8, ny: 4, dim: true });
  if (k.near) {
    k.use(M.void); k.rect(w, 0.6, FL, 2.2, FL + 2.8, 0.02);
    k.use(M.steel); k.box(w, 0.55, FL, 0, 2.25, FL + 2.85, 0.04, 28);
    k.use(paint('#2a2c30')); k.box(w, 4.5, FL + 0.8, 0, 5.4, FL + 2.5, 0.06, 61); k.pic('dir', w, 4.55, FL + 0.85, 5.35, FL + 2.45, 0.07, 0.3);
  }
  // Louvred bulkhead spanning the far side of the passage.
  const b0 = -13.2, b1 = -12.2, bh = FL + 3.3;
  k.use({ ...M.clad, bounce: 0.3 }); k.box(F, C1, bh, b0, G0, SOF, b1, 35);
  for (const g of [fr(C1, b1, G0, b1), fr(G0, b0, C1, b0)]) for (const y of [bh + 0.5, bh + 2.1]) louvre(k, g, 0.5, y, g.len - 0.5, y + 1.1, 0.14, M.slat, 0.12, 0.11);
  k.use(M.stone); k.box(F, 6.4, FL, b0, 7.4, bh, b1, 15);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 6; j++) downlight(k, F, 5 + i * 4, -4.8 - j * 2.2, SOF, j % 3 ? 0 : 1.0, '#ffe0b8', 11);
  for (let s = 16.5; s < LOW0; s += 3) downlight(k, F, s, -0.4, SOF, 0, '#ffe0b8');
  if (!k.near) return;
  // Outdoor seating in front of the lobby glazing.
  const top = wood('#6e4a34'), seat = wood('#5e3c2a');
  for (const [i, [s, d]] of [[12.2, -2.3], [14.0, -2.2], [15.9, -2.4], [18.2, -2.2], [20.6, -2.3], [22.4, -2.4]].entries())
    table(k, F, s, d, FL, top, seat, M.iron, { set: i % 3 === 0, seed: i + 11, four: i === 3 });
  // Timber host counter.
  const g = turned(F, 5.6, -7.5, 0.1);
  k.use(wood('#8a5434')); k.soft(g, -0.9, FL, -0.4, 0.9, FL + 1.0, 0.4, 0.03, 31); k.box(g, -0.9, FL, -0.4, 0.9, FL + 1.0, 0.4, 2);
  k.use(paint('#c8c0b4')); k.box(g, -0.95, FL + 1.0, -0.45, 0.95, FL + 1.05, 0.45, 63);
  k.use(M.iron); k.box(g, 0.3, FL + 1.05, -0.1, 0.6, FL + 1.35, 0.1, 31);
  cctv(k, w, 0.4, 3.4);
}

/** Frontage under the lower floor and the dark end bay. */
function frontage(k: Kit) {
  const d = -2.2, db = -DEP + 1.6;
  // Cecil Street: a dark recessed bay, then the pale stone entrance.
  const g = fr(G1, d, END, d), X = (s: number) => s - G1;
  block(k, g, 0, FL, -1.5, X(31.4), L0, 0.3, { rich: true, skip: 'b', nx: 1 });
  k.use(M.void); k.reveal(g, X(31.4), FL, X(44.5), L0, -1.5, 0);
  curtain(k, sub(g, X(31.4), X(44.5), -1.5), FL, L0, mapped('office', 24, 0, { tint: '#2a3036', reflect: 0.3, grade: { gain: 0.5, steady: 0.5 } }));
  k.use(M.stone);
  k.box(g, X(44.5), FL, -1.5, X(46), L0, 0.3, 13); k.box(g, X(50.6), FL, -1.5, X(52.5), L0, 0.3, 13);
  k.box(g, X(46), FL + 2.7, -0.6, X(50.6), L0, 0.3, 33);
  k.pane(g, X(46), FL, X(50.6), FL + 2.7, k.near ? -0.6 : 0, mapped('cafe', 23, 0.25, { kelvin: 5200, tint: '#7a868e', reflect: 0.25, grade: { gain: 0.8, steady: 0.5 } }));
  if (k.near) {
    k.use({ mat: 'glass-clear', tint: '#d8e0e4', frost: 0.55 }); k.rect(g, X(46), FL, X(47.4), FL + 2.7, -0.55); k.rect(g, X(49.2), FL, X(50.6), FL + 2.7, -0.55);
    k.use(M.steel); for (const s of [47.4, 48.3, 49.2]) k.box(g, X(s) - 0.03, FL, -0.6, X(s) + 0.03, FL + 2.7, -0.52, 13);
    k.fit('huggs', g, X(48.3), FL + 3.15, 0.5, 0.32, 0.5);
  }
  const dark = (seed: number) => mapped('office-open', seed, 0.08, { kelvin: 5000, tint: '#2c323a', reflect: 0.4, grade: { gain: 0.55, steady: 0.5 } });
  curtain(k, sub(g, X(LOW1), X(END)), FL, FL + 3.6, dark(22));
  louvre(k, g, X(LOW1), FL + 3.6, X(END), SOF, 0, M.slatD, 0.2, 0.18);
  for (let s = 26; s < LOW1; s += 3.6) downlight(k, g, X(s), 2.4, L0, 0, COOL, 5);
  for (let s = 55; s < END; s += 4) downlight(k, g, X(s), 2, SOF, s > 60 ? 0 : 0.5, COOL, 10);

  // Stanley Street side.
  const r = fr(END, db, G1, db), R = (s: number) => END - s;
  curtain(k, sub(r, R(END), R(LOW1)), FL, SOF, dark(32));
  for (const s of [G1, 50.8]) block(k, r, R(s + 1.7), FL, -1.2, R(s), L0, 0.5, { skip: 'b' });
  const p = R(50.8), q = R(G1 + 1.7);
  k.use(M.void); k.rect(r, p, FL, p + 7, L0, -1.5); k.use(M.plant); k.reveal(r, p, FL, p + 7, L0, -1.5, 0);
  louvre(k, r, p + 7, FL + 0.3, q, L0 - 0.2, 0, M.slatD, 0.2, 0.16, true);
  k.use(M.void); k.wall(r, p + 7, FL, q, L0, 0, [[p + 7, FL + 0.3, q, L0 - 0.2]]);
  if (k.near) k.pic('park', r, p + 3.2, L0 + 0.2, p + 3.8, L0 + 0.8, OUTD - LOWD - 1.6 + 0.02, 0.5);
  for (let s = 33; s < LOW1; s += 6) downlight(k, r, R(s), 1.8, L0, 0.7, WARM, 6);
  // Close the ends of the frontage against the lobby.
  k.use(M.plant); k.side(F, G1, GD, d, FL, L0, -1); k.side(F, G1, db, GB, FL, L0, -1);
}

function plinth(k: Kit) {
  // Raised granite terrace, held back from the race corridor on McCallum Street.
  const s0 = C0 - 0.5, d0 = -DEP - 0.8, d1 = 1.2;
  decking(k, F, s0, d0, END, d1, FL, M.pave, M.paveF, 2.4);
  k.use(M.kerb); k.box(F, s0, -0.6, d0, END, FL, d1, 7);
  k.box(F, s0, -0.6, d1, END, FL - 0.15, d1 + 0.4, 21);
}

export function ground(k: Kit) {
  plinth(k); lobby(k); passage(k); frontage(k);
  // Street spill from the passage, the lobby and the far entrance.
  const L = (s: number, h: number, d: number, c: Hex, i: number) => k.light(k.p(F, s, h, d), c, i, 14, undefined, undefined, true);
  L(7, 4.5, -1, '#ffd8b0', 1.2); L(18, 3.5, -0.5, HALL, 0.9); L(48, 2.0, 4, COOL, 0.3);
}
