// 60-63 Boat Quay, from the side alley to the arched white house.
import type { Hex } from '../../../core/types';
import { FL, shop } from './ground';
import type { Hole, Kit } from './kit';
import type { Lot, P2 } from './lot';
import { C, clay, joinery, lime, M, paint, plaster, S, vary } from './look';
import { across, arched, blade, board, cable, cctv, cornice, dim, facade, ledge, panel, pilaster, pipe, room, roundel, run, streaks, variant, vent } from './parts';
import type { Win } from './parts';
import { host } from './props';
import { back, mass, parapet, terrace } from './rear';

const G = { top: 3.4, fascia: 4.05, recess: 2.2 };
type Wins = [Hole, Win][];

/** Row of `n` equal openings across [s0, s1]. */
export const bays = (s0: number, s1: number, n: number, w: number, h0: number, h1: number): Hole[] =>
  Array.from({ length: n }, (_, i) => { const c = s0 + ((i + 0.5) * (s1 - s0)) / n; return [c - w / 2, h0, c + w / 2, h1]; });

/** Pitched tile hood over a balcony. */
function hood(k: Kit, L: Lot, v0: number, v1: number, h0: number, h1: number, tile: Hex) {
  const f = L.f, a = L.sL(v0) + 0.1, b = L.sR(v0) - 0.1, a1 = L.sL(v1) + 0.1, b1 = L.sR(v1) - 0.1;
  k.use(clay(tile)); k.quadT(k.p(f, a, h0, -v0), k.p(f, b, h0, -v0), k.p(f, b1, h1, -v1), k.p(f, a1, h1, -v1), [0, 1, 0]);
  if (k.far) return;
  k.use(M.soffit); k.quadT(k.p(f, a, h0 - 0.08, -v0), k.p(f, b, h0 - 0.08, -v0), k.p(f, b1, h1 - 0.08, -v1), k.p(f, a1, h1 - 0.08, -v1), [0, -1, 0]);
  k.use(M.gutter); k.box(f, a, h0 - 0.12, -v0 - 0.05, b, h0, -v0 + 0.08, 63);
}

