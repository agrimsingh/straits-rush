// The recessed ground floor under the overhang: colonnade, entrances, curtained windows and breeze-block vents.
import type { Hex, Vec2 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import type { Hole, Kit } from './kit';
import { C, lamp, M, paint, S, sunk, weathered } from './look';
import { ac, batten, breeze, column, dimw, door, facade, louvre, Path, skin, strip, text, win } from './parts';
import type { Win } from './parts';
import { arcA, arcB, arcC, DEEP, E, fe, FL, fs, fw, KA, KC, LE, LS, LW, PYLON, REC, S as SW, SLAB0, SLAB1, SOFFIT, W, WING } from './plan';

const TOPG = SOFFIT + 0.05, BOT = -1.2;
const inner = (mat: HeroSurface['mat'], tint: Hex, glow = 0.05): HeroSurface => ({ mat, tint, indoor: 1, glow, glowColor: '#ffe6c8', wear: 0, rough: 0.75 });

/** Tall grid window over a plinth, between peach piers. */
function gridBay(k: Kit, f: HeroFrame, cols: number, cheap = false) {
  const o: Hole = [0.28, 1.15, f.len - 0.28, TOPG - 0.25];
  const w: Win = { win: dimw({ room: 'meeting', tint: '#34465a', reflect: 0.4, blind: 0 }), cols, rows: 4, depth: 0.32, t: 0.08, wall: M.peach, cheap, frame: { ...M.frame, bounce: 0.3 } };
  if (k.far) { k.use(M.peach); k.rect(f, 0, BOT, f.len, TOPG); win(k, f, o, w); return; }
  k.use(M.peach); k.wall(f, 0, 1.15, f.len, TOPG, 0, [o]);
  k.use(M.plinth); k.box(f, -0.02, BOT, 0, f.len + 0.02, 1.15, 0.12, 17);
  win(k, f, o, w);
}

/** Curtained window over a fluted apron. */
function curtained(k: Kit, f: HeroFrame, s0: number, s1: number, cheap = false): [Hole, Win] {
  if (k.near && !cheap) {
    k.use(M.block);
    for (let s = s0 + 0.08; s < s1 - 0.05; s += 0.16) k.box(f, s - 0.035, 1.7, 0, s + 0.035, 2.22, 0.05, 13);
    k.use(M.trim); k.box(f, s0 - 0.05, 2.22, 0, s1 + 0.05, 2.3, 0.1, 61);
  } else if (!k.far) { k.use(M.block); k.rect(f, s0, 1.7, s1, 2.3, 0.03); }
  return [[s0, 2.3, s1, 3.5], { win: dimw(), cols: 4, rows: 1, depth: 0.2, curtain: !cheap, cheap, frame: paint('#b9b2a6', { rough: 0.5 }) }];
}

function board(k: Kit, f: HeroFrame, s: number, h: number, w: number, ht: number, name: string) {
  if (!k.near) return;
  k.use(M.alu); k.box(f, s - w / 2, h, 0, s + w / 2, h + ht, 0.08, 61);
  k.use({ mat: 'panel', atlas: name, rough: 0.35, wear: 0, weather: 0, bounce: 0.35 }); k.rect(f, s - w / 2 + 0.05, h + 0.05, s + w / 2 - 0.05, h + ht - 0.05, 0.085);
}

/** Side entrance: a roller shutter beside stairs that climb inside. */
function entrance(k: Kit, f: HeroFrame, s0: number, s1: number) {
  const o: Hole = [s0, FL, s1, 2.85], tr: Hole = [s0, 3.2, s1, 3.95], fr: HeroSurface = { ...M.frame, bounce: 0.4 };
  if (!k.near) { k.use(M.void); k.rect(f, ...o, 0.04); return; }
  const D = 5.5, mid = (s0 + s1) / 2;
  k.use(fr);
  k.box(f, s0, 2.85, -0.3, s1, 3.2, 0.03, 49);
  k.box(f, s0, FL, -0.3, s0 + 0.06, 2.85, 0.02, 9); k.box(f, s1 - 0.06, FL, -0.3, s1, 2.85, 0.02, 5);
  k.use(inner('plaster', '#8f8274', 0.02));
  k.side(f, s0, -D, 0, FL, 3.95, 1); k.side(f, s1, -D, 0, FL, 3.95, -1); k.rect(f, s0, FL, s1, 3.95, -D);
  k.floor(f, s0, -D, s1, 0, 3.95, true);
  k.use(inner('timber', '#5a3a2a', 0.03)); k.side(f, s1 - 0.01, -D, -0.3, FL, 1.0, -1);
  // Stair with darker risers and pale nosings.
  for (let i = 0; i < 9; i++) {
    const y = FL + (i + 1) * 0.17, d = -0.6 - i * 0.3;
    k.use(inner('granite', '#6e5248', 0.03)); k.box(f, mid, FL, d - 0.3, s1, y, d, 1);
    k.use(inner('granite', '#9a7c6c', 0.05)); k.floor(f, mid, d - 0.3, s1, d, y); k.rect(f, mid, y - 0.025, s1, y, d + 0.005);
  }
  k.use(inner('granite', '#8a6a5c', 0.04)); k.box(f, mid, FL, -D, s1, FL + 1.53, -3.3, 17);
  k.use(inner('timber', '#5a3a2a')); k.rect(f, mid + 0.15, FL + 1.53, s1 - 0.15, 3.8, -D + 0.02);
  k.use(M.alu); k.rect(f, (mid + s1) / 2 - 0.01, FL + 1.53, (mid + s1) / 2 + 0.01, 3.8, -D + 0.03);
  k.stick(f, [s1 - 0.1, 1.0, -0.6], [s1 - 0.1, 2.5, -3.3], 0.025, 4);
  // Roller shutter on the left half: solid slats below, an open grille above.
  k.use(M.void); k.rect(f, s0, FL, mid, 2.85, -1.5);
  k.use(fr); k.box(f, mid - 0.05, FL, -0.3, mid + 0.05, 2.85, -0.15, 13);
  k.use(paint('#bdbab4', { rough: 0.5, metal: 0.2, wear: 0.25, bounce: 0.3 }));
  for (let i = 0; i < 14; i++) k.box(f, s0, FL + i * 0.1, -0.26, mid - 0.05, FL + i * 0.1 + 0.09, -0.22, 17);
  k.box(f, s0, FL + 1.4, -0.26, mid - 0.05, FL + 1.46, -0.2, 49);
  k.use(paint('#8c8a86', { rough: 0.5, metal: 0.3, bounce: 0.3 }));
  for (let i = 0; i < 13; i++) k.box(f, s0, FL + 1.52 + i * 0.095, -0.25, mid - 0.05, FL + 1.545 + i * 0.095, -0.23, 33);
  for (let i = 1; i < 5; i++) k.rect(f, s0 + i * 0.27, FL + 1.46, s0 + i * 0.27 + 0.02, 2.85, -0.24);
  k.use(lamp('#fff0dc', 1.0)); k.floor(f, mid + 0.3, -3.8, s1 - 0.3, -3.6, 3.94, true);
  k.light(k.p(f, mid + 0.6, 3.6, -3.7), '#ffe8cc', 0.8, 5);
  win(k, f, tr, { win: dimw({ room: 'dark', tint: '#4a4c4c', blind: 0 }), cols: 4, rows: 1, depth: 0.12, wall: M.trim, frame: fr, t: 0.05 });
  k.use(paint('#6e6c68', { rough: 0.5 }));
  for (let s = s0 + 0.14; s < s1 - 0.05; s += 0.14) k.rect(f, s, 3.2, s + 0.015, 3.95, -0.1);
  for (let y = 3.34; y < 3.9; y += 0.14) k.rect(f, s0, y, s1, y + 0.015, -0.1);
}

function maxwell(k: Kit) {
  const U1 = 53.8, f = fe(U1, SLAB0, REC), at = (u: number) => U1 - u;
  // From the left: a door, then bays of windows and vents.
  const ws: [Hole, Win][] = [], holes: Hole[] = [];
  const dr: Hole = [2.1, FL, 3.0, 2.25]; holes.push(dr);
  const ent0 = at(26.3), ent1 = at(23.6);
  holes.push([ent0, FL, ent1, 2.85], [ent0, 3.2, ent1, 3.95]);
  const b0 = 3.3, nb = 5, bw = (at(28.7) - b0) / nb, vents: Hole[] = [];
  for (let i = 0; i < nb; i++) {
    const s = b0 + i * bw;
    ws.push(curtained(k, f, s + 0.2, s + bw - 0.2));
    if (i !== 2) vents.push([s + 0.2, 0.4, s + bw - 0.2, 1.4]); else vents.push([s + bw - 2.3, 0.4, s + bw - 0.2, 1.4]);
  }
  const d2: Hole = [at(28.3), FL, at(27.4), 2.25]; holes.push(d2);
  facade(k, f, 0, BOT, f.len, TOPG, M.peach, ws, 0, [...holes, ...vents], 1.5);
  for (const v of vents) breeze(k, f, v);
  door(k, f, dr); door(k, f, d2);
  entrance(k, f, ent0, ent1);
  if (!k.far) {
    k.use(weathered(M.peach, 0.1));
    for (let i = 0; i <= nb; i++) k.bevel(f, b0 + i * bw - 0.18, 1.7, 0, b0 + i * bw + 0.18, TOPG, 0.22, 0.03, 45);
    for (let i = 0; i <= nb; i++) k.box(f, b0 + i * bw - 0.18, FL, 0, b0 + i * bw + 0.18, 1.7, 0.08, 13);
    k.use(M.plinth); k.box(f, b0, BOT, 0, b0 + nb * bw, 0.36, 0.05, 17);
  }
  board(k, f, ent1 + 0.72, 1.85, 1.24, 1.0, 'times');
  if (!k.far) {
    // Dado and a projecting pier between the board and the first window.
    k.use(M.plinth); k.box(f, ent1 + 0.02, BOT, 0, f.len, 1.25, 0.03, 17);
    k.use(weathered(M.peach, 0.1)); k.bevel(f, f.len - 0.2, FL, 0, f.len, TOPG, 0.25, 0.03, 13);
  }
  if (k.near) {
    // Conduit and junction boxes left of the entrance.
    k.use(M.steel); k.stick(f, [ent0 - 0.3, 3.6, 0.04], [ent0 - 0.3, 2.2, 0.04], 0.025, 4); k.stick(f, [ent0 - 1.0, 2.2, 0.04], [ent0 - 0.3, 2.2, 0.04], 0.025, 4);
    k.use({ ...M.ac, bounce: 0.3 }); k.box(f, ent0 - 0.42, 2.6, 0, ent0 - 0.18, 3.1, 0.1, 61); k.box(f, ent0 - 0.8, 3.0, 0, ent0 - 0.55, 3.5, 0.1, 61);
  }
  if (k.near) {
    // Conduit over the windows.
    k.use(M.steel); k.stick(f, [b0, 3.6, 0.3], [b0 + nb * bw, 3.6, 0.3], 0.03, 4);
    // Downpipe at the corner of the slab.
    k.post(f, at(SLAB1), 0.35, 0.06, FL, TOPG, 8, 0.06, false);
  }
  const c = fe(U1, SLAB0, 0);
  for (const u of [22.6, 27.0, 35.1]) column(k, c, U1 - u, -0.3, FL, SOFFIT, 0.34);
  for (const u of [25.0, 33.2, 40.5, 45.5, 51]) batten(k, c, U1 - u, u > SLAB1 && u < DEEP ? SOFFIT - 0.4 : SOFFIT, -0.8);
  k.light(k.p(c, U1 - (SLAB0 + 3), 3.6, -0.8), '#eef2ff', 1.6, 12, [0, -1, 0], 1.3, true);
  k.light(k.p(c, U1 - (SLAB1 + 6), 3.3, -0.8), '#eef2ff', 1.4, 12, [0, -1, 0], 1.3, true);
}

function front(k: Kit) {
  const P = new Path([E(SLAB0, REC), ...arcA(k.far ? 5 : 10, -REC), W(PYLON, REC)]);
  const n = k.far ? 5 : 9, lead = k.far ? 0 : SLAB0 - KA.tl;
  if (lead) gridBay(k, P.chord(0, lead), 4);
  for (let i = 0; i < n; i++) gridBay(k, P.chord(lead + ((P.len - lead) * i) / n, lead + ((P.len - lead) * (i + 1)) / n), i % 4 === 0 ? 2 : i % 4 === 3 ? 4 : 3);
  const O = new Path([E(KA.tl), ...arcA(24), W(PYLON)]);
  for (let i = 0; i < 8; i++) column(k, O.tan(1.2 + ((O.len - 2) * i) / 7, -0.45, 1), 0.5, 0, FL, SOFFIT);
  for (let i = 0; i < 5; i++) batten(k, O.tan(3 + ((O.len - 6) * i) / 4, -1.4, 1), 0.5, SOFFIT, 0, i % 2 ? 0 : 1.0);
  const m = O.tan(O.len * 0.45, -1.2, 1);
  k.light(k.p(m, 0.5, 3.6, 0), '#eef2ff', 1.5, 12, [0, -1, 0], 1.3, true);
}

function tanjong(k: Kit) {
  const R = 3.2, f = fw(PYLON, LW - KC.tl, R), L = f.len, up = 1.0;
  const g = (s0: number, s1: number, h0 = up, lit = 0): [Hole, Win] => [[s0, h0, s1, 3.6], { win: dimw({ room: 'lobby', tint: '#3a4246', reflect: 0.45, blind: 0, lit }), cols: Math.round((s1 - s0) / 1.3), rows: 1, depth: 0.3, frame: M.iron, cheap: true }];
  facade(k, f, 0, BOT, L, TOPG, M.peach, [g(1.5, 6.5, up, 0.3), g(10, 15.5, 1.8), g(17.5, L - 1.5, 1.8)]);
  // Raised walkway and ramp with a black rail.
  k.use(M.plinth);
  k.box(f, 0.5, BOT, 0, 8, up, 2.2, 29);
  k.quadT(k.p(f, 8, up, 2.2), k.p(f, 19, FL, 2.2), k.p(f, 19, FL, 0.8), k.p(f, 8, up, 0.8), [0, 1, 0]);
  k.quadT(k.p(f, 8, BOT, 2.2), k.p(f, 19, BOT, 2.2), k.p(f, 19, FL, 2.2), k.p(f, 8, up, 2.2), [f.n[0], 0, f.n[1]]);
  if (k.near) {
    k.use(M.iron);
    const y = (s: number) => (s < 8 ? up : up + ((FL - up) * (s - 8)) / 11);
    for (const h of [0.5, 1.0]) { k.stick(f, [0.6, up + h, 2.1], [8, up + h, 2.1], 0.025, 4); k.stick(f, [8, up + h, 2.1], [19, FL + h, 2.1], 0.025, 4); }
    for (let s = 0.6; s <= 19; s += 1.5) k.box(f, s - 0.02, y(s), 2.08, s + 0.02, y(s) + 1.0, 2.12, 13);
    // Entrance sign with a cross.
    k.use(M.alu); k.box(f, 8.18, 2.6, 0, 8.32, 3.6, 0.06); k.box(f, 7.9, 3.2, 0, 8.6, 3.33, 0.06);
    text(k, f, 8.25, 2.2, 0.16, 0.03, 'FAIRFIELD', C.blue, 0.1);
    text(k, f, 8.25, 1.98, 0.1, 0.03, 'METHODIST CHURCH', C.blue, 0.1);
    for (let s = 3; s < L; s += 7) batten(k, f, s, SOFFIT, 1.4, 0.8);
    ac(k, f, L - 1.0, 2.6, 0, true);
  }
  column(k, fw(PYLON - 0.5, PYLON + 0.5), 0.5, -0.3, FL, SOFFIT, 0.4);
}

function murray(k: Kit) {
  const Q = new Path(arcC(k.far ? 5 : 10, -3.2));
  k.use(M.peach); skin(k, Q, BOT, TOPG);
  if (!k.far) {
    k.use(M.void); skin(k, Q.cut(1, Q.len - 2), 3.2, 3.7, 0.03);
    k.use(M.peach); for (let s = 1; s < Q.len - 2; s += 0.8) k.box(Q.tan(s, 0, 1), 0.4, 3.2, 0, 0.6, 3.7, 0.06, 13);
  }
  const end = LS - 16.1, f = fs(KC.tl, end, 3.2), L = f.len;
  const ws: [Hole, Win][] = [], vents: Hole[] = [];
  const park: Hole = [L - 9, FL, L - 3.5, 3.2], booth: Hole = [2, FL, 7, 3.2];
  for (let s = 8.5; s + 4.4 < park[0]; s += 4.6) { ws.push(curtained(k, f, s, s + 4.2, true)); vents.push([s, 0.45, s + 4.2, 1.55]); }
  facade(k, f, 0, BOT, L, TOPG, M.peach, ws, 0, [park, booth, ...vents]);
  for (const v of vents) breeze(k, f, v, 0, true);
  for (const o of [park, booth]) {
    if (k.far) { k.use(M.void); k.rect(f, ...o, 0.04); continue; }
    k.use(sunk(M.peach, 0.6)); k.reveal(f, ...o, -5, 0); k.use(M.void); k.rect(f, ...o, -5);
  }
  if (k.near) {
    k.use(paint('#d8d8d4')); k.box(f, 3, FL, -2.5, 5, 2.6, -1, 31); k.use(M.void); k.rect(f, 3.2, 1.2, 4.8, 2.3, -0.98);
    k.use(M.red); k.box(f, park[0] + 0.5, 1.0, -0.6, park[2] - 0.5, 1.1, -0.5, 63);
    k.use(louvre('#9a9894')); k.rect(f, park[0], 2.6, park[2], 3.2, -0.3);
  }
  // Rounded end under the gallery.
  const B = new Path([SW(end, 3.2), ...arcB(k.far ? 6 : 12, -3.4), E(53.8, REC)]);
  k.use(M.peach); skin(k, B, BOT, TOPG);
  if (!k.far) {
    k.use(weathered(M.plinth, 0.2)); skin(k, B, BOT, 0.5, 0.03);
    // Two narrow vents and a small sign on the rounded end.
    for (const o of [3.8, 4.7]) {
      const t = B.tan(B.len - o, 0, 1);
      k.use(M.void); k.rect(t, 0.3, 2.6, 0.7, 3.6, 0.03);
      k.use(M.trim); k.box(t, 0.24, 2.54, 0, 0.76, 2.6, 0.1, 17); k.box(t, 0.24, 3.6, 0, 0.76, 3.66, 0.1, 33);
      k.box(t, 0.24, 2.6, 0, 0.3, 3.6, 0.1, 9); k.box(t, 0.7, 2.6, 0, 0.76, 3.6, 0.1, 5);
    }
    if (k.near) { k.use(M.frame); k.box(B.tan(B.len - 12, 0, 1), 0.3, 1.3, 0, 0.7, 1.6, 0.04, 61); }
  }
  const O = new Path([SW(WING), ...arcB(18), E(LE - 16.1)]);
  if (!k.far) {
    k.use(M.steel);
    for (let s = 2.5; s < O.len + 0.1; s += 4.6) { const t = O.tan(Math.min(s, O.len), -0.25, 1); k.post(t, 0.5, 0, 0.09, FL, SOFFIT, k.near ? 8 : 4, 0.09, false); }
  }
  for (let s = 4; s < L; s += 9) batten(k, f, s, SOFFIT, 1.5, 0.8);
}

export function ground(k: Kit) {
  const n = k.far ? 5 : 14;
  const ring: Vec2[] = [...arcA(n), ...arcC(n), ...arcB(n)];
  k.use(M.soffit); k.cap(ring, SOFFIT, true);
  k.use(M.floor); k.cap(ring, FL);
  const P = new Path([...ring, ring[0]]);
  k.use(S('concrete', '#9a948c', { wear: 0.4 })); skin(k, P, BOT, FL);
  if (k.near) {
    // Pale bands in the tiled walkway.
    k.use(M.floor2);
    const A = new Path(arcA(20, -0.2)); strip(k, A, -1.6, -1.2, FL + 0.008);
    const f = fe(53, SLAB0);
    for (let s = 1; s < f.len - 3; s += 4.6) k.quad(k.p(f, s, FL + 0.008, 0), k.p(f, s + 0.6, FL + 0.008, 0), k.p(f, s + 2.2, FL + 0.008, -REC), k.p(f, s + 1.6, FL + 0.008, -REC));
  }
  front(k); maxwell(k); tanjong(k); murray(k);
  // Close the step between the two recesses at the pylon.
  k.use(M.peach); const j = frameOn(W(PYLON, 3.2), W(PYLON, REC)); k.rect(j, 0, BOT, j.len, TOPG);
}
