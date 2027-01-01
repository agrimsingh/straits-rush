// 22 North Canal Road: the white gabled corner block at South Bridge Road, and 83 and 81 South Bridge Road behind it.
import { board, course, FLOOR, flood, gableRoof, shell, shop, spandrel, TILE, trim, wall, win } from './facade';
import { art, glowSign, M, paint, S } from './kit';
import type { Hex, HeroSurface, Pen, Vec2 } from './kit';
import { acUnit } from './props';

const WHITE = '#e6e6e3';
const WALL = wall(WHITE, { sculpt: 'clean', age: 0.04, bounce: 0.35 });
const TRIM = trim(WHITE, { age: 0.04, bounce: 0.35, wear: 0.05 });
const G = 20.6, APEX = 12.2, EAVE = 12.6, TOP = 16.0, TOWER = 12.8, CROWN = 14.0, LEDGE = 4.5, WAY = 2.6, HEAD = 3.7;
const ROWS = [[1.4, 4.1, 6], [5.3, 8.0, 6], [8.9, 10.7, 3]];
const gableY = (s: number) => (s < APEX ? EAVE + ((TOP - EAVE) * (s - 3.1)) / (APEX - 3.1) : TOP - ((TOP - EAVE) * (s - APEX)) / (G - APEX));

/** Inverted triangle vent with a raised surround. */
function vent(k: Pen, s: number, h: number) {
  if (k.lod === 2) return;
  k.use(TRIM); k.slab([[s - 0.5, h + 0.3], [s, h - 0.45], [s + 0.5, h + 0.3]], 0, 0.12);
  k.use(M.void); k.shape([[s - 0.28, h + 0.17], [s, h - 0.22], [s + 0.28, h + 0.17]], 0.13);
}

/** Two pilasters joined by a lintel, framing a tall blank panel. */
function frameBay(k: Pen, a: number, b: number, top: number) {
  if (k.lod === 2) return;
  k.use(TRIM);
  k.box(a, LEDGE, 0, a + 0.45, top, 0.26, 13); k.box(b - 0.45, LEDGE, 0, b, top, 0.26, 13);
  k.box(a, top, 0, b, top + 0.4, 0.26, 61);
  k.box(a - 0.1, LEDGE - 0.3, 0, a + 0.6, LEDGE + 0.2, 0.28, 61); k.box(b - 0.6, LEDGE - 0.3, 0, b + 0.1, LEDGE + 0.2, 0.28, 61);
}

function louvreCrown(k: Pen, a: number, b: number) {
  k.use(S('paint', '#b4b4b2', { bounce: 0.3 })); k.rect(a, TOWER, b, CROWN, -0.1);
  if (k.lod) return;
  k.use(TRIM);
  for (let y = TOWER + 0.06; y < CROWN - 0.1; y += 0.2) k.box(a, y, -0.1, b, y + 0.13, 0.03, 49);
  k.box(a, CROWN, -0.3, b, CROWN + 0.12, 0.05, 61);
}

