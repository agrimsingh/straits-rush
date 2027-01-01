// The three-storey godown at the head of Read Bridge (w172597226).
import { inset, mixHex, Rng, shadeHex } from '../../../core/geom';
import type { Hex, Vec3 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import type { Hole, Kit } from './kit';
import { C, clay, joinery, lamp, M, paint, relief, trim, under, vary, wall } from './look';
import { across, arc, arcade, archWin, balusters, blade, board, cctv, course, cqLogo, disc, flood, glass, moved, pediment, pilaster, pipe, purlin, shuttered } from './parts';
import type { Arch } from './parts';
import { CEIL, EAVE, END, F2, F3, LANE, MAIN, on, OVER, SOUTH, WALK, WEST } from './plan';
import { aframe, host, menu, pendant, table } from './props';
import { FL, izakaya, mapped } from './rooms';

interface Unit {
  s0: number; s1: number; n: number; wall: Hex; shut: Hex; trim?: Hex;
  /** Which lower and upper windows stand open. */
  open2?: number[]; open3?: number[]; lit?: number; neon?: Hex; cheap?: boolean; wash?: Hex;
}

const WARM: Hex = '#ffa860';

/** Two upper storeys of shuttered bays between pilasters. */
function unit(k: Kit, f: HeroFrame, u: Unit) {
  const W = wall(u.wall), Sh = joinery(u.shut), T = trim(u.trim ?? mixHex(u.wall, '#e4e2dc', 0.55)), r = new Rng(Math.round(u.s0 * 31 + Math.abs(f.o[0]) * 7));
  const bw = (u.s1 - u.s0) / u.n, ww = Math.min(1.8, bw * 0.44), holes: Hole[] = [];
  const list: [Hole, boolean, boolean][] = [];
  for (let i = 0; i < u.n; i++) {
    const c = u.s0 + bw * (i + 0.5);
    list.push([[c - ww / 2, F2 + 0.35, c + ww / 2, F3 - 0.85], !!u.open2?.includes(i), true]);
    list.push([[c - ww / 2, F3 + 1.0, c + ww / 2, F3 + 2.6], !!u.open3?.includes(i), false]);
  }
  if (k.near) for (const [h] of list) holes.push(h);
  k.use(W); k.face(f, u.s0, F2, u.s1, EAVE, 0, holes);
  for (const [h, open, low] of list) {
    const lit = r.chance(0.75) ? (u.lit ?? 0.5) : 0;
    shuttered(k, f, h, { wall: W, shut: Sh, open, rail: low, cheap: u.cheap, win: glass(r, lit), neon: low ? undefined : u.neon, foot: low ? undefined : F3 + 0.2 });
  }
  course(k, f, u.s0, u.s1, F3 - 0.12, 0.26, 0.1, T);
  for (let i = 0; i <= u.n; i++) {
    const s = Math.min(u.s1 - 0.2, Math.max(u.s0 + 0.2, u.s0 + bw * i));
    if (i < u.n || u.s1 > f.len - 0.01) {
      if (i > 0 && i < u.n) pilaster(k, f, s, 0.36, F3 + 0.14, EAVE - 0.9, T, 0.08, u.cheap);
      purlin(k, f, s + (i === 0 ? 0.3 : 0), EAVE, OVER, u.wall, i % 2 ? -1 : 0);
    }
  }
  if (!u.cheap) k.stain(f, u.s0 + 0.3, u.s1 - 0.3, EAVE - 0.02, 1.2, 0, 0.6, 0.35);
  if (u.wash) flood(k, f, u.s0 + bw * (u.n > 1 ? 1 : 0.5), F2 + 0.5, u.wash, 1.1, 7);
}

/** Covered walkway behind an arcade. */
function walk(k: Kit, f: HeroFrame, s0: number, s1: number, depth: number, m: HeroSurface, ends: [boolean, boolean] = [true, true]) {
  if (k.far) return;
  k.use(M.ceil); k.floor(f, s0, -depth, s1, -0.5, CEIL, true);
  k.use(M.floor); k.floor(f, s0, -depth, s1, 0, FL);
  k.use(under(m, 0.12));
  if (ends[0]) k.side(f, s0, -depth, -0.5, 0, CEIL, 1);
  if (ends[1]) k.side(f, s1, -depth, -0.5, 0, CEIL, -1);
}
function downlight(k: Kit, f: HeroFrame, s: number, d: number, col: Hex = WARM, p = 1.1) {
  if (!k.near) return;
  k.use(lamp(col, 1.5)); k.lathe2(f, s, d, [[0.001, CEIL - 0.05], [0.12, CEIL - 0.03], [0.13, CEIL]], 10);
  k.light(k.p(f, s, CEIL - 0.8, d), col, p, 5, [0, -1, 0], 1.1);
}

/** Shopfront at the back of the walkway: one glazed or panelled opening per arch. */
function back(k: Kit, f: HeroFrame, s0: number, s1: number, arches: Arch[], m: HeroSurface, kind: 'glass' | 'door' | 'gym', v = 0, depth = WALK) {
  if (k.far) return;
  const B = moved(f, -depth), holes = arches.map((a): Hole => [a.c - a.w / 2 + 0.1, FL, a.c + a.w / 2 - 0.1, Math.min(CEIL - 0.3, a.top)]);
  const w = kind === 'gym' ? mapped('office-open', v % 4, 0.7, 4000) : mapped(v % 2 ? 'cafe' : 'restaurant', v % 4, 0.75);
  if (!k.near) { k.pane(B, s0, 0, s1, CEIL, 0, { ...w, cell: [(s1 - s0) / arches.length, CEIL], frame: [0.4, 0.05], frameColor: m.tint, litShare: 0.7 }); return; }
  k.use(under(m, 0.15)); k.wall(B, s0, 0, s1, CEIL, 0, holes);
  holes.forEach(([x0, y0, x1, y1], i) => {
    k.use(under(m, 0.15)); k.reveal(B, x0, y0, x1, y1, -0.2, 0);
    if (kind === 'door' && i % 2 === 0) { k.use(under(relief(joinery('#d8d2c4'), 'door'), 0.15)); k.rect(B, x0, y0, (x0 + x1) / 2, y1, -0.2); k.rect(B, (x0 + x1) / 2, y0, x1, y1, -0.2); return; }
    k.pane(B, x0, y0, x1, y1, -0.2, { ...w, bars: [2, 1], frameColor: '#3a3632', grade: { ...w.grade, bar: 0.08 } });
  });
}

const archesFor = (s0: number, s1: number, n: number, share = 0.55): Arch[] => Array.from({ length: n }, (_, i) => {
  const bw = (s1 - s0) / n, w = Math.min(2.6, bw * share); return { c: s0 + bw * (i + 0.5), w, top: 3.3, rise: w / 2 };
});

/** West face: the pale green pedimented bay, then the yellow bays with blue shutters. */
function west(k: Kit) {
  const f = WEST, L = f.len, split = 8.2, G = wall(C.green), Y = wall(C.yellow), T = trim('#c4c4c0'), O = joinery(C.ochre);
  // Green section.
  const c = 4.9, pw = 3.6, a = c - pw / 2, b = c + pw / 2;
  const main: Hole = [c - 0.65, F2 + 1.15, c + 0.65, F3 - 0.75], side: Hole = [1.0, F2 + 0.35, 2.3, F3 - 0.85];
  k.use(G); k.face(f, 0, F2, split, EAVE, 0, k.near ? [main, side] : []);
  archWin(k, f, main, G, O, T);
  shuttered(k, f, side, { wall: G, shut: O, win: glass(new Rng(3), 0) });
  for (const s of [a + 0.25, b - 0.25]) { pilaster(k, f, s, 0.5, F2 + 0.3, F3 - 0.4, T, 0.14); pilaster(k, f, s, 0.4, F3 + 0.4, EAVE - 0.8, T, 0.1); }
  pediment(k, f, c, pw + 0.2, F3 - 0.4, 1.5, 0.8, T, trim('#d4d4d0'));
  cqLogo(k, f, c, F3 + 0.95, 0.3);
  if (!k.far) k.sign(f, c - 1.5, F3 - 0.2, c + 1.5, F3 + 0.2, 0.18, 'CLARKE QUAY', '#f0f0ec', 0.9);
  if (!k.far) { k.use(vary(G, 0.8)); k.rect(f, a + 0.5, F2 + 0.4, b - 0.5, F2 + 1.1, 0.03); balusters(k, f, a + 0.5, b - 0.5, F2 + 0.4, 0.75, 0.22, T); }
  course(k, f, 0, a, F2 - 0.1, 0.4, 0.1, T); course(k, f, b, split, F2 - 0.1, 0.4, 0.1, T);
  const ga: Arch[] = [{ c: 1.65, w: 1.6, top: 3.1, rise: 0.8 }, { c, w: 2.0, top: 3.4, rise: 1.0 }];
  arcade(k, f, 0, split, F2, ga, G);
  for (const s of [a + 0.25, b - 0.25]) pilaster(k, f, s, 0.5, 0.55, F2 + 0.3, T, 0.14);
  back(k, f, 0.3, split, ga, G, 'door', 1);
  flood(k, f, a + 0.25, F2 + 0.6, WARM, 1.0, 7, 1, 0.14);
  purlin(k, f, 0.6, EAVE, OVER, C.green, 0); purlin(k, f, split - 0.4, EAVE, OVER, C.green, 0);
  // Yellow section.
  unit(k, f, { s0: split, s1: L, n: 3, wall: C.yellow, shut: C.sky, open2: [0, 1, 2], open3: [0, 1, 2], lit: 0.9, neon: '#7a58ff', wash: WARM });
  flood(k, f, split + ((L - split) * 2) / 3, F2 + 0.5, WARM, 1.0, 7);
  flood(k, f, split + (L - split) / 2, F3 + 0.3, WARM, 0.8, 6);
  course(k, f, split, L, F2 - 0.1, 0.4, 0.1, trim('#cfc8b8'));
  const ya = archesFor(split, L, 3, 0.5);
  arcade(k, f, split, L, F2, ya, Y);
  back(k, f, split, L - 0.6, ya, Y, 'glass', 2);
  walk(k, f, 0.3, L - 0.6, WALK, Y);
  blade(k, f, split + 0.25, F3 + 0.5, 0.75, 'levelupv');
  pipe(k, f, split, 0, EAVE, '#cfc6a0', OVER);
  pipe(k, f, L - 0.15, 0, EAVE, '#c8a84a', OVER);
  downlight(k, f, c, -1.4); downlight(k, f, ya[1].c, -1.4);
}

/** Tomo Tokyo's raised lettering and seal over the middle arch. */
function tomoSign(k: Kit, f: HeroFrame, c: number, h: number) {
  if (k.far) return;
  const edge = paint('#c8c8c8', { glow: 0.9, glowColor: '#fff0e0' }), x = c + 1.24, y = h + 0.12, r = 0.21;
  k.letters('tomo', f, c, h, 0, 0.05, paint('#2c2c30', { glow: 0.35, glowColor: '#fff0e0' }), edge);
  k.letters('tomoRed', f, c, h, 0, 0.04, paint('#c83038', { glow: 0.6, glowColor: '#ff5040' }), edge);
  const o: [number, number][] = [[0.12, -0.12], [0.12, 0.12], [-0.12, 0.12], [-0.12, -0.12]].flatMap(([a, b], i) => arc(x + a, y + b, 0.09, 3, (i - 1) * Math.PI / 2, i * Math.PI / 2));
  k.use(paint('#b82830', { glow: 0.5, glowColor: '#ff5040' })); k.slab(f, o, 0, 0.05);
  k.art('seal', 0.7); k.cutout(f, o, 0.055, [x - r * 1.1, y - r * 1.1, x + r * 1.1, y + r * 1.1]);
}

/** South-west face: Tomo Tokyo's three pink bays. */
function south(k: Kit) {
  const f = SOUTH, L = f.len, P = wall(C.pink), bw = L / 3, c = L / 2;
  unit(k, f, { s0: 0, s1: L, n: 3, wall: C.pink, shut: C.mint, trim: '#9c9ea2', open2: [0, 1, 2], open3: [0, 1, 2], lit: 1.0, neon: '#6a58ff', wash: WARM });
  flood(k, f, bw * 2 - 0.25, F2 + 0.5, '#ffb070', 1.1, 6.5);
  flood(k, f, bw + 0.3, F3 + 0.4, '#ffa860', 0.9, 6);
  course(k, f, 0, L, F2 - 0.12, 0.42, 0.12, trim(C.band));
  const A: Arch[] = [{ c: bw / 2, w: 2.2, top: 3.3, rise: 1.1 }, { c, w: 3.5, top: 3.45, rise: 1.15 }, { c: L - bw / 2, w: 2.2, top: 3.3, rise: 1.1 }];
  arcade(k, f, 0, L, F2, A, P, 0.6);
  walk(k, f, 0.5, L - 0.5, WALK, P);
  tomoSign(k, f, c + 0.15, 3.86);
  pipe(k, f, bw * 2 + 0.15, 0, EAVE, '#c8948e', OVER);
  pipe(k, f, bw - 0.1, F2 + 0.3, EAVE, '#a8a8aa', OVER);
  cctv(k, f, 0.5, 3.6);
  if (k.far) return;
  const B = moved(f, -WALK), cream = under(joinery('#dcd4c2'), 0.15);
  if (!k.near) { k.pane(B, 0.5, 0, L - 0.5, CEIL, 0, { ...mapped('restaurant', 1, 0.8), cell: [(L - 1) / 3, CEIL], frame: [0.4, 0.05], frameColor: '#cfc8b8', litShare: 0.8 }); return; }
  const door: Hole = [c - 1.25, FL, c + 1.25, 2.75], fan: Hole = [c - 1.75, 2.9, c + 1.75, 3.7];
  const sides: Hole[] = [A[0], A[2]].map((a) => [a.c - 0.9, 0.5, a.c + 0.9, 3.0]);
  k.use(cream); k.wall(B, 0.5, 0, L - 0.5, CEIL, 0, [door, fan, ...sides]);
  // Barred fanlight over the door.
  k.use(M.void); k.rect(B, ...fan, -0.15);
  k.use(cream); k.reveal(B, ...fan, -0.15, 0); k.reveal(B, ...door, -0.2, 0);
  for (let s = fan[0] + 0.22; s < fan[2] - 0.1; s += 0.22) k.bar(B, s, fan[1], s, fan[3], 0.05, -0.1, -0.04);
  k.use(joinery('#dcd4c2'));
  for (const s of [door[0] - 0.42, door[2] + 0.1]) k.pic('grille', B, s, 0.5, s + 0.32, 2.6, 0.012, 0, { fill: 0.15 });
  k.use(under(relief(joinery('#dcd4c2'), 'door'), 0.15));
  k.rect(B, door[0] - 1.4, 0.1, door[0] - 0.55, 2.75, 0.012); k.rect(B, door[2] + 0.55, 0.1, door[2] + 1.4, 2.75, 0.012);
  for (const h of sides) { k.use(cream); k.reveal(B, ...h, -0.2, 0); k.pane(B, ...h, -0.2, { ...mapped('restaurant', 2, 0.7, 2600), bars: [2, 2], frameColor: '#b8b0a0', grade: { gain: 0.7, steady: 0.5, bar: 0.08 } }); }
  izakaya(k, B, c - 2.6, c + 2.6, -0.2, 5, 3.5);
  // Close the gap above the room.
  k.use(M.void); k.rect(B, c - 2.6, 3.5, c + 2.6, CEIL, -0.2);
  // Host counter just inside.
  k.use({ mat: 'paint', tint: '#26262a', indoor: 1, glow: 0.05 }); k.box(B, c - 0.7, FL, -1.5, c + 0.7, 1.1, -1.1, 29);
  k.fit('tomohost', B, c, 0.65, 0.7, -1.09, 0.3, { indoor: 1 });
  aframe(k, f, c - 1.35, -0.1, FL, 0.5);
  host(k, f, c + 1.35, -0.5, FL, -0.3, '#4a3024');
  downlight(k, f, c, -1.4, '#ffc080', 1.6); downlight(k, f, A[0].c, -1.4, WARM, 1.6); downlight(k, f, A[2].c, -1.4, WARM, 1.4);
  k.light(k.p(f, c, 3.2, 3.0), WARM, 0.9, 9, [-f.n[0], -0.3, -f.n[1]], 1.3);
  k.light(k.p(f, c, 2.8, 2.2), '#ffb070', 1.6, 12, [f.n[0] * 0.4, -1, f.n[1] * 0.4], 1.3, true);
}

/** End face toward Read Bridge: paired grey pilasters, pediment and the Clarke Quay mark. */
function end(k: Kit) {
  const f = END, L = f.len, c = L / 2, P = wall(C.pink), T = trim(C.grey), Q = joinery(C.aqua);
  const wins: Hole[] = [[c - 1.12, F2 + 1.25, c - 0.12, F3 - 1.2], [c + 0.12, F2 + 1.25, c + 1.12, F3 - 1.2]];
  k.use(P); k.face(f, 0, F2, L, EAVE, 0, k.near ? wins : []);
  for (const w of wins) archWin(k, f, w, P, Q, T);
  const outer = [0.55, L - 0.55], innerP = [1.35, L - 1.35];
  for (const s of [...outer, ...innerP]) { pilaster(k, f, s, 0.55, F2 + 0.35, F3 - 0.9, T, 0.16); pilaster(k, f, s, 0.55, 0.6, F2 - 0.1, T, 0.16); }
  for (const s of outer) pilaster(k, f, s, 0.5, F3 + 0.6, EAVE - 0.9, T, 0.12);
  pediment(k, f, c, L - 0.5, F3 - 0.9, 1.9, 1.1, T, trim(C.pink));
  cqLogo(k, f, c, F3 + 0.85, 0.38);
  if (!k.far) k.sign(f, c - 2.3, F3 - 0.62, c + 2.3, F3 - 0.12, 0.18, 'CQ @ CLARKE QUAY', '#f0f0ec', 0.9);
  course(k, f, 0, L, F2 - 0.1, 0.45, 0.22, T);
  if (!k.far) {
    balusters(k, f, 1.65, L - 1.65, F2 + 0.38, 0.85, 0.2, joinery(C.pink), T);
    k.use(T); k.box(f, 1.6, F2 + 0.35, 0, L - 1.6, F2 + 0.42, 0.22, 49);
  }
  const A: Arch[] = [{ c, w: 3.2, top: 3.35, rise: 1.0 }];
  arcade(k, f, 0, L, F2, A, P, 0.6);
  board(k, f, c - 1.1, 3.55, c + 1.1, 4.1, 0, 'levelup', '#1c1a1c', 1.0);
  flood(k, f, 1.35, F2 + 0.7, WARM, 1.1, 7, 1, 0.16); flood(k, f, L - 1.35, F2 + 0.7, WARM, 0.9, 7, 1, 0.16);
  purlin(k, f, 0.4, EAVE, OVER, C.pink, 0); purlin(k, f, L - 0.4, EAVE, OVER, C.pink, 0);
  walk(k, f, 1.2, L - 1.2, 2.0, P);
  if (k.far) return;
  // Lobby to the upstairs bar.
  const B = moved(f, -2.0), W = under(trim('#dcdad4'), 0.2);
  if (!k.near) { k.pane(B, 1.2, 0, L - 1.2, CEIL, 0, { ...mapped('lobby', 1, 0.8), frame: [0.4, 0.05], frameColor: '#d0cec8' }); return; }
  const door: Hole = [c - 0.8, FL, c + 0.8, 2.6];
  k.use(W); k.wall(B, 1.2, 0, L - 1.2, CEIL, 0, [door]); k.reveal(B, ...door, -0.3, 0);
  k.pane(B, ...door, -0.3, { ...mapped('lobby', 1, 0.8, 3500), bars: [2, 1], frameColor: '#2a2a2c' });
  for (const [s, y] of [[c - 1.5, 1.0], [c - 1.5, 1.95], [c + 1.5, 1.5]]) {
    k.use(M.iron); k.box(B, s - 0.34, y - 0.45, 0, s + 0.34, y + 0.45, 0.05, 61); k.fit('poster', B, s, y, 0.84, 0.058, 0.5, { fill: 0.2 });
  }
  pendant(k, f, c, -1.2, CEIL, 0.4, WARM, 0.18, M.iron, false);
  k.light(k.p(f, c, CEIL - 0.9, -1.2), WARM, 1.6, 5, [0, -1, 0], 1.1);
  k.light(k.p(f, c, 2.6, 1.8), '#ffb878', 1.1, 11, [f.n[0] * 0.4, -1, f.n[1] * 0.4], 1.3, true);
}

/** Read Street frontage, from the bridge northward. */
function lane(k: Kit) {
  const f = LANE, L = f.len;
  const U: (Unit & { kind: 'glass' | 'door' | 'gym' })[] = [
    { s0: 0, s1: 12, n: 3, wall: C.pink, shut: C.mint, trim: '#b4b4b6', open2: [0, 1, 2], open3: [0, 1, 2], lit: 0.6, kind: 'glass', wash: WARM },
    { s0: 12, s1: 20, n: 2, wall: C.yellow, shut: C.sky, open2: [0, 1], open3: [0, 1], lit: 0.6, kind: 'glass' },
    { s0: 20, s1: 32, n: 3, wall: C.teal, shut: C.gold, trim: C.white, open2: [1], open3: [1], lit: 0.5, kind: 'gym', wash: WARM },
    { s0: 32, s1: 44, n: 3, wall: C.blue, shut: C.orange, trim: C.white, open3: [2], lit: 0.5, kind: 'gym' },
  ];
  U.forEach((u, i) => {
    const W = wall(u.wall), A = archesFor(u.s0, u.s1, u.n, 0.5);
    unit(k, f, { ...u, cheap: true });
    course(k, f, u.s0, u.s1, F2 - 0.1, 0.35, 0.1, trim(u.trim ?? '#d8d4c8'));
    arcade(k, f, u.s0, u.s1, F2, A, W, 0.55, true);
    back(k, f, u.s0 + (i ? 0 : 0.6), u.s1, A, W, u.kind, i);
    pipe(k, f, u.s0 + 0.15, 0, EAVE, shadeHex(u.wall, 0.95), OVER, true);
    downlight(k, f, (u.s0 + u.s1) / 2, -1.4);
  });
  walk(k, f, 0.6, 44, WALK, wall(C.pink));
  if (!k.far) {
    // Round "A" block sign and the street plate.
    k.use(M.iron); k.box(f, 0.88, 4.98, 0, 0.92, 5.02, 0.3, 60);
    for (const dir of [1, -1]) {
      const g = across(f, 0.9 + dir * 0.04, 0.3, 0.8, dir);
      k.use(paint('#2e3034')); k.slab(g, disc(0.4, 5.0, 0.4, 16), -0.04, 0);
      k.art('blocka', 0.4); k.cutout(g, disc(0.4, 5.0, 0.38, 16), 0.01, [0.02, 4.62, 0.78, 5.38]);
    }
    k.fit('readst', f, 1.3, 4.05, 0.22, 0.03);
  }
  board(k, f, 24, 3.5, 28, 4.2, 0, 'anytime', '#5a3a9a', 0.7);
  if (k.near) k.spill(k.p(f, 16, 2.8, 1.2), WARM);

  // Narrow pedimented bay.
  const s0 = 44, s1 = 48.5, c = 46.25, V = wall(C.purple), Wt = trim(C.white), win: Hole = [c - 0.6, F2 + 1.1, c + 0.6, F3 - 0.6];
  k.use(V); k.face(f, s0, F2, s1, EAVE, 0, k.near ? [win] : []);
  archWin(k, f, win, V, joinery(C.orange), Wt);
  for (const s of [s0 + 0.5, s1 - 0.5]) pilaster(k, f, s, 0.5, F2, F3, Wt, 0.14, true);
  pediment(k, f, c, 4.3, F3, 1.6, 0.6, Wt, V);
  balusters(k, f, s0 + 0.8, s1 - 0.8, F2 + 0.2, 0.85, 0.2, Wt, Wt, true);
  const va: Arch[] = [{ c, w: 2.0, top: 3.3, rise: 1.0 }];
  arcade(k, f, s0, s1, F2, va, V, 0.55, true); walk(k, f, s0 + 0.2, s1 - 0.2, 1.2, V); back(k, f, s0 + 0.2, s1 - 0.2, va, V, 'door', 0, 1.2);

  // Nana Thai: chevron-boarded panels over a glazed front.
  const n0 = 48.5, n1 = 60.5, Y = wall(C.yellow);
  k.use(Y); k.rect(f, n0, F2 - 0.6, n1, EAVE);
  course(k, f, n0, n1, F2 + 0.2, 0.3, 0.1, vary(trim(C.yellow), 0.97));
  for (let i = 0; i < 4; i++) {
    const x = n0 + 1.5 + i * 3;
    for (const h of [F2 + 1.5, F3 + 1.0]) { k.use(relief(joinery('#d8a488'), 'chevron')); k.rect(f, x - 0.95, h, x + 0.95, h + 1.9, k.near ? 0.02 : 0.04); }
  }
  pipe(k, f, n0 + 0.3, F2 - 0.6, EAVE, '#d0bc78', OVER, true); pipe(k, f, n1 - 0.3, F2 - 0.6, EAVE, '#d0bc78', OVER, true);
  board(k, f, n0 + 4, 3.85, n1 - 4, 4.55, 0, 'nana', '#2a221c', 0.8);
  const gw = { ...mapped('restaurant', 3, 0.85, 2700), cell: [3, 3.8] as [number, number], bars: [2, 1] as [number, number], frameColor: '#3a2c22' as Hex, litShare: 0.9 };
  if (k.far) k.pane(f, n0, 0, n1, F2 - 0.6, 0, gw);
  else {
    k.pane(f, n0, 0, n1, F2 - 0.6, -0.4, gw);
    k.use(Y); k.floor(f, n0, -0.4, n1, 0, F2 - 0.6, true); k.side(f, n0, -0.4, 0, 0, F2 - 0.6, 1); k.side(f, n1, -0.4, 0, 0, F2 - 0.6, -1);
    if (k.near) {
      for (const s of [n0 + 2, n0 + 5, n0 + 8.5]) table(k, f, s, 1.3, 0, paint('#7a4a34'), paint('#3a2e28', { rough: 0.8 }), M.iron, { seed: 6 });
      menu(k, f, n0 + 10.6, 1.0, 0, -0.4, 'mthai', 1.4);
      k.spill(k.p(f, n0 + 6, 2.8, 1.2), WARM);
    }
  }
  // Last pink bay.
  const P = wall(C.pink), pa = archesFor(n1, L, 1, 0.45);
  unit(k, f, { s0: n1, s1: L, n: 1, wall: C.pink, shut: C.mint, cheap: true });
  course(k, f, n1, L, F2 - 0.1, 0.35, 0.1, trim(C.pink));
  arcade(k, f, n1, L, F2, pa, P, 0.55, true); walk(k, f, n1 + 0.2, L - 0.2, 1.2, P); back(k, f, n1 + 0.2, L - 0.2, pa, P, 'door', 1, 1.2);
}

/** Plain rear walls and the hipped clay roof. */
function shell(k: Kit) {
  const R = wall('#cbbfb0', 0.6);
  for (let i = 4; i < MAIN.length; i++) {
    const f = frameOn(MAIN[i], MAIN[(i + 1) % MAIN.length]);
    k.use(R); k.rect(f, 0, -0.3, f.len, EAVE);
    if (k.near && i < 7) {
      const n = Math.floor(f.len / 5);
      for (let j = 0; j < n; j++) { const s = ((j + 0.5) * f.len) / n; k.pane(f, s - 0.7, F3 + 1, s + 0.7, F3 + 2.5, 0.03, { ...glass(new Rng(i * 10 + j), 0), bars: [2, 1], frameColor: '#8a8478' }); }
    }
  }
  const E = inset(MAIN, -OVER), tones: Hex[] = ['#7a4a3a', '#70463a', '#80503e', '#6a4438'];
  const ridge: Record<string, Vec3> = {};
  const R3 = (n: string, s: number, d: number, h: number) => { const [x, z] = on(LANE, s, d); ridge[n] = [x, k.g + EAVE + h, z]; };
  R3('p', 8, -11, 4.8); R3('q', 17, -20, 4.0); R3('s', 31, -9.5, 4.1); R3('t', 51, -8.5, 3.8);
  const e = (i: number): Vec3 => [E[i % 8][0], k.g + EAVE + 0.15, E[i % 8][1]];
  const faces: [number, string[]][] = [[0, ['p', 'q']], [1, ['p']], [2, ['p']], [3, ['t', 's', 'p']], [4, ['t']], [5, ['t']], [6, ['s', 't']], [7, ['q', 's']]];
  const up = (pts: Vec3[]) => {
    // Fan from the first eave corner, wound to face up.
    const [a, b, c] = pts, ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    const P = ny < 0 ? [pts[1], pts[0], ...pts.slice(2).reverse()] : pts;
    k.m.poly(P);
  };
  faces.forEach(([i, rs], j) => { k.use(clay(tones[j % 4])); up([e(i), e(i + 1), ...rs.map((r) => ridge[r])]); });
  k.use(clay(tones[1])); up([ridge.p, ridge.s, ridge.q]);
  k.use(k.near ? { mat: 'timber-painted', tint: '#8a6e60', sculpt: 'soffit', fill: 0.15 } : paint('#7a6458'));
  k.cap(E, EAVE, true);
  if (k.far) return;
  for (let i = 0; i < 8; i++) { const f = frameOn(E[i], E[(i + 1) % 8]); k.use(M.gutter); k.rect(f, 0, EAVE - 0.05, f.len, EAVE + 0.17); }
  if (!k.near) return;
  k.use(M.ridge);
  const hips: [Vec3, Vec3][] = [[e(0), ridge.q], [e(1), ridge.p], [e(2), ridge.p], [e(3), ridge.p], [e(4), ridge.t], [e(5), ridge.t], [e(6), ridge.t], [ridge.p, ridge.q], [ridge.p, ridge.s], [ridge.s, ridge.t], [ridge.q, ridge.s]];
  for (const [a, b] of hips) k.rod(a, b, 0.13, 5);
  // Warm light grazing the roof from the eave, as on Block D.
  for (const [f, s] of [[SOUTH, 7], [WEST, 13], [END, 3.4]] as const) k.light(k.p(f, s, EAVE + 1.2, 2.5), '#ffa048', 2.6, 14, [-f.n[0], 0.35, -f.n[1]], 0.8);
}

export function block(k: Kit) { west(k); south(k); end(k); lane(k); shell(k); k.flush(); }
