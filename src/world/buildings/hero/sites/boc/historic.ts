// The 1954 art deco block on the Battery Road corner.
import { inset } from '../../../core/geom';
import type { Vec3 } from '../../../core/types';
import type { HeroFrame } from '../../api';
import { F, Kit, W, edges, farRoom, flip, ring, room, shift } from './kit';
import type { Hole } from './kit';
import { BRASS, DARK, FOOT, FRAME, GLASS, GREY, LAMP, LETTER, OLD, PAVE, PLINTH, ROOF, SHADE, STEEL, STONE, TRIM, VOID, archHead, carve, cartouche, corbels, dentils, fret, letters, lobby, lobbyFront, logo, mullions, plant, punched, screen, shrub, lion, urn } from './parts';

const BASE = 12.4, PITCH = 3.3, LOW = 8, STRIP = 11;
const fy = (i: number) => BASE + i * PITCH;
const CORNICE = fy(13) + 1.9; // 57.2
const TOP = CORNICE + 1.0, ATTIC = 62.8;

// Base outline and shaft outline.
const BU = 11.5, BV = 47.1, BC0 = 26.0, BE = 34.0, BC1 = 38.1;
const SU = 13.8, SV = 44.9, SC0 = 25.8, SE = 32.2, SC1 = 37.7, SN = 21;

const up = (f: HeroFrame, back: number): Vec3 => [-f.n[0] * back, 1, -f.n[1] * back];
const CUTS = [1.08, BASE - 1.05];

/** Coursed masonry wall. */
function stone(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, holes: Hole[], cuts: number[] = []) {
  if (k.near && h0 < 0 && h1 > 6) { k.use(FOOT); k.wall(f, s0, h0, s1, 4.2, d, holes, cuts); h0 = 4.2; }
  k.use(STONE); k.wall(f, s0, h0, s1, h1, d, holes, cuts);
}

/** One dim uplight grazing a single pier from its foot. */
function uplight(k: Kit, f: HeroFrame, s: number, h: number, face: number, power: number, reach = 26) {
  if (k.near) { k.use(DARK); k.box(f, s - 0.15, h, face + 0.35, s + 0.15, h + 0.22, face + 0.6); k.use(LAMP); k.box(f, s - 0.1, h + 0.22, face + 0.4, s + 0.1, h + 0.24, face + 0.55, 16); }
  k.light(k.p(f, s, h + 0.6, face + 1.3), '#e6ecf4', power * 0.6, reach, up(f, 0.12), 0.3);
}

function frieze(k: Kit, f: HeroFrame, s0: number, s1: number, top: number, e0 = 0, e1 = 0) {
  k.use(TRIM);
  if (k.far) { k.rect(f, s0, top - 0.9, s1, top, 0.15); return; }
  k.mould(f, s0, s1, [[0, top - 1.05], [0.12, top - 1.0], [0.12, top - 0.88], [0.03, top - 0.84], [0.03, top - 0.36], [0.1, top - 0.3], [0.22, top - 0.2], [0.22, top - 0.04], [0.15, top], [-0.4, top]], e0, e1);
  const n = Math.max(1, Math.round((s1 - s0) / 2.6));
  const st = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const x = s0 + (i + 0.5) * st; cartouche(k, f, x, top - 0.6, 0.03, 0.8, 0.38);
    // a fine fillet links the cartouches
    if (k.near && i > 0) { k.use(TRIM); k.box(f, x - st + 0.4, top - 0.63, 0.03, x - 0.4, top - 0.57, 0.07, 49); }
  }
}
function plinth(k: Kit, f: HeroFrame, s0: number, s1: number, gaps: [number, number][], e0 = 0, e1 = 0) {
  if (k.far) return;
  k.use(PLINTH);
  const xs = [s0, ...gaps.flat(), s1];
  for (let i = 0; i < xs.length; i += 2) {
    const a = xs[i], b = xs[i + 1]; if (b - a < 0.05) continue;
    k.mould(f, a, b, [[0.16, -0.5], [0.16, 0.45], [0.08, 0.55], [0.08, 0.85], [0.14, 0.9], [0.14, 1.0], [0, 1.08]], i === 0 ? e0 : 0, i === xs.length - 2 ? e1 : 0);
  }
}

