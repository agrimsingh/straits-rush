// The three-storey riverfront row.
import type { Rng } from '../../../core/geom';
import type { HeroFrame, HeroSurface } from '../../api';
import { bistro, menuBoard, shopfront } from './ground';
import type { Hole, Kit } from './kit';
import { BAYS, DARK_WOOD, FLOOR, GLAZED_TILE, GLAZED_TILE_EDGE, LAMP, RAFTER_DECK, SOFFIT, STEEL, TENANTS, TERRACOTTA, VENT, WHITE, dark, hash, paint, plaster, trimOf, win, worn } from './look';
import type { Bay } from './look';
import { blade, downpipe, frenchWindow, pier, redTotem, streetPlate } from './parts';
import { BW, EAVE, F2, F3, G1, LOG, NB, ROW, WALK, roofAt } from './plan';

const REC = -0.35; // second-storey wall sits behind the loggia slab
// Per-bay dressing, west to east: shutter opening, interior layout, loggia furnishing.
const OPEN = [0.55, 0.85, 0.65, 0.9, 0.7, 0.55, 0.85, 0.6, 0.8, 0.55, 0.9, 0.75, 0.9];
const LAYOUT = [0, 1, 2, 1, 0, 2, 1, 0, 2, 1, 2, 0, 1];
const CLOSED = new Set(['2:1', '5:1', '9:2', '11:0']);
const roomOf = (i: number) => (i % 4 === 0 ? 'home' : i % 5 === 2 ? 'office' : 'restaurant') as 'home' | 'office' | 'restaurant';
const loggiaOn = (i: number) => i === 3 || i === 6 || i === 8 || i === 12 || i === 1;

export function row(k: Kit) {
  const f = ROW.f;
  for (let i = 0; i < NB; i++) {
    const b = BAYS[i], s0 = i * BW, s1 = s0 + BW, r = hash(i, 1);
    if (k.lod === 0) nearBay(k, f, i, s0, s1, b, r);
    else if (k.lod === 1) midBay(k, f, i, s0, s1, b);
    else farBay(k, f, i, s0, s1, b);
  }
  // close the west end of the walkway against the classical block
  k.use(plaster('#e6dcb8')); k.side(f, 0, -0.4, F2, -WALK, 0, 1);
  if (k.lod < 2) { k.use(FLOOR); k.flat(f, 0, ROW.len, -WALK, 0.4, 0.03); }
  if (k.near) {
    k.use({ mat: 'granite', tint: '#5e5c58' }); k.flat(f, 0, ROW.len, 0.1, 0.4, 0.04);
    // end caps of the pent roof
    k.use(GLAZED_TILE);
    for (const [s, dir] of [[0, -1], [ROW.len, 1]] as const) k.polyT([k.p(f, s, G1 - 0.17, 1.05), k.p(f, s, G1 - 0.05, 1.05), k.p(f, s, F2 + 0.12, REC), k.p(f, s, F2, REC)], [f.t[0] * dir, 0, f.t[1] * dir]);
  }
}

