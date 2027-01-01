// Where each fitted piece stands behind the race barriers. `e` is metres outside the edge; side +1 is left.
import { FRAME, HALL, TERRACE } from '../../../landmarks/ocbc-centre/plan';
import { M, S, type V } from '../../../lookdev/stretch/dress/geo';
import { AT, fitHook } from '../../../lookdev/stretches/hokien/plan';
import type { Row } from '../../../vegetation/dense/verges/lay';
import { NAME, barRail, beacon, bikes, bin, blade, board, cabinet, cranked, crossBlades, discSign, flagpole, floodMast, globes, hydrant, mastArm, mirror, plateSign, post, signal, streetLight, stump, triSign, tubeRail } from './models';
import { cordylines } from './plants';
import { val, type Fit, type Num, type Side } from './site';
import { BRICK, GRANITE, TACTILE, along, bank, deck, fill, line, linkway, mound, planter, stairs, walkway } from './works';

const row = (f: string[], h: number, o: Partial<Row> = {}): Row => ({ f, h, ...o });
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
/** Yellow-green ornamental grass, fresh clipped green, and the dusty mauve of loropetalum. */
const GRASS: Partial<Row> = { hue: [2.0, 1.8, 0.55], mute: 0.35 }, GRASS2: Partial<Row> = { hue: [1.8, 1.7, 0.65], mute: 0.25 };
const FRESH: Partial<Row> = { hue: [1.05, 1.25, 1.05], mute: 0.1 };
const MAUVE: Partial<Row> = { hue: [1.15, 0.74, 1.08], mute: 0.9 }, WINE: Partial<Row> = { hue: [1.2, 0.6, 0.9], mute: 0.9 };
const DEEP: Partial<Row> = { hue: [0.95, 1.15, 0.95], mute: 0.1 };
const RAIL = 0x2c4a3a;

/** Sign facing drivers. */
const sign = (f: Fit, s: number, side: Side, e: number, y?: number, back = 30) => f.put(f.oncoming(f.near(s, side, e, 0.4), side, e, back, y), 0.3);
function stumps(f: Fit, s0: number, s1: number, side: Side, e: Num, y?: Num, gap = 1.6) {
  for (let s = s0; s <= s1 + 0.01; s += gap) { const q = val(e, s); if (f.free(s, side, q, 0.15)) stump(f, f.put(f.face(s, side, q, y === undefined ? undefined : val(y, s)), 0.15)); }
}
const rail = (f: Fit, s0: number, s1: number, side: Side, e: Num, y: Num, h = 1.05, hex = RAIL) => { barRail(f.in(), line(f, s0, s1, side, e, y), hex, h, f.hi ? 0.14 : 0.2); f.tally('railM', Math.round(s1 - s0)); };
const hand = (f: Fit, s0: number, s1: number, side: Side, e: Num, y: Num) => tubeRail(f.in(), line(f, s0, s1, side, e, y, 2), 1.0);
const plus = (y: Num, d: number): Num => (typeof y === 'number' ? y + d : (s) => y(s) + d);
const SLABS = { top: S.slabs, hex: 0xa8a59e, par: 3, wall: M.granite, wallHex: 0x9a978f, drop: 1.5 };

// ---------------------------------------------------------------- South Canal Road to South Bridge Road