/** Tall recessed colonnade opening. */
function colonnade(k: Kit, f: HeroFrame, o: Hole, dep: number, i: number) {
  const [s0, , s1, h1] = o;
  if (k.far) { k.use(GREY); k.rect(f, s0, 0, s1, h1, 0.05); return; }
  k.use(SHADE); k.reveal(f, s0, -0.3, s1, h1, -dep, 0); k.rect(f, s0, 3.6, s1, h1, -dep);
  k.use(PLINTH); k.box(f, s0, -0.3, -dep, s1, 0.15, 0.2, 1); k.use(PAVE); k.box(f, s0, -0.3, -dep, s1, 0.15, 0.2, 16);
  k.use(TRIM); corbels(k, f, s0, s1, h1, -0.7, -0.25, 0.9);
  k.soft(f, s0, 0.15, -0.25, s0 + 0.12, h1, 0, 0.04, 9); k.soft(f, s1 - 0.12, 0.15, -0.25, s1, h1, 0, 0.04, 5);
  if (k.near) {
    // inner order and a dado along the reveals
    k.box(f, s0, 0.15, -0.9, s0 + 0.08, h1, -0.7, 11); k.box(f, s1 - 0.08, 0.15, -0.9, s1, h1, -0.7, 7); k.box(f, s0, h1 - 0.1, -0.9, s1, h1, -0.7, 35);
    k.box(f, s0, 0.15, -dep, s0 + 0.05, 1.0, -0.9, 25); k.box(f, s1 - 0.05, 0.15, -dep, s1, 1.0, -0.9, 21);
  }
  const c = (s0 + s1) / 2;
  k.pane(f, c - 0.5, 4.6, c + 0.5, 6.8, -dep + 0.03, room(OLD, 1, i));
  if (k.near) { mullions(k, f, [c - 0.5, 4.6, c + 0.5, 6.8], -dep + 0.03, FRAME, 1, 0.7); k.use(LAMP); k.box(f, c - 0.3, h1 - 0.05, -dep * 0.6, c + 0.3, h1, -dep * 0.6 + 0.6, 32); }
  screen(k, f, s0, 0.15, s1, 3.6, -dep + 0.1, DARK, 1.6, 2);
  k.light(k.p(f, c, 3.2, -dep * 0.6), '#e8ecf2', 0.35, 5, undefined, undefined, false, false);
  const p = k.p(f, c, 0, 0.55); shrub(k, p[0], p[2], 0, 1.15);
}