function nearBay(k: Kit, f: HeroFrame, i: number, s0: number, s1: number, b: Bay, r: Rng) {
  const wall = plaster(b.wall, 0.25 + ((i * 7) % 5) * 0.05), trim = trimOf(b.accent), t = TENANTS[i], c = (s0 + s1) / 2, last = i === NB - 1;

  // ---- ground floor five-foot way
  pier(k, f, s0 + 0.3, 0.6, G1, -0.6, 0, wall, trim);
  if (last) pier(k, f, s1 - 0.3, 0.6, G1, -0.6, 0, wall, trim);
  k.use(wall); k.box(f, s0, G1 - 0.45, -0.5, s1, F2, 0, 35);
  k.use({ mat: 'plaster', tint: '#cfc6b4', glow: 0.12, glowColor: t.warm }); k.flat(f, s0, s1, -WALK, -0.5, G1, true);
  k.use(DARK_WOOD); k.box(f, s0 + 0.15, G1 - 0.3, -WALK, s0 + 0.45, G1, -0.5, 44);
  k.use(LAMP); k.box(f, c - 0.18, G1 - 0.08, -1.6, c + 0.18, G1, -1.25, 47);
  k.light(k.p(f, c, G1 - 0.5, -1.3), t.warm, r.range(1.0, 1.6), 7);
  // party stub beside each shopfront
  k.use(worn(wall, 0.55)); k.box(f, s0, -0.3, -WALK - 0.2, s0 + 0.3, G1, -WALK + 0.15, 13);
  const end = last ? s1 - 2.0 : s1;
  if (last) {
    // the five-foot way turns the corner onto Clarke Street
    k.use(paint(t.board)); k.rect(f, end, -0.3, s1 - 1.6, G1, -WALK);
    k.use({ mat: 'plaster', tint: '#cfc6b4', glow: 0.12, glowColor: t.warm }); k.flat(f, s1 - 2.0, s1 + 0.3, -5.2, -WALK, G1, true);
    k.use(FLOOR); k.flat(f, s1 - 2.0, s1 + 0.3, -5.2, -WALK, 0.03);
  }
  shopfront(k, f, s0 + 0.3, end, G1, -WALK, last ? 4.0 : 6.5, t, r, true, LAYOUT[i]);
  if (i % 3 === 1) menuBoard(k, f, s0 + 1.3, -0.9, t);
  else if (i % 3 === 2 && !last) bistro(k, f, s1 - 1.4, -1.25, i % 2 ? '#7a5236' : '#3e4a40');
  if (t.room === 'lobby') { redTotem(k, f, s0 + 0.3, 0.7, 3.2, 0, 'HOTPOT'); redTotem(k, f, s0 + 0.21, F2 + 1.0, F3 - 0.9, REC + 0.22, 'HOTPOT'); }
  // recessed panel on each pier
  k.use(plaster(dark(b.wall, 0.9))); if (t.room !== 'lobby') k.rect(f, s0 + 0.14, 0.9, s0 + 0.46, G1 - 0.7, 0.01);

  pent(k, f, s0, s1);

  // ---- second storey
  const ww = 0.98, pitch = last ? 1.4 : 1.5, h0 = F2 + 0.55, h1 = F2 + 3.05, wc = last ? c - 0.3 : c + 0.12;
  const holes: Hole[] = [-1, 0, 1].map((j) => [wc + j * pitch - ww / 2, h0, wc + j * pitch + ww / 2, h1]);
  k.use(wall); k.wall(f, s0, F2, s1, F3, REC, holes);
  k.use(trim); k.mould(f, s0, s1, [[REC, F2 + 0.1], [REC + 0.08, F2 + 0.18], [REC + 0.08, F2 + 0.32], [REC, F2 + 0.36]]);
  // pilaster on the party line
  k.use(wall); k.bevel(f, s0, F2, REC, s0 + 0.42, F3 - 0.3, REC + 0.22, 0.04, 13);
  k.use(trim); k.box(f, s0, F3 - 0.75, REC, s0 + 0.5, F3 - 0.55, REC + 0.3, 61);
  k.box(f, s0, F3 - 0.55, REC, s0 + 0.46, F3 - 0.35, REC + 0.4, 45);
  k.box(f, s0, F2 + 0.36, REC, s0 + 0.48, F2 + 0.6, REC + 0.28, 29);
  if (last) {
    k.use(wall); k.bevel(f, s1 - 0.5, F2, REC, s1, F3 - 0.3, REC + 0.22, 0.04, 13);
    k.use(trim); k.box(f, s1 - 0.58, F3 - 0.75, REC, s1, F3 - 0.55, REC + 0.3, 61);
    streetPlate(k, f, s1 - 2.4, F2 + 3.42, REC, 'NORTH BOAT QUAY', 1.5);
    blade(k, f, s1 - 0.25, F3 - 1.2, REC + 0.22, true);
    blade(k, f, s1 - 0.2, EAVE - 1.0, 0.05, true, '#7a3a1a', true);
  }
  const seed = r.int(1, 9999), open = OPEN[i], room = roomOf(i);
  holes.forEach((o, j) => frenchWindow(k, f, o[0], o[1], o[2], o[3], REC, wall, b.shutter, win(r, j === 2 && i % 2 ? 0 : b.lit, room, seed), r,
    { open, rail: i % 3 !== 2, louvre: i === 5 || i === 9, fold: open > 0.7 ? 0.45 : 0, trim, closed: CLOSED.has(`${i}:${j}`) }));
  if (i > 0 && i % 2 === 1) {
    const pc = dark(b.wall, 0.95);
    downpipe(k, f, s0 + 0.5, F2 + 0.1, F3 - 0.35, REC + 0.07, pc); downpipe(k, f, s0 + 0.2, F3, EAVE - 0.5, 0.12, pc);
    k.rod(k.p(f, s0 + 0.2, EAVE - 0.5, 0.12), k.p(f, s0 + 0.2, EAVE - 0.5, 0.8), 0.06, 6);
  }
  if (i % 2 === 0 && t.room !== 'lobby' && !last) blade(k, f, s0 + 0.22, F3 - 1.3, REC + 0.22, b.lit > 0 || i % 4 === 0, i > 7 ? '#6a3a24' : t.board);
  if (i === 10) { k.use(paint('#2a1a3a')); k.box(f, c - 1.3, h1 + 0.3, REC, c + 1.3, h1 + 0.8, REC + 0.08, 61); k.sign(f, c - 1.2, h1 + 0.37, c + 1.2, h1 + 0.73, REC + 0.1, "Helen's Bar", '#ffd0f0', 1.3, 'serif'); }

  // facade wash
  k.use(STEEL); k.box(f, s0 + 0.1, F2 + 0.7, REC + 0.22, s0 + 0.32, F2 + 0.88, REC + 0.42, 61);
  k.light(k.p(f, c, F2 + 0.6, 1.6), b.wash, i % 3 === 0 ? 0.6 : 0.95, 7.5, [-f.n[0] * 0.6, 1, -f.n[1] * 0.6], 1.1);

  loggia(k, f, i, s0, s1, b, wall, trim, r);
}