/** South Canal Road and the turn into South Bridge Road, where the generic roadside gives way. Low beds lie behind the open railings. */
export function canal(f: Fit) {
  f.seed(60);
  const G = f.road(60), K = G + 0.4, W = G + 0.2;
  f.mask(88, 136, 1, -4, 14, ['signals']); f.mask(88, 136, -1, -4, 18, ['signals', 'signs']);

  // Taxi stop E04 behind the start crowd.
  plateSign(f, f.put(f.oncoming(30, 1, 5.6, 20), 0.3), 'taxi', 0.6, 0.84, 2.6, true);

  // Left past the start: ornamental grass, the surveyed advance sign and the flood masts
  // of the forecourt walk, where the onlookers stand (kartaview-1877563033).
  {
    const s0 = 40.5, s1 = 67.5, a = 1.0, b = 3.3, w = G + 0.8;
    f.claim(s0, s1, 1, a - 0.2, 10.5);
    const soil = planter(f, s0, s1, 1, a, b, K, { drop: 0.7 });
    f.bed(s0 + 0.2, s1 - 0.2, 1, a + 0.15, b - 0.1, soil, [
      row(['strap'], 1.15, { d: 1.5, ...GRASS }), row(['strap', 'trim', 'strap', 'ixora'], 1.15, { d: 1, drift: 3, ...GRASS2 }),
    ], { vary: 0.06, lead: true }, 0.2);
    deck(f, s0, s1, 1, b, 10, w, { ...SLABS, drop: 1.1 });
    hand(f, s0 + 0.3, s1 - 0.3, 1, b + 0.12, w);
    for (const s of [46, 62]) floodMast(f, f.put(f.face(s, 1, 7.2, w, 0.5), 0.3), 9, 1.1);
    // Advance direction sign of South Canal Road, surveyed at s 51.
    board(f, f.put(f.oncoming(52, 1, 2.1, 22, K), 0.8), 'advance', 2.8, 1.58, 2.7, 0.9);
    discSign(f, f.put(f.oncoming(63.5, 1, 1.5, 30, K), 0.3), 'either', 2.5, 0.38);
    f.crowd(s0, s1, 1, b + 0.5, 4, 0.05, w, 0.7);
  }
  // Left: a bed of yellow-green grass before flowering shrubs (kartaview-1880691225-f284), low enough for the
  // onlookers on the forecourt walk behind it to show.
  {
    const s0 = 68.5, s1 = 100, a = 1.0, b = (s: number) => 4.0 + 0.3 * Math.sin(s * 0.25), rise = 0.3, w = G + 1.0;
    f.claim(s0, s1, 1, a - 0.2, 10);
    const soil = planter(f, s0, s1, 1, a, b, K, { drop: 0.7 });
    f.bed(s0 + 0.2, s1 - 0.2, 1, a + 0.15, (s) => b(s) - 0.1, soil, [
      row(['strap'], 1.15, { d: 1.2, ...GRASS }), row(['strap', 'strap', 'trim'], 1.2, { d: 1, drift: 3, ...GRASS2 }),
      row(['shrub', 'ixora', 'shrub', 'pink'], 1.05, { d: 0.9, drift: 2 }),
    ], { vary: 0.08, lead: true }, rise);
    deck(f, s0, s1, 1, b, 10, w, { ...SLABS, drop: 1.3 });
    hand(f, s0 + 0.3, s1 - 0.3, 1, plus(b, 0.12), w);
    for (const s of [73, 89]) floodMast(f, f.put(f.face(s, 1, 7.8, w, 0.5), 0.3), 9, 1.1);
    f.crowd(s0, s1, 1, plus(b, 0.55), 3, 1.3, w, 0.7);
  }
  // The corner before One George Street: granite paving, grey stumps and the mast arm over the lanes.
  {
    const s0 = 100, s1 = 124, a = 0.6, y = G + 0.22;
    f.claim(s0, s1, 1, a, 9);
    deck(f, s0, s1, 1, a, 9, y, { ...SLABS, par: 3.6, drop: 0.6 });
    f.in().m(M.tile, TACTILE); fill(f, 104, 110, 1, a + 0.2, a + 0.8, y + 0.015);
    mastArm(f, f.put(f.oncoming(102, 1, 1.5, 40, y), 0.4), 1, 10, { H: 6.3, name: NAME.canal, k: 1.2, high: true });
    signal(f, f.put(f.square(116, 1, 1.7, y), 0.4), 1, { name: NAME.bridge });
    stumps(f, 104, 111, 1, 1.8, y); stumps(f, 117.5, 123, 1, 1.5, y);
    const soil = planter(f, 117, 124, 1, 2.6, 4.4, y + 0.4, { stone: GRANITE, mat: M.granite, drop: 0.6 });
    f.bed(117.2, 123.8, 1, 2.75, 4.3, soil, [row(['hedge'], 1.0)], { even: true });
    bin(f, f.put(f.face(111, 1, 5.5, y), 0.4));
    f.crowd(101, 115, 1, 2.7, 3, 0.3, y, 0.8);
    f.crowd(116, 123, 1, 5, 3, 0.05, y);
  }
  // Right, before the shophouses: the grass and shrubs of the median.
  {
    const s0 = 68, s1 = 83.5, a = 1.1, b = 3.0;
    f.claim(s0, s1, -1, a - 0.2, 3.6);
    const soil = planter(f, s0, s1, -1, a, b, K, { drop: 0.6 });
    f.bed(s0 + 0.2, s1 - 0.2, -1, a + 0.15, b - 0.1, soil, [row(['strap', 'strap', 'trim'], 1.15, { drift: 2, ...GRASS }), row(['shrub', 'trim'], 1.3, { drift: 2 })], { vary: 0.08 });
    signal(f, f.put(f.oncoming(80, -1, 1.8, 28, val(soil, 80)), 0.4), -1, { name: NAME.north, sign: 'noright', k: 1.2, y: 2.7 });
  }
  // Outside of the bend: brick-paved corner behind the chevron signs, mast arm and confirmation sign (mapillary-1879495866734109).
  {
    const s0 = 96, s1 = 127, a = 2.2, y = G + 0.25;
    f.claim(s0, s1, -1, a, 10);
    f.in().m(M['terracotta-floor'], BRICK); fill(f, s0, s1, -1, 0.4, a, W - 0.05);
    deck(f, s0, s1, -1, a, 10, y, { top: M['terracotta-floor'], hex: BRICK, drop: 0.6 });
    mastArm(f, f.put(f.oncoming(100, -1, 2.9, 40, y), 0.4), -1, 10, { H: 7.0, k: 1.25 });
    board(f, f.put(f.oncoming(113, -1, 4.3, 50, y), 0.9), 'confirm', 4.6, 2.0, 3.2, 0.6);
    signal(f, f.put(f.oncoming(122.5, -1, 3.2, 50, y), 0.4), -1, { name: NAME.bridge, k: 1.2 });
    stumps(f, 97, 126, -1, a + 0.4, y, 2);
    f.crowd(97, 126, -1, 4.6, 4, 0.08, y, 0.8);
  }
  // South Bridge Road. Left: a clipped hedge before the planting and young trees of One George Street.
  {
    f.claim(128, 145, 1, 0.6, 2.4);
    const soil = mound(f, 128, 145, 1, 1.0, 2.3, G + 0.22);
    f.bed(128.2, 144.8, 1, 1.1, 2.2, soil, [row(['hedge'], 1.0, FRESH)], { even: true });
    f.crowd(128, 145, 1, 2.7, 1, 0);
    f.clear.push({ s0: 150, s1: 182, side: 1, e0: 0.5, e1: 1.5 });
    f.mask(150, 182, 1, 0.5, 4);
    const s2 = mound(f, 150, 182, 1, 1.0, 2.1, G + 0.22);
    f.bed(150.2, 181.8, 1, 1.1, 2.0, s2, [row(['hedge'], 1.0, FRESH)], { even: true });
    hydrant(f, f.put(f.face(164, 1, 1.3, G + 0.45), 0.4));
    discSign(f, f.put(f.oncoming(170, 1, 1.4, 26, G + 0.2), 0.3), 'nowalk', 2.7, 0.32, 'arrow');
  }
  // Right: one continuous clipped hedge and the footpath under the big trees (mapillary-1176588048209382).
  {
    const s0 = 127.5, s1 = 182, a = 1.2, b = 2.6, c = 5.4, w = G + 0.3;
    f.claim(s0, s1, -1, 0.6, c);
    const soil = mound(f, s0, s1, -1, a, b, G + 0.12);
    // Lower around the chevron sign.
    f.bed(s0 + 0.2, 136.5, -1, a + 0.1, b - 0.1, soil, [row(['hedge'], 0.85, FRESH)], { even: true });
    f.bed(136.5, s1 - 0.2, -1, a + 0.1, b - 0.1, soil, [row(['hedge'], 1.1, FRESH)], { even: true });
    deck(f, s0, s1, -1, b, c, w, { top: M['terracotta-floor'], hex: 0x9a5e4a, drop: 0.6 });
    const back = mound(f, 138, 164, -1, c, c + 1.4, G + 0.1);
    f.bed(138.2, 163.8, -1, c + 0.1, c + 1.3, back, [row(['hedge', 'trim', 'hedge', 'shrub'], 1.4, { drift: 2, ...DEEP })], { vary: 0.08 });
    f.crowd(s0, s1, -1, b + 0.6, 3, 0.3, w, 0.75);
    discSign(f, f.put(f.oncoming(174, -1, 1.8, 28, G + 0.1), 0.3), 'nowalk', 2.7, 0.32, 'arrow');
  }
}

