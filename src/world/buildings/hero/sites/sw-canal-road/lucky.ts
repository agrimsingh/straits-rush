// 17 North Canal Road: the two-storey corner house of Lucky Saigon, with its terrace along Lorong Telok.
import { awning, board, course, FLOOR, highTable, pilaster, plant, RIDGE, shell, shop, shuttered, TILE, trim, wall, win } from './facade';
import { ALL, art, glowSign, joinery, lamp, M, S, wood } from './kit';
import type { Pen } from './kit';
import { chair, palm } from './props';

const CREAM = '#e8dcc0', BROWN = '#3e2a22';
const WALL = wall(CREAM, { sculpt: 'clean' }), TRIM = trim('#f0e6cc');
const EAVE = 8.0, RISE = 3.0, OVER = 0.8, MID = 12.3, BACK = 24.6;

function cornice(k: Pen, s0: number, s1: number) {
  course(k, s0, s1, 4.15, 0.22, 0.22, TRIM);
  course(k, s0, s1, 3.93, 0.12, 0.25, TRIM);
  course(k, s0, s1, EAVE, 0.2, 0.2, TRIM);
  if (!k.lod) course(k, s0, s1, EAVE - 0.2, 0.1, 0.3, TRIM);
}

/** Eave brackets under the overhang. */
function brackets(k: Pen, xs: number[]) {
  if (k.lod) return;
  k.use(TRIM);
  for (const x of xs) k.box(x - 0.1, EAVE - 0.25, 0, x + 0.1, EAVE - 0.02, OVER - 0.1, 45);
}

function banner(k: Pen, s0: number, s1: number) {
  board(k, s0, 4.5, s1, 7.2, 0.02, art('banner', { tint: '#3e3836' }));
}

/** South front on North Canal Road. */
function front(k: Pen) {
  const W = k.w, door = [0.6, 0.15, 5.0, 3.2], wins = [[0.7, 4.7, 2.4, 7.2], [2.9, 4.7, 4.6, 7.2]];
  shell(k, 0, -0.5, W, EAVE, [door, ...wins], WALL);
  shop(k, door, 0, -0.8, BROWN, 4, false);
  wins.forEach((o, i) => win(k, o, WALL, 170 + i, { col: BROWN, n: 3, rows: 4, transom: 0.75, lit: 0.5, r: 'office', blind: 0, gain: 0.45, g: -0.3 }));
  cornice(k, 0, W + 0.2);
  for (const [a, b] of [[0, 0.5], [2.5, 2.8], [4.7, 5.05], [W - 0.5, W]]) pilaster(k, a, b, 4.15, EAVE - 0.5, TRIM);
  pilaster(k, W - 0.7, W, -0.3, 3.68, TRIM, 0.12);
  banner(k, 5.15, W - 0.6);
  board(k, 0.5, 3.25, 5.1, 3.62, 0.1, glowSign('fascia', 0.8));
  brackets(k, [0.4, 2.5, 4.75, W - 0.25]);
  // raised terrace with a railing
  k.use(FLOOR); k.box(0, -0.4, -0.8, W + 0.3, 0.15, 1.5, 29);
  if (k.lod === 2) return;
  k.use(M.iron); k.box(0.1, 1.05, 1.4, 3.6, 1.1, 1.45, 63);
  if (k.lod) return;
  k.box(0.1, 0.3, 1.41, 3.6, 0.34, 1.44, 63);
  for (let x = 0.1; x <= 3.61; x += 0.25) k.box(x - 0.012, 0.15, 1.413, x + 0.012, 1.05, 1.437, 15);
  k.use(M.iron); k.box(0.6, 2.94, 0.88, 5.0, 2.98, 0.92, 51);
  for (let i = 0; i < 4; i++) {
    k.use(lamp(i % 2 ? '#c83a30' : '#3a5aa8', 0.9, { fill: 0.2 }));
    k.lathe(1.1 + i * 1.15, 2.6, 0.9, [[0, 0], [0.12, 0.05], [0.16, 0.17], [0.12, 0.29], [0, 0.34]], 8);
  }
  for (const x of [1.2, 2.8]) { chair(k, x, 0.15, 0.6, 1.57, '#3a2c26'); plant(k, x + 0.6, 0.15, 1.15, 1.3, '#9a5a40', x * 10); }
  // menu totem on the corner
  const T = k.rot(W - 0.4, 1.7, -0.6, 0.8);
  T.use(M.iron); for (const x of [0.1, 0.7]) T.box(x - 0.03, 0, -0.08, x + 0.03, 0.9, -0.02, 15);
  board(T, 0, 0.9, 0.8, 2.8, -0.08, art('menu', { glow: 0.3, glowColor: '#ffffff' }), '#d8d6d0');
  k.light(2.8, 2.6, 1.2, '#ffc890', 0.5, 10, { live: true });
}