/** Stepped portal on the chamfer, with stairs rising into a deep shaded vestibule. */
function entrance(k: Kit, C: HeroFrame) {
  const c = C.len / 2, dw = 2.75, dh = 5.6, door: Hole = [c - dw, 0, c + dw, dh];
  const pw = C.len / 2 - 0.45, top = 9.75, fd = 0.4, jd = 0.75, jt = 7.3;
  const cg: Hole[] = [[c - 2.6, 9.95, c - 1.5, 11.05], [c + 1.5, 9.95, c + 2.6, 11.05]];
  stone(k, C, 0, -0.5, C.len, BASE, 0, k.far ? [] : k.near ? [door, ...cg] : [door], CUTS);
  cg.forEach((o) => fret(k, C, o, 0, TRIM));
  // outer frame
  k.use(STONE);
  k.wall(C, c - pw, -0.5, c + pw, top - 0.5, fd, [door]); k.box(C, c - pw, -0.5, 0, c + pw, top - 0.5, fd, 28); k.box(C, c - dw, dh, 0, c + dw, top, fd, 32);
  k.box(C, c - pw, top - 0.5, 0, c + pw, top, fd - 0.12);
  if (!k.far) {
    for (const g of [-1, 1]) {
      const a = g < 0 ? c - pw + 0.3 : c + dw, b = g < 0 ? c - dw : c + pw - 0.3, m = (a + b) / 2;
      k.use(FOOT); k.box(C, a, -0.5, fd, b, 4.2, jd, g < 0 ? 5 : 9); k.use(STONE); k.box(C, a, 4.2, fd, b, jt - 0.45, jd, g < 0 ? 21 : 25); k.box(C, a, jt - 0.45, fd, b, jt, jd - 0.12);
      const G = shift(C, 0, jd);
      plinth(k, G, a, b, [], g < 0 ? 1 : 0, g > 0 ? 1 : 0);
      if (k.near) {
        k.tile(C, carve('panel'), m - 0.55, 1.7, m + 0.55, 6.1, jd + 0.012);
        // plinth returns along the jamb sides
        const o = g < 0 ? a : b, side: HeroFrame = { o: [k.p(C, o, 0, 0)[0], k.p(C, o, 0, 0)[2]], t: [C.n[0] * -g, C.n[1] * -g], n: [C.t[0] * g, C.t[1] * g], len: jd };
        plinth(k, side, g < 0 ? 0 : -jd, g < 0 ? jd : 0, [], g < 0 ? 0 : 1, g < 0 ? 1 : 0);
      }
      lion(k, C, c + g * (dw + 0.95), jd + 0.62, g > 0);
    }
  }
  logo(k, C, c, 8.3, 0.72, fd + 0.04);
  if (k.near) { k.piece('zh', LETTER, C, c, 6.45, fd + 0.07); k.piece('en', LETTER, C, c, 5.85, fd + 0.06); }
  else { letters(k, C, 'zh', c - 1.75, 6.3, c + 1.75, 7.5, fd); letters(k, C, 'en', c - 1.65, 5.8, c + 1.65, 6.26, fd); }
  if (k.far) { k.use(VOID); k.rect(C, c - dw, 0, c + dw, dh, 0.05); return; }

  const dep = 8.4, fl = 1.8, iw = dw - 0.3, ih = 4.35, vh = fl + 2.9, mid = -1.3, ceil = 5.4, back = mid - 0.9;
  // outer porch
  k.use(SHADE); k.reveal(C, c - dw, -0.3, c + dw, dh, mid, fd);
  // the opening has a very shallow segmental head
  k.use(STONE); archHead(k, C, c - dw, c + dw, dh - 0.1, dh, 0.1, mid, fd);
  k.use(STONE); k.box(C, c - dw - 0.1, -0.5, fd, c - dw, jt - 0.45, jd, 8); k.box(C, c + dw, -0.5, fd, c + dw + 0.1, jt - 0.45, jd, 4);
  // inner header
  const HEAD = { ...SHADE, tint: '#e2e1dc', fill: 0.2, bounce: 0.7 };
  k.use(HEAD); k.wall(C, c - dw, -0.3, c + dw, dh, mid, [[c - iw, -0.3, c + iw, ih]]);
  k.reveal(C, c - iw, -0.3, c + iw, ih, back, mid);
  k.soft(C, c - dw, ih + 0.5, mid, c + dw, dh, mid + 0.15, 0.03, 33);
  // inner vestibule
  const DEEP = { ...SHADE, tint: '#d6d5d0', fill: 0.1, bounce: 0.5, ao: 0.9 };
  k.use(DEEP); k.reveal(C, c - iw, -0.3, c + iw, ceil, -dep, back);
  k.rect(flip(C, back), c - iw, ih, c + iw, ceil);
  k.wall(C, c - iw, fl, c + iw, ceil, -dep, [[c - 2.1, fl, c + 2.1, vh]]);
  k.use(PAVE); k.box(C, c - dw, -0.3, mid, c + dw, 0.04, jd + 0.3, 16);
  k.use(PLINTH); k.box(C, c - dw, -0.3, jd, c + dw, 0.04, jd + 0.3, 13);
  const n = 13, run = 0.36, st = mid, rise = (fl - 0.04) / n, end = st - n * run;
  const RISER = { ...PLINTH, tint: '#b9b8b3', fill: 0.1, bounce: 0.5, age: 0.2 }, TREAD = { ...PLINTH, tint: '#e8e7e2', fill: 0.2, bounce: 0.6, age: 0 };
  for (let i = 0; i < n; i++) {
    const y = 0.04 + (i + 1) * rise, e = st - i * run, bk = i === n - 1 ? -dep : e - run;
    k.use(RISER); k.rect(C, c - iw, y - rise, c + iw, y, e);
    if (k.near) k.box(C, c - iw, y - 0.035, e, c + iw, y, e + 0.03, 33);
    k.use(TREAD); k.box(C, c - iw, y - 0.1, bk, c + iw, y, e + (k.near ? 0.03 : 0), 16);
  }
  screen(k, C, c - 2.1, fl, c + 2.1, vh, -dep + 0.08, DARK, 1.8, 1.05);
  lobby(k, C, c - 4.5, c + 4.5, fl, 7.2, -dep - 0.05, 9, true, 0.6, 0.25); lobbyFront(k, C, c - 4.5, c + 4.5, fl, 7.2, -dep - 0.06, [[c - 2.1, fl, c + 2.1, vh]]);
  // bronze handrails fixed to both walls of the flight
  for (const g of [-1, 1]) {
    const s = c + g * (iw - 0.12), y0 = 1.0, y1 = fl + 0.95, a = st - 0.1, b = end + run;
    k.use(BRASS);
    k.rod(k.p(C, s, y0, a), k.p(C, s, y1, b), 0.04, 8); k.rod(k.p(C, s, y1, b), k.p(C, s, y1, b - 0.6), 0.04, 8);
    if (k.near) for (const t of [0.05, 0.5, 0.95]) { const e = a + (b - a) * t, y = y0 + (y1 - y0) * t; k.rod(k.p(C, s, y - 0.06, e), k.p(C, s + g * 0.12, y - 0.06, e), 0.025); }
  }
  if (k.near) {
    // plain plaster walls over a low skirting
    k.use(PLINTH);
    for (const g of [-1, 1]) { const x = c + g * dw; k.box(C, Math.min(x, x - g * 0.06), 0, mid, Math.max(x, x - g * 0.06), 0.9, jd, g < 0 ? 25 : 21); }
    k.use(LAMP); for (const e of [-3.2, -6.6]) for (const g of [-1, 1]) k.box(C, c + g * 1.1 - 0.12, ceil - 0.03, e - 0.12, c + g * 1.1 + 0.12, ceil, e + 0.12, 32);
  }
  k.light(k.p(C, c, 4.6, -5), '#ffd7a0', 1.1, 7, undefined, undefined, false, false);
  k.light(k.p(C, c, 4.9, -0.6), '#ffd7a0', 0.5, 6, [C.n[0] * 0.15, -1, C.n[1] * 0.15], 0.8, true);
}

