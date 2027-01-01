// The two-storey white godown on the river: Fu Yuan at the rounded corner, Wildseed cafe midway, Overscoop on the lane.
import { Rng } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import type { Hole, Kit, P2 } from './kit';
import { C, clay, dusty, joinery, lamp, M, paint, relief, sunk, trim, under, vary, wall, weathered, wood } from './look';
import { arc, balusters, blade, board, cctv, course, flood, glass, moved, out, pilaster, pipe, turned } from './parts';
import { BEAM, CEIL, EAST, EAVE, F2, GD, HALF, HD, LANE, nose, noseFrame, nosePts, NOSE_R, on, OVER, SIDE, WALK, WEST } from './plan';
import { host, menu, pendant, stool, table } from './props';
import { cafe, FL, fuyuan, mapped } from './rooms';
import { roof } from './roof';

const WARM: Hex = '#ffb070';
const W0 = F2 + 0.75, W1 = EAVE - 1.0;
/** Where the straight walkways open into the corner porch. */
const CUT = 4.0;
const UP: Vec3 = [0, 1, 0], DOWN: Vec3 = [0, -1, 0];

/** One leaf of a French window: glazed above, a raised panel below. Authored from s = 0. */
function frenchLeaf(q: Kit, L: HeroFrame, w: number, h: number, m: HeroSurface) {
  const mid = h * 0.45, t = 0.08, d0 = 0, d1 = 0.07;
  q.use(m);
  q.box(L, 0, 0, d0, t, h, d1, 15); q.box(L, w - t, 0, d0, w, h, d1, 15);
  q.box(L, t, h - t, d0, w - t, h, d1, 51); q.box(L, t, mid - t, d0, w - t, mid, d1, 51); q.box(L, t, 0, d0, w - t, 0.14, d1, 19);
  q.box(L, t, 0.14, 0.01, w - t, mid - t, 0.035, 3);
  q.soft(L, t + 0.07, 0.24, 0.035, w - t - 0.07, mid - t - 0.1, 0.065, 0.025);
  q.bar(L, w / 2, mid, w / 2, h - t, 0.035, 0.02, 0.055);
  for (const y of [1, 2]) q.bar(L, t, mid + ((h - mid) * y) / 3, w - t, mid + ((h - mid) * y) / 3, 0.035, 0.02, 0.055);
}

interface WinO { m: HeroSurface; col?: Hex; lit?: number; open?: number; cheap?: boolean; rail?: boolean; seed: number }

/** Tall French window in a deep reveal, with a projecting sill and a hood moulding. */
function french(k: Kit, f: HeroFrame, c: number, w: number, o: WinO) {
  const s0 = c - w / 2, s1 = c + w / 2, col = o.col ?? C.green, J = joinery(col), r = new Rng(o.seed * 977 + 13);
  const win: HeroWindow = glass(r, o.lit ?? 0, { room: r.pick(['restaurant', 'home', 'hotel'] as const) });
  if (k.far) { k.use(J); k.rect(f, s0, W0, s1, W1, 0.05); return; }
  const g = o.cheap ? -0.25 : -0.32, mid = W0 + (W1 - W0) * 0.45;
  k.use(sunk(o.m, 0.8)); k.reveal(f, s0, W0, s1, W1, g, 0);
  if (!k.near || o.cheap) {
    k.pane(f, s0, mid, s1, W1, g, { ...win, bars: [w > 1.2 ? 4 : 2, 3], frameColor: col });
    k.use(relief(J, 'leafp')); if (w > 1.2) { k.rect(f, s0, W0, c, mid, g); k.rect(f, c, W0, s1, mid, g); } else k.rect(f, s0, W0, s1, mid, g);
    if (k.near) { k.use(J); k.bar(f, c, W0, c, W1, 0.1, g, g + 0.06); k.bar(f, s0, mid, s1, mid, 0.08, g, g + 0.06); }
    k.use(trim(C.trim)); k.box(f, s0 - 0.1, W0 - 0.12, 0, s1 + 0.1, W0, 0.12, 61);
    if (o.rail) balusters(k, f, s0, s1, W0, 0.9, -0.02, trim(C.trim), trim(C.trim), true);
    return;
  }
  k.pane(f, s0, W0, s1, W1, g, { ...win, grade: { ...win.grade, recess: [0.3, 0.3] } });
  const n = w > 1.2 ? 2 : 1, lw = +(w / n).toFixed(2), h = W1 - W0, key = `leaf${lw}${col}`;
  for (let i = 0; i < n; i++) {
    const swing = o.open ? -o.open * (i ? 0.7 : 1) : 0;
    if (i === 0) k.inst(key, turned(f, s0, g + 0.02, swing), 0, W0, 0, (q, L) => frenchLeaf(q, L, lw, h, J));
    else k.inst(key, turned(f, s1, g + 0.02, -swing), -lw, W0, 0, (q, L) => frenchLeaf(q, L, lw, h, J));
  }
  // Sill on two brackets and a hood over the head.
  const T = trim(C.trim);
  k.use(T); k.soft(f, s0 - 0.14, W0 - 0.13, 0, s1 + 0.14, W0, 0.16, 0.025);
  k.use(dusty(T)); k.floor(f, s0 - 0.12, 0, s1 + 0.12, 0.14, W0 + 0.004);
  k.use(T); for (const s of [s0 + 0.05, s1 - 0.17]) k.box(f, s, W0 - 0.3, 0, s + 0.12, W0 - 0.13, 0.1, 45);
  k.soft(f, s0 - 0.12, W1, 0, s1 + 0.12, W1 + 0.14, 0.1, 0.02);
  for (const s of [s0 - 0.1, s1]) k.box(f, s, W0, 0, s + 0.1, W1, 0.04, 13);
  k.stain(f, s0, s1, W0 - 0.3, 0.4, 0, 0.8);
  if (o.rail) balusters(k, f, s0, s1, W0, 0.9, -0.02, T);
}

