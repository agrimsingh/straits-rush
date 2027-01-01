// 82-85 Boat Quay: the tapering end of the row beside Elgin Bridge.
import { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { shop } from './ground';
import { shift } from './kit';
import type { Hole, Kit } from './kit';
import { body, heightAt, jack, rearFace } from './lot';
import type { Lot, P2 } from './lot';
import { boards, C, cladding, joinery, lamp, lime, M, paint, plaster, S, weathered } from './look';
import { ac, awning, band, blade, board, cornice, disc, facade, leaf, pilaster, pipe, room, shrub, win } from './parts';
import type { Win } from './parts';

const G = { top: 3.5, fascia: 4.1, recess: 2.2, depth: 8, floor: '#946c58' as Hex };
const white = joinery('#e6e4de');
const back = lime('#dedbd4', 0.45);

/** Diagonal rear wall with rectangular openings. */
function rearWall(k: Kit, L: Lot, prof: P2[], m: HeroSurface, wins: [Hole, Win][]) {
  const f = L.rear;
  k.use(m);
  if (!k.near) rearFace(k, L, prof, -0.3);
  else {
    const cut = Math.max(...wins.map(([o]) => o[3])) + 0.05;
    const holes = wins.map(([o]) => o);
    k.use(weathered(m)); k.wall(f, 0, -0.3, f.len, 1.1, 0, holes); k.use(m);
    k.wall(f, 0, 1.1, f.len, cut, 0, holes);
    rearFace(k, L, prof, cut);
  }
  for (const [o, w] of wins) win(k, f, o, { wall: m, foot: o[1] > 6 ? 6 : 3, ...w });
}
const small = (c: number, y: number, w = 0.7, h = 0.8, lit = 0): [Hole, Win] => [[c - w / 2, y, c + w / 2, y + h], { frame: joinery('#3c4a40'), cols: 2, rows: 2, depth: 0.14, sill: back, win: room(lit) }];

function bins(k: Kit, f: HeroFrame, s: number, n: number) {
  if (!k.near) return;
  for (let i = 0; i < n; i++) {
    const x = s + i * 0.85;
    k.use(paint(i % 3 === 2 ? '#3a5a7a' : '#3e4a3a', { wear: 0.4 }));
    k.box(f, x, 0.05, 0.1, x + 0.7, 1.05, 0.75, 13); k.box(f, x - 0.03, 1.05, 0.07, x + 0.73, 1.12, 0.78, 63);
  }
}
function rearDoor(k: Kit, f: HeroFrame, c: number, col: Hex = '#5a5652') {
  k.use(boards(joinery(col, 0.4)));
  if (k.far) return;
  k.rect(f, c - 0.55, 0, c + 0.55, 2.4, 0.02);
  if (!k.near) return;
  k.use(M.trim); for (const s of [c - 0.67, c + 0.55]) k.box(f, s, 0, 0, s + 0.12, 2.52, 0.12, 13);
  k.box(f, c - 0.67, 2.4, 0, c + 0.67, 2.52, 0.12, 61);
  k.use(S('granite', '#9a968e')); k.box(f, c - 0.8, -0.2, 0, c + 0.8, 0.2, 0.4);
}

/** Low two-storey front with green shutters. */
function shutterFront(k: Kit, f: HeroFrame, eave: number, wall: HeroSurface, col: Hex, lit: number) {
  const w = f.len, sh = joinery(col, 0.3), wins: [Hole, Win][] = [];
  for (let i = 0; i < 2; i++) {
    const c = w * (0.27 + i * 0.46);
    wins.push([[c - 0.52, 4.45, c + 0.52, eave - 0.5], { frame: white, cols: 2, rows: 2, depth: 0.22, sill: null, head: M.trim, panel: 0.7, open: sh, swing: i === lit ? 0.9 : 0.35, win: room(i === lit ? 0.5 : 0, { kelvin: 2800 }) }]);
  }
  for (const c of [0.13, w - 0.13]) pilaster(k, f, c, 0.24, G.fascia, eave - 0.1, M.trim, 0.08);
  facade(k, f, 0, G.fascia, w, eave, wall, wins);
  if (k.near) { k.use(M.trim); k.box(f, 0, eave - 0.25, 0, w, eave - 0.1, 0.08, 49); }
}

export function u82(k: Kit, L: Lot) {
  const f = L.f, w = L.w, eave = 6.8, wall = lime('#e0dacd', 0.35);
  shop(k, f, 0, w, { ...G, kind: 'club', name: 'CLUB BAGAWAN', bg: '#2a2a8a', fg: '#ffe040', pier: wall, wall: '#4a3a58', glow: '#d89cc2', kelvin: 2600, front: 'door', frame: '#2c2634', awn: '#34446a', level: 0.85, seat: '#6a2a50', seed: 82 });
  shutterFront(k, f, eave, wall, C.green, 1);
  blade(k, f, 0.35, 4.4, 7.4, 0.8, 'BAGAWAN', '#a83470', '#f4e070', { lit: 0.4, glow: 1.6, d: 0.35 });
  k.light(k.p(f, 1.6, 5.2, 1.0), '#d88cb8', 0.3, 4);
  const prof: P2[] = [[0, eave], [8, 10.4], [15, 7.2], [15, 5.6], [40, 5.6]];
  body(k, L, { prof, wall, side: back, rearWall: back, tile: C.clay2, noFront: true, eave: 0.7, fire: 0.25, sheet: true });
  jack(k, L, 8, 10.4, 1.4, 0.8, 1.1, C.clay2, wall);
  // Rear: low white wall with the club board.
  const r = L.rear;
  board(k, r, 0.8, 3.6, 5.2, 4.6, 0, 'CLUB BAGAWAN', '#5a2a6a', '#f0d040', { glow: 1.0, t: 0.06 });
  blade(k, r, 5.8, 4.4, 6.8, 0.7, 'BAGAWAN', '#c02a30', '#f0d040', { d: 0.15 });
  rearDoor(k, r, 1.6, '#d8d6d0');
  bins(k, r, 3.6, 3);
  k.spill(k.p(r, 1.6, 3.0, 1.0), '#ffd8b0', 1.0, 8);
  if (!k.far) {
    // Stepped parapet and a pilaster on the rear wall.
    k.use(back); k.box(r, 0, 5.5, -0.2, r.len, 5.7, 0.06, 63); k.box(r, 0.5, 5.6, -0.2, 5.5, 6.1, 0, 31);
    k.use(M.trim); k.box(r, 0.45, 6.1, -0.25, 5.55, 6.2, 0.06, 63);
    pilaster(k, r, 2.9, 0.3, 0, 3.4, M.trim, 0.08); pilaster(k, r, r.len - 0.6, 0.3, 0, 5.5, M.trim, 0.08);
  }
}

export function u83(k: Kit, L: Lot) {
  const f = L.f, w = L.w, eave = 7.3, wall = lime('#dcdcd3', 0.4);
  shop(k, f, 0, w, { ...G, kind: 'bar', name: 'Bavaria', bg: '#222224', fg: '#f4f0e6', font: 'serif', pier: wall, wall: '#8a6448', glow: '#ffc080', kelvin: 2700, front: 'open', frame: '#3a2a24', awn: '#2a2a2e', reach: 2.8, seat: '#6a3a2a', seed: 83, terrace: true, spill: true });
  shutterFront(k, f, eave, wall, '#4f7f62', 0);
  const prof: P2[] = [[0, eave], [7.5, 10.9], [12, 8.8], [12, 6.4], [40, 6.4]];
  body(k, L, { prof, wall, side: back, tile: C.clay, noFront: true, noRear: true, eave: 0.7, fire: 0.25, sheet: true });
  jack(k, L, 7.5, 10.9, 1.3, 0.8, 1.2, C.clay, wall);
  const r = L.rear;
  rearWall(k, L, prof, back, [small(1.4, 4.6, 0.6, 0.5), small(4.6, 4.0, 0.9, 1.2, 0.4)]);
  rearDoor(k, r, 5.6);
  board(k, r, 0.6, 2.0, 2.4, 2.6, 0, 'FITNESS FACTORY', '#1e1e22', '#f0f0f0', { glow: 0.8, t: 0.08 });
  board(k, r, 2.7, 2.0, 4.4, 2.6, 0, 'SHINYA', '#1e1e22', '#f0e0c0', { glow: 0.8, t: 0.08 });
  ac(k, r, 3.0, 4.4); ac(k, r, 3.0, 5.1);
  pipe(k, r, 6.8, 0, 6.4);
}

/** Three-storey pale front: tall French windows below, shuttered windows with vents above. */
function tallFront(k: Kit, f: HeroFrame, eave: number, wall: HeroSurface, n: number, seed: number) {
  const w = f.len, wins: [Hole, Win][] = [], cs: number[] = [];
  for (let i = 0; i < n; i++) {
    const c = (w * (i + 0.5)) / n; cs.push(c);
    wins.push([[c - 0.5, 4.6, c + 0.5, 7.1], { frame: white, cols: 2, rows: 2, depth: 0.22, sill: null, head: M.trim, panel: 0.95, open: joinery(seed ? '#7a9a80' : '#94b0a4'), swing: 0.5 + ((i + seed) % 3) * 0.35, win: room((i + seed) % 4 === 1 ? 0.55 : 0, { kelvin: 3400 }) }]);
    const shut = (i + seed) % 3 !== 0;
    wins.push([[c - 0.5, 8.7, c + 0.5, 10.5], { frame: white, cols: 2, rows: 2, depth: 0.2, sill: M.trim, head: M.trim, ...(shut ? { shut: white } : {}), win: room(seed === 1 && i === 2 ? 0.45 : 0) }]);
  }
  facade(k, f, 0, G.fascia, w, eave, wall, wins);
  for (const c of cs) {
    k.use(M.void); k.rect(f, c - 0.25, 10.95, c + 0.25, 11.25, 0.01);
    if (k.near) {
      k.use(M.trim);
      for (const s of [c - 0.6, c + 0.5]) k.box(f, s, 8.7, 0, s + 0.1, 10.5, 0.04, 13);
      // Floodlight bracket over the canopy.
      k.use(M.steel); k.box(f, c - 0.12, 4.3, 0.25, c + 0.12, 4.48, 0.45, 63);
      k.box(f, c - 0.32, 10.88, 0, c + 0.32, 10.95, 0.05, 49); k.box(f, c - 0.32, 11.25, 0, c + 0.32, 11.32, 0.05, 49);
      k.bar(f, c - 0.22, 10.97, c + 0.22, 11.23, 0.03, 0.01, 0.04); k.bar(f, c - 0.22, 11.23, c + 0.22, 10.97, 0.03, 0.01, 0.04);
    }
  }
  if (!k.far) { k.use(M.trim); k.box(f, 0, 7.9, 0, w, 8.05, 0.06, 49); }
  for (const c of [0.15, w - 0.15]) pilaster(k, f, c, 0.28, G.fascia, eave - 0.1, plaster('#d9d6cd', 0.25), 0.07);
  k.light(k.p(f, w / 2, 4.6, 1.2), '#ffe8d0', 0.25, 8, [-f.n[0], 1.2, -f.n[1]], 0.9);
}
const TALL = { eave: 11.8, ridge: 14.0, rv: 4.2 };
const tallWall = plaster('#c8c6bd', 0.3), tallWall85 = plaster('#c4c3bb', 0.35);

/** Roof profile shared by 84 and 85 so the pitch runs through. */
const tallProf = (end: number): P2[] => [[0, TALL.eave], [TALL.rv, TALL.ridge], [end, TALL.ridge - (end - TALL.rv) * 0.4]];

export function u84(k: Kit, L: Lot) {
  const f = L.f, w = L.w;
  shop(k, f, 0, w, { ...G, kind: 'pub', name: 'SHINYA IZAKAYA', bg: '#23262a', fg: '#f2e2c4', pier: tallWall, wall: '#8a6448', glow: '#ffc080', kelvin: 2700, front: 'fold', frame: '#4a3426', awn: '#3a3c40', seat: '#4a3a30', seed: 84, terrace: true });
  tallFront(k, f, TALL.eave, tallWall, 2, 0);
  blade(k, f, 0.3, 8.4, 10.9, 0.7, 'SHINYA', '#23262a', '#f2e2c4', { d: 0.2 });
  const prof: P2[] = [...tallProf(10.5), [10.5, 9.0], [40, 9.0]];
  body(k, L, { prof, wall: tallWall, side: back, tile: C.clay3, noFront: true, noRear: true, noRight: true, eave: 0.8 });
  jack(k, L, TALL.rv, TALL.ridge, 1.3, 0.8, 0.8, C.clay3, tallWall);
  pipe(k, f, w - 0.4, 4.2, TALL.eave - 0.3, white, 0.12);
  const r = L.rear, wins: [Hole, Win][] = [];
  for (const y of [4.2, 6.9]) for (let i = 0; i < 3; i++) wins.push(small(2.2 + i * 1.6, y, i === 1 ? 0.9 : 0.5, 0.8, y < 5 && i === 1 ? 0.5 : 0));
  rearWall(k, L, prof, back, wins);
  board(k, r, 2.0, 2.0, 4.6, 2.7, 0, 'FITNESS FACTORY', '#1e1e22', '#f0f0f0', { glow: 0.8, t: 0.08 });
  ac(k, r, 6.6, 3.4);
  pipe(k, r, 0.5, 0, 9);
  shrub(k, r, 6.5, 0, 0.5, 0.5);
}

/** Abstract skyline and arch on the dark rear wall, standing in for the mural. */
function mural(k: Kit, f: HeroFrame, top: (s: number) => number) {
  const w = f.len, r = new Rng(85);
  const flat = (c: Hex, g = 0): HeroSurface => paint(c, g ? { glow: g, glowColor: c, rough: 0.8 } : { rough: 0.8 });
  // Warm haze above the skyline, fading into the dark wall.
  const haze: Hex[] = ['#6a3038', '#5c2c35', '#4e2832', '#42262f', '#3a252d', '#33262d'];
  haze.forEach((c, i) => { if (!k.far || i % 3 === 0) { k.use(flat(c)); k.rect(f, 0.02, 3.5 + i * 0.8, w - 0.02, 4.3 + i * 0.8 + (k.far ? 1.6 : 0), 0.01); } });
  k.use(flat('#4a4448')); k.rect(f, 0.02, -0.2, w - 0.02, 3.5, 0.01);
  // Skyline.
  let s = 0.4, i = 0;
  while (s < w * 0.62) {
    const bw = r.range(0.5, 1.1), h = Math.min(r.range(5.2, 8.6), top(s + bw) - 0.4), d = 0.02 + (i % 2) * 0.005;
    k.use(flat(r.pick(['#a8685a', '#c08868', '#8a4a4a', '#b89a80'])));
    k.rect(f, s, 3.4, s + bw, h, d);
    if (i % 3 === 0) k.shape(f, [[s, h], [s + bw, h], [s + bw / 2, h + 0.5]], d);
    if (k.near) { k.use(flat('#e8c890', 0.25)); for (let y = 3.8; y < h - 0.3; y += 0.45) for (let x = s + 0.1; x < s + bw - 0.15; x += 0.25) if (r.chance(0.45)) k.rect(f, x, y, x + 0.12, y + 0.18, d + 0.01); }
    s += bw + r.range(0, 0.25); i++;
  }
  // Pink arch.
  const c = w * 0.78, R = Math.min(1.9, w * 0.19), y = 5.2;
  k.use(flat('#c86a80', 0.12));
  k.rect(f, c - R, 3.4, c + R, y, 0.02);
  k.shape(f, Array.from({ length: 13 }, (_, j): P2 => [c + Math.cos((j / 12) * Math.PI) * R, y + Math.sin((j / 12) * Math.PI) * R]), 0.02);
  k.use(flat('#7a3448'));
  k.rect(f, c - R * 0.65, 3.4, c + R * 0.65, y, 0.03);
  k.shape(f, Array.from({ length: 11 }, (_, j): P2 => [c + Math.cos((j / 10) * Math.PI) * R * 0.65, y + Math.sin((j / 10) * Math.PI) * R * 0.65]), 0.03);
  if (!k.far) { k.use(flat('#a04a60')); for (let j = -2; j <= 2; j++) k.rect(f, c + j * 0.45 - 0.08, 3.4, c + j * 0.45 + 0.08, y + 0.9 - Math.abs(j) * 0.3, 0.04); }
  // River reflections and layered waves in the lower half.
  if (!k.far) for (let j = 0; j < 26; j++) {
    const x = r.range(0.2, w - 1.4), y = r.range(2.2, 3.35), l = r.range(0.3, 1.1);
    k.use(flat(r.pick(['#a8685a', '#c08868', '#c86a80', '#7a5a60']))); k.rect(f, x, y, x + l, y + 0.06, 0.03);
  }
  const waves: [Hex, number, number][] = [['#7c7878', 2.3, 0.4], ['#a8a29e', 1.6, 1.9], ['#9a5a66', 1.0, 3.4], ['#5e585c', 0.5, 5.0]];
  waves.forEach(([col, y, ph], j) => {
    const n = k.near ? 20 : 6, pts: P2[] = [[0.02, -0.2], [w - 0.02, -0.2]];
    for (let q = n; q >= 0; q--) { const x = 0.02 + ((w - 0.04) * q) / n; pts.push([x, y + Math.sin(x * 0.7 + ph) * 0.35 + Math.sin(x * 1.9 + ph) * 0.1]); }
    k.use(flat(col)); k.fill(f, pts, 0.04 + j * 0.008);
  });
  for (const u of [0.22, 0.48, 0.7]) { const x = w * u; leaf(k, f, x - 0.5, 3.6, x, 5.0, 0.06, white, 0.14); leaf(k, f, x, 3.6, x + 0.5, 5.0, 0.06, white, 0.14); }
  rearDoor(k, shift(f, 0, 0.08), w * 0.62, '#2a2828');
  k.spill(k.p(f, w * 0.62, 3.0, 1.2), '#ffe0c0', 1.0, 8);
  k.light(k.p(f, w * 0.5, 8.5, 2.5), '#ffe0c0', 0.7, 9, [-f.n[0], -1, -f.n[1]], 1.1);
}

export function u85(k: Kit, L: Lot) {
  const f = L.f, w = L.w, dark = plaster('#2c2a30', 0.1);
  shop(k, f, 0, w, { ...G, recess: 1.6, depth: 2.9, kind: 'gym', name: 'FITLUC', bg: '#1c1c20', fg: '#f4f4f4', pier: tallWall85, floor: '#8a8884', wall: '#a8a8a6', glow: '#f2e6d4', kelvin: 4200, front: 'glass', frame: '#1c1c20', awn: '#3e4044', reach: 2.6, cheek: 'FITLUC', seed: 85, level: 0.75, live: true });
  tallFront(k, f, TALL.eave, tallWall85, 3, 1);
  blade(k, f, w - 0.2, 8.3, 11.0, 0.75, 'FITLUC', '#1c1c20', '#ffffff', { d: 0.15 });
  const prof = tallProf(L.depth + 0.1);
  body(k, L, { prof, wall: tallWall85, rearWall: dark, tile: C.clay3, noFront: true, noRight: true, eave: 0.8 });
  jack(k, L, TALL.rv, TALL.ridge, 1.1, 0.8, 2.0, C.clay3, tallWall85);
  const r = L.rear;
  mural(k, r, (s) => heightAt(prof, L.depthR + ((L.depthL - L.depthR) * s) / r.len));
  // North gable facing Elgin Bridge.
  const N = L.right, n = N.len, c = n / 2;
  facade(k, N, 0, -0.3, n, TALL.eave, M.white, [
    [[c - 1.0, 0.9, c + 1.0, 3.3], { frame: M.dark, cols: 2, depth: 0.2, sill: S('granite', '#8a8680'), win: room(0.7, { room: 'shop', kelvin: 4500, blind: 0, reflect: 0.4 }) }],
    [[c - 0.5, 7.4, c + 0.5, 9.0], { frame: white, cols: 2, rows: 2, depth: 0.2, open: white, win: room(0) }],
  ]);
  k.use(M.white); k.shape(N, [[0, TALL.eave], [n, TALL.eave], [n, heightAt(prof, L.depthR)], [L.onR(TALL.rv), TALL.ridge]], 0);
  if (!k.far) {
    k.use(M.trim);
    k.bar(N, -0.3, TALL.eave - 0.1, L.onR(TALL.rv), TALL.ridge + 0.05, 0.25, 0, 0.2);
    k.bar(N, L.onR(TALL.rv), TALL.ridge + 0.05, n + 0.2, heightAt(prof, L.depthR), 0.25, 0, 0.2);
  }
  board(k, N, 0.15, 4.2, n - 0.15, 6.2, 0, 'FITNESS FACTORY', '#262a36', '#f4f4f4', { glow: 1.2, font: 'condensed', t: 0.08 });
  if (!k.far) { k.use(paint('#c83030', { glow: 0.5, glowColor: '#ff4030' })); k.rect(N, 0.5, 4.55, n - 0.5, 4.7, 0.1); }
  k.use(cladding('#26282c')); k.slab(N, disc(c, 10.5, 0.8, 16), 0, 0.08);
  if (!k.far) { k.use(lamp('#ffffff', 1.0, '#e8e8e8')); band(k, N, c, 10.5, 0.62, 0.68, 0.08, 0.08, 16, 0, Math.PI * 2); k.sign(N, c - 0.45, 10.25, c + 0.45, 10.75, 0.1, 'FF', '#ffffff', 1.2); }
  k.use(S('granite', '#8a8680', { wear: 0.3 })); k.box(N, 0, -0.3, 0, n, 0.6, 0.06, 29);
  cornice(k, N, 0, n, 6.7, M.trim, 0.12);
  for (const s of [0.15, n - 0.15]) pilaster(k, N, s, 0.28, 0.6, 4.1, M.trim, 0.07);
  awning(k, N, c - 1.2, c + 1.2, 3.9, 3.6, 0.45, '#262a36', { val: 0.15, arms: false });
}
