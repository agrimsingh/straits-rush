// 76-79 Boat Quay: the three-storey Quayside Wing, two low shophouses and the ornate white house.
import type { HeroSurface } from '../../api';
import { shop } from './ground';
import type { Hole, Kit } from './kit';
import { body, jack } from './lot';
import type { Lot, P2 } from './lot';
import { C, clay, cloth, joinery, lime, M, paint, plaster, S, wood } from './look';
import { ac, arched, awning, blade, cornice, facade, finial, leaf, monogram, pilaster, pipe, potted, room } from './parts';
import type { Win } from './parts';

const G = { top: 3.5, fascia: 4.1, recess: 2.2, depth: 8 };

/** Rear elevation of the long southern lots. */
function back(k: Kit, L: Lot, h: number, seed: number, wall: HeroSurface = lime(['#d4d0c8', '#cdc8be', '#d8d6d0', '#cfcbc2'][seed % 4], 0.5 + (seed % 3) * 0.07)) {
  const f = L.rear, w = f.len, wins: [Hole, Win][] = [];
  const fr = paint(seed % 2 ? '#5a5e60' : '#e0ded8');
  for (let y = 4.6, i = 0; y + 1.6 < h; y += 3.3, i++) for (let j = 0; j < 2; j++) {
    const c = w * (0.28 + j * 0.44);
    wins.push([[c - 0.55, y, c + 0.55, y + 1.4], { frame: fr, depth: 0.15, sill: wall, win: room((seed + i * 3 + j) % 5 === 0 ? 0.6 : 0) }]);
  }
  facade(k, f, 0, -0.3, w, h, wall, wins);
  const dw = seed % 2 ? [0.15, 0.6] : [0.4, 0.8];
  k.use(seed % 3 ? S('louvre', '#8a8c8c', { wear: 0.4 }) : S('timber-painted', '#6a5a4c', { wear: 0.4 })); k.rect(f, w * dw[0], 0, w * dw[1], 2.7, 0.03);
  if (k.near) { k.use(M.trim); k.box(f, w * dw[0] - 0.1, 2.7, 0, w * dw[1] + 0.1, 2.85, 0.12, 61); for (const s of [w * dw[0] - 0.1, w * dw[1]]) k.box(f, s, 0, 0, s + 0.1, 2.7, 0.1, 13); }
  if (!k.far) { k.use(wall); k.box(f, 0, 3.0, 0, w, 3.12, 0.08, 49); }
  ac(k, f, w * 0.3, 3.2); ac(k, f, w * 0.3, 3.95); ac(k, f, w * 0.75, 3.4);
  if (h > 9) { ac(k, f, w * 0.5, 6.4); ac(k, f, w * 0.5, 7.1); }
  pipe(k, f, 0.3, 0, h, paint('#8a8a86'));
  if (seed === 78) k.spill(k.p(f, w * 0.45, 3.0, 1.0), '#ffe4c0', 1.0, 8);
}

/** Side cheeks of a recessed terrace. */
function cheeks(k: Kit, L: Lot, v0: number, v1: number, h0: number, h1: number, m: HeroSurface) {
  k.use(m);
  const f = L.f;
  k.quadT(k.p(f, L.sL(v0) + 0.25, h0, -v0), k.p(f, L.sL(v1) + 0.25, h0, -v1), k.p(f, L.sL(v1) + 0.25, h1, -v1), k.p(f, L.sL(v0) + 0.25, h1, -v0), [f.t[0], 0, f.t[1]]);
  k.quadT(k.p(f, L.sR(v0) - 0.25, h0, -v0), k.p(f, L.sR(v1) - 0.25, h0, -v1), k.p(f, L.sR(v1) - 0.25, h1, -v1), k.p(f, L.sR(v0) - 0.25, h1, -v0), [-f.t[0], 0, -f.t[1]]);
  for (const [a, b] of [[L.sL(v0), L.sL(v0) + 0.25], [L.sR(v0) - 0.25, L.sR(v0)]]) {
    k.rect(f, a, h0, b, h1, -v0); k.floor(f, a, -v1, b, -v0, h1);
  }
  k.use(S('timber', '#6e6258', { wear: 0.3 })); k.cap(L.slice(v0, v1), h0);
}