export function u60(k: Kit, L: Lot) {
  const f = L.f, w = L.w, wall = plaster('#e6e5e0', 0.7), side = lime('#e2e0da', 0.9), blue = joinery('#9fb8c8', 0.4);
  const th = 6.6, tv = 2.6, eave = 10.0, ridge = 12.8;
  shop(k, L, { ...G, no: 60, bg: '#e8e4e0', sign: 0, pier: wall, glow: '#ffd2a0', kelvin: 3000, room: 'cafe', v: 3, deep: 4.6, kind: 'bistro', wall: '#c8c0b4', front: 'open', frame: '#8a9aa2', seats: 2, seat: '#34322f', top2: '#cfcbc2', round: false, hang: 'pendant' });
  // Second floor: three windows in pale blue joinery.
  const o = bays(0.35, w - 0.35, 3, 1.0, 4.4, 6.15);
  facade(k, f, 0, G.fascia, w, th, wall, o.map((h, i): [Hole, Win] => [h, { frame: blue, cols: 2, transom: 0.4, panel: 0.45, sill: null, win: room(i === 1 ? 0.6 : 0, { kelvin: 2900 }), ...(i === 2 ? { shut: blue } : {}) }]));
  for (const c of [0.16, w - 0.16]) pilaster(k, f, c, 0.3, G.fascia, th - 0.3, M.trim, 0.1);
  cornice(k, f, 0, w, th - 0.32, M.trim, 0.16);
  // Recessed balcony behind a three-panel parapet.
  parapet(k, f, 0, w, th, th + 0.95, wall);
  for (const [a, y0, b, y1] of bays(0.2, w - 0.2, 3, (w - 0.4) / 3 - 0.15, th + 0.15, th + 0.82)) panel(k, f, a, y0, b, y1, M.trim, lime('#c9c4b8', 0.8));
  terrace(k, L, 0.22, tv, th, eave, wall, side);
  const t = L.front(tv);
  facade(k, t, 0, th, t.len, eave, wall, [[[0.8, th + 0.05, t.len - 0.8, th + 2.2], { frame: joinery('#c4c6c4'), cols: 5, transom: 0.45, sill: null, win: dim() }]]);
  hood(k, L, 0.4, tv, th + 2.4, eave - 0.15, C.clay2);
  // Host stand at the front of the walkway and a drinks poster on the end wall.
  host(k, f, 2.0, 1.6, 0, -1.25, 'host');
  if (k.near) k.fit('poster', across(f, 0.02, -1.6, 1.0, 1), 0.5, 1.8, 0.8, 0.01);
  const prof: P2[] = [[0, th - 0.05], [tv, th - 0.05], [tv, eave], [tv + 4.4, ridge], [tv + 9.2, eave]];
  mass(k, L, prof, 9.6, 9.8, { wall, side, fire: 0.4, tile: C.clay, skipStep: tv, eave: 0, caps: true, stainL: 0.8 });
  // The alley wall is blank render apart from one deep-set, green-framed window near the front.
  const g = L.left, n = g.len, s0 = n - 6.2, s1 = n - 4.2;
  if (!k.far) {
    k.use(joinery('#7e9a86', 0.4)); k.rect(g, s0, 0.7, s1, 2.9, 0.02);
    k.use(side);
    k.soft(g, s0 - 0.3, 2.9, 0, s1 + 0.3, 3.2, 0.22, 0.03, 61); k.soft(g, s0 - 0.3, 0.45, 0, s1 + 0.3, 0.7, 0.24, 0.03, 61);
    for (const s of [s0 - 0.3, s1]) k.soft(g, s, 0.7, 0, s + 0.3, 2.9, 0.22, 0.03, 13);
    if (k.near) { k.use(paint('#cfd2cc', { rough: 0.5 })); for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) k.rect(g, s0 + 0.14 + i, 0.84 + j * 0.7, s0 + 0.86 + i, 1.4 + j * 0.7, 0.035); }
    // Splash grime along the foot.
    k.use(vary(side, 0.93, 0.4)); k.rect(g, 0, -0.3, n, 0.4, 0.01);
  }
  pipe(k, g, 0.8, 0, 9.8, M.pvc); pipe(k, g, n - 12.2, 0, 10.2, M.gutter);
  run(k, g, [[0, 2.7, 0.08], [1.8, 2.7, 0.08], [1.8, 1.2, 0.08]], M.gas, 0.035);
  vent(k, g, 3.2, 5.2, 4.2, 5.8);
  streaks(k, g, L.onL(tv + 9.2), L.onL(tv), eave + 0.39, 2.0, 0, 0.9, 0.3); streaks(k, g, 0, L.onL(tv + 9.2), 9.5, 1.8, 0, 0.9, 0.3);
  cctv(k, f, w - 0.5, 3.0);
  back(k, L, 9.85);
}