/** Long gabled flank on North Canal Road. */
function flank(k: Pen) {
  const L = k.w;
  const cols = [[6.2, 3], [10.9, 4], [13.6, 4], [17.9, 3]];
  const wins = cols.flatMap(([c, n]) => ROWS.map(([a, b, r]) => ({ o: [c - n * 0.28, a, c + n * 0.28, b], n, r })));
  const arch = [0.9, 0.15, 2.3, 3.3];
  shell(k, 0, -0.5, G, EAVE, [...wins.map((w) => w.o), arch], WALL);
  k.use(WALL); k.shape([[3.1, EAVE], [G, EAVE], [APEX, TOP]]);
  wins.forEach((w, i) => win(k, w.o, WALL, 400 + i, { n: w.n, rows: w.r, transom: w.r > 3 ? 0.72 : 0, g: -0.25, lit: i % 4 === 1 ? 0.5 : 0, blind: i % 3 === 0 ? 0.9 : 0.15, sill: TRIM, gain: i % 3 === 0 ? 1.1 : 0.6 }));
  // arch into the five-foot way
  if (k.lod < 2) {
    k.use(WALL); spandrel(k, 1.6, 2.6, 0.7, 0.7, 3.3, -0.4, 0, k.lod ? 4 : 12);
    k.use(TRIM); k.side(0.9, 0.15, 2.6, -0.4, 0, 1); k.side(2.3, 0.15, 2.6, -0.4, 0, -1);
  } else { k.use(M.void); k.rect(0.9, 0.15, 2.3, 3.1, 0.04); }
  // corner pier carrying the raised characters
  k.use(WALL); k.rect(0, EAVE, 3.1, 13.6);
  if (k.lod < 2) {
    k.use(TRIM); k.box(0, LEDGE, 0, 0.5, 13.8, 0.2, 29); k.box(2.6, LEDGE, 0, 3.1, 13.2, 0.2, 29);
    k.use({ ...WALL, sculpt: 'zh' }); k.rect(0.7, 8.6, 2.4, 12.6, 0.02);
    // raking coping
    k.use(TRIM);
    k.slab([[3.1, EAVE - 0.3], [APEX, TOP - 0.3], [APEX, TOP + 0.1], [3.1, EAVE + 0.1]], -0.3, 0.15);
    k.slab([[APEX, TOP - 0.3], [G, EAVE - 0.3], [G, EAVE + 0.1], [APEX, TOP + 0.1]], -0.3, 0.15);
    k.use(WALL); k.back(0, EAVE, 3.1, 13.6, -0.3); k.box(0, 13.6, -0.3, 3.1, 13.62, 0, 16); k.side(3.1, EAVE, 13.6, -0.3, 0, 1);
  }
  frameBay(k, 7.4, 9.5, 11.2); frameBay(k, 15.0, 16.8, 11.2);
  for (const [c] of cols) vent(k, c, 11.7);
  course(k, 0, G, LEDGE, 0.25, 0.2, TRIM);
  for (const x of [1.6, 5.4, 8.6, 12.25, 15.7, 19.3]) flood(k, x, LEDGE);
  if (!k.lod) k.light(12, 5.2, 1.5, '#ffe0c0', 0.3, 10, { dir: [0, 1, -0.5], cone: 1, spill: false });

  // entrance tower
  const door = [G + 0.6, 0.15, G + 3.2, 3.0], niche = [G + 3.5, 1.0, L - 0.6, 3.0], panel = [G + 0.7, 7.6, L - 0.7, 12.0];
  shell(k, G, -0.5, L, TOWER, [door, niche], WALL);
  if (k.lod < 2) {
    k.use(TRIM); k.border(panel[0], panel[1], panel[2], panel[3], 0.35, 0, 0.22);
    k.use(WALL);
    k.reveal(niche[0], niche[1], niche[2], niche[3], -0.25, 0); k.rect(niche[0], niche[1], niche[2], niche[3], -0.25);
    k.use(art('num', { tint: '#dddddd' })); k.rect(niche[0] + 0.15, 1.05, niche[2] - 0.15, 2.95, -0.23);
    k.use(TRIM); k.box(G, LEDGE, 0, G + 0.4, TOWER, 0.15, 13);
    course(k, G, L, TOWER, 0.15, 0.2, TRIM);
  }
  shop(k, door, 2, -1.6, '#2a2a2a', 2, false);
  if (!k.lod) k.light(G + 1.9, 2.6, 0.8, '#ffe0c0', 0.4, 9, { live: true });
  louvreCrown(k, G, L);
}