const hole = (c: number, w: number): Hole => [c - w / 2, W0, c + w / 2, W1];

/** Heavy square pier with a moulded plinth and a necking. */
function pier(k: Kit, f: HeroFrame, c: number, m: HeroSurface, w = 0.75, cheap = false) {
  const a = c - w / 2, b = c + w / 2, t = 0.7;
  if (k.far) return;
  k.use(m);
  if (!k.near) { k.box(f, a, -0.3, -t, b, BEAM, 0.04, 15); return; }
  k.bevel(f, a, 1.25, -t, b, BEAM, 0.04, 0.03, 13); k.box(f, a, 1.25, -t, b, BEAM, 0.04, 2);
  k.use(weathered(m, 0.35)); k.bevel(f, a - 0.06, -0.3, -t - 0.06, b + 0.06, 1.1, 0.1, 0.03, 13); k.box(f, a - 0.06, -0.3, -t - 0.06, b + 0.06, 1.1, 0.1, 2);
  k.use(m);
  k.mould(f, a - 0.09, b + 0.09, [[0.1, 1.08], [0.14, 1.12], [0.14, 1.17], [0.1, 1.21], [0.1, 1.26], [0.04, 1.3]]);
  k.box(f, a - 0.09, 1.08, -t - 0.09, b + 0.09, 1.21, 0.1, 62); k.box(f, a - 0.05, 1.21, -t - 0.05, b + 0.05, 1.28, 0.1, 30);
  if (cheap) return;
  k.soft(f, a - 0.04, BEAM - 0.16, -t - 0.04, b + 0.04, BEAM, 0.08, 0.02, 63);
  k.box(f, a - 0.02, BEAM - 0.34, -t - 0.02, b + 0.02, BEAM - 0.28, 0.06, 63);
}

function downlight(k: Kit, f: HeroFrame, s: number, d: number, p = 1.1, col: Hex = WARM, spill = false) {
  if (!k.near) return;
  k.use(lamp(col, 1.5)); k.lathe2(f, s, d, [[0.001, CEIL - 0.05], [0.12, CEIL - 0.03], [0.13, CEIL]], 10);
  if (p) k.light(k.p(f, s, CEIL - 0.8, d), col, p, 5.5, [0, -1, 0], 1.1, false, spill);
}

/** Colonnade and the covered walkway behind it. */
function colonnade(k: Kit, f: HeroFrame, s0: number, s1: number, piers: number[], m: HeroSurface, cheap = false) {
  if (k.far) {
    k.pane(f, s0, 0, s1, F2, 0, { ...mapped('restaurant', 1, 0.7), cell: [(s1 - s0) / (piers.length - 1), F2], frame: [0.25, 0.02], frameColor: C.white, litShare: 0.7 });
    return;
  }
  k.use(m); k.box(f, s0, BEAM, -0.7, s1, F2, 0, 35);
  for (const s of piers) pier(k, f, s, m, 0.75, cheap);
  const [w0, w1] = f === WEST ? [CUT, s1] : [s0, s1 - CUT];
  k.use(M.ceil); k.floor(f, w0, -WALK, w1, -0.7, CEIL, true);
  k.use(M.floor); k.floor(f, w0, -WALK, w1, 0, FL);
  if (k.near && !cheap) { k.use(under(m, 0.15)); for (const s of piers.slice(1)) k.box(f, s - 0.2, CEIL - 0.25, -WALK, s + 0.2, CEIL, -0.7, 44); }
}