/** Green glazed-tile pent roof over the five-foot way. */
function pent(k: Kit, f: HeroFrame, s0: number, s1: number) {
  const d0 = REC, d1 = 1.05, y0 = F2 + 0.12, y1 = G1 - 0.05;
  k.use(GLAZED_TILE); k.quad(k.p(f, s0, y1, d1), k.p(f, s1, y1, d1), k.p(f, s1, y0, d0), k.p(f, s0, y0, d0));
  k.use(SOFFIT); k.quad(k.p(f, s0, y0 - 0.12, d0), k.p(f, s1, y0 - 0.12, d0), k.p(f, s1, y1 - 0.12, d1), k.p(f, s0, y1 - 0.12, d1));
  k.use(GLAZED_TILE_EDGE);
  const n = 16, w = (s1 - s0) / n;
  for (let j = 0; j < n; j++) {
    const a = s0 + j * w, m = a + w / 2, z = a + w, l = a + 0.03, rr = z - 0.03, e = 0.05;
    k.quad(k.p(f, l, y1, d1), k.p(f, m, y1 + e, d1), k.p(f, m, y0 + e, d0), k.p(f, l, y0, d0));
    k.quad(k.p(f, m, y1 + e, d1), k.p(f, rr, y1, d1), k.p(f, rr, y0, d0), k.p(f, m, y0 + e, d0));
    // shallow scalloped drip tile
    k.shape(f, [[a, y1], [a + 0.03, y1 - 0.12], [m - 0.06, y1 - 0.19], [m + 0.06, y1 - 0.19], [z - 0.03, y1 - 0.12], [z, y1], [m, y1 + e]], d1 + 0.01);
  }
  k.use(DARK_WOOD);
  for (let x = s0 + 0.3; x < s1; x += 0.66) {
    const ya = y0 - 0.12 - ((y0 - y1) * (0 - d0)) / (d1 - d0), yb = y1 - 0.12 + 0.05;
    k.quad(k.p(f, x - 0.04, ya - 0.1, 0), k.p(f, x + 0.04, ya - 0.1, 0), k.p(f, x + 0.04, yb - 0.1, d1 - 0.1), k.p(f, x - 0.04, yb - 0.1, d1 - 0.1));
    k.quad(k.p(f, x - 0.04, ya - 0.1, 0), k.p(f, x - 0.04, yb - 0.1, d1 - 0.1), k.p(f, x - 0.04, yb, d1 - 0.1), k.p(f, x - 0.04, ya, 0));
    k.quad(k.p(f, x + 0.04, yb - 0.1, d1 - 0.1), k.p(f, x + 0.04, ya - 0.1, 0), k.p(f, x + 0.04, ya, 0), k.p(f, x + 0.04, yb, d1 - 0.1));
  }
}