function base(k: Kit) {
  const S = F(BU, BV, BC0, BV), C = F(BC0, BV, BE, BC1), E = F(BE, BC1, BE, 20.2), Wf = F(BU, 45, BU, BV);
  const mit = 0.5; // half of the ~48 degree turn

  // Battery Road
  const ops: Hole[] = [0, 1, 2].map((i) => { const c = 3.0 + i * 4.4; return [c - 0.95, 0, c + 0.95, 8.3]; });
  const gr: Hole[] = ops.map((o) => [o[0] - 0.05, 9.2, o[2] + 0.05, 10.75]);
  stone(k, S, 0, -0.5, S.len, BASE, 0, k.far ? [] : k.near ? [...ops, ...gr] : ops, CUTS);
  ops.forEach((o, i) => colonnade(k, S, o, 2.4, i));
  gr.forEach((o) => fret(k, S, o, 0, TRIM));
  lobby(k, S, 1.6, 13.0, 0.15, 4.4, -2.45, 3.2, false, 0.3, 0.5); lobbyFront(k, S, 1.6, 13.0, 0.15, 4.4, -2.46, ops.map((o) => [o[0], 0, o[2], 3.6]));
  plinth(k, S, 0, S.len, ops.map((o) => [o[0], o[2]]), 1, mit);
  frieze(k, S, 0, S.len, BASE, 1, mit);

  // Entrance chamfer
  entrance(k, C);
  plinth(k, C, 0, C.len, [[0.45, C.len - 0.45]], mit, mit);
  frieze(k, C, 0, C.len, BASE, mit, mit);

  // Flint Street
  const eo: Hole[] = [0, 1].map((i) => [3.2 + i * 4.4, 0, 5.1 + i * 4.4, 8.3]);
  const eg: Hole[] = eo.map((o) => [o[0] - 0.05, 9.2, o[2] + 0.05, 10.75]);
  const ew: Hole[] = [0, 1].map((i) => [12.2 + i * 2.8, 2.0, 13.6 + i * 2.8, 7.5]);
  stone(k, E, 0, -0.5, E.len, BASE, 0, k.far ? [] : k.near ? [...eo, ...eg, ...ew] : [...eo, ...ew], CUTS);
  eo.forEach((o, i) => colonnade(k, E, o, 1.8, 5 + i));
  eg.forEach((o) => fret(k, E, o, 0, TRIM));
  lobby(k, E, 3.0, 10, 0.15, 4.4, -1.85, 3.2, false, 0.3, 0.5); lobbyFront(k, E, 3.0, 10, 0.15, 4.4, -1.86, eo.map((o) => [o[0], 0, o[2], 3.6]));
  ew.forEach((o, i) => punched(k, E, o, 0, 0.35, { ...room(OLD, 0, 8 + i), lit: 0.2, kelvin: 4000, room: 'lobby' }, STONE));
  plinth(k, E, 0, E.len, eo.map((o) => [o[0], o[2]]), mit, 0);
  frieze(k, E, 0, E.len, BASE, mit, 0);

  k.use(STONE); k.rect(Wf, 0, -0.5, Wf.len, BASE); k.rect(F(BE, 20.2, 33.6, 20.2), 0, -0.5, 0.4, BASE);
  plinth(k, Wf, 0, Wf.len, [], 0, 1); frieze(k, Wf, 0, Wf.len, BASE, 0, 1);
  k.use(ROOF); k.cap(ring([[BU, BV], [BC0, BV], [BE, BC1], [BE, 20.2], [BU, 20.2]]), BASE - 0.02);
  for (let i = 0; i < 3; i++) urn(k, S, SU - BU + 1.1 + (i + 0.5) * (5.1 / 3), BASE, -0.5);
}