type Front = { a: number; b: number; kind: 'dark' | 'timber' | 'white' | 'door' | 'room'; v?: number; lit?: number };

/** Shopfronts at the back of the walkway. */
function fronts(k: Kit, f: HeroFrame, s0: number, s1: number, list: Front[], m: HeroSurface) {
  if (k.far) return;
  const B = moved(f, -WALK);
  const room = (u: Front) => mapped(u.kind === 'white' ? 'cafe' : u.kind === 'timber' ? 'lobby' : 'restaurant', (u.v ?? 0) % 4, u.lit ?? 0.7, u.kind === 'dark' ? 2600 : 3000);
  const col = (u: Front): Hex => (u.kind === 'timber' ? '#6a4a32' : u.kind === 'white' ? '#cfcac0' : u.kind === 'door' ? C.green : '#2c2c2e');
  if (!k.near) { for (const u of list) k.pane(B, u.a, 0, u.b, CEIL, 0, { ...room(u), cell: [(u.b - u.a) / Math.max(1, Math.round((u.b - u.a) / 4)), CEIL], frame: [0.2, 0.05], frameColor: col(u), bars: [3, 1], litShare: 0.8 }); return; }
  const holes = list.map((u): Hole => [u.a + 0.35, u.kind === 'white' ? 0.5 : FL, u.b - 0.35, 3.1]);
  const Wm = under(m, 0.2);
  k.use(Wm); k.wall(B, s0, 0, s1, CEIL, 0, holes);
  list.forEach((u, i) => {
    const [x0, y0, x1, y1] = holes[i], J = under(joinery(col(u)), 0.15), g = -0.22, n = Math.max(2, Math.round((x1 - x0) / 1.1)), w = (x1 - x0) / n;
    k.use(sunk(Wm, 0.8)); k.reveal(B, x0, y0, x1, y1, g, 0);
    if (u.kind === 'door') {
      for (let j = 0; j < n; j++) { k.use(under(relief(joinery(col(u)), 'door'), 0.15)); k.rect(B, x0 + j * w, y0, x0 + (j + 1) * w, y1, g); }
      return;
    }
    if (u.kind === 'room') { k.use(M.glass); k.rect(B, x0, y0, x1, y1, g + 0.02); }
    else k.pane(B, x0, y0, x1, y1, g, room(u));
    k.use(J);
    for (let j = 0; j <= n; j++) { const s = Math.min(x1 - 0.04, Math.max(x0 + 0.04, x0 + j * w)); k.bar(B, s, y0, s, y1, 0.08, g, g + 0.1); }
    k.bar(B, x0, 2.5, x1, 2.5, 0.08, g, g + 0.1); k.bar(B, x0, y1 - 0.04, x1, y1 - 0.04, 0.08, g, g + 0.1);
    if (u.kind === 'timber') k.box(B, x0, y0, g, x1, 0.7, g + 0.08, 17);
    if (u.kind === 'white') { k.bar(B, x0, 1.5, x1, 1.5, 0.05, g, g + 0.08); k.use(wood('#8a6444')); k.box(B, x0 - 0.05, y0 - 0.06, -0.1, x1 + 0.05, y0, 0.08, 61); }
    // Fascia over the opening.
    k.use(J); k.soft(B, x0 - 0.1, y1, 0, x1 + 0.1, y1 + 0.45, 0.08, 0.02);
  });
}

/** Eave cornice, fascia and gutter. */
function eave(k: Kit, f: HeroFrame, s0: number, s1: number) {
  course(k, f, s0, s1, EAVE - 0.35, 0.35, 0.22, trim(C.trim));
  course(k, f, s0, s1, F2 - 0.05, 0.3, 0.16, trim(C.trim));
}