export function u61(k: Kit, L: Lot) {
  const f = L.f, w = L.w, wall = plaster('#e6e3dc', 0.7), side = lime('#d8d4cc', 1.2), fr = joinery('#3a302a');
  const th = 7.6, tv = 1.0, eave = 10.6, ridge = 13.0;
  shop(k, L, { ...G, no: 61, bg: '#1c1c1e', sign: 1.1, pier: wall, glow: '#ffc080', kelvin: 2800, room: 'restaurant', v: 0, deep: 5.6, kind: 'fusion', wall: '#a88a6c', wallMat: 'plaster-rough', front: 'open', frame: '#3a302a', seats: 2, seat: '#3a3430', top2: '#d8a830', cloth: true, round: false, hang: 'bulb', led: '#5a48ff', live: '#ffc890', menus: [['mhappy', 3.9, 1.6]] });
  // Blue board for the club upstairs.
  board(k, f, 0.45, 4.15, w - 0.45, 5.2, 0, 'taj', '#6a80b4', { glow: 0.35 });
  const o: Hole = [0.55, 5.4, w - 0.55, 7.2];
  facade(k, f, 0, G.fascia, w, th, wall, [[o, { frame: fr, cols: 4, fine: [8, 4], depth: 0.22, sill: null, win: dim(0.45, { room: 'dark', kelvin: 3200 }) }]]);
  for (const c of [0.2, w - 0.2]) pilaster(k, f, c, 0.36, G.fascia, th - 0.25, M.trim, 0.12);
  cornice(k, f, 0, w, th - 0.3, M.trim, 0.18);
  parapet(k, f, 0, w, th, th + 0.9, wall);
  for (const [a, y0, b, y1] of bays(0.3, w - 0.3, 3, (w - 0.6) / 3 - 0.3, th + 0.2, th + 0.75)) {
    panel(k, f, a, y0, b, y1, M.trim, lime('#c8c0b0', 0.7));
    // Three short flutes in each panel.
    if (k.near) { k.use(M.trim); for (const q of [-0.18, 0, 0.18]) k.bar(f, (a + b) / 2 + q, y0 + 0.08, (a + b) / 2 + q, y1 - 0.08, 0.045, 0, 0.03); }
  }
  terrace(k, L, 0.22, tv, th, eave - 0.2, wall, side);
  const t = L.front(tv);
  facade(k, t, 0, th, t.len, eave, vary(wall, 0.97), [[[0.45, th + 0.1, t.len - 0.45, eave - 0.5], { frame: fr, cols: 3, depth: 0.3, sill: null, win: dim() }]]);
  roundel(k, f, 0.25, 6.2, 0.62, 'tajr');
  blade(k, f, w - 0.2, 4.5, 1.15, 'haldi', { d: 0.35 });
  // A second, larger board hangs under the fascia.
  blade(k, f, 0.9, 1.95, 1.05, 'haldi', { d: 0.2, hang: true });
  pipe(k, f, 0.12, FL, 2.9, paint('#5a8ab4', { wear: 0.5 }), 0.2, 0.06); pipe(k, f, 0.12, 2.9, 7.2, paint('#e0e0dc', { wear: 0.5 }), 0.2, 0.06);
  cable(k, f, [0.2, 4.1, 0.15], [w, 4.15, 0.15], 0.08);
  const prof: P2[] = [[0, th - 0.05], [tv, th - 0.05], [tv, eave], [tv + 5, ridge], [tv + 10, eave]];
  mass(k, L, prof, 9.8, 10.0, { wall, side, fire: 0.35, tile: C.clay, skipStep: tv, eave: 0.7, caps: true, stainL: 0.9 });
  streaks(k, L.left, L.onL(tv + 10), L.onL(tv), eave + 0.34, 1.6, 0, 1.0, 0.3);
  back(k, L, 10.05);
}

export function u62(k: Kit, L: Lot) {
  const f = L.f, w = L.w, wall = plaster('#e2e3e0', 0.7), side = lime('#d8d5ce', 1.0), fr = joinery('#a8b0b6');
  const th = 6.7, tv = 1.2, eave = 9.2, ridge = 12.0, pr = 0.8;
  shop(k, L, { ...G, no: 62, bg: '#3a9cc8', sign: 0.45, pier: wall, glow: '#ffc080', kelvin: 2800, room: 'restaurant', v: 2, deep: 5.5, kind: 'seafood', wall: '#b8a890', front: 'open', frame: '#3a302a', awn: '#2e3034', reach: 0.8, seat: '#4a6e6a', top2: '#d4c8ae', cloth: true, round: false, chair: 'slat', seats: 2, hang: 'lantern', menus: [['msea', 0.6, 1.6]] });
  facade(k, f, 0, G.fascia, w, th, wall, [[[0.5, 4.45, w - 0.5, 6.15], { frame: fr, cols: 3, fine: [6, 2], win: room(0, { seed: variant(0) }) }]]);
  // Cantilevered balcony with rows of small square piercings.
  k.use(wall); k.soft(f, 0.05, th - 0.25, -0.1, w - 0.05, th, pr, 0.03, 61);
  k.use(S('terracotta-floor', '#8a7064', { wear: 0.7 })); k.floor(f, 0.1, 0, w - 0.1, pr - 0.05, th + 0.01);
  const holes = bays(0.3, w - 0.3, 2, (w - 0.6) / 2 - 0.3, th + 0.25, th + 0.85);
  k.use(wall); k.wall(f, 0.05, th, w - 0.05, th + 1.0, pr, k.near ? holes : []);
  k.box(f, 0.05, th, pr - 0.15, w - 0.05, th + 1.0, pr, 2);
  for (const s of [0.05, w - 0.2]) k.box(f, s, th, 0, s + 0.15, th + 1.0, pr, 29);
  ledge(k, f, 0.02, w - 0.02, th + 1.0, th + 1.1, pr - 0.2, pr + 0.05, M.trim);
  for (const [a, y0, b, y1] of holes) {
    if (!k.near) { k.use(plaster('#9a9a96')); k.rect(f, a, y0, b, y1, pr + 0.04); continue; }
    k.use(wall); k.reveal(f, a, y0, b, y1, pr - 0.13, pr);
    k.use(paint('#55524e', { ao: 0.7 })); k.rect(f, a, y0, b, y1, pr - 0.13);
    const n = 6, p = (b - a) / n, rows = 3, q = (y1 - y0) / rows, sq: Hole[] = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) sq.push([a + i * p + 0.045, y0 + j * q + 0.04, a + (i + 1) * p - 0.045, y0 + (j + 1) * q - 0.04]);
    k.use(wall); k.wall(f, a, y0, b, y1, pr - 0.04, sq);
    for (const o of sq) k.reveal(f, ...o, pr - 0.13, pr - 0.04);
  }
  terrace(k, L, 0, tv, th, eave - 0.4, wall, side);
  const t = L.front(tv);
  facade(k, t, 0, th, t.len, eave, wall, [[[0.6, th + 0.1, t.len - 0.6, eave - 0.6], { frame: joinery('#b8bcbc'), cols: 3, sill: null, win: room(0.55, { kelvin: 3000 }) }]]);
  roundel(k, f, w - 0.2, 4.9, 0.5, 'prest', { glow: 0.5 });
  const prof: P2[] = [[0, th - 0.05], [tv, th - 0.05], [tv, eave], [tv + 5.2, ridge], [tv + 10.4, eave]];
  mass(k, L, prof, 9.0, 9.6, { wall, side, fire: 0.3, tile: C.clay2, skipStep: tv, eave: 1.2, caps: true });
  back(k, L, 9.65);
}