/** Flank of the tower on the back lane. */
function laneSide(k: Pen) {
  const L = k.w;
  const wins = [6.2, 10.6].flatMap((c) => [[c - 1.1, 5.4, c + 1.1, 7.6], [c - 1.1, 9.0, c + 1.1, 11.0]]);
  const door = [5.8, 0.15, 7.4, 2.8];
  shell(k, 0, -0.5, L, TOWER, [...wins, door], WALL);
  wins.forEach((o, i) => win(k, o, WALL, 450 + i, { n: 4, rows: 3, lit: i === 2 ? 0.5 : 0, sill: TRIM, g: -0.35 }));
  shop(k, door, 2, -0.4, '#2a2a2a', 2);
  course(k, 0, L, LEDGE, 0.25, 0.22, TRIM); course(k, 0, L, TOWER, 0.15, 0.2, TRIM);
  if (k.lod < 2) {
    k.use({ ...WALL, sculpt: 'zh' }); k.rect(1.2, 7.4, 2.9, 11.4, 0.02);
    k.use(TRIM); k.border(0.9, 7.0, 3.2, 11.8, 0.3, 0, 0.2); k.box(4.1, LEDGE, 0, 4.6, TOWER - 0.2, 0.2, 13);
  }
  louvreCrown(k, 0, L);
  if (k.lod < 2) { acUnit(k, 11.8, 3.0); acUnit(k, 12.8, 3.0); }
}

/** Street front of a South Bridge Road house over the five-foot way. */
function sbrFront(k: Pen, E: number, surf: HeroSurface, T: HeroSurface, n: number, frame: Hex, seed: number, roomI: number, sign?: string) {
  const L = k.w, wins: number[][] = [];
  for (let i = 0; i < n; i++) { const c = (L * (i + 0.5)) / n; wins.push([c - 0.7, 5.4, c + 0.7, 7.9], [c - 0.7, 9.0, c + 0.7, 11.0]); }
  shell(k, 0, HEAD, L, E, wins, surf);
  wins.forEach((o, i) => win(k, o, surf, seed + i, { n: 3, rows: 4, col: frame, lit: i % 3 ? 0 : 0.5, sill: T }));
  course(k, 0, L, LEDGE, 0.2, 0.2, T); course(k, 0, L, E, 0.2, 0.25, T);
  if (k.lod === 2) { k.use(surf); k.rect(0, -0.5, L, HEAD); k.use(M.void); k.rect(0.4, 0, L - 0.4, HEAD - 0.2, 0.04); return; }
  const bays = Math.max(1, Math.round(L / 6));
  k.use(T);
  for (let i = 0; i <= bays; i++) { const x = Math.min(L - 0.5, Math.max(0, (L * i) / bays - 0.25)); k.box(x, -0.5, -0.5, x + 0.5, HEAD, 0, 15); }
  k.flat(0, L, -WAY, 0, HEAD, true);
  k.use(FLOOR); k.box(0, -0.5, -WAY, L, 0.15, 0, 17);
  const I = k.sub(0, -WAY, L, -WAY), doors = Array.from({ length: bays }, (_, i) => [(L * i) / bays + 0.6, 0.15, (L * (i + 1)) / bays - 0.6, 3.0]);
  shell(I, 0, 0.15, L, HEAD, doors, surf);
  for (const o of doors) shop(I, o, roomI, -0.4, '#2a2a2a', 4);
  if (sign) board(I, L / 2 - 1, 3.1, L / 2 + 1, 3.6, 0, glowSign(sign, 0.7), '#3a2e2c');
}

const loc = (k: Pen, p: Vec2): Vec2 => { const x = p[0] - k.f.o[0], z = p[1] - k.f.o[1]; return [x * k.f.t[0] + z * k.f.t[1], x * k.f.n[0] + z * k.f.n[1]]; };