/** Recessed triple window strip between two piers. The back plane is at d. */
function strip(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, front: number, col: number, arched: boolean) {
  // measured from the photos: windows and spandrels split each storey about evenly, ribs take a third of the bay
  const top = fy(STRIP), n = 3, bay = (s1 - s0) / n, mw = bay * 0.34, sill = 1.45, head = 3.15, rec = 0.2;
  if (k.far) { k.pane(f, s0, BASE, s1, top, d + 0.05, { ...farRoom(OLD, bay, PITCH, col, [0.36, 0.48]), blind: 0.1 }); return; }
  const md = front - 0.12, deep = +((md - d) * 0.5).toFixed(2);
  // the back of the strip gets less bounce than the piers, which keeps the ribs reading deep
  const BACK = { ...SHADE, fill: 0.2, bounce: 1.0 }, SPANDREL = carve('spandrel', BACK, [deep, 0]);
  const holes: Hole[] = [];
  for (let i = 0; i < STRIP; i++) for (let j = 0; j < n; j++) holes.push([s0 + j * bay + mw / 2, fy(i) + sill, s0 + (j + 1) * bay - mw / 2, fy(i) + head]);
  k.use(BACK); k.wall(f, s0, BASE - 0.1, s1, top, d, holes);
  holes.forEach((o, q) => {
    const i = Math.floor(q / n), j = q % n, [a, y0, b] = o;
    const w0 = room(OLD, 3 + i, col + j), w = { ...w0, grade: { ...w0.grade, recess: [deep, rec] as [number, number] } };
    k.use(BACK); k.reveal(f, a, y0, b, o[3], d - rec, d);
    if (!k.near) { k.pane(f, a, y0, b, o[3], d - rec, { ...w, bars: [2, 1], frameColor: FRAME.tint }); return; }
    k.pane(f, a, y0, b, o[3], d - rec, w);
    mullions(k, f, o, d - rec, FRAME, 1, 0.78, 0.035);
    k.use(BACK); k.box(f, a, y0 - 0.08, d - rec, b, y0, d + 0.08, 49);
    if (i !== LOW && i > 0) k.tile(f, SPANDREL, a, y0 - (PITCH - (head - sill)), b, y0 - 0.08, d + 0.01);
    if (i === LOW - 1 && arched) { k.use(SHADE); archHead(k, f, o[0], o[2], o[3] - 0.35, o[3], 0.3, d - rec, d); }
  });
  k.use(TRIM);
  for (let j = 1; j < n; j++) {
    const x = s0 + j * bay;
    if (k.near) { k.box(f, x - mw / 2, BASE, d, x + mw / 2, top, md - 0.3, 13); k.bevel(f, x - mw / 2 + 0.07, BASE, md - 0.3, x + mw / 2 - 0.07, top, md, 0.05, 13); }
    else k.box(f, x - mw / 2, BASE, d, x + mw / 2, top, md, 13);
  }
  k.box(f, s0, BASE, d, s0 + mw / 2, top, md - 0.3, 9); k.box(f, s1 - mw / 2, BASE, d, s1, top, md - 0.3, 5);
  // one balcony band across the strip
  const by = fy(LOW) + 0.45, bt = fy(LOW) + 1.35, bd = front + 0.12;
  k.use(TRIM); k.box(f, s0, by, d, s1, bt, bd, k.near ? 48 : 49);
  if (k.near) for (let j = 0; j < n; j++) k.tile(f, carve('balcony'), s0 + j * bay, by, s0 + (j + 1) * bay, bt, bd);
  k.use(TRIM); k.box(f, s0, bt, d, s1, bt + 0.1, bd + 0.07, 49); k.box(f, s0, by - 0.1, d, s1, by, bd + 0.05, 49);
  if (k.near) for (let j = 0; j < n * 2; j++) k.piece('bracket', TRIM, f, s0 + ((j + 0.5) * bay) / 2, by - 0.1, front - 0.2, [0.5, 0.45, 0.6]);
  k.use(STONE); k.box(f, s0, top, d, s1, top + 0.6, front, 49);
  if (k.near) for (let j = 0; j <= n; j++) { const x = Math.min(s1 - 0.2, Math.max(s0 + 0.2, s0 + j * bay)); k.piece('bracket', TRIM, f, x, top + 0.2, front - 0.35, [1.1, 1.1, 1.1]); }
}

/** Buttress pier with one column of windows. */
function pier(k: Kit, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, top: number, col: number, win = true) {
  const c = (s0 + s1) / 2, holes: Hole[] = [];
  if (win) for (let i = 0; fy(i) + 3.2 < top; i++) holes.push([c - 0.45, fy(i) + 1.1, c + 0.45, fy(i) + 2.8]);
  k.use(STONE);
  const y0 = k.near ? BASE : BASE - 0.1, y1 = k.near ? top - 0.25 : top;
  if (k.far || !win) {
    // extra rows near the foot carry the uplight falloff
    const ys = k.near ? [y0, y0 + 3, y0 + 7, y0 + 13, y1] : [y0, y1];
    for (let i = 0; i + 1 < ys.length; i++) k.bevel(f, s0, ys[i], d0, s1, ys[i + 1], d1, 0.08, i + 2 === ys.length ? 29 : 13);
  }
  else { k.box(f, s0, y0, d0, s1, y1, d1, 28); stone(k, f, s0, y0, s1, y1, d1, holes); }
  if (k.far && win) k.pane(f, c - 0.6, BASE, c + 0.6, fy(holes.length), d1 + 0.05, farRoom(OLD, 1.2, PITCH, col, [0.25, 0.48]));
  else holes.forEach((o, i) => punched(k, f, o, d1, 0.22, room(OLD, 3 + i, col), SHADE));
  if (!k.far) { k.use(TRIM); k.soft(f, s0 - 0.08, top - 0.25, d0, s1 + 0.08, top + 0.05, d1 + 0.1, 0.04, 61); }
}