/** Long east side on Lorong Telok. */
function side(k: Pen) {
  const L = k.w, bays = [3.0, 6.6, 10.2, 13.8, 17.4, 21.0, L];
  const wins = bays.slice(0, -1).map((a, i) => { const c = (a + bays[i + 1]) / 2; return [c - 0.55, 5.3, c + 0.55, 6.8]; });
  const shops = [[1.2, 0.1, 5.0, 3.0], [5.6, 0.1, 9.4, 3.0], [10.0, 0.1, 13.8, 3.0], [14.4, 0.1, 18.2, 3.0], [19.4, 0.1, 23.2, 3.0]];
  shell(k, 0, -0.5, L, EAVE, [...wins, ...shops], WALL);
  const swing = [[2.2, 2.4], [1.9, 2.3], [2.4, 0], [2.1, 2.2], [0, 0], [2.0, 1.8]];
  wins.forEach((o, i) => shuttered(k, o, WALL, 180 + i, BROWN, swing[i][0], swing[i][1], i % 2 ? 0 : 0.5));
  shops.forEach((o, i) => shop(k, o, [1, 0, 1, 3, 0][i], -0.9, BROWN, 3, i > 2));
  cornice(k, -0.2, L);
  pilaster(k, 0, 0.5, 4.15, EAVE - 0.5, TRIM);
  for (const x of bays) pilaster(k, Math.min(x - 0.25, L - 0.5), Math.min(x + 0.25, L), 4.15, EAVE - 0.5, TRIM);
  banner(k, 0.6, 2.65);
  brackets(k, [0.25, ...bays.slice(0, -1), L - 0.25]);
  awning(k, 0.8, 18.8, 3.6, 2.6, 0.75, art('canvas', { mat: 'fabric', tint: '#34302e', bounce: 0.5, fill: 0.1 }), '#2e2a28', glowSign('valance', 0.6), 3);
  k.use(FLOOR); k.box(-1.5, -0.4, -0.9, 19.5, 0.1, 3.0, 29);
  if (k.lod === 2) return;
  awning(k, 19.2, 23.4, 3.4, 1.0, 0.4, S('fabric', '#4a3c34', { rough: 0.9, bounce: 0.4 }), '#3a302a');
  if (k.lod) return;
  const F = k.sub(0, 0, L, 0, 0.1);
  for (const x of [2.6, 5.4, 8.2, 11.0]) highTable(F, x, 1.9);
  for (const x of [14.2, 17.0]) {
    F.use(wood('#7a5236', { bounce: 0.4 })); F.box(x - 0.5, 0.72, 1.4, x + 0.5, 0.77, 2.2, ALL);
    F.use(M.iron); F.box(x - 0.05, 0, 1.75, x + 0.05, 0.72, 1.85, 15);
    chair(F, x - 0.85, 0, 1.8, 1.57, '#4e8a4a'); chair(F, x + 0.85, 0, 1.8, -1.57, '#3a302c'); chair(F, x, 0, 2.55, 0, '#4e8a4a');
  }
  palm(F, 0.5, 0, 0.6, 1.3); plant(F, 12.7, 0, 0.5, 1.6, '#9a5a40', 1); plant(F, 18.6, 0, 2.6, 1.5, '#9a5a40', 2);
  k.light(6, 2.5, 2.0, '#ffc890', 0.5, 11, { live: true });
  k.light(14, 2.5, 2.0, '#ffc890', 0.4, 10);
}

/** Half-hipped roof: hipped over Lorong Telok and running into the party wall of no. 18. */
function hip(k: Pen, W: number, d0: number, d1: number, frontOver: number) {
  const half = (d0 - d1) / 2, c = (d0 + d1) / 2, p = RISE / half, e = EAVE - OVER * p, r = EAVE + RISE;
  const f = d0 + frontOver, b = d1 - OVER, x = W + OVER, ef = EAVE - frontOver * p, xr = W - half;
  const P = (s: number, h: number, d: number) => k.p(s, h, d);
  k.use(TILE);
  k.m.quad(P(0, ef, f), P(x, ef, f), P(xr, r, c), P(0, r, c));
  k.m.quad(P(x, e, b), P(0, e, b), P(0, r, c), P(xr, r, c));
  k.m.poly([P(x, e, f), P(x, e, b), P(xr, r, c)]);
  if (k.lod === 2) return;
  k.use(RIDGE); k.box(0, r - 0.12, c - 0.14, xr + 0.1, r + 0.1, c + 0.14, 27);
  for (const z of [f, b]) k.tube([x, e + 0.03, z], [xr, r + 0.03, c], 0.11, k.lod ? 3 : 5);
  // soffit and fascia
  const y = e - 0.04;
  k.use(trim('#d8d0bc', { bounce: 0.5 }));
  k.flat(0, x, d0, f, y, true); k.flat(W, x, b, d0, y, true); k.flat(0, W, b, d1, y, true);
  k.use(joinery('#cfc6b0')); k.box(0, y - 0.1, b, x, e, f, 11);
}

export function lucky(k: Pen) {
  const W = k.w;
  front(k);
  side(k.sub(W, 0, W, -BACK));
  hip(k, W, 0, -MID, OVER); hip(k, W, -MID, -BACK, OVER);
  // rear and party wall
  const B = k.sub(W, -BACK, 0, -BACK);
  B.use(WALL); B.rect(0, -0.5, W, EAVE);
  if (k.lod < 2) { B.use(M.darkGlass); for (const x of [1.8, 5.2]) B.rect(x - 0.6, 5.2, x + 0.6, 6.8, 0.03); }
  k.use(WALL); k.side(0, -0.5, EAVE, -BACK, 0, -1);
  for (const [a, b] of [[0, -MID], [-MID, -BACK]]) {
    const pts: [number, number][] = [[a, EAVE], [(a + b) / 2, EAVE + RISE], [b, EAVE]];
    k.profile(pts, 0, -1);
  }
}