function loggia(k: Kit, f: HeroFrame, i: number, s0: number, s1: number, b: Bay, wall: HeroSurface, trim: HeroSurface, r: Rng) {
  const c = (s0 + s1) / 2, last = i === NB - 1, P = F3 + 1.05;
  // slab edge and cornice
  k.use(trim); k.mould(f, s0, s1, [[REC, F3 - 0.4], [0.05, F3 - 0.3], [0.12, F3 - 0.22], [0.12, F3], [0.02, F3 + 0.04]]);
  // parapet with three pierced slots
  const slots: Hole[] = [-1, 0, 1].map((j) => [c + 0.1 + j * 1.5 - 0.52, F3 + 0.38, c + 0.1 + j * 1.5 + 0.52, F3 + 0.8]);
  k.use(wall); k.wall(f, s0, F3, s1, P, 0, slots);
  k.use(trim); k.box(f, s0, F3 + 0.04, 0, s1, F3 + 0.16, 0.05, 17);
  for (const o of slots) { k.use(wall); k.reveal(f, o[0], o[1], o[2], o[3], -0.25, 0); k.use(VENT); k.rect(f, o[0], o[1], o[2], o[3], -0.12); }
  k.use(WHITE); k.box(f, s0, F3, -0.25, s1, P, -0.2, 2);
  k.use(trim); k.box(f, s0, P, -0.3, s1, P + 0.1, 0.07, 51);
  // party wall
  k.use(wall); k.bevel(f, s0, F3, -0.4, s0 + 0.4, EAVE - 0.1, 0.05, 0.04, 13);
  k.use(WHITE);
  k.polyT([k.p(f, s0 + 0.4, F3, -LOG), k.p(f, s0 + 0.4, F3, -0.4), k.p(f, s0 + 0.4, roofAt(0.4) - 0.1, -0.4), k.p(f, s0 + 0.4, roofAt(LOG) - 0.1, -LOG)], [f.t[0], 0, f.t[1]]);
  if (i > 0) k.polyT([k.p(f, s0, F3, -LOG), k.p(f, s0, F3, -0.4), k.p(f, s0, roofAt(0.4) - 0.1, -0.4), k.p(f, s0, roofAt(LOG) - 0.1, -LOG)], [-f.t[0], 0, -f.t[1]]);
  if (last) { k.use(wall); k.box(f, s1 - 0.4, F3, -0.4, s1, EAVE - 0.1, 0.05, 5); k.use(WHITE); k.polyT([k.p(f, s1 - 0.4, F3, -LOG), k.p(f, s1 - 0.4, F3, -0.4), k.p(f, s1 - 0.4, roofAt(0.4) - 0.1, -0.4), k.p(f, s1 - 0.4, roofAt(LOG) - 0.1, -LOG)], [-f.t[0], 0, -f.t[1]]); }
  k.use(TERRACOTTA); k.flat(f, s0, s1, -LOG, -0.25, F3);

  // back wall with doors
  const back = -LOG, doors: Hole[] = [[c - 1.6, F3, c - 0.4, F3 + 2.6], [c + 0.5, F3, c + 1.7, F3 + 2.6]];
  k.use(WHITE); k.wall(f, s0, F3, s1, roofAt(LOG), back, doors);
  const on = loggiaOn(i);
  for (const o of doors) {
    k.use(WHITE); k.reveal(f, o[0], o[1], o[2], o[3], back - 0.2, back);
    k.pane(f, o[0], o[1], o[2], o[3], back - 0.2, win(r, on ? 0.6 : 0, 'restaurant'));
    k.use(paint(i % 3 === 0 ? '#4a3a30' : b.shutter)); k.box(f, (o[0] + o[2]) / 2 - 0.05, o[1], back - 0.2, (o[0] + o[2]) / 2 + 0.05, o[3], back - 0.12, 13);
    k.box(f, o[0], o[3] - 0.6, back - 0.2, o[2], o[3] - 0.52, back - 0.12, 49);
    k.box(f, o[0] - 0.5, o[1] + 0.05, back, o[0] - 0.02, o[3], back + 0.05, 29); k.box(f, o[2] + 0.02, o[1] + 0.05, back, o[2] + 0.5, o[3], back + 0.05, 29);
  }
  // roof underside, purlins and rafters
  const q0 = -0.8, q1 = LOG, y0 = roofAt(q0) - 0.14, y1 = roofAt(q1) - 0.14;
  k.use(RAFTER_DECK); k.quad(k.p(f, s0, y1, -q1), k.p(f, s1, y1, -q1), k.p(f, s1, y0, -q0), k.p(f, s0, y0, -q0));
  k.use(DARK_WOOD);
  for (let x = s0 + 0.7; x < s1 - 0.2; x += 0.75) {
    k.quad(k.p(f, x - 0.05, y1 - 0.16, -q1), k.p(f, x + 0.05, y1 - 0.16, -q1), k.p(f, x + 0.05, y0 - 0.16, -q0), k.p(f, x - 0.05, y0 - 0.16, -q0));
    k.quad(k.p(f, x - 0.05, y1 - 0.16, -q1), k.p(f, x - 0.05, y0 - 0.16, -q0), k.p(f, x - 0.05, y0, -q0), k.p(f, x - 0.05, y1, -q1));
    k.quad(k.p(f, x + 0.05, y0 - 0.16, -q0), k.p(f, x + 0.05, y1 - 0.16, -q1), k.p(f, x + 0.05, y1, -q1), k.p(f, x + 0.05, y0, -q0));
  }
  k.use(WHITE);
  for (const q of [0.3, 1.5]) k.box(f, s0 + 0.4, roofAt(q) - 0.6, -q - 0.12, s1, roofAt(q) - 0.25, -q + 0.12, 35);
  // fascia and gutter in the bay colour
  k.use(paint(b.accent)); k.box(f, s0, y0 - 0.08, 0.72, s1, y0 + 0.18, 0.9, 51);
  k.use(paint(dark(b.accent, 0.85))); k.box(f, s0, y0 - 0.02, 0.9, s1, y0 + 0.12, 1.02, 49);
  // furnishing
  const kind = [0, 1, 3, 2, 4, 0, 5, 1, 2, 3, 4, 5, 1][i];
  if (kind === 0 || kind === 5) {
    const col = kind ? '#d8ccb0' : '#a8b4a4', x0 = kind ? c - 0.4 : s0 + 0.5, x1 = kind ? s1 - 0.1 : c + 0.8, lo = EAVE - r.range(1.0, 1.7), hi = roofAt(0.3) - 0.6;
    k.use({ mat: 'fabric', tint: col }); k.box(f, x0, lo, -0.5, x1, hi, -0.46, 3);
    k.use(DARK_WOOD); k.box(f, x0, lo - 0.05, -0.52, x1, lo, -0.44, 51);
  }
  if (kind === 1 || kind === 3 || kind === 4) {
    const x = kind === 3 ? s0 + 1.1 : s1 - 0.8;
    k.use({ mat: 'plaster', tint: '#a0603c' }); k.box(f, x - 0.3, F3, -1.2, x + 0.3, F3 + 0.7, -0.6, 29);
    k.use({ mat: 'foliage' }); k.blob(k.p(f, x, F3 + 1.35, -0.9), 0.5, 0.7, 0.5, 6, 0.45); k.blob(k.p(f, x + 0.2, F3 + 1.9, -1.0), 0.35, 0.4, 0.35, 6, 0.45);
  }
  if (kind === 1 || kind === 2 || kind === 5) {
    k.use({ mat: 'timber', tint: '#7a5a40' }); k.box(f, c - 0.8, F3 + 0.72, -1.9, c + 0.6, F3 + 0.78, -1.2, 31);
    for (const x of [c - 0.7, c + 0.45]) k.box(f, x, F3, -1.9, x + 0.06, F3 + 0.72, -1.3, 12);
    k.use({ mat: 'fabric', tint: r.pick(['#8a3a30', '#3a5a6a', '#c8a860']) });
    for (const x of [c - 1.3, c + 0.8]) k.box(f, x, F3, -1.9, x + 0.4, F3 + 1.05, -1.3, 31);
  }
  if (kind === 2 || kind === 4) {
    k.use(DARK_WOOD); k.box(f, c - 0.75, F3 + 3.1, -1.7, c + 0.75, F3 + 3.14, -1.55, 51); k.box(f, c - 0.07, F3 + 3.1, -2.2, c + 0.07, F3 + 3.14, -1.0, 60);
    k.box(f, c - 0.03, F3 + 3.1, -1.65, c + 0.03, roofAt(1.6), -1.6, 13);
  }
  if (kind === 3) { k.use({ mat: 'aluminium', tint: '#c8c8c4' }); k.box(f, c - 0.3, F3 + 2.9, back, c + 0.5, F3 + 3.5, back + 0.35, 61); k.use({ mat: 'louvre', tint: '#555555' }); k.rect(f, c - 0.22, F3 + 2.98, c + 0.3, F3 + 3.42, back + 0.36); }
  if (kind === 4) { k.use({ mat: 'fabric', tint: b.shutter }); for (let j = 0; j < 7; j++) { const x = s0 + 0.7 + j * 0.62; k.shape(f, [[x, EAVE - 0.75], [x + 0.2, EAVE - 1.15], [x + 0.4, EAVE - 0.75]], -0.2); } }
  if (on) {
    k.use(LAMP); k.box(f, c - 0.15, F3 + 3.0, -LOG + 0.1, c + 0.15, F3 + 3.3, -LOG + 0.4, 47);
    k.light(k.p(f, c, F3 + 2.6, -1.4), r.pick(['#ffc080', '#ffd0a0', '#ffb070', b.wash]), r.range(1.0, 1.8), 6.5);
  }
}

