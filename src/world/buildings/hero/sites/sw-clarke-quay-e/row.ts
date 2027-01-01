// The nine-bay riverfront row.
import type { Rng } from '../../../core/geom';
import type { HeroFrame, HeroSurface } from '../../api';
import { chalkBoard, fascia, festoon, menuStand, shopfront, terraceSet } from './ground';
import { GROUND } from './kit';
import type { Hole, Kit } from './kit';
import { BAYS, DARK_WOOD, FLOOR, GABLE, TENANTS, art, bulb, dark, hash, paint, plaster, trimOf, win, wood, worn } from './look';
import type { Bay } from './look';
import { cornice, downpipe, drape, pier, pilaster, spot, window } from './parts';
import { BW, DEPTH, EAVE, EAVE3, F2, F3, G1, LOG, NB, PITCH, RIDGE, ROW, WALK, gable } from './plan';
import { eaveLight, endWall, fin, range } from './roof';

export const tall = (i: number) => i >= 5 && i <= 7;
export const LOW = gable(EAVE, RIDGE), HIGH = gable(EAVE3, RIDGE);
const LAYOUT = [0, 1, 2, 0, 1, 0, 2, 1, 2];
const OPEN = [0.12, 0.3, 0.25, 0.15, 0.4, 0.2, 0.15, 0.3, 0.35];
const CLOSED = new Set(['3:1', '4:0', '6:1']);
const wins = (i: number): Hole[] => {
  const c = (i + 0.5) * BW, ww = 1.25, p = tall(i) ? 1.15 : 1.1, h0 = F2 + 0.35, h1 = F2 + (BAYS[i].arch ? 2.4 : 2.85);
  return [-1, 1].map((j) => [c + j * p - ww / 2, h0, c + j * p + ww / 2, h1]);
};
const holeOf = (o: Hole, arch: boolean): Hole => [o[0], o[1], o[2], o[3] + (arch ? (o[2] - o[0]) / 2 : 0)];

export function row(k: Kit) {
  const f = ROW.f;
  for (let i = 0; i < NB; i++) {
    const b = BAYS[i], s0 = i * BW, s1 = s0 + BW, P = tall(i) ? HIGH : LOW;
    if (k.lod === 0) nearBay(k, f, i, s0, s1, b, hash(i, 1));
    else if (k.lod === 1) midBay(k, f, i, s0, s1, b);
    else farBay(k, f, i, s0, s1, b);
    range(k, f, s0, s1, RIDGE, DEPTH, P, i, b.wall, 0.7, tall(i) && !k.far ? LOG : 0);
    if (i > 0 && i !== 5 && i !== 8) fin(k, f, s0, RIDGE, DEPTH, P, b.fin);
    if (k.near) eaveLight(k, f, s0 + BW / 2, P, tall(i) ? 1.4 : 1.1);
  }
  // exposed gable ends of the three-storey block
  endWall(k, f, 5 * BW, 0, RIDGE, DEPTH, EAVE - 0.3, HIGH, -1, GABLE, 0.4);
  endWall(k, f, 8 * BW, 0, RIDGE, DEPTH, EAVE - 0.3, HIGH, 1, { ...GABLE, glow: 0.34, glowColor: '#ff9c48', wash: [GROUND + EAVE + 1, 8] }, 0.4);
  fin(k, f, 5 * BW + 0.15, RIDGE, DEPTH, HIGH, '#d8d2bc', 0.42); fin(k, f, 8 * BW - 0.15, RIDGE, DEPTH, HIGH, '#d8d2bc', 0.42);
  clerestory(k, f);
  // rear party wall against the market
  k.use(plaster('#b8b0a0', 0.5));
  k.box(f, 0, -0.4, -DEPTH, 5 * BW, LOW(DEPTH), -DEPTH + 0.1, 2); k.box(f, 5 * BW, -0.4, -DEPTH, 8 * BW, HIGH(DEPTH), -DEPTH + 0.1, 2); k.box(f, 8 * BW, -0.4, -DEPTH, ROW.len, LOW(DEPTH), -DEPTH + 0.1, 2);
  if (!k.far) {
    k.use(FLOOR); k.flat(f, 0, ROW.len, -WALK, 0.3, 0.04);
    k.use(plaster(BAYS[0].wall)); k.side(f, 0.3, -0.3, G1, -WALK, 0, 1);
    k.use(plaster(BAYS[8].wall)); k.side(f, ROW.len - 0.3, -0.3, G1, -WALK, 0, -1);
  }
  if (k.near) {
    k.use({ mat: 'granite', tint: '#4e4c4a', wear: 0.5 }); k.flat(f, 0, ROW.len, 0.05, 0.3, 0.05);
    // light raking the west gable
    k.light(k.p(f, 5 * BW - 1.2, EAVE + 2.2, -3), '#ffc080', 0.6, 8);
  }
}