export function u76(k: Kit, L: Lot) {
  const f = L.f, w = L.w, side = plaster(C.charcoal2, 0.35), eave = 11.6, ridge = 13.2;
  shop(k, f, 0, w, { ...G, kind: 'lobby', name: 'HERITAGE COLLECTION', bg: '#2e2c2c', fg: '#f2e6cc', font: 'serif', pier: M.white, floor: '#9a948c', wall: '#cfc4b4', glow: '#ffcf98', kelvin: 3000, front: 'glass', seat: '#5d6a62', seed: 76 });
  // Second floor: dark gridded windows behind a grille.
  const o: Hole = [0.55, 4.7, w - 0.55, 6.9];
  facade(k, f, 0, G.fascia, w, 7.6, M.white, [[o, { cols: 6, rows: 4, depth: 0.25, frame: paint('#2a2a2c'), win: room(0.55, { room: 'hotel', kelvin: 3000, blind: 0.3 }) }]]);
  if (k.near) {
    k.use(paint('#8c8e8c'));
    for (let s = 0.6; s < w - 0.5; s += 0.28) k.box(f, s, 4.6, 0.12, s + 0.025, 7.0, 0.145, 13);
    for (const y of [4.6, 5.8, 7.0]) k.box(f, 0.5, y, 0.1, w - 0.5, y + 0.05, 0.16, 49);
  }
  cornice(k, f, 0, w, 7.3, M.trim, 0.3);
  // Third-floor terrace with lettered parapet.
  const tv = 2.4, th = 7.6;
  k.use(M.white); k.box(f, 0, th, -0.25, w, th + 1.15, 0, 51);
  cornice(k, f, 0, w, th + 1.0, M.trim, 0.1);
  if (!k.far) k.sign(f, 0.6, th + 0.35, w - 0.6, th + 0.8, 0.03, 'HERITAGE COLLECTION', '#2a2a2a', 0.6);
  cheeks(k, L, 0, tv, th, th + 2.3, M.white);
  const t = L.front(tv);
  facade(k, t, 0, th, t.len, eave, M.white, [[[0.8, th + 0.1, t.len - 0.8, eave - 0.7], { cols: 4, depth: 0.2, sill: null, frame: paint('#2a2a2c'), win: room(0.7, { room: 'hotel', kelvin: 2900, blind: 0.5 }) }]]);
  // Striped blind hanging from the eave.
  const n = k.far ? 1 : 15, sw = (w - 0.6) / n;
  for (let i = 0; i < n; i++) {
    const a = 0.3 + i * sw, b = a + sw, y = eave - 0.4, q = -tv + 0.55;
    k.use(cloth(i % 2 ? '#262628' : '#ecebe6'));
    k.sheet(f, [a, y - 1.5, q + 0.25], [b, y - 1.5, q + 0.25], [b, y, q], [a, y, q], [f.n[0], 0.2, f.n[1]]);
    if (k.near) k.stick(f, [a, y - 1.5, q + 0.25], [b, y - 1.5, q + 0.25], 0.08, 5);
  }
  potted(k, f, 1.1, th, -1.2, 1.3);
  const prof: P2[] = [[0, th - 0.05], [tv, th - 0.05], [tv, eave], [tv + 3.2, ridge], [tv + 6.4, eave], [tv + 6.4, eave - 0.6], [15, 14.6], [21, eave - 0.6], [21, 10.6], [40, 10.6]];
  body(k, L, { prof, wall: M.white, side, fire: 0.3, tile: C.clay3, skipStep: tv, noFront: true, noRear: true, eave: 0.7 });
  k.use(side); k.rect(L.left, L.onL(tv), th - 0.1, L.onL(0), th + 2.3); k.rect(L.right, 0, th - 0.1, L.onR(tv), th + 2.3);
  finial(k, L.right, L.onR(tv + 3.2), ridge + 0.3, side);
  finial(k, L.left, L.onL(tv + 3.2), ridge + 0.3, side);
  monogram(k, L.right, L.onR(tv + 3.0), 10.6, 1.9);
  pipe(k, L.right, L.onR(tv + 6.2), 6, eave);
  // String course and coping on the gable seen from the approaching route.
  if (!k.far) { k.use(side); k.box(L.right, L.onR(tv), 8.0, 0, L.onR(tv + 6.4), 8.15, 0.06, 61); }
  ac(k, L.right, L.onR(11), 9.0); ac(k, L.right, L.onR(12.1), 9.6);
  back(k, L, 10.6, 1);
}