/** West front. Bays run north to south: one bay by the corner, seven pilastered bays, then three plainer ones. */
function west(k: Kit) {
  const f = WEST, L = f.len, W = wall(C.white, 0.4), W2 = wall(C.white2, 0.5), T = trim(C.trim);
  const a = 3.4, widths = [3.9, 3.8, 3.8, 2.8, 3.6, 2.8, 3.7], b = a + widths.reduce((p, q) => p + q, 0);
  const X = [a]; for (const w of widths) X.push(X[X.length - 1] + w);
  const lits = [0.5, 0.25, 0.4, 0, 0.45, 0.2, 0.3];
  const wins: [number, number, WinO][] = [[1.6, 1.5, { m: W, seed: 1, lit: 0.4 }]];
  widths.forEach((w, i) => wins.push([X[i] + w / 2, w > 3 ? 1.9 : 1.0, { m: W, seed: 10 + i, lit: lits[i], open: i === 1 ? 0.5 : i === 4 ? 0.35 : 0 }]));
  [1.7, 1.7, 1.0].forEach((w, i) => wins.push([b + [2.0, 5.6, 8.2][i], w, { m: W2, seed: 30 + i, lit: i === 1 ? 0.35 : i === 0 ? 0.2 : 0, open: i === 0 ? 0.6 : 0 }]));
  const H = k.far ? [] : wins.map(([c, w]) => hole(c, w));
  k.use(W); k.face(f, 0, F2, b, EAVE, 0, H);
  k.use(W2); k.face(f, b, F2, L, EAVE, 0, H);
  for (const [c, w, o] of wins) french(k, f, c, w, o);
  X.forEach((x, i) => {
    pilaster(k, f, x, 0.55, F2 + 0.25, EAVE - 0.35, T, 0.18);
    if (i % 2 === 0 || i === 7) flood(k, f, x, F2 + 0.6, WARM, i === 4 ? 1.1 : 1.4, 7, 1, 0.18);
  });
  flood(k, f, b + 3.8, F2 + 0.6, '#ffc088', 0.8, 6);
  eave(k, f, 0, L);
  k.stain(f, 0.2, a - 0.4, EAVE - 0.36, 0.45, 0, 0.7, 0.3); k.stain(f, b + 0.4, L - 0.2, EAVE - 0.36, 0.45, 0, 0.8, 0.3);
  pipe(k, f, X[3] + 0.42, F2 + 0.25, EAVE, '#d4d2cc', OVER); pipe(k, f, L - 0.25, 0, EAVE, '#d4d2cc', OVER);
  cctv(k, f, X[0], BEAM + 0.3);

  const piers = [...X, b + (L - b) / 3, b + ((L - b) * 2) / 3, L - 0.4];
  colonnade(k, f, 0, L, piers, W);
  const list: Front[] = [
    { a: CUT, b: X[1], kind: 'dark', v: 1, lit: 0.8 }, { a: X[1], b: X[3], kind: 'dark', v: 2, lit: 0.6 },
    { a: X[3], b: X[5], kind: 'room', v: 0 }, { a: X[5], b: X[7], kind: 'white', v: 3, lit: 0.6 },
    { a: X[7], b: L - 3.4, kind: 'timber', v: 1, lit: 0.5 }, { a: L - 3.4, b: L - 0.4, kind: 'door' },
  ];
  fronts(k, f, CUT, L, list, W);
  if (k.far) return;
  k.use(under(W, 0.15)); k.side(f, L - 0.4, -WALK, -0.7, 0, CEIL, -1);
  const B = moved(f, -WALK), cc = (X[3] + X[5]) / 2;
  board(k, B, cc - 1.6, 3.12, cc + 1.6, 3.53, 0.08, 'wildseed', '#e4dccb', 0.6, 0.03);
  board(k, B, 4.6, 3.12, 7.6, 3.53, 0.08, 'fyhost', '#1e1c1e', 0.6, 0.03);
  if (!k.near) return;
  k.fit('clarkeq', f, X[1] + 2, 3.95, 0.24, 0.02);
  cafe(k, B, X[3] + 0.2, X[5] - 0.2, -0.22, 5, 3.4);
  for (const [i, s] of piers.slice(0, -1).entries()) downlight(k, f, (s + piers[i + 1]) / 2, -1.5, i % 2 ? 0.9 : 1.2, WARM, i === 0 || i === 8);
  menu(k, f, X[5] + 0.9, -1.9, FL, 0.3, 'mws', 1.5);
  for (const s of [X[6] + 0.9, X[6] + 2.9]) table(k, f, s, -1.6, FL, wood('#a87a50'), paint('#b8a080', { rough: 0.85 }), wood('#6a4a30'), { seed: 7, set: s > X[6] + 2 });
  k.light(k.p(f, cc, 2.8, 1.8), '#ffc080', 1.3, 12, [f.n[0] * 0.4, -1, f.n[1] * 0.4], 1.3, true);
}