/** Raised clerestory over the blue third bay. */
function clerestory(k: Kit, f: HeroFrame) {
  const b = BAYS[2], s0 = 2 * BW + 0.2, s1 = 3 * BW - 0.2, q0 = 5.4, q1 = 11.2, top = LOW(q0) + 1.5, P = gable(top - PITCH * q0, RIDGE);
  const wall = plaster(b.wall, 0.35);
  k.use(wall); k.box(f, s0, LOW(q0) - 0.2, -q1, s1, top, -q0, 15);
  range(k, f, s0, s1, RIDGE, q1, P, 2, b.wall, -(q0 - 0.4), q0);
  endWall(k, f, s0, q0, RIDGE, q1, top, P, -1, wall, 0.4); endWall(k, f, s1, q0, RIDGE, q1, top, P, 1, wall, 0.4);
  fin(k, f, s0 + 0.15, RIDGE, q1, P, b.fin, 0.42, 0.3, q0 - 0.3); fin(k, f, s1 - 0.15, RIDGE, q1, P, b.fin, 0.42, 0.3, q0 - 0.3);
  if (k.near) {
    k.use(trimOf(b.wall)); cornice(k, f, s0, s1, top - 0.5, -q0, 0.8);
    for (const x of [s0 + 0.15, s1 - 0.15]) pilaster(k, f, x, 0.3, LOW(q0) - 0.1, top, -q0, wall, trimOf(b.wall));
    k.light(k.p(f, (s0 + s1) / 2, LOW(q0) + 0.4, -q0 + 0.8), '#ffc080', 0.7, 4, [-f.n[0] * 0.5, 1, -f.n[1] * 0.5], 1.0);
  }
}

function nearBay(k: Kit, f: HeroFrame, i: number, s0: number, s1: number, b: Bay, r: Rng) {
  const wall = plaster(b.wall, 0.25 + ((i * 7) % 5) * 0.05), trim = trimOf(b.wall), t = TENANTS[b.t], c = (s0 + s1) / 2, top = tall(i) ? F3 : EAVE;
  // ground floor
  pier(k, f, s0 + 0.28, 0.56, G1, -0.56, 0, wall, trim);
  if (i === NB - 1) pier(k, f, s1 - 0.28, 0.56, G1, -0.56, 0, wall, trim);
  k.use(wall); k.box(f, s0, G1, -0.45, s1, F2, 0, 33);
  k.use(trim); cornice(k, f, s0, s1, F2 - 0.3, 0, 0.9);
  k.use({ mat: 'plaster', tint: '#c8c0b0', glow: 0.1, glowColor: t.warm }); k.flat(f, s0, s1, -WALK, -0.45, G1, true);
  k.use(bulb(t.warm, 1.6)); k.flat(f, c - 0.12, c + 0.12, -1.3, -1.06, G1 - 0.02, true);
  k.light(k.p(f, c, G1 - 0.4, -1.2), t.warm, r.range(0.9, 1.3), 4.5);
  k.use(worn(wall, 0.55)); k.box(f, s0 - 0.2, -0.3, -WALK - 0.2, s0 + 0.3, G1, -WALK + 0.12, 13);
  if (i === NB - 1) k.box(f, s1 - 0.3, -0.3, -WALK - 0.2, s1, G1, -WALK + 0.12, 5);
  shopfront(k, f, s0 + 0.3, i === NB - 1 ? s1 - 0.3 : s1 - 0.2, G1, -WALK, 6.6, t, r, LAYOUT[i], worn(wall, 0.5));
  if (b.sign) fascia(k, f, c + 0.1, G1 + 0.04, 0, t, 2.3);
  if (i === 1) festoon(k, k.p(f, s0 + 0.6, G1 - 0.05, -0.5), k.p(f, s1, G1 - 0.05, -0.5), 0.35, 16, '#ffc070');
  if (i === 0) menuStand(k, f, s1 - 0.9, -0.9, 'lbox', -0.3);
  if (i === 3) chalkBoard(k, f, s0 + 1.2, -0.7);
  if (i === 3) menuStand(k, f, s1 - 0.8, -0.8, t.menu, 0.2);
  if (i === 5) { menuStand(k, f, s1 - 0.7, -0.6, t.menu, -0.2); }
  if (i === 8) menuStand(k, f, s0 + 1.2, -0.7, t.menu, 0.35);

  // upper storey
  const W = wins(i);
  k.use(wall); k.wall(f, s0, F2, s1, top, 0, W.map((o) => holeOf(o, b.arch)));
  pilaster(k, f, s0 + 0.2, 0.4, F2, top - 0.3, 0, wall, trim);
  if (i === NB - 1) pilaster(k, f, s1 - 0.2, 0.4, F2, top - 0.3, 0, wall, trim);
  k.use(trim); if (tall(i) || !b.arch) cornice(k, f, s0, s1, top - 0.4, 0, 0.7);
  const seed = r.int(1, 9999);
  W.forEach((o, j) => window(k, f, o[0], o[1], o[2], o[3], 0, wall, b.shutter, win(r, j && i === 4 ? 0 : b.lit, i < 5 ? 'home' : 'restaurant', seed), r,
    { open: OPEN[i], louvre: b.louvre, arch: b.arch, rail: true, trim: b.arch || i % 2 ? trim : undefined, closed: CLOSED.has(`${i}:${j}`), leaf: 0.55, rec: 0.22 }));
  if (i === 1 || i === 6) downpipe(k, f, s0 + 0.5, F2 + 0.1, tall(i) ? EAVE3 - 0.4 : EAVE - 0.4, 0.1, dark(b.wall, 0.95), 0.65);
  if (i === 2 || i === 8) spot(k, f, s0 + 0.2, F2 + 0.4, 0.12);
  if (tall(i)) loggia(k, f, i, s0, s1, b, wall, trim, r);
}