function low(k: Kit, L: Lot, no: 77 | 78) {
  const f = L.f, w = L.w, a = no === 77;
  const eave = a ? 6.5 : 6.3, ridge = a ? 9.6 : 9.4, rv = 6.5;
  const wall = lime(a ? '#e2ddd2' : '#d9d8d2', a ? 0.35 : 0.4), tile = a ? C.clay : C.clay2;
  const g = { ...G, top: 3.4, fascia: 3.95 };
  if (a) shop(k, f, 0, w, { ...g, kind: 'izakaya', name: 'KATANASHI', bg: '#1f1f22', fg: '#f4f0e6', pier: wall, floor: '#8a6452', wall: '#b89a74', glow: '#ffbe78', kelvin: 2700, front: 'fold', frame: '#3a2a20', awn: C.wine, seat: '#3a302a', seed: 77, terrace: true, live: true });
  else shop(k, f, 0, w, { ...g, kind: 'mexican', name: 'THREE AMIGOS', bg: '#f0e6d0', fg: '#ffd890', font: 'condensed', pier: wall, floor: '#a8684a', wall: '#d8a868', glow: '#ffc488', kelvin: 2900, front: 'open', frame: '#4a3a2c', awn: '#7a3a48', reach: 2.8, seat: '#2e7a6a', seed: 78, terrace: true });
  const sh = joinery(a ? '#3c5680' : C.blue, 0.3);
  if (a) {
    const wins: [Hole, Win][] = [0.2, 0.5, 0.8].map((u, i) => [[w * u - 0.48, 4.45, w * u + 0.48, 5.95], { frame: sh, cols: 2, rows: 3, depth: 0.24, head: M.trim, win: room(i === 1 ? 0.5 : 0), ...(i === 2 ? { shut: sh } : {}) }]);
    facade(k, f, 0, g.fascia, w, eave, wall, wins);
    for (const c of [0.14, w - 0.14]) pilaster(k, f, c, 0.26, g.fascia, eave - 0.05, M.trim, 0.08);
    blade(k, f, 0.1, 4.2, 6.4, 0.6, 'SUSHI', '#1f1f22', '#f4f0e6', { d: 0.15 });
  } else {
    const wins: [Hole, Win][] = [];
    for (let i = 0; i < 4; i++) { const s = 0.9 + (i * (w - 1.8)) / 4; wins.push([[s + 0.06, 4.35, s + (w - 1.8) / 4 - 0.06, 5.95], { frame: sh, cols: 2, rows: 2, depth: 0.18, sill: null, win: room(i > 1 ? 0.45 : 0, { seed: 780, kelvin: 3200 }), ...(i === 0 ? { shut: sh } : {}) }]); }
    facade(k, f, 0, g.fascia, w, eave, wall, wins);
    if (!k.far) { k.use(sh); k.box(f, 0.85, 4.25, 0, w - 0.85, 4.35, 0.1, 61); }
    leaf(k, f, 0.42, 4.35, 0.88, 5.95, 0.01, sh); leaf(k, f, w - 0.88, 4.35, w - 0.42, 5.95, 0.01, sh);
    for (const c of [0.15, w - 0.15]) pilaster(k, f, c, 0.28, g.fascia, eave - 0.05, M.trim, 0.08);
    if (k.near) { k.use(M.trim); k.box(f, 0.8, 5.98, 0, w - 0.8, 6.1, 0.08, 61); }
  }
  const prof: P2[] = [[0, eave], [rv, ridge], [13, eave], [13, eave - 0.4], [17, 7.8], [20, 6.4], [20, a ? 9.4 : 10.2], [23.5, a ? 11 : 11.8], [40, a ? 9.4 : 10.2]];
  // Clamp the last slope to the lot.
  prof[prof.length - 1] = [L.depth + 0.05, a ? 9.4 : 10.2];
  body(k, L, { prof, wall, side: lime(a ? '#cdc8be' : '#c6c2ba', 0.55), tile, noFront: true, noRear: true, eave: 0.7 });
  jack(k, L, rv, ridge, 1.5, 0.9, a ? 1.2 : 1.0, tile, wall);
  back(k, L, a ? 9.45 : 10.25, no);
}

export const u77 = (k: Kit, L: Lot) => low(k, L, 77);
export const u78 = (k: Kit, L: Lot) => low(k, L, 78);