interface Upper { wins: Hole[]; grilles: Hole[] }
function upperRow(u: Upper, c: number, n: number, i: number, pitch = 1.15, w = 0.85) { for (let j = 0; j < n; j++) { const x = c + (j - (n - 1) / 2) * pitch; u.wins.push([x - w / 2, fy(i) + 1.0, x + w / 2, fy(i) + 2.75]); } }
function coreFace(k: Kit, f: HeroFrame, u: Upper, col: number, skip: Hole[] = [], h0 = BASE - 0.1, frame: typeof FRAME | null = FRAME) {
  const hs = k.far ? [] : [...skip, ...u.wins, ...(k.near ? u.grilles : [])];
  if (frame) stone(k, f, 0, k.near ? BASE : h0, f.len, CORNICE, 0, hs, [BASE, CORNICE - 0.1]);
  else { k.use(STONE); k.wall(f, 0, h0, f.len, CORNICE, 0, hs, [CORNICE - 0.1]); }
  u.wins.forEach((o, q) => punched(k, f, o, 0, 0.2, room(OLD, 3 + Math.floor((o[1] - BASE) / PITCH), col + (q % 6)), SHADE, frame));
  u.grilles.forEach((o) => fret(k, f, o, 0, TRIM));
}
const grille = (c: number, w = 1.25): Hole => [c - w / 2, fy(13) - 0.05, c + w / 2, fy(13) + 1.2];