function loggia(k: Kit, f: HeroFrame, i: number, s0: number, s1: number, b: Bay, wall: HeroSurface, trim: HeroSurface, r: Rng) {
  const c = (s0 + s1) / 2, P = F3 + 1.05, last = i === 7, SHADE: HeroSurface = { mat: 'plaster', tint: '#7c7870', ao: 0.65 };
  k.use(trim); k.mould(f, s0, s1, [[0, F3 - 0.15], [0.1, F3 - 0.08], [0.1, F3 + 0.05], [0, F3 + 0.1]]);
  const slots: Hole[] = [-1, 0, 1].map((j) => [c + j * 1.45 - 0.5, F3 + 0.35, c + j * 1.45 + 0.5, F3 + 0.82]);
  k.use(wall); k.wall(f, s0, F3, s1, P, 0, slots);
  for (const o of slots) { k.use(wall); k.reveal(f, o[0], o[1], o[2], o[3], -0.22, 0); k.use({ mat: 'perforated', tint: '#5a5a54', scale: 2 }); k.rect(f, o[0], o[1], o[2], o[3], -0.12); }
  k.use(SHADE); k.box(f, s0, F3, -0.22, s1, P, -0.2, 2);
  k.use(trim); k.box(f, s0, P, -0.28, s1, P + 0.08, 0.06, 51);
  k.use(wall); k.bevel(f, s0, F3, -0.4, s0 + 0.4, EAVE3 - 0.1, 0.04, 0.04, 13);
  const cheek = (s: number, dir: number) => k.polyT([k.p(f, s, F3, -LOG), k.p(f, s, F3, -0.4), k.p(f, s, HIGH(0.4) - 0.1, -0.4), k.p(f, s, HIGH(LOG) - 0.1, -LOG)], [f.t[0] * dir, 0, f.t[1] * dir]);
  k.use(SHADE); cheek(s0 + 0.4, 1); if (i > 5) cheek(s0, -1);
  if (last) { k.use(wall); k.box(f, s1 - 0.4, F3, -0.4, s1, EAVE3 - 0.1, 0.04, 5); k.use(SHADE); cheek(s1 - 0.4, -1); }
  k.use({ mat: 'terracotta-floor', tint: '#9c6a52', wear: 0.35 }); k.flat(f, s0, s1, -LOG, -0.2, F3);
  const back = -LOG, doors: Hole[] = i === 6 ? [[c - 1.3, F3, c + 1.3, F3 + 2.7]] : [[c - 1.7, F3, c - 0.5, F3 + 2.6], [c + 0.5, F3, c + 1.7, F3 + 2.6]];
  k.use(SHADE); k.wall(f, s0, F3, s1, HIGH(LOG), back, doors);
  for (const o of doors) {
    k.use(SHADE); k.reveal(f, o[0], o[1], o[2], o[3], back - 0.2, back);
    k.pane(f, o[0], o[1], o[2], o[3], back - 0.2, win(r, i === 6 ? 0.35 : 0, 'restaurant'));
    k.use(wood('#4a3a30')); const m = (o[0] + o[2]) / 2;
    k.box(f, m - 0.04, o[1], back - 0.2, m + 0.04, o[3], back - 0.13, 13); k.box(f, o[0], o[3] - 0.55, back - 0.2, o[2], o[3] - 0.48, back - 0.13, 49);
  }
  k.use(trim); k.box(f, s0 + 0.4, HIGH(0.25) - 0.5, -0.37, s1, HIGH(0.25) - 0.2, -0.13, 35);
  if (i === 5) { drape(k, f, s0 + 0.5, c + 0.3, EAVE3 - 1.5, EAVE3 - 0.4, -0.45, '#cfc4ac', 0.025); k.use(DARK_WOOD); k.box(f, s0 + 0.5, EAVE3 - 1.55, -0.5, c + 0.3, EAVE3 - 1.5, -0.4, 51); }
  if (i === 6) { terraceSet(k, f, c, -1.3, 2, 0.2, F3); }
  if (i === 7) drape(k, f, s1 - 1.6, s1 - 0.5, F3 + 0.3, EAVE3 - 0.4, -0.5, '#b8b0a0');
}