export function u79(k: Kit, L: Lot) {
  const f = L.f, w = L.w, wall = plaster('#e6e5e1', 0.22), par = 9.3, th = 8.3, tv = 2.6, eave = 11.4, ridge = 13.6;
  shop(k, f, 0, w, { ...G, kind: 'seafood', name: 'SINGAPORE SEAFOOD', bg: '#8e2420', fg: '#ffe2a0', font: 'serif', pier: wall, floor: '#b07050', wall: '#e0d0b0', glow: '#ffd09a', kelvin: 3200, front: 'open', frame: '#6a2a20', awn: '#623842', reach: 3.2, cheek: 'SEAFOOD', seat: '#8a2a22', seed: 79, terrace: true, spill: true });
  // Glazed green tile eave over the arcade.
  const jade: HeroSurface = { ...clay(C.jade, 0.2), rough: 0.28 };
  k.use(jade);
  k.sheet(f, [0.1, 4.15, 0.6], [w - 0.1, 4.15, 0.6], [w - 0.1, 4.5, 0], [0.1, 4.5, 0], [f.n[0], 2, f.n[1]]);
  if (k.near) for (let s = 0.2; s < w - 0.1; s += 0.22) k.stick(f, [s, 4.18, 0.62], [s, 4.53, 0], 0.06, 4);
  // Three arched windows.
  const pitch = (w - 1.0) / 3, holes: Hole[] = [0, 1, 2].map((i) => { const c = 0.5 + pitch * (i + 0.5); return [c - 0.45, 4.7, c + 0.45, 7.15]; });
  k.use(wall); k.wall(f, 0, G.fascia, w, par, 0, k.near ? holes : []);
  holes.forEach((o, i) => arched(k, f, o, { wall, cols: 2, frame: joinery('#d6d7d6'), sill: null, rail: wood('#c08a48'), win: room(i === 1 ? 0.6 : 0, { kelvin: 2800 }) }));
  if (k.near) for (const o of holes) { leaf(k, f, o[0] - 0.02, o[1], o[0] + 0.14, o[3] - 0.5, -0.12, joinery('#c8cacb'), 0.14); leaf(k, f, o[2] - 0.14, o[1], o[2] + 0.02, o[3] - 0.5, -0.12, joinery('#c8cacb'), 0.14); }
  pilaster(k, f, 0.25, 0.42, 4.5, 7.5, M.trim, 0.14, true); pilaster(k, f, w - 0.25, 0.42, 4.5, 7.5, M.trim, 0.14, true);
  if (k.near) for (let i = 1; i < 3; i++) { const c = 0.5 + pitch * i; k.use(M.trim); k.box(f, c - 0.14, 6.35, 0, c + 0.14, 6.7, 0.1, 61); k.box(f, c - 0.1, 4.8, 0, c + 0.1, 6.35, 0.05, 13); }
  // Recessed name panel and cornices.
  cornice(k, f, 0.3, w - 0.3, 7.35, M.trim, 0.16);
  cornice(k, f, 0, w, 8.05, M.trim, 0.28);
  cornice(k, f, 0, w, par - 0.25, M.trim, 0.14);
  for (let i = 0; i < 3; i++) {
    const c = 0.5 + pitch * (i + 0.5);
    k.use(M.void); k.rect(f, c - 0.42, 8.55, c + 0.42, 8.9, 0.01);
    if (k.near) { k.use(jade); for (let j = 0; j < 3; j++) { const x = c - 0.28 + j * 0.28; k.bar(f, x - 0.12, 8.57, x + 0.12, 8.88, 0.04, 0.01, 0.05); k.bar(f, x - 0.12, 8.88, x + 0.12, 8.57, 0.04, 0.01, 0.05); } k.use(M.trim); k.box(f, c - 0.47, 8.5, 0, c + 0.47, 8.55, 0.06, 49); k.box(f, c - 0.47, 8.9, 0, c + 0.47, 8.95, 0.06, 49); }
  }
  blade(k, f, 0.12, 4.8, 7.2, 0.75, 'SEAFOOD', '#1e1c20', '#ff7a8a', { d: 0.2 });
  // Inset name panel.
  if (k.near) { k.use(M.trim); k.box(f, 0.8, 7.72, 0, w - 0.8, 7.76, 0.04, 49); k.box(f, 0.8, 7.98, 0, w - 0.8, 8.02, 0.04, 49); for (const s of [0.8, w - 0.84]) k.box(f, s, 7.72, 0, s + 0.04, 8.02, 0.04, 13); for (let s = 0.2; s < w - 0.1; s += 0.25) k.box(f, s, 7.97, 0, s + 0.1, 8.05, 0.08, 45); }
  // Set-back third floor.
  k.use(wall); k.box(f, 0, th, -0.25, w, par, 0, 18);
  cheeks(k, L, 0.25, tv, th, th + 1.6, wall);
  const t = L.front(tv);
  facade(k, t, 0, th, t.len, eave, wall, [[[0.6, th + 0.1, t.len - 0.6, eave - 0.6], { cols: 4, sill: null, frame: paint('#3a3634'), win: room(0, { room: 'restaurant' }) }]]);
  awning(k, f, 0.25, w - 0.25, eave - 0.4, eave - 1.5, 1.9, '#2a2a2e', { d0: -tv + 0.3, val: 0.25 });
  const end = L.depth + 0.05;
  const prof: P2[] = [[0, th - 0.05], [tv, th - 0.05], [tv, eave], [tv + 4.5, ridge], [tv + 9, eave], [tv + 9, 10.8], [17.5, 13.8], [end, 10.8]];
  body(k, L, { prof, wall, side: lime('#d4d0c8', 0.5), fire: 0.35, tile: C.clay, skipStep: tv, noFront: true, noRear: true, eave: 0.6 });
  k.use(lime('#d4d0c8', 0.5));
  k.rect(L.left, L.onL(tv), th - 0.1, L.onL(0), th + 1.6); k.rect(L.right, 0, th - 0.1, L.onR(tv), th + 1.6);
  finial(k, L.left, L.onL(tv + 4.5), ridge + 0.35, M.white);
  back(k, L, 10.85, 4);
}