/** Moulding swept around the corner. */
function ring(k: Kit, h: number, ht: number, p: number, m: HeroSurface, n: number) {
  if (k.far) return;
  const A = nosePts(n), B = nosePts(n, NOSE_R + p);
  k.use(m); k.curve(B, h, h + ht); k.strip(A, h, B, h, () => DOWN); k.strip(A, h + ht, B, h + ht, () => UP);
}

/** The rounded entrance corner carrying THE RIVERFRONT and Fu Yuan's hanging sign. */
function corner(k: Kit) {
  const W = wall(C.white, 0.4), T = trim(C.trim), n = k.near ? 20 : k.far ? 6 : 12, R = NOSE_R;
  const ww = 1.1, wa = Math.asin(ww / 2 / R), cs = [-0.66, 0, 0.66];
  // Upper storey with three windows set into the curve.
  k.use(W);
  if (k.far) k.curve(nosePts(n), F2, EAVE);
  else {
    k.curve(nosePts(n), F2, W0); k.curve(nosePts(n), W1, EAVE);
    let a = -HALF;
    for (const c of cs) { k.curve(nosePts(4, R, a, c - wa), W0, W1); a = c + wa; }
    k.curve(nosePts(4, R, a, HALF), W0, W1);
  }
  cs.forEach((c, i) => {
    const g = noseFrame(c, R * Math.cos(wa) - 0.02);
    french(k, g, 0, ww, { m: W, seed: 50 + i, lit: i === 1 ? 0.5 : i === 0 ? 0.25 : 0 });
  });
  ring(k, EAVE - 0.35, 0.35, 0.22, T, n); ring(k, F2 + 0.1, 0.25, 0.2, T, n); ring(k, F2 - 0.02, 0.12, 0.1, T, n);
  const seat = (x: number) => noseFrame(x / R);
  if (!k.far) {
    k.bent('riverfront', seat, 4.12, 0.07, paint('#4e7c86', { rough: 0.45, glow: 0.5, glowColor: '#c8f0ff' }), paint('#e8e4d0', { glow: 1.0, glowColor: '#fff0c0' }));
    k.bent('blocka', seat, 3.74, 0.05, paint('#2c3036', { glow: 0.3, glowColor: '#fff0d0' }), paint('#e8e4d0', { glow: 0.9, glowColor: '#fff0c0' }));
  }
  // Segmental arch between two piers.
  const span = 0.68, spring = 2.95, rise = 0.5, t = 0.7;
  const F = noseFrame(0, 0.001);
  if (k.far) { k.use(W); k.curve(nosePts(n), spring, F2); k.pane(noseFrame(0, R - 0.6), -2.1, 0, 2.1, spring, 0, { ...mapped('restaurant', 1, 0.8), bars: [3, 1], frameColor: '#2c2c2e' }); return; }
  const m = k.near ? 14 : 8, ang = (i: number) => -span + (2 * span * i) / m, top = (i: number) => spring + rise * Math.sqrt(Math.max(0, 1 - ((2 * i) / m - 1) ** 2));
  const P = (a: number, r: number, h: number): Vec3 => { const [x, z] = nose(a, r); return [x, k.g + h, z]; };
  k.use(W);
  for (let i = 0; i < m; i++) {
    const a = ang(i), b = ang(i + 1), o = out(noseFrame((a + b) / 2));
    k.quad(P(a, R, top(i)), P(b, R, top(i + 1)), P(b, R, F2), P(a, R, F2));
    k.quadT(P(a, R, top(i)), P(b, R, top(i + 1)), P(b, R - t, top(i + 1)), P(a, R - t, top(i)), DOWN);
    k.quadT(P(a, R - t, top(i)), P(b, R - t, top(i + 1)), P(b, R - t, CEIL), P(a, R - t, CEIL), [-o[0], 0, -o[2]]);
  }
  for (const dir of [-1, 1]) {
    const [a, b] = dir < 0 ? [-HALF, -span] : [span, HALF];
    k.use(W); k.curve(nosePts(4, R, a, b), -0.3, F2); k.curve(nosePts(4, R - t, a, b), -0.3, CEIL, true);
    k.quadT(P(dir * span, R, -0.3), P(dir * span, R - t, -0.3), P(dir * span, R - t, spring), P(dir * span, R, spring), out(noseFrame(dir * span - dir * Math.PI / 2)));
    k.quadT(P(dir * HALF, R, -0.3), P(dir * HALF, R - t, -0.3), P(dir * HALF, R - t, BEAM), P(dir * HALF, R, BEAM), out(noseFrame(dir * HALF + dir * Math.PI / 2)));
    if (k.near) {
      const A = nosePts(4, R, a, b), B = nosePts(4, R + 0.07, a, b);
      k.use(weathered(W, 0.35)); k.curve(B, -0.3, 1.15); k.strip(A, 1.25, B, 1.15, () => UP);
      for (const e of [dir * span, dir * HALF]) k.quadT(P(e, R, -0.3), P(e, R + 0.07, -0.3), P(e, R + 0.07, 1.15), P(e, R, 1.25), out(noseFrame(e + (e === dir * span ? -dir : dir) * Math.PI / 2)));
    }
  }
  // Porch behind the arch, open to both walkways.
  const S = noseFrame(0, -4.0), hw = 2.9;
  const porch: Vec2[] = [...nosePts(8), on(WEST, CUT, 0), on(WEST, CUT, -WALK), on(S, hw, 0), on(S, -hw, 0), on(LANE, LANE.len - CUT, -WALK), on(LANE, LANE.len - CUT, 0)];
  k.use(M.floor); k.cap(porch, FL);
  k.use(M.ceil); k.cap(porch, CEIL, true);
  k.use(under(W, 0.15));
  for (const [p, q] of [[on(WEST, CUT, -WALK), on(S, hw, 0)], [on(S, -hw, 0), on(LANE, LANE.len - CUT, -WALK)]]) { const g = frameOn(q, p); k.rect(g, 0, 0, g.len, CEIL); }
  // Hanging sign.
  const G = noseFrame(0, R - 0.8), y = 2.85, sw = 1.1, sh = 0.45;
  const lobe: P2[] = [...arc(sw - 0.3, y, 0.3, 6, -Math.PI / 2, Math.PI / 2), [sw - 0.3, y + sh], [-sw + 0.3, y + sh], ...arc(-sw + 0.3, y, 0.3, 6, Math.PI / 2, Math.PI * 1.5), [-sw + 0.3, y - sh], [sw - 0.3, y - sh]];
  k.use(lamp('#ffd890', 1.2, '#c8a060')); k.fill(G, lobe, 0.05); k.fill(G, lobe, -0.05, [], true);
  const inner2 = lobe.map(([s, h]): P2 => [s * 0.95, y + (h - y) * 0.9]);
  k.art('fuyuan', 1.0);
  const idx: number[] = []; for (let i = 1; i + 1 < inner2.length; i++) idx.push(0, i, i + 1);
  k.m.raw(inner2.map((q) => k.p(G, q[0], q[1], 0.06)), inner2.map(() => out(G)), inner2.map((q): Vec2 => [(q[0] + sw) / (2 * sw), (q[1] - y + sh) / (2 * sh)]), idx);
  if (k.near) { k.use(M.iron); for (const s of [-0.7, 0.7]) k.box(G, s - 0.015, y + sh, -0.015, s + 0.015, CEIL, 0.015, 15); }
  // Vertical sign on the right-hand pier.
  const V = noseFrame(0.855, R + 0.02);
  k.use(wood('#3a2a24')); k.box(V, -0.42, 1.35, -0.1, 0.42, 3.45, 0.1, 61);
  k.pic('fuyuanv', V, -0.36, 1.41, 0.36, 3.39, 0.11, 0.5);
  if (!k.near) { k.pane(S, -hw, 0, hw, CEIL, 0, { ...mapped('restaurant', 1, 0.8), bars: [5, 1], frameColor: '#2c2c2e' }); return; }
  cctv(k, noseFrame(-0.8), 0, 3.6);
  for (const a of [-0.33, 0.33]) flood(k, noseFrame(a), 0, F2 + 0.6, WARM, 1.0, 6);
  // Black glazed shopfront with a quatrefoil door.
  const K = under(joinery('#26262a'), 0.1), o: Hole = [-hw + 0.3, FL, hw - 0.3, 3.2];
  k.use(K); k.wall(S, -hw, 0, hw, CEIL, 0, [o]); k.reveal(S, ...o, -0.2, 0);
  fuyuan(k, S, -hw, hw, -0.2, 6, 3.5);
  k.use(M.glass); k.rect(S, o[0], FL, -0.8, o[3], -0.15); k.rect(S, 0.8, FL, o[2], o[3], -0.15); k.rect(S, -0.8, 2.6, 0.8, o[3], -0.15);
  k.use(K);
  for (const s of [-2.56, -1.7, -0.8, 0.8, 1.7, 2.56]) k.bar(S, s, FL, s, 3.2, 0.08, -0.2, -0.1);
  for (const h of [1.0, 1.8, 2.6]) { k.bar(S, o[0], h, -0.8, h, 0.05, -0.2, -0.12); k.bar(S, 0.8, h, o[2], h, 0.05, -0.2, -0.12); }
  k.bar(S, -0.8, 2.6, 0.8, 2.6, 0.08, -0.2, -0.1);
  for (const dir of [-1, 1]) {
    const D = turned(S, dir * 0.78, -0.12, dir * 0.9), x = (v: number) => -dir * v;
    const [p, q] = dir > 0 ? [-0.78, 0] : [0, 0.78];
    k.use(K); k.box(D, p, FL, -0.03, q, 0.5, 0.03, 63); k.box(D, p, 2.2, -0.03, q, 2.58, 0.03, 63);
    k.box(D, p, 0.5, -0.03, p + 0.14, 2.2, 0.03, 15); k.box(D, q - 0.14, 0.5, -0.03, q, 2.2, 0.03, 15);
    k.use({ mat: 'bronze', tint: '#b08a50', rough: 0.4 }); k.box(D, x(0.7) - 0.015, 0.9, 0.03, x(0.7) + 0.015, 1.7, 0.08, 63);
  }
  menu(k, S, -1.9, 0.6, FL, 0.15, 'mfy', 1.6);
  host(k, S, -1.15, 0.5, FL, 0, '#2a2628', 'fyhost');
  pendant(k, F, 0, -0.8, CEIL, 0.35, WARM, 0.28, paint('#d8d0c0'), false);
  k.light(k.p(F, 0, CEIL - 0.9, -0.8), '#ffc080', 1.6, 6, [0, -1, 0], 1.2);
  k.light(k.p(F, 0, 2.8, R + 1.8), '#ffb878', 1.4, 12, [F.n[0] * 0.4, -1, F.n[1] * 0.4], 1.3, true);
}