function midBay(k: Kit, f: HeroFrame, i: number, s0: number, s1: number, b: Bay) {
  const wall = plaster(b.wall), t = TENANTS[i], c = (s0 + s1) / 2;
  k.use(wall); k.box(f, s0, -0.4, -0.6, s0 + 0.6, G1, 0, 13);
  if (i === NB - 1) k.box(f, s1 - 0.6, -0.4, -0.6, s1, G1, 0, 13);
  k.box(f, s0, G1 - 0.45, -0.5, s1, F2, 0, 33);
  k.use({ mat: 'plaster', tint: '#cfc6b4', glow: 0.12, glowColor: t.warm }); k.flat(f, s0, s1, -WALK, 0, G1, true);
  k.pane(f, s0, 0, s1, G1 - 0.75, -WALK, { room: t.room, lit: 0.85, kelvin: 2700 + (i % 3) * 300, seed: 40 + i, bars: [4, 1], frame: [0.12, 0.08], frameColor: t.joinery });
  k.use(paint(t.board)); k.rect(f, s0, G1 - 0.75, s1, G1, -WALK);
  k.sign(f, c - 1.8, G1 - 0.62, c + 1.8, G1 - 0.14, -WALK + 0.03, t.name, t.ink, 1.1, t.font);
  k.use(GLAZED_TILE); k.quad(k.p(f, s0, G1 - 0.05, 1.05), k.p(f, s1, G1 - 0.05, 1.05), k.p(f, s1, F2 + 0.12, REC), k.p(f, s0, F2 + 0.12, REC));
  k.rect(f, s0, G1 - 0.22, s1, G1 - 0.05, 1.05);
  k.use(SOFFIT); k.flat(f, s0, s1, 0, 1.05, G1 - 0.15, true);

  const holes: Hole[] = [-1, 0, 1].map((j) => [c + j * 1.5 - 0.49, F2 + 0.55, c + j * 1.5 + 0.49, F2 + 3.05]);
  k.use(wall); k.wall(f, s0, F2, s1, F3, REC, holes);
  for (const o of holes) {
    k.pane(f, o[0], o[1], o[2], o[3], REC - 0.15, { room: roomOf(i), lit: b.lit * 0.8, kelvin: 2800, seed: 70 + i, bars: [2, 2], reflect: 0.5, tint: '#a8b4b8' });
    k.use(paint(b.shutter));
    k.quad(k.p(f, o[0] - 0.3, o[1], REC + 0.35), k.p(f, o[0], o[1], REC), k.p(f, o[0], o[3], REC), k.p(f, o[0] - 0.3, o[3], REC + 0.35));
    k.quad(k.p(f, o[2], o[1], REC), k.p(f, o[2] + 0.3, o[1], REC + 0.35), k.p(f, o[2] + 0.3, o[3], REC + 0.35), k.p(f, o[2], o[3], REC));
  }
  k.use(trimOf(b.accent)); k.box(f, s0, F3 - 0.35, REC, s1, F3, 0.1, 33);
  k.use(wall); k.box(f, s0, F3, -0.25, s1, F3 + 1.1, 0, 19);
  k.use(VENT); for (const j of [-1, 0, 1]) k.rect(f, c + 0.1 + j * 1.5 - 0.52, F3 + 0.38, c + 0.1 + j * 1.5 + 0.52, F3 + 0.8, 0.03);
  k.use(wall); k.box(f, s0, F3, -LOG, s0 + 0.4, roofAt(LOG) - 0.2, 0.05, 13);
  k.use(WHITE); k.rect(f, s0, F3, s1, roofAt(LOG), -LOG);
  const on = loggiaOn(i);
  for (const x of [c - 1.6, c + 0.5]) k.pane(f, x, F3 + 0.5, x + 1.2, F3 + 2.6, -LOG + 0.03, { room: 'restaurant', lit: on ? 0.6 : 0, kelvin: 2800, bars: [2, 1] });
  k.use(FLOOR); k.flat(f, s0, s1, -LOG, 0, F3);
  const y0 = roofAt(-0.8) - 0.14, y1 = roofAt(LOG) - 0.14;
  k.use(RAFTER_DECK); k.quad(k.p(f, s0, y1, -LOG), k.p(f, s1, y1, -LOG), k.p(f, s1, y0, 0.8), k.p(f, s0, y0, 0.8));
  k.use(paint(b.accent)); k.rect(f, s0, y0 - 0.08, s1, y0 + 0.18, 0.85);
}

