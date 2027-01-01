// The set-back east wing: a yellow bay, the grey Art Deco pair and the white end house.
import type { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { fascia, menuStand, shopfront } from './ground';
import { hinge, on, run } from './kit';
import type { Hole, Kit } from './kit';
import { DECO, DECO_SH, FLOOR, STEEL, TENANTS, WING_W, WING_W_SH, WING_Y, WING_Y_SH, art, bulb, dark, hash, paint, plaster, trimOf, win, wood, worn } from './look';
import { condenser, cornice, downpipe, pier, pilaster, shutter, spot, window } from './parts';
import { E, F2, G, G1, H, WALK, WING0, WING_DEPTH, W_D, W_Y, gable } from './plan';
import { eaveLight, endWall, range } from './roof';

const f = WING0.f, LEN = WING0.len, DP = WING_DEPTH, RG = 5.2;
const EY = 10.6, EW = 8.6, DT = 14.4, PY = gable(EY, RG), PW = gable(EW, RG);
const FLOORS = [5.6, 9.8], WH = 2.3;

export function wing(k: Kit) {
  const r = hash(80);
  house(k, 0, W_Y, EY, PY, WING_Y, WING_Y_SH, 3, 3, r, 3);
  house(k, W_D, LEN, EW, PW, WING_W, WING_W_SH, 2, 4, r, 6);
  deco(k, r);
  endWall(k, f, W_Y, 0, RG, DP, EY - 4, PY, 1, plaster(WING_Y), 0);
  endWall(k, f, LEN, 0, RG, DP, -0.4, PW, 1, plaster(WING_W, 0.4), 0);
  endWall(k, f, 0, 0, RG, DP, 7, PY, -1, plaster(WING_Y), 0);
  k.use(plaster('#b8b0a0', 0.5)); k.box(f, 0, -0.4, -DP, W_Y, PY(DP), -DP + 0.1, 2); k.box(f, W_D, -0.4, -DP, LEN, PW(DP), -DP + 0.1, 2);
  if (!k.far) { k.use(FLOOR); k.flat(f, 0, LEN, -WALK, 0.3, 0.04); }
  rear(k);
}

function ground(k: Kit, s0: number, s1: number, wall: HeroSurface, trim: HeroSurface, ti: number, r: Rng, layout: number, sign: boolean, last = false) {
  const t = TENANTS[ti], c = (s0 + s1) / 2;
  if (k.far) { k.pane(f, s0, 0, s1, G1, -0.8, { room: t.room, lit: 0.85, kelvin: 2700, seed: 90 + layout, frame: [0.15, 0.05], frameColor: wall.tint }); k.use(wall); k.rect(f, s0, G1, s1, F2, 0); return; }
  if (!k.near) {
    k.use(wall); k.box(f, s0, -0.4, -0.56, s0 + 0.56, G1, 0, 13); k.box(f, s0, G1, -0.45, s1, F2, 0, 33);
    k.pane(f, s0, 0, s1, G1, -WALK, { room: t.room, lit: 0.9, kelvin: 2700, seed: 90 + layout, bars: [4, 1], frame: [0.1, 0.04], frameColor: t.joinery });
    if (sign) { k.use(art(t.key, 0.9)); k.rect(f, c - 1.15, G1 + 0.04, c + 1.15, G1 + 0.61, 0.05); }
    return;
  }
  pier(k, f, s0 + 0.3, 0.6, G1, -0.6, 0, wall, trim);
  if (last) { pier(k, f, s1 - 0.3, 0.6, G1, -0.6, 0, wall, trim); k.use(wall); k.side(f, s1 - 0.3, -0.3, G1, -WALK, 0, -1); }
  k.use(wall); k.box(f, s0, G1, -0.45, s1, F2, 0, 33);
  k.use({ mat: 'plaster', tint: '#c8c0b0', glow: 0.1, glowColor: t.warm }); k.flat(f, s0, s1, -WALK, -0.45, G1, true);
  k.use(bulb(t.warm, 1.6)); k.flat(f, c - 0.12, c + 0.12, -1.3, -1.06, G1 - 0.02, true);
  k.light(k.p(f, c, G1 - 0.4, -1.2), t.warm, 1.1, 5.5);
  k.use(worn(wall, 0.55)); k.box(f, s0 - 0.2, -0.3, -WALK - 0.2, s0 + 0.3, G1, -WALK + 0.12, 13);
  if (last) k.box(f, s1 - 0.3, -0.3, -WALK - 0.2, s1, G1, -WALK + 0.12, 5);
  shopfront(k, f, s0 + 0.3, s1 - (last ? 0.3 : 0.2), G1, -WALK, 6.4, t, r, layout, worn(wall, 0.5));
  if (sign) fascia(k, f, c, G1 + 0.04, 0, t, 2.3);
  if (sign || layout === 1) menuStand(k, f, s1 - 1.0, -0.8, t.menu, -0.25);
}

function house(k: Kit, s0: number, s1: number, eave: number, P: (q: number) => number, col: Hex, sh: Hex, n: number, ti: number, r: Rng, i: number) {
  const wall = plaster(col, 0.35), trim = trimOf(col), c = (s0 + s1) / 2, last = s1 === LEN;
  range(k, f, s0, s1 + (last ? 0.3 : 0), RG, DP, P, i, col);
  ground(k, s0, s1, wall, trim, ti, r, last ? 1 : 0, false, last);
  const rows = eave > 10 ? [[F2 + 0.5, F2 + 2.6], [F2 + 3.8, F2 + 5.8]] : [[F2 + 1.2, F2 + 2.8]];
  const pitch = n === 3 ? 1.7 : 2.3, ww = n === 3 ? 1.0 : 1.2;
  const W: Hole[] = rows.flatMap(([a, b]) => Array.from({ length: n }, (_, j) => { const x = c + (j - (n - 1) / 2) * pitch; return [x - ww / 2, a, x + ww / 2, b] as Hole; }));
  const lit = (j: number) => (j === 1 && !last ? 0.4 : 0);
  k.use(wall);
  if (k.far) { k.rect(f, s0, F2, s1, eave, 0); k.pane(f, s0 + 0.6, rows[0][0], s1 - 0.6, rows[rows.length - 1][1], 0.05, { room: 'home', lit: 0.6, cell: [pitch, 3], litShare: 0.25, frame: [0.35, 0.3], frameColor: col }); return; }
  k.wall(f, s0, F2, s1, eave, 0, W);
  if (!k.near) {
    W.forEach((o, j) => { k.pane(f, o[0], o[1], o[2], o[3], -0.15, { room: 'home', lit: lit(j), kelvin: 2800, bars: [2, 2], seed: j + i }); k.use(paint(sh)); k.rect(f, o[0] - 0.4, o[1], o[0], o[3], 0.05); k.rect(f, o[2], o[1], o[2] + 0.4, o[3], 0.05); });
    return;
  }
  W.forEach((o, j) => window(k, f, o[0], o[1], o[2], o[3], 0, wall, sh, win(r, lit(j), 'home'), r, { open: 0.15, louvre: true, closed: n === 3 && j !== 1 && j !== 4, leaf: 0.45, rail: n === 3 }));
  k.use(trim); cornice(k, f, s0, s1, F2 - 0.3, 0, 0.8); cornice(k, f, s0, s1, eave - 0.42, 0, 0.7);
  pilaster(k, f, last ? s1 - 0.22 : s0 + 0.22, 0.44, F2, eave - 0.3, 0, wall, trim);
  downpipe(k, f, last ? s0 + 0.6 : s1 - 0.6, F2 + 0.1, eave - 0.4, 0.1, dark(col, 0.92), 0.65);
  eaveLight(k, f, c, P, 0.8);
}

/** Group of casements with transom lights. */
function casements(k: Kit, o: Hole, r: Rng, lit: number) {
  const [a, h0, b, h1] = o, g = -0.3, tr = h1 - 0.55, n = 6, w = (b - a) / n;
  k.use(plaster(dark(DECO, 0.85), 0.5)); k.reveal(f, a, h0, b, h1, g, 0);
  k.pane(f, a, h0, b, h1, g, win(r, lit, 'restaurant'));
  k.use(wood(DECO_SH));
  k.box(f, a, tr - 0.05, g, b, tr + 0.05, g + 0.1, 49); k.box(f, a, h1 - 0.07, g, b, h1, g + 0.1, 33); k.box(f, a, h0, g, b, h0 + 0.08, g + 0.1, 17);
  for (let i = 0; i <= n; i++) k.box(f, a + i * w - 0.04, h0, g, a + i * w + 0.04, h1, g + 0.1, 13);
  for (let i = 0; i < n; i++) {
    const x = a + i * w;
    if (i === 2 || i === 3) {
      // latticed centre panels
      k.bar(f, x + 0.05, h0 + 0.1, x + w - 0.05, (h0 + tr) / 2, 0.04, g, g + 0.08); k.bar(f, x + w - 0.05, h0 + 0.1, x + 0.05, (h0 + tr) / 2, 0.04, g, g + 0.08);
      k.bar(f, x + 0.05, (h0 + tr) / 2, x + w - 0.05, tr - 0.05, 0.04, g, g + 0.08); k.bar(f, x + w - 0.05, (h0 + tr) / 2, x + 0.05, tr - 0.05, 0.04, g, g + 0.08);
    } else if (i === 0 || i === 5 || r.chance(0.3)) { k.use(wood(DECO_SH)); k.rect(f, x, h0, x + w, tr, g + 0.06); k.use({ mat: 'louvre', tint: dark(DECO_SH, 0.92), scale: 0.5 }); k.rect(f, x + 0.08, h0 + 0.15, x + w - 0.08, tr - 0.12, g + 0.07); }
    else if (r.chance(0.8)) shutter(k, f, i < 2 ? x : x + w, -0.12, i < 2 ? 1 : -1, w - 0.04, h0 + 0.05, tr - 0.05, r.range(0.45, 0.8), DECO_SH, false);
    else { k.use(wood(DECO_SH)); k.box(f, x, (h0 + tr) / 2, g, x + w, (h0 + tr) / 2 + 0.05, g + 0.08, 49); }
  }
  k.use(plaster('#7a7670', 0.5));
  k.box(f, a - 0.1, h0 - 0.1, 0, b + 0.1, h0, 0.12, 61);
  // sun hood with rounded corners and a pale soffit
  const y = h1 + 0.2, hood = (h: number) => [[a - 0.25, 0], [b + 0.25, 0], [b + 0.25, 0.45], [b + 0.15, 0.65], [b - 0.05, 0.75], [a + 0.05, 0.75], [a - 0.15, 0.65], [a - 0.25, 0.45]].map(([s, d]) => k.p(f, s, h, d));
  const lo = hood(y), hi = hood(y + 0.14), mid = k.p(f, (a + b) / 2, y, 0.3);
  k.polyT(hi, [0, 1, 0]);
  for (let i = 1; i < lo.length; i++) { const j = (i + 1) % lo.length; k.quadT(lo[i], lo[j], hi[j], hi[i], [lo[i][0] - mid[0], 0, lo[i][2] - mid[2]]); }
  k.use({ mat: 'plaster', tint: '#d8d0cc', bounce: 0.5 }); k.polyT(lo, [0, -1, 0]);
}

function deco(k: Kit, r: Rng) {
  const wall: HeroSurface = { mat: 'concrete', tint: DECO, wear: 0.55, detail: 0.7 }, trim: HeroSurface = { mat: 'concrete', tint: '#76726c', wear: 0.5 };
  const bw = (W_D - W_Y) / 2;
  k.use({ mat: 'roof', tint: '#6e6c68', wear: 0.5 }); k.flat(f, W_Y, W_D, -DP, 0, DT - 0.6);
  k.use(wall); k.box(f, W_Y, 7, -DP, W_D, DT, 0, 14);
  if (!k.far) { k.use(plaster('#c8c4bc', 0.5)); k.box(f, W_Y + 1, DT - 0.6, -DP + 0.5, W_D - 1, DT + 1.6, -5, 29); }
  for (let i = 0; i < 2; i++) {
    const s0 = W_Y + i * bw, s1 = s0 + bw, c = (s0 + s1) / 2;
    ground(k, s0, s1, wall, trim, 4, r, i ? 2 : 0, i === 0);
    const W: Hole[] = FLOORS.map((h) => [c - 1.95, h, c + 1.95, h + WH]);
    k.use(wall);
    if (k.far) { k.rect(f, s0, F2, s1, DT, 0); k.pane(f, c - 1.95, FLOORS[0], c + 1.95, FLOORS[1] + WH, 0.05, { room: 'restaurant', lit: 0.5, cell: [3.9, 3.25], litShare: 0.3, frame: [0.1, 0.3], frameColor: DECO, bars: [6, 2] }); continue; }
    k.wall(f, s0, F2, s1, DT, 0, W);
    W.forEach((o, j) => {
      const lit = i === 1 && j === 0 ? 0.4 : 0;
      if (k.near) casements(k, o, r, lit);
      else k.pane(f, o[0], o[1], o[2], o[3], -0.2, { room: 'restaurant', lit, kelvin: 2800, bars: [6, 2], frame: [0.2, 0], frameColor: DECO_SH, seed: i * 3 + j });
    });
    // parapet panel
    k.use({ mat: 'concrete', tint: '#807c76', wear: 0.5 }); k.rect(f, s0 + 0.8, DT - 1.4, s1 - 0.8, DT - 0.4, 0.02);
    if (k.near) { k.use(trim); for (const h of [F2 - 0.25, 8.7, DT - 0.3]) k.mould(f, s0, s1, [[0, h], [0.08, h + 0.05], [0.08, h + 0.2], [0, h + 0.25]]); }
  }
  // piers rising into pinnacles
  for (let i = 0; i <= 2; i++) {
    const s = W_Y + i * bw;
    k.use(wall);
    if (k.far) { k.rect(f, s - 0.3, DT, s + 0.3, DT + 1.4, 0.1); continue; }
    k.bevel(f, s - 0.35, F2 - 0.3, -0.4, s + 0.35, DT + 1.1, 0.3, 0.05, 29); k.box(f, s - 0.35, DT - 0.6, -0.4, s + 0.35, DT + 1.1, 0.3, 2);
    k.box(f, s - 0.2, DT + 1.1, -0.25, s + 0.2, DT + 1.45, 0.15, 31);
    if (i === 1) { const [x, , z] = k.p(f, s, 0, 0); k.use(STEEL); k.cyl(x, z, 0.06, DT + 1.45, DT + 3.4, 5, 0.04, false); }
    if (k.near) {
      k.use(trim); for (const o of [-0.16, 0, 0.16]) k.box(f, s + o - 0.04, F2, 0.3, s + o + 0.04, DT + 0.9, 0.35, 13);
      if (i === 1) spot(k, f, s, F2 + 0.2, 0.35, '#ffe0c0', 0.6, 5);
    }
  }
}

/** East flank and the yellow colonnaded corner toward River Valley Road. */
function rear(k: Kit) {
  const A = on(WING0, LEN, -DP), B = on(WING0, W_Y + 2, -DP);
  const e = run(A, E), len = e.len, yel = plaster('#d8c088', 0.4), top = 9.5;
  const ring = [A, E, G, H, B].map((p) => k.w(p, top));
  k.use({ mat: 'roof', tint: '#77736c', wear: 0.5 });
  k.m.cap(ring.map((p) => [p[0], p[2]]), k.g + top);
  const flank = (q: HeroFrame, l: number, surf: HeroSurface, n: number) => {
    k.use(surf); k.rect(q, 0, -0.4, l, top + 0.5, 0);
    if (k.far) return;
    for (let i = 0; i < n; i++) {
      const s = ((i + 0.5) * l) / n;
      k.pane(q, s - 0.7, 5.6, s + 0.7, 7.2, 0.03, { room: 'home', lit: i === 1 ? 0.5 : 0, kelvin: 2800, seed: i + 5, bars: [2, 2], reflect: 0.5 });
      if (k.near) { k.use(wood('#c8d0b8')); k.box(q, s - 1.3, 5.6, 0, s - 0.72, 7.2, 0.05, 29); k.box(q, s + 0.72, 5.6, 0, s + 1.3, 7.2, 0.05, 29); k.use(surf); k.box(q, s - 0.8, 5.5, 0, s + 0.8, 5.6, 0.12, 61); }
    }
  };
  flank(e.f, len, yel, 3);
  const c1 = run(E, G), c2 = run(G, H);
  flank(c1.f, c1.len, yel, 1); flank(c2.f, c2.len, yel, 3);
  const c3 = run(H, B); k.use(yel); k.rect(c3.f, 0, -0.4, c3.len, top, 0);
  if (!k.near) return;
  const g = hinge(f, LEN, 0, -Math.PI / 2);
  k.pane(g, 3.6, 5.4, 4.9, 7.0, 0.03, { room: 'home', lit: 0, bars: [2, 2], reflect: 0.5 });
  k.use(wood(WING_W_SH)); k.box(g, 3.0, 5.4, 0, 3.58, 7.0, 0.05, 29); k.box(g, 4.92, 5.4, 0, 5.5, 7.0, 0.05, 29);
  condenser(k, g, 7.4, 4.6, 0, -1);
  k.use({ mat: 'plaster', tint: '#e0dcd4', wear: 0.4 }); cornice(k, e.f, 0, len, 4.0, 0, 1.2); cornice(k, c1.f, 0, c1.len, 4.0, 0, 1.2);
  for (let s = 0.4; s < len; s += len / 4) pilaster(k, e.f, s, 0.6, 0, 4.0, 0, { mat: 'plaster', tint: '#e0dcd4' }, yel);
  k.use(paint('#b8c0a8')); k.box(e.f, 5.5, 0, 0, 6.9, 2.3, 0.05, 29);
  k.use(STEEL); k.box(e.f, 12, 2.6, 0, 12.3, 2.9, 0.2, 61);
  k.light(k.p(e.f, 12.1, 2.7, 0.6), '#ffd0a0', 0.7, 6);
}