/** `r` is the ring: front west, front east, back east, back west. */
export function corner(k: Pen, r: Vec2[], on: (a: Vec2, b: Vec2) => Pen) {
  const L = k.w, [, , c, d] = r.map((p) => loc(k, p));
  const backAt = (s: number) => d[1] + ((c[1] - d[1]) * (s - d[0])) / (c[0] - d[0]);
  flank(k); laneSide(on(r[1], r[2]));
  // South Bridge Road front with its stepped parapet
  const F = on(r[3], r[0]), FL = F.w;
  sbrFront(F, 13.6, WALL, TRIM, 4, '#262424', 500, 3);
  F.use(WALL); F.slab([[FL * 0.3, 13.6], [FL * 0.7, 13.6], [FL * 0.7, 14.6], [FL * 0.3, 14.6]], -0.3, 0, true);
  F.back(0, EAVE - 0.4, FL, 13.6, -0.3);
  if (k.lod < 2) { F.use({ ...WALL, sculpt: 'zh2' }); F.rect(FL / 2 - 1.8, 11.7, FL / 2 + 1.8, 13.05, 0.02); }
  // gable roof running back from the flank
  const D = backAt(G) + 0.1, y = (s: number) => gableY(s) - 0.25;
  k.use(TILE);
  k.m.quad(k.p(3.1, y(3.1), backAt(3.1) + 0.1), k.p(3.1, y(3.1), -0.2), k.p(APEX, y(APEX), -0.2), k.p(APEX, y(APEX), backAt(APEX) + 0.1));
  k.m.quad(k.p(G, y(G), -0.2), k.p(G, y(G), D), k.p(APEX, y(APEX), backAt(APEX) + 0.1), k.p(APEX, y(APEX), -0.2));
  k.use(M.deck); k.flat(0.1, 3.1, backAt(3.1) + 0.1, -0.2, EAVE - 0.25);
  k.poly([[G, TOWER - 0.2, -0.1], [L - 0.1, TOWER - 0.2, -0.1], [c[0] - 0.1, TOWER - 0.2, c[1] + 0.1], [G, TOWER - 0.2, backAt(G) + 0.1]], [0, 1, 0]);
  k.use(WALL); k.side(G, EAVE - 0.5, CROWN, D, 0, -1);
  // party wall toward no. 83
  const B = on(r[2], r[3]);
  B.use(WALL); B.rect(0, -0.5, B.w, EAVE);
  const bs = (s: number) => B.w - (s / L) * B.w;
  B.shape([[bs(G), EAVE - 0.3], [bs(3.1), EAVE - 0.3], [bs(APEX), TOP - 0.3]]);
}

/** 83 or 81 South Bridge Road. */
export function sbr(r: Vec2[], on: (a: Vec2, b: Vec2) => Pen, col: Hex, frame: Hex, E: number, seed: number, sign?: string) {
  const surf = wall(col), T = trim(col), F = on(r[3], r[0]), B = on(r[1], r[2]);
  sbrFront(F, E, surf, T, 3, frame, seed, 3, sign);
  // two pitched ranges behind the parapet, laid along the south party wall
  const e = E - 0.8, K = on(r[0], r[1]), len = K.w, w0 = loc(K, r[3])[1], w1 = loc(K, r[2])[1];
  // s runs north across the plot and d runs west
  const R = K.sub(0, 0, 0, -1);
  const span = -Math.max(w0, w1);
  for (const [a, b] of [[0.5, len / 2], [len / 2, len - 0.2]]) gableRoof(R, 0.1, span - 0.1, -a, -b, e, e + 2.4);
  for (const [a, b] of [[r[0], r[1]], [r[2], r[3]]]) {
    const P = on(a, b), m = P.w / 2;
    P.use(surf); P.rect(0, -0.5, P.w, e);
    P.shape([[0, e], [m, e], [m / 2, e + 2.5]]); P.shape([[m, e], [P.w, e], [m * 1.5, e + 2.5]]);
  }
  F.use(surf); F.back(0, e - 0.2, F.w, E, -0.3);
  const wins = [5.2, 8.8].flatMap((h) => [[1.0, h, 2.2, h + 1.8], [B.w - 2.2, h, B.w - 1.0, h + 1.8]]);
  const rear = wall('#d8d6d0', { age: 0.3 });
  shell(B, 0, -0.5, B.w, e + 0.3, wins, rear);
  wins.forEach((o, i) => win(B, o, rear, seed + 20 + i, { col: '#8a8a88', rows: 2 }));
  if (!B.lod) { acUnit(B, B.w / 2, 4.2); acUnit(B, B.w / 2, 7.8); B.use(paint('#c8c8c4')); B.box(0.3, 0, 0.05, 0.42, e, 0.17, 13); }
}