function shaft(k: Kit) {
  const S = F(SU, SV, SC0, SV), C = F(SC0, SV, SE, SC1), E = F(SE, SC1, SE, SN), Wf = F(SU, SN, SU, SV);
  const head = fy(STRIP) + 0.6, R = ring([[SU, SV], [SC0, SV], [SE, SC1], [SE, SN], [SU, SN]]);

  // South: buttress | strip | buttress | stepped pier
  const a0 = 1.1, a1 = 6.2, pc = a1 + 2.7;
  strip(k, S, a0, a1, -0.2, 1.1, 0, false);
  pier(k, S, 0, a0, -0.5, 1.1, head, 0, false); pier(k, S, a1, a1 + 1.2, -0.2, 1.1, head, 0, false);
  pier(k, S, a1 + 1.2, a1 + 4.2, 0, 0.8, fy(LOW + 1) + 0.4, 4);
  let u: Upper = { wins: [], grilles: [] };
  for (let i = LOW + 1; i <= STRIP; i++) upperRow(u, pc, 1, i);
  upperRow(u, 3.65, 3, STRIP + 1, 1.5); upperRow(u, pc, 2, STRIP + 1, 1.6);
  for (let i = 0; i < 5; i++) u.grilles.push(grille(1.6 + i * 2.2));
  coreFace(k, S, u, 0, [[a0, BASE - 0.1, a1, fy(STRIP)]]);

  // Chamfer
  const c = C.len / 2 - 0.3, hw = 2.5, ct = fy(STRIP + 1) + 0.4, cd = -1.2;
  strip(k, C, c - hw, c + hw, cd, 0, 10, true);
  k.use(STONE); k.box(C, c - hw - 0.5, BASE - 0.1, cd, c - hw, fy(STRIP), 0, 8); k.box(C, c + hw, BASE - 0.1, cd, c + hw + 0.5, fy(STRIP), 0, 4);
  pier(k, C, c + hw, C.len, 0, 0.8, ct, 0, false);
  // fill the corner between the chamfer pier and the east pier
  const O = inset(R, -0.8);
  for (let i = 0; i < R.length; i++) {
    const q = R[i], e = W(SE, SC1);
    if (Math.hypot(q[0] - e[0], q[1] - e[1]) > 0.01) continue;
    // tucked under both piers so their bevels leave no slot
    const p1 = k.p(C, C.len - 0.1, 0, 0.79), p2 = k.p(E, 0.1, 0, 0.79), o = k.p(C, C.len + 0.8 * Math.tan(Math.acos(C.n[0] * E.n[0] + C.n[1] * E.n[1]) / 2), 0, 0.79);
    k.use(STONE); k.prism([[q[0], q[1]], [p1[0], p1[2]], [o[0], o[2]], [p2[0], p2[2]]], BASE, ct);
    if (!k.far) { k.use(TRIM); k.prism([[q[0], q[1]], [p1[0], p1[2]], [O[i][0], O[i][1]], [p2[0], p2[2]]], ct - 0.25, ct + 0.05); }
  }
  u = { wins: [], grilles: [] };
  for (let j = 0; j < 5; j++) { const x = c - 0.2 + (j - 2) * 1.06; u.wins.push([x - 0.46, fy(STRIP) + 0.95, x + 0.46, fy(STRIP) + 3.0]); }
  upperRow(u, c, 3, STRIP + 1, 1.3, 1.05);
  { const q = c - 0.6; u.grilles.push(grille(q - 2.4, 1.2), grille(q - 1.2, 0.62), grille(q, 1.2), grille(q + 1.2, 0.62), grille(q + 2.4, 1.2)); }
  coreFace(k, C, u, 10, [[c - hw, BASE - 0.1, c + hw, fy(STRIP)]]);

  // East
  const b0 = 6.6, b1 = 11.4;
  pier(k, E, 0, 2.2, 0, 0.8, ct, 0, false);
  pier(k, E, 2.2, b0 - 1.2, 0, 1.2, fy(LOW) + 0.4, 20);
  pier(k, E, b0 - 1.2, b0, -0.2, 1.1, head, 0, false); pier(k, E, b1, b1 + 1.2, -0.2, 1.1, head, 0, false);
  strip(k, E, b0, b1, -0.2, 1.1, 22, true);
  u = { wins: [], grilles: [] };
  for (let i = LOW; i <= STRIP; i++) upperRow(u, (2.2 + b0 - 1.2) / 2, 1, i);
  for (const x of [3.6, 8.0, 12.2]) { upperRow(u, x, 2, STRIP + 1, 1.6); u.grilles.push(grille(x)); }
  coreFace(k, E, u, 20, [[b0, BASE - 0.1, b1, fy(STRIP)]]);

  // West, above the wing
  u = { wins: [], grilles: [] };
  for (let i = 5; i < 13; i++) for (const x of [11, 15, 19, 22]) upperRow(u, x, 1, i, 1, 1.0);
  u.grilles.push(grille(13), grille(20.5));
  coreFace(k, Wf, u, 30, [], 24, null);
  k.use(STONE); k.rect(F(SE, SN, SU, SN), 0, 24, SE - SU, CORNICE);

  // Cornice, parapet, attic
  k.use(TRIM);
  k.mouldRing(R, k.far ? [[0.3, CORNICE - 0.3], [0.3, TOP]] : [[0, CORNICE - 0.1], [0.15, CORNICE], [0.15, CORNICE + 0.15], [0.4, CORNICE + 0.3], [0.4, CORNICE + 0.5], [0.05, CORNICE + 0.55], [0.05, TOP - 0.15], [0.15, TOP - 0.1], [0.15, TOP], [-0.8, TOP]]);
  for (const f of edges(R)) {
    k.use(TRIM); dentils(k, f, 0.5, f.len - 0.5, CORNICE + 0.2, 0, 1.5, 0.75);
    if (k.near) { const n = Math.round(f.len / 1.5); for (let i = 0; i < n; i++) k.piece('finial', TRIM, f, ((i + 0.5) * f.len) / n, TOP, -0.08, [1, 0.5, 1]); }
  }
  const A = inset(R, 0.7);
  k.use(STONE);
  k.prism(A, k.near ? TOP : TOP - 0.1, k.near ? ATTIC - 0.3 : ATTIC, false);
  if (!k.far) { k.use(TRIM); k.mouldRing(A, [[0, ATTIC - 0.3], [0.12, ATTIC - 0.2], [0.12, ATTIC + 0.05], [-0.3, ATTIC + 0.05], [-0.3, ATTIC - 0.6]]); }
  k.use(ROOF); k.cap(A, k.far ? ATTIC : ATTIC - 0.6);
  for (const f of edges(A)) {
    const south = f.n[0] * S.n[0] + f.n[1] * S.n[1];
    // the 2025 arrangement: emblem and large BOC letters side by side on the south face
    const my = (TOP + ATTIC) / 2 - 0.05;
    if (south > 0.99) { logo(k, f, 2.3, my + 0.3, 1.7, 0); letters(k, f, 'boc', 4.4, TOP + 0.7, f.len - 0.2, ATTIC - 0.35, 0); }
  }
  plant(k, 18, 32, 24, 38, ATTIC - 0.6, 1.8);

  // Sparse uplights on a few piers; most of the shaft stays dim.
  uplight(k, C, (c - hw) / 2, BASE, 0, 0.45); uplight(k, C, (c + hw + C.len) / 2, BASE, 0.8, 0.4);
  uplight(k, S, a1 + 0.6, BASE, 1.1, 0.35); uplight(k, S, a0 / 2, BASE, 1.1, 0.25, 20);
  uplight(k, E, 1.1, BASE, 0.8, 0.35); uplight(k, E, b1 + 0.6, BASE, 1.1, 0.3, 22);
  // faint fill so the mass still separates from the sky
  k.light(k.p(C, c, 30, 14), '#dfe6f0', 0.06, 50, [-C.n[0], 0, -C.n[1]], 1.0);
}