// ---------------------------------------------------------------- Pickering Street beside the crest

/** The Pickering Street crossing. Beside the raised deck the footways ride up with it (mapillary-2079872862703140). */
export function crest(f: Fit) {
  f.seed(200);
  const G = f.road(170);
  for (const side of [1, -1] as const) f.mask(200, 262, side, -4, 14, ['signals', 'furniture', 'signs']);
  const lift = (k: number) => (s: number) => { const t = clamp((s - 184) / 10, 0, 1); return Math.max(G + 0.3, f.road(s) + k * t + 0.3 * (1 - t)); };
  const a = 0.75, drop = 3.8, c0 = 198;
  const y = lift(0.7), w = lift(1.15), hi = lift(1.75), lo = lift(0.95);
  /** Height on a corner that climbs away from the road. */
  const on = (b: number, e: number) => (s: number) => lo(s) + ((hi(s) - lo(s)) * (e - a)) / (b - a);

  // Right: a short hedge, the brick footpath, then the open brick corner with stumps and the cranked column.
  {
    const b = 5.4;
    f.claim(183, 224, -1, a, b);
    const soil = planter(f, 183, c0, -1, a, 2.2, y, { drop });
    f.bed(183.2, c0 - 0.2, -1, a + 0.15, 2.1, soil, [row(['hedge'], 0.95)], { even: true });
    bank(f, 183, c0, -1, 2.2, b, w, plus(w, 0.5), { top: M['terracotta-floor'], hex: BRICK, drop });
    bank(f, c0, 224, -1, a, b, lo, hi, { top: M['terracotta-floor'], hex: BRICK, drop });
    bank(f, c0 + 4, 222, -1, a + 0.1, a + 0.8, plus(on(b, a + 0.1), 0.02), plus(on(b, a + 0.8), 0.02), { top: M.tile, hex: TACTILE, drop: 0.05 });
    // Shrubs along the back of the corner, before the trees that stand below it.
    const back = planter(f, c0, 214, -1, b, b + 1.5, plus(hi, 0.2), { drop });
    f.clear.push({ s0: c0, s1: 214, side: -1, e0: b, e1: b + 1.5 });
    f.bed(c0 + 0.2, 213.8, -1, b + 0.15, b + 1.4, back, [row(['shrub', 'trim'], 1.2, { drift: 2 })], { vary: 0.1 });
    const cs = c0 + 5;
    cranked(f, f.put(f.oncoming(cs, -1, 2.2, 30, on(b, 2.2)(cs)), 0.5), -1, NAME.bridge, 2.5, 1.05);
    stumps(f, c0 + 0.8, cs - 1.2, -1, 1.7, on(b, 1.7)); stumps(f, cs + 1.6, 223, -1, 1.7, on(b, 1.7), 1.7);
    signal(f, f.put(f.oncoming(219, -1, 2.8, 35, on(b, 2.8)(219)), 0.4), -1, { sign: 'noentry', k: 1.15 });
    bikes(f, f.put(f.face(c0 + 10, -1, 4.3, on(b, 4.3)(c0 + 10)), 2.0), 5);
    cabinet(f, f.put(f.face(213, -1, 4.6, on(b, 4.6)(213), 0.6), 0.8), 1.1, 1.3, 0.55, 0xa8aaa6, true);
    streetLight(f, f.put(f.face(192, -1, 2.6, w(192)), 0.3), 9.5, 3.6);
    f.crowd(188, c0, -1, 3.2, 2, 0.25, plus(w, 0.12), 0.8);
    f.crowd(c0 + 13, 223, -1, 3.6, 2, 0.2, on(b, 3.9));
    f.crowd(c0 + 6, c0 + 13, -1, 2.8, 1, 0.3, on(b, 2.8));
  }
  // Left: hedge, the surveyed railing and the footpath, opening to a paved corner with stumps.
  {
    const b = 4.8, l0 = c0 + 4;
    f.claim(183, 223, 1, a, b);
    const sl = planter(f, 183, l0, 1, a, 2.3, y, { drop });
    f.bed(183.2, l0 - 0.2, 1, a + 0.15, 2.2, sl, [row(['hedge', 'trim'], 1.0, { drift: 3, ...FRESH })], { even: true });
    deck(f, 183, l0, 1, 2.3, 4.6, w, { drop });
    rail(f, 184, l0 - 0.2, 1, 2.4, w, 1.0);
    bank(f, l0, 223, 1, a, b, lo, hi, { top: S.slabs, hex: 0xa8a59e, par: 3, drop });
    bank(f, l0 + 4, 221, 1, a + 0.1, a + 0.8, plus(on(b, a + 0.1), 0.02), plus(on(b, a + 0.8), 0.02), { top: M.tile, hex: TACTILE, drop: 0.05 });
    const cs = l0 + 5;
    mastArm(f, f.put(f.oncoming(cs, 1, 2.4, 30, on(b, 2.4)(cs)), 0.4), 1, 8, { H: 5.8, k: 1.0, low: 2.2, name: NAME.pickering, high: true });
    stumps(f, l0 + 0.8, cs - 1.2, 1, 1.7, on(b, 1.7)); stumps(f, cs + 1.6, 222, 1, 1.7, on(b, 1.7), 1.7);
    f.crowd(192, l0, 1, 2.95, 2, 0.2, w, 0.8);
    f.crowd(l0 + 1, 222, 1, 3.7, 2, 0.15, on(b, 4.0), 0.6);
  }
  // Far corners of the crossing, each lined with stumps.
  const Y = G + 0.45;
  for (const side of [1, -1] as const) {
    f.claim(238.5, 247.6, side, 0.9, 7);
    deck(f, 238.5, 247.6, side, 0.9, 7, Y, side > 0 ? { ...SLABS, hex: 0xb4b0a8 } : { top: M['terracotta-floor'], hex: BRICK });
    f.in().m(M.tile, TACTILE); fill(f, 238.7, 244, side, 1.0, 1.7, Y + 0.015);
    stumps(f, 239.2, 247, side, 2.0, Y, 1.5);
    f.crowd(241, 247.5, side, 4.0, 2, 0.25, Y);
  }
  mastArm(f, f.put(f.oncoming(245.5, 1, 2.7, 30, Y), 0.4), 1, 8.5, { H: 6.3, k: 1.15, name: NAME.upper, high: true });
  signal(f, f.put(f.oncoming(245, -1, 2.8, 30, Y), 0.4), -1, { name: NAME.bridge, sign: 'noentry', k: 1.3, y: 2.5 });
  bin(f, f.put(f.face(242, 1, 3.4, Y), 0.4));
}