/** Clarke Street frontage. The bays nearest the corner get full depth; the first is a wide open bay with two windows. */
function lane(k: Kit) {
  const f = LANE, L = f.len, W = wall('#dcdad2', 0.5), T = trim(C.trim), wide = 6.8, n = 9, bw = (L - wide) / n;
  const X = Array.from({ length: n + 1 }, (_, i) => bw * i);
  const wins: { c: number; w: number; near: boolean; i: number }[] = X.slice(0, n).map((x, i) => ({ c: x + bw / 2, w: 1.8, near: i >= n - 2, i }));
  wins.push({ c: L - 4.9, w: 1.8, near: true, i: n }, { c: L - 1.7, w: 1.4, near: true, i: n + 1 });
  k.use(W); k.face(f, 0, F2, L, EAVE, 0, k.far ? [] : wins.map((w) => hole(w.c, w.w)));
  for (const w of wins) french(k, f, w.c, w.w, { m: W, seed: 70 + w.i, cheap: !w.near, lit: w.i % 4 === 1 ? 0.4 : 0, rail: w.i === n - 1 || w.i === 4, open: w.i === n ? 0.5 : 0 });
  for (let i = 1; i <= n; i++) pilaster(k, f, X[i], 0.5, F2 + 0.25, EAVE - 0.35, T, 0.14, i < n - 1);
  eave(k, f, 0, L);
  colonnade(k, f, 0, L, X.map((x) => Math.max(0.4, x)), W, true);
  fronts(k, f, 0, L - CUT, [
    { a: 0.4, b: X[2], kind: 'white', v: 2, lit: 0.8 }, { a: X[2], b: X[4], kind: 'door' }, { a: X[4], b: X[6], kind: 'timber', v: 0, lit: 0.5 },
    { a: X[6], b: X[8], kind: 'dark', v: 3 }, { a: X[8], b: L - CUT, kind: 'dark', v: 1, lit: 0.8 },
  ], W);
  if (k.far) return;
  k.use(under(W, 0.15)); k.side(f, 0.4, -WALK, -0.7, 0, CEIL, 1);
  board(k, f, bw * 0.4, BEAM + 0.1, bw * 1.6, F2 - 0.15, 0, 'overscoop', '#f0e6dc', 0.7);
  blade(k, f, L - 0.45, F2 + 1.0, 0.6, 'blocka', 0.3);
  k.fit('clarkest', f, L - 3.4, 3.95, 0.24, 0.02);
  for (const i of [1, 4, 7]) downlight(k, f, X[i] + bw / 2, -1.5, 1.1, WARM, true);
  downlight(k, f, L - 5.2, -1.5);
  pipe(k, f, X[7] + 0.4, F2 + 0.25, EAVE, '#d4d2cc', OVER, true);
  flood(k, f, X[n], F2 + 0.6, WARM, 0.9, 6, 1, 0.14);
}