function midBay(k: Kit, f: HeroFrame, i: number, s0: number, s1: number, b: Bay) {
  const wall = plaster(b.wall), t = TENANTS[b.t], c = (s0 + s1) / 2, top = tall(i) ? F3 : EAVE;
  k.use(wall); k.box(f, s0, -0.4, -0.56, s0 + 0.56, G1, 0, 13);
  if (i === NB - 1) k.box(f, s1 - 0.56, -0.4, -0.56, s1, G1, 0, 13);
  k.box(f, s0, G1, -0.45, s1, F2, 0, 33);
  k.use({ mat: 'plaster', tint: '#c8c0b0', glow: 0.1, glowColor: t.warm }); k.flat(f, s0, s1, -WALK, -0.45, G1, true);
  k.pane(f, s0, 0, s1, G1, -WALK, { room: t.room, lit: 0.9, kelvin: 2600 + (i % 3) * 200, seed: 40 + i, bars: [4, 1], frame: [0.1, 0.04], frameColor: t.joinery });
  if (b.sign) { k.use(art(t.key, 0.9)); k.rect(f, c - 1.05, G1 + 0.04, c + 1.25, G1 + 0.61, 0.05); }
  const W = wins(i);
  k.use(wall); k.wall(f, s0, F2, s1, top, 0, W.map((o) => holeOf(o, b.arch)));
  for (const o of W) {
    const h = holeOf(o, b.arch);
    k.pane(f, h[0], h[1], h[2], h[3], -0.15, { room: 'restaurant', lit: b.lit * 0.8, kelvin: 2800, seed: 70 + i, bars: [2, 2], reflect: 0.55, tint: '#a4b0b4' });
    if (b.arch) { k.use(wall); k.arch(f, o[0], o[2], o[3], (o[2] - o[0]) / 2, h[3], -0.15, 0, 4, false); }
    k.use(paint(b.shutter)); k.rect(f, o[0] - 0.55, o[1], o[0], o[3], 0.05); k.rect(f, o[2], o[1], o[2] + 0.55, o[3], 0.05);
  }
  k.use(trimOf(b.wall)); k.box(f, s0, top - 0.3, 0, s1, top - 0.1, 0.12, 33);
  if (tall(i)) {
    k.use(wall); k.box(f, s0, F3, -0.22, s1, F3 + 1.1, 0, 19);
    k.use(paint('#5a5a54')); for (const j of [-1, 0, 1]) k.rect(f, c + j * 1.45 - 0.5, F3 + 0.35, c + j * 1.45 + 0.5, F3 + 0.82, 0.03);
    k.use(wall); k.box(f, s0, F3, -LOG, s0 + 0.4, EAVE3, 0.04, 13);
    k.use(paint('#77736c')); k.rect(f, s0, F3, s1, HIGH(LOG), -LOG);
    k.pane(f, c - 1.5, F3 + 0.5, c + 1.5, F3 + 2.6, -LOG + 0.03, { room: 'restaurant', lit: i === 6 ? 0.35 : 0, kelvin: 2800, bars: [3, 1] });
  }
}

function farBay(k: Kit, f: HeroFrame, i: number, s0: number, s1: number, b: Bay) {
  const t = TENANTS[b.t], top = tall(i) ? F3 + 1.1 : EAVE;
  k.pane(f, s0, 0, s1, G1, -0.8, { room: t.room, lit: 0.85, kelvin: 2700, seed: 40 + i, frame: [0.15, 0.05], frameColor: b.wall });
  k.use(plaster(b.wall)); k.rect(f, s0, G1, s1, top, 0);
  k.pane(f, s0 + 0.4, F2 + 0.35, s1 - 0.4, F2 + 2.85, 0.05, { room: 'restaurant', lit: b.lit * 0.8, kelvin: 2800, cell: [2.3, 2.4], litShare: b.lit > 0 ? 0.8 : 0, frame: [0.45, 0], frameColor: b.shutter, bars: [2, 1] });
  if (tall(i)) {
    k.use({ mat: 'plaster', tint: '#6e6a64' }); k.rect(f, s0, top, s1, EAVE3 + 0.5, -1.2);
  }
}