// ---------------------------------------------------------------- Upper Hokien Street

/** The stretch's own ground: the corner past Pickering Street and the approach to the linkway at Chinatown Point. */
export function hokien(f: Fit) {
  f.seed(450);
  const G = f.road(460), Y = G + 0.17;
  const ti = (s0: number, s1: number, e: Num, y: number, h: number, gap = 0.8) => cordylines(f, s0, s1, 1, e, y, h, gap);

  // Past Pickering Street: the surveyed railings, the bus lane sign and a walled bed behind the crowd.
  rail(f, 250, 268, 1, 3.3, Y, 1.1);
  board(f, f.put(f.oncoming(264, 1, 4.0, 20), 0.6), 'buslane', 1.5, 1.5, 2.6, 0.6);
  {
    const soil = planter(f, 249, 270, -1, 3.2, 6.0, Y + 1.05, { drop: 1.5 });
    f.bed(249.2, 269.8, -1, 3.5, 5.9, soil, [row(['strap', 'trim'], 1.2, { drift: 2, ...GRASS2 }), row(['shrub', 'palm', 'shrub'], 1.9, { drift: 2 })], { vary: 0.12 });
    rail(f, 249.2, 269.8, -1, 3.32, Y + 1.05, 1.0);
  }
  // Inside of the turn into Upper Hokien Street: the lush bed on its banded kerb (mapillary-1682555356785225).
  {
    f.busyGround.push({ s0: 270, s1: 288, side: -1, e0: 0.5, e1: 5 });
    const soil = planter(f, 270.5, 287, -1, 0.8, 4.2, Y + 0.55, { bands: true });
    f.bed(270.7, 286.8, -1, 1.0, 4.1, soil, [row(['strap', 'trim'], 1.25, { drift: 2, ...GRASS2 }), row(['shrub', 'strap', 'shrub'], 1.7, { drift: 2, ...FRESH }), row(['shrub', 'palm'], 2.0, { drift: 2 })], { vary: 0.12 }, 0.4);
    f.crowd(270, 288, -1, 4.7, 3, 0.1);
    f.crowd(288, 296, -1, 3.2, 2, 0);
  }

  // Left: dusty mauve shrubs under crowns of cordyline, then a clipped green hedge (kartaview-1877555369-f299).
  mirror(f, f.put(f.oncoming(442.5, -1, 2.9, 16), 0.3), 3.0);
  globes(f, f.put(f.face(448, 1, 2.6, Y + 0.35), 0.3), 4.0);
  globes(f, f.put(f.face(456.5, 1, 2.7, Y + 0.35), 0.3), 4.0);
  globes(f, f.put(f.face(490, 1, 2.3, Y + 0.3), 0.3));
  const g0 = 459.5;
  {
    const s0 = 442.8, s1 = 456.5, y = Y + 0.45, back = 3.0;
    f.busyGround.push({ s0: s0 - 1, s1: g0, side: 1, e0: 0.5, e1: 6 });
    const soil = planter(f, s0, s1, 1, 0.7, back, y, { stone: 0x77746f, mat: M.granite, len: 1.2 });
    f.bed(s0 + 0.15, s1 - 0.1, 1, 0.85, back - 0.1, soil, [row(['trim', 'shrub'], 1.15, { drift: 2, ...MAUVE }), row(['shrub'], 1.25, { ...WINE })], { vary: 0.08 });
    ti(s0 + 0.5, s1 - 0.4, 1.85, y + 0.35, 1.4, 0.75);
    ti(s0 + 0.9, s1 - 0.4, 2.55, y + 0.45, 1.65, 0.8);
    const s2 = planter(f, s1, g0, 1, 0.7, back, Y + 0.35, { bands: true });
    f.bed(s1 + 0.1, g0 - 0.1, 1, 0.85, back - 0.1, s2, [row(['hedge'], 1.0, FRESH), row(['shrub'], 1.15, WINE)], { even: true });
    ti(s1 + 0.5, g0 - 0.4, 2.5, Y + 0.6, 1.55, 0.9);
  }
  // The covered walkway from the beds to the crossing. Onlookers keep the barrier at its near end.
  {
    const s0 = 462.5, s1 = 479.3, h0 = 467.5;
    plateSign(f, f.put(f.oncoming(g0 - 0.5, 1, 1.3, 25, Y + 0.3), 0.3), 'park', 0.5, 1.0, 2.0);
    f.busyGround.push({ s0: g0, s1, side: 1, e0: 0.5, e1: 3.4 });
    const soil = planter(f, h0, 474, 1, 0.62, 1.55, Y + 0.32, { bands: true });
    f.bed(h0 + 0.1, 473.9, 1, 0.7, 1.5, soil, [row(['hedge'], 1.0, FRESH)], { even: true });
    hand(f, h0 + 0.2, 473.8, 1, 1.65, Y + 0.15);
    const [F, L] = along(f, s0, s1, 1, 3.6, Y);
    walkway(f, F, L, 0, 3.0, 3.5, { rise: 0.25, bay: 5.5 });
    f.in().m(M.granite, 0x8e8c88); fill(f, g0, s1, 1, 0.6, 3.4, Y + 0.03);
    f.crowd(g0, h0, 1, 1.0, 3, 0.3, Y + 0.03, 0.7);
    f.crowd(h0, 474, 1, 2.05, 2, 0.3, Y + 0.03, 0.7);
    f.crowd(474, 479, 1, 1.9, 2, 0.2, Y + 0.03, 0.7);
  }
  // The linkway itself.
  const hw = f.route.hw(AT.link);
  linkway(f, f.route.across(AT.link), -(hw + 1.3), hw + 1.0, 0.17, !fitHook.bare);
  for (const side of [1, -1] as const) {
    beacon(f, f.put(f.oncoming(AT.zebra - 3.0, side, 0.95, 30), 0.3), side);
    f.in().m(M.tile, TACTILE); fill(f, AT.zebra, AT.zebra + AT.zebraLen, side, 0.62, 1.25, Y + 0.04);
  }
  // Past the crossing.
  {
    f.busyGround.push({ s0: 484.5, s1: 494, side: 1, e0: 0.5, e1: 3.3 });
    const soil = planter(f, 484.8, 493.8, 1, 0.7, 3.0, Y + 0.4, { stone: 0x77746f, mat: M.granite, len: 1.2 });
    f.bed(484.9, 493.7, 1, 0.85, 2.9, soil, [row(['trim'], 1.15, MAUVE), row(['shrub'], 1.35, WINE)], { vary: 0.08 });
    ti(485.2, 493.4, 1.7, Y + 0.7, 1.45, 0.75); ti(485.6, 493.4, 2.45, Y + 0.8, 1.65, 0.8);
    stumps(f, 494.5, 499, 1, 1.0, undefined, 1.5);
  }
  // Right: a raised bed behind the crowd, shrubs under the trees, the short link into the podium and a black railing beyond.
  {
    f.busyGround.push({ s0: 440, s1: 454, side: -1, e0: 3.0, e1: 5 });
    const r0 = planter(f, 440, 453, -1, 3.2, 4.8, Y + 0.85, { drop: 1.2 });
    f.bed(440.2, 452.8, -1, 3.35, 4.7, r0, [row(['hedge', 'trim'], 1.2, { drift: 2, ...FRESH })], { even: true });
    f.busyGround.push({ s0: 462.5, s1: 472, side: -1, e0: 0.5, e1: 2.8 });
    const soil = planter(f, 462.8, 471.5, -1, 0.7, 2.6, Y + 0.3, { bands: true });
    f.bed(463, 471.3, -1, 0.85, 2.5, soil, [row(['hedge'], 1.05, FRESH), row(['shrub', 'strap'], 1.4, { drift: 1 })], { vary: 0.1 });
    const [F, L] = along(f, 484.6, 489, -1, 4.2, Y);
    walkway(f, F, L, 0, 2.8, 3.25, { rise: 0.3, back: false, posts: [0.4, L - 0.4] });
    // Control cabinet beside the back column (kartaview-1877555417-f331).
    cabinet(f, f.put(f.oncoming(487.6, -1, 2.3, 25), 0.8), 1.0, 1.3, 0.55, 0xa8aaa6, true);
    f.busyGround.push({ s0: 488.8, s1: 511, side: -1, e0: 0.5, e1: 3.2 });
    const s2 = planter(f, 489, 510.5, -1, 0.7, 3.0, Y + 0.32, { bands: true });
    f.bed(489.2, 510.3, -1, 1.1, 2.9, s2, [row(['hedge', 'trim'], 1.1, { drift: 2, ...FRESH }), row(['shrub', 'strap'], 1.4, { drift: 2 })], { vary: 0.1 });
    rail(f, 489.2, 510.5, -1, 0.95, Y + 0.32, 1.15, 0x26282a);
    signal(f, f.put(f.oncoming(512, -1, 2.4, 30), 0.4), -1, { name: NAME.hokien, sign: 'noentry', k: 1.1 });
  }
  // Parties beside the service lane and the drive opposite, so the crowd stays as full as before.
  f.crowd(434, 441.8, 1, 2.6, 3, 0.4);
  f.crowd(440, 455, -1, 2.8, 1, 0.1);
  f.crowd(455, 462.5, -1, 1.1, 2, 0.3, undefined, 0.8);
  f.crowd(472.5, 479, -1, 2.0, 2, 0.15); f.crowd(481, 484, -1, 2.4, 1, 0);
  f.crowd(481, 484.5, 1, 2.5, 1, 0); f.crowd(485, 493.5, 1, 3.6, 2, 0.15, undefined, 0.7);
  f.crowd(494, 499, 1, 3.0, 2, 0);
}