/** South wall over the River House forecourt, with YIN's bar under a trussed canopy. */
function side(k: Kit) {
  const f = SIDE, L = f.len, W = wall(C.white2, 0.45), run = GD - HD;
  const cs = [1.8, 4.2];
  k.use(W); k.face(f, 0, -0.3, run, EAVE, 0, k.far ? [] : cs.map((c) => hole(c, 1.6)));
  k.use(vary(W, 0.97)); k.rect(f, run, -0.3, L, EAVE);
  cs.forEach((c, i) => french(k, f, c, 1.6, { m: W, col: '#5a4030', seed: 90 + i, lit: i === 1 ? 0.4 : 0, open: i === 0 ? 1.1 : 0.8, rail: true }));
  eave(k, f, 0, run);
  if (k.far) return;
  // Canopy.
  const a = 0.5, b = run, reach = 2.4, hi = 4.4, lo = 3.8, tr = paint('#c8c2b6', { wear: 0.4, metal: 0.2 });
  k.use({ mat: 'corrugated', tint: '#a8a49c', wear: 0.5, rough: 0.6 });
  k.sheet(f, [a, lo, reach], [b, lo, reach], [b, hi, 0], [a, hi, 0]);
  k.use(tr); k.box(f, a, lo - 0.35, reach - 0.08, b, lo, reach, 63);
  if (!k.near) { k.use(paint('#4a4846')); k.rect(f, a, 0, b, hi, 0.04); return; }
  k.use({ mat: 'brick', tint: '#5c5a58', sculpt: 'brick', wear: 0.4, fill: 0.2 }); k.rect(f, a, 0, b, hi, 0.03);
  k.use(tr);
  for (let s = a + 0.05; s <= b; s += (b - a - 0.1) / 3) {
    k.stick(f, [s, lo - 0.35, reach - 0.05], [s, lo - 0.35, 0], 0.04, 4);
    for (let i = 0; i < 4; i++) { const d0 = (reach * i) / 4, d1 = (reach * (i + 1)) / 4, y = (d: number) => hi + ((lo - hi) * d) / reach - 0.03; k.stick(f, [s, i % 2 ? y(d0) : lo - 0.35, d0], [s, i % 2 ? lo - 0.35 : y(d1), d1], 0.025, 4); }
  }
  k.use(M.iron); for (let s = a + 0.8; s < b - 0.4; s += 1.5) { k.box(f, s - 0.08, lo - 0.55, reach - 0.2, s + 0.08, lo - 0.35, reach - 0.05, 63); }
  // Back bar, counter and stools.
  k.pic('bottles', f, 1.4, 1.3, 5.0, 2.65, 0.05, 0.3, { fill: 0.1, ao: 0.7 });
  k.use(wood('#3a2a22')); for (const h of [1.28, 1.73, 2.18]) k.box(f, 1.35, h - 0.04, 0.03, 5.05, h, 0.25, 61);
  k.use(wood('#5a4030')); k.soft(f, 1.1, 0, 1.1, 5.4, 1.05, 1.65, 0.03, 15);
  k.use({ mat: 'granite-polished', tint: '#3a3836', rough: 0.35 }); k.box(f, 1.05, 1.05, 1.05, 5.45, 1.11, 1.8, 63);
  k.use(lamp('#ffa860', 0.9)); k.rect(f, 1.2, 0.98, 5.3, 1.02, 1.66);
  for (const s of [1.7, 2.6, 3.7, 4.8]) stool(k, f, s, 2.15, 0.05, paint('#2a2828'), M.iron);
  for (const s of [2.0, 3.3, 4.6]) pendant(k, f, s, 1.4, 4.0, 0.9, '#ffa860', 0.14, M.iron, false);
  k.light(k.p(f, 3.3, 2.7, 1.5), '#ffa860', 1.5, 6, [0, -1, 0], 1.3, false, true);
  k.use(M.iron); k.box(f, 0.9, 2.6, reach, 1.7, 3.35, reach + 0.06, 63);
  k.pic('yin', f, 0.93, 2.62, 1.67, 3.33, reach + 0.07, 0.8);
}

export function godown(k: Kit) {
  west(k); corner(k); lane(k); side(k); roof(k);
  k.use(wall('#cfc8bc', 0.6)); k.rect(EAST, 0, -0.3, EAST.len, EAVE);
  k.flush();
}