export function u63(k: Kit, L: Lot) {
  const f = L.f, w = L.w, wall = plaster('#e8e7e3', 0.65), side = lime('#dad6ce', 1.0), fr = joinery('#cfd0cc');
  const eave = 10.0, ridge = 12.1;
  shop(k, L, { ...G, no: 63, bg: '#1e1e24', pier: wall, glow: '#ffc890', kelvin: 2900, room: 'restaurant', v: 3, deep: 5.2, kind: 'lounge', wall: '#7a6450', chair: 'tub', seat: '#6a3a34', front: 'open', awn: '#3e6a58', reach: 0.9, scallop: true, seats: 2, led: '#6a50ff', menus: [['mbar', 3.9, 1.1]] });
  const up = bays(0.4, w - 0.4, 3, 0.95, 7.3, 9.4), dn = bays(0.4, w - 0.4, 3, 1.0, 4.6, 6.25);
  const wins: Wins = dn.map((h, i) => [h, { frame: fr, cols: 2, transom: 0.4, head: M.trim, win: room(i === 0 ? 0.55 : 0, { blind: 0, reflect: 0.2, tint: '#6a6c6e' }) }]);
  facade(k, f, 0, G.fascia, w, eave, wall, wins, 0, up);
  up.forEach((h, i) => arched(k, f, h, { wall, frame: joinery('#3a3430'), cols: 1, grille: paint('#7e7e7a'), plain: true, sill: M.trim, foot: 7.0, win: dim(i === 2 ? 0.5 : 0, { kelvin: 3100 }) }));
  for (const c of [0.2, w - 0.2]) {
    pilaster(k, f, c, 0.38, G.fascia, 6.65, M.trim, 0.14); pilaster(k, f, c, 0.38, 6.95, eave - 0.3, M.trim, 0.14);
    k.use(M.trim); k.soft(f, c - 0.2, eave, -0.4, c + 0.2, eave + 0.7, 0.12, 0.03, 63);
    if (!k.far) k.soft(f, c - 0.26, eave + 0.7, -0.46, c + 0.26, eave + 0.84, 0.18, 0.03, 63);
  }
  cornice(k, f, 0, w, 6.65, M.trim, 0.18);
  cornice(k, f, 0.3, w - 0.3, eave - 0.35, M.trim, 0.22);
  blade(k, f, 0.22, 4.5, 0.8, 'seeya');
  const prof: P2[] = [[0, eave], [5.2, ridge], [10.4, eave]];
  mass(k, L, prof, 9.6, 10.0, { wall, side, fire: 0.4, tile: C.clay4, eave: 0, caps: true, stainL: 0.8 });
  streaks(k, L.left, L.onL(10.4), L.onL(0), eave + 0.39, 1.0, 0, 0.9, 0.3);
  back(k, L, 10.05);
}