function wing(k: Kit) {
  const top = 25.5, band = 11.2, f = F(0.2, 45, SU, 45);
  const cols = [3.0, 7.6, 9.4, 11.2], rows: number[] = [];
  for (let i = 0; i < 4; i++) rows.push(band + 0.9 + i * 3.3);
  const lower = [1.6, 5.2, 8.4];
  const mk = (x: number, y: number, h = 1.9): Hole => [x - 0.5, y, x + 0.5, y + h];
  const face = (xs: number[], s0: number, s1: number, d: number, col: number) => {
    const hs: Hole[] = [];
    for (const y of rows) for (const x of xs) hs.push(mk(x, y));
    for (const y of lower) for (const x of xs) hs.push(mk(x, y, y > 8 ? 1.2 : 2.2));
    stone(k, f, s0, -0.5, s1, top, d, k.far ? [] : hs, [1.08, top - 0.5]);
    hs.forEach((o, q) => punched(k, f, o, d, 0.22, room(OLD, 40 + Math.round(o[1] / 3.3), col + (q % xs.length)), STONE));
    const g = shift(f, 0, d);
    frieze(k, g, s0, s1, band);
    plinth(k, g, s0, s1, []);
    k.use(TRIM);
    if (!k.far) k.mould(g, s0, s1, [[0, top - 0.5], [0.3, top - 0.3], [0.3, top], [-0.4, top], [-0.4, top - 0.7]]);
    dentils(k, g, s0 + 0.2, s1 - 0.2, top - 0.35, 0, 1.2, 0.45);
  };
  face([cols[0]], 0, 5.6, 0.4, 50);
  face(cols.slice(1), 5.6, f.len, 0, 51);
  k.use(STONE); k.box(f, 0, -0.5, -0.5, 5.6, top, 0.4, 12);
  if (k.near) {
    // fluted pilaster and the bank's posters in the lower windows, after kartaview-1880689865-v9
    k.use(TRIM); k.box(f, 5.6, -0.5, 0, 6.7, band - 1.05, 0.12, 9);
    for (let i = 0; i < 4; i++) k.bevel(f, 5.72 + i * 0.25, 1.1, 0.12, 5.86 + i * 0.25, band - 1.1, 0.17, 0.04, 13);
    cols.slice(1).forEach((x, i) => {
      k.use({ mat: 'paint', tint: ['#7f9aa0', '#a08c86', '#8c8f84'][i], detail: 0, rough: 0.6, bounce: 0.6 }); k.rect(f, x - 0.46, 1.64, x + 0.46, 3.76, -0.2);
      k.use({ mat: 'paint', tint: '#d6d4cf', detail: 0, rough: 0.6, bounce: 0.6 }); k.rect(f, x - 0.46, 1.64, x + 0.46, 2.3, -0.19);
    });
  }
  const R = ring([[0.2, 45], [SU, 45], [SU, 20], [0.2, 20]]);
  k.use(STONE); k.rect(F(0.2, 20, 0.2, 45), 0, -0.5, 25, top);
  k.use(ROOF); k.cap(R, k.far ? top : top - 0.7);
  if (!k.far) { k.use(TRIM); k.box(F(0.2, 20, 0.2, 45), 0, top - 0.7, -0.3, 25, top, 0, 18); }
  plant(k, 3, 34, 8, 40, top - 0.7, 1.8);
  if (k.near) { k.use(STEEL); for (const y of [0.5, 1.0]) k.rod(k.p(f, 6, top + y, -1.5), k.p(f, 11, top + y, -1.5), 0.03); for (let i = 0; i <= 5; i++) k.rod(k.p(f, 6 + i, top - 0.7, -1.5), k.p(f, 6 + i, top + 1, -1.5), 0.03); }

  // glass canopy
  if (k.far) return;
  const y = 4.4, dep = 3.2, s1 = 5.6;
  k.use(FRAME);
  for (const e of [0.5, dep]) k.box(f, 0, y, e - 0.08, s1, y + 0.3, e + 0.08, 63);
  k.box(f, 0, y - 0.9, dep - 0.06, s1, y - 0.75, dep + 0.06, 63);
  const n = 4;
  for (let i = 0; i <= n; i++) {
    const x = 0.1 + (i * (s1 - 0.2)) / n;
    k.use(FRAME); k.box(f, x - 0.06, y, 0.4, x + 0.06, y + 0.25, dep, 60);
    if (k.near) { k.box(f, x - 0.05, y - 0.9, dep - 0.05, x + 0.05, y, dep + 0.05, 15); if (i % 2 === 0) k.rod(k.p(f, x, y + 0.3, dep), k.p(f, x, y + 2.6, 0.4), 0.03); }
  }
  k.use(GLASS); k.box(f, 0, y + 0.25, 0.4, s1, y + 0.28, dep, 48);
  k.light(k.p(f, s1 / 2, y - 0.3, 1.8), '#e8ecf2', 0.35, 8, undefined, undefined, false, false);
}

export function historic(k: Kit) { base(k); shaft(k); wing(k); }