// ---------------------------------------------------------------- Past OCBC Centre

const OC = Math.cos(FRAME.rotationY), OK = Math.sin(FRAME.rotationY);
/** Metres from the left edge to a line of OCBC Centre's plan. */
function ocbc(f: Fit, s: number, z: number) {
  const loc = (p: V) => (p[0] - FRAME.origin[0]) * OK + (p[2] - FRAME.origin[2]) * OC;
  const a = loc(f.route.out(s, 1, 0)), b = loc(f.route.out(s, 1, 1));
  return (z - a) / Math.max(0.2, b - a);
}
/** Point of OCBC Centre's plan at height `h` above its ground. */
const onPlan = (x: number, z: number, h: number): V => [FRAME.origin[0] + x * OC + z * OK, FRAME.origin[1] + h, FRAME.origin[2] - x * OK + z * OC];

export function chulia(f: Fit) {
  f.seed(1950);
  const G = f.road(1950);
  const foot = (s: number) => ocbc(f, s, TERRACE.z - 2.6);

  hydrant(f, f.put(f.face(f.near(1893, 1, 2.0), 1, 2.0), 0.4));
  // Granite planters and steel handrails along the forecourt before the tower (kartaview-1877589801-f73).
  for (const [s0, s1] of [[1906, 1933], [1938.5, 1952]] as const) {
    const top = G + 0.75;
    f.claim(s0, s1, 1, 0.7, 5.4);
    const soil = planter(f, s0, s1, 1, 1.1, 2.7, G + 0.55, { stone: 0xc4c0b8, mat: M.granite, len: 1.5, drop: 0.9 });
    f.bed(s0 + 0.2, s1 - 0.2, 1, 1.25, 2.6, soil, [row(['trim', 'hedge'], 0.95, { drift: 2, ...FRESH })], { even: true });
    deck(f, s0, s1, 1, 2.7, 5.3, top, { ...SLABS, wallHex: 0xc0bcb4, drop: 1.1 });
    hand(f, s0 + 0.2, s1 - 0.2, 1, 2.85, top);
    f.crowd(s0, s1, 1, 3.3, 2, 0.25, top, 0.8);
  }
  // Dark green railing behind a narrow shrub bed along the wall opposite (kartaview-1877589913-f41).
  {
    const s0 = 1924, s1 = 1954, top = G + 0.8;
    f.claim(s0, s1, -1, 0.6, 5.4);
    const soil = planter(f, s0, s1, -1, 1.0, 2.2, G + 0.4, { drop: 0.7 });
    f.bed(s0 + 0.2, s1 - 0.2, -1, 1.15, 2.05, soil, [row(['shrub', 'trim'], 0.95, { drift: 2, ...FRESH })], { vary: 0.1 });
    deck(f, s0, s1, -1, 2.2, 5.4, top, { top: M['terracotta-floor'], hex: BRICK, drop: 1.1 });
    rail(f, s0 + 0.2, s1 - 0.2, -1, 2.3, top, 1.05);
    f.crowd(s0, s1, -1, 2.8, 3, 0.1, top, 0.7);
  }

  // One continuous hedge before the tower, trimmed below the corner signs (kartaview-1877562937-f260).
  f.clear.push({ s0: 1952, s1: 2058, side: 1, e0: 0.5, e1: 9 });
  f.mask(1952, 2010, 1, 0.5, 8);
  f.busyGround.push({ s0: 1952, s1: 2010, side: 1, e0: 0.5, e1: 20 });
  const a = 1.0, y = G + 0.3, boards = [1957.2, 1972, 1986.8];
  const hedge = (s0: number, s1: number, b: Num, h: number) => {
    const soil = planter(f, s0, s1, 1, a, b, y, { stone: 0x9c9992, mat: M.granite, len: 2, drop: 0.6 });
    // Runs between the signs carry the full height.
    const cuts = [s0, ...boards.flatMap((q) => [q - 2.4, q + 2.4]).filter((q) => q > s0 + 1.2 && q < s1 - 1.2), s1];
    for (let i = 0; i + 1 < cuts.length; i++) {
      const u = cuts[i]!, v = cuts[i + 1]!, low = boards.some((q) => Math.abs(q - (u + v) / 2) < 2.5);
      f.bed(u, v, 1, a + 0.15, plus(b, -0.1), soil, [row(['trim', 'shrub', 'trim'], low ? Math.min(h, 0.8) : h, { drift: 2, ...FRESH })], { vary: 0.08, floor: 'none' });
    }
  };
  {
    const s0 = 1966, s1 = 1985, b = 2.3, base = G + 0.6;
    const pale = { top: M.concrete, hex: 0xd8d5ce, wall: M.concrete, wallHex: 0xb4b1aa, drop: 2.8 };
    hedge(1952, s0, 2.8, 1.35);
    deck(f, 1952, s0, 1, 2.8, 5.6, base, { ...SLABS, drop: 0.8 });
    f.crowd(1953, s0, 1, 3.3, 3, 0.1, base); f.crowd(1956, s0, 1, 6.1, 3, 0, G + 0.13);
    // Before the entrance a lower hedge lets the wide granite steps show.
    hedge(s0, s1, b, 0.8);
    deck(f, s0, s1, 1, b, b + 0.6, base, pale);
    const [top, head] = stairs(f, s0, s1, 1, b + 0.6, base, 7, 0.21, 0.5, [s0 + 3, (s0 + s1) / 2 + 1, s1 - 4]);
    deck(f, s0, s1, 1, top, top + 2.6, head, pale);
    f.crowd(s0, s0 + 4, 1, top + 1.4, 2, 0, head, 0.8); f.crowd(s1 - 4, s1, 1, top + 1.4, 2, 0, head, 0.8);
    hedge(s1, 2009, (s) => Math.max(2.4, Math.min(3.4, foot(s) - 0.1)), 1.5);
    // Paving between the hedge and the foot of the tower's own steps.
    f.in().m(S.slabs, 0xa8a59e, 0, 3.6); fill(f, 1956, 1982, 1, 2.6, (s) => Math.max(3.1, Math.min(24, foot(s) + 0.2)), G + 0.13);
    const look = f.route.p(1962, 0);
    for (let k = 0; k < 2; k++) for (let x = 14 + k * 0.4; x < 40; x += f.rng.r(0.7, 1.1)) {
      const [px, py, pz] = onPlan(x, TERRACE.z + 0.6 + k * 0.8 + f.rng.r(0, 0.2), HALL.floor);
      f.spots.push({ x: px, y: py, z: pz, h: Math.atan2(-(look[0] - px), -(look[2] - pz)) + f.rng.r(-0.4, 0.4), s: 1975, side: 1, own: false });
    }
    flagpole(f, f.put(f.face(1966, 1, 11, G + 0.13), 0.4), 13);
  }
  // Crossed name blades over the turn-right roundel, and the no-waiting sign beside them (kartaview-1877562937-f165).
  crossBlades(f, f.put(f.oncoming(1981, 1, 1.9, 26, G + 0.25), 0.4), NAME.canal, NAME.chulia, 'right', 2.9);
  discSign(f, f.put(f.oncoming(1990.5, 1, 1.9, 32, G + 0.25), 0.3), 'nowait', 3.2, 0.42);
  discSign(f, f.put(f.oncoming(1996, 1, 1.8, 40, G + 0.2), 0.3), 'either', 2.9, 0.42);
  streetLight(f, f.put(f.face(2001, 1, 2.4, G + 0.2), 0.3), 10, 3.4);

  // Loose shrubs past the gantry (kartaview-1880690905-f298).
  {
    const s0 = 2015, s1 = 2056, top = G + 0.22;
    f.claim(s0, s1, 1, 0.8, 6);
    const soil = mound(f, s0, s1, 1, 1.0, 6, top, 0.3);
    f.bed(s0 + 0.2, s1 - 0.2, 1, 1.1, 5.9, soil, [row(['trim', 'shrub', 'trim'], 1.2, { drift: 2, ...FRESH }), row(['shrub', 'trim', 'shrub'], 1.6, { drift: 2, ...FRESH }), row(['shrub', 'strap', 'shrub'], 1.9, { drift: 2 })], { vary: 0.15, lead: true }, 0.3);
    f.claim(2079, 2085, 1, 0.8, 5.2);
    const s2 = mound(f, 2079, 2085, 1, 1.0, 5.2, top);
    f.bed(2079.2, 2084.8, 1, 1.1, 5.1, s2, [row(['trim', 'strap', 'trim'], 1.15, { drift: 2, ...FRESH }), row(['shrub', 'strap', 'shrub', 'palm'], 1.7, { drift: 2 })], { vary: 0.15 });
  }
  streetLight(f, f.put(f.face(2040, 1, 2.2, G + 0.2), 0.3), 10, 4);
  discSign(f, f.put(f.oncoming(2044, 1, 1.8, 20, G + 0.2), 0.3), 'nowait', 3.0, 0.4);
  beacon(f, f.put(f.oncoming(2054.5, 1, 1.8, 30, G + 0.2), 0.3), 1);
  // Paved crossing mouth with stumps and the surveyed name blade.
  {
    const s0 = 2056, s1 = 2065.5, top = G + 0.22;
    f.claim(s0, s1, 1, 0.6, 8);
    deck(f, s0, s1, 1, 0.6, 8, top, { ...SLABS, drop: 0.6 });
    f.in().m(M.tile, TACTILE); fill(f, 2058, 2063, 1, 0.8, 1.5, top + 0.015);
    stumps(f, 2057, 2065, 1, 1.9, top, 1.6);
    const g = f.put(f.oncoming(2062, 1, 3.0, 30, top), 0.3);
    post(g, 0, -0.07, 3.6, 0.05); blade(f, g, NAME.canal, 3.1, 1.9, 0, 0.02);
    f.crowd(s0, s1, 1, 3.8, 2, 0.2, top);
  }

  // Inside of the bend: give way, then a shrub bed before a dark green railing and the brick footpath (kartaview-1877589913-f41).
  triSign(f, sign(f, 1977, -1, 1.6, G + 0.2, 27), 'giveway', 2.8, true);
  {
    const s0 = 1972, s1 = 1997, b = 2.6, h = G + 0.35;
    f.claim(s0, s1, -1, 0.7, 6.4);
    const soil = planter(f, s0, s1, -1, a, b, h, { drop: 0.6 });
    f.bed(s0 + 0.2, s1 - 0.2, -1, a + 0.15, b - 0.25, soil, [row(['shrub', 'trim'], 1.1, { drift: 2 })], { vary: 0.1 });
    deck(f, s0, s1, -1, b, 6.4, h + 0.1, { top: M['terracotta-floor'], hex: BRICK, drop: 0.7 });
    rail(f, s0 + 0.2, s1 - 0.2, -1, b + 0.1, h + 0.1, 1.2);
    const g = f.put(f.oncoming(1988, -1, 3.0, 34, h + 0.1), 0.3);
    post(g, 0, -0.07, 3.7, 0.05); blade(f, g, NAME.canal, 3.2, 1.9, 0, 0.02);
    f.crowd(s0, s1, -1, 3.4, 3, 0.12, h + 0.1);
  }
  // Stop 05009 opposite the tower keeps its shelter; its signs are the surveyed ones.
  plateSign(f, sign(f, 2040, -1, 5.6, undefined, 30), 'uturn', 0.75, 0.75, 2.8);
  discSign(f, sign(f, 2062, -1, 2.2), 'left', 2.8);
}