function farBay(k: Kit, f: HeroFrame, i: number, s0: number, s1: number, b: Bay) {
  const t = TENANTS[i];
  k.pane(f, s0, 0, s1, G1, -0.8, { room: t.room, lit: 0.8, kelvin: 2800, seed: 40 + i, frame: [0.15, 0.05], frameColor: b.wall });
  k.use(GLAZED_TILE); k.rect(f, s0, G1 - 0.1, s1, F2 + 0.1, 0.3);
  k.use(plaster(b.wall)); k.rect(f, s0, F2, s1, F3 + 1.1, 0);
  k.pane(f, s0 + 0.4, F2 + 0.55, s1 - 0.4, F2 + 3.05, 0.05, { room: 'restaurant', lit: b.lit * 0.8, kelvin: 2800, cell: [1.5, 2.5], litShare: b.lit > 0 ? 0.8 : 0, frame: [0.4, 0], frameColor: b.shutter, bars: [2, 1] });
  k.use({ mat: 'plaster', tint: '#a8a49c' }); k.rect(f, s0, F3 + 1.1, s1, EAVE + 0.4, -1.2);
  if (loggiaOn(i)) k.pane(f, s0 + 1.2, F3 + 1.2, s1 - 1.2, F3 + 2.6, -1.15, { room: 'restaurant', lit: 0.6, kelvin: 2800 });
}
