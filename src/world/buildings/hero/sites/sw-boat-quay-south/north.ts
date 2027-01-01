// 64-67 Boat Quay: two deco fronts either side of a pair of balconied houses.
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { shop } from './ground';
import type { Hole, Kit } from './kit';
import { body } from './lot';
import type { Lot, P2 } from './lot';
import { C, joinery, lamp, lime, M, paint, plaster, S, vary, wood } from './look';
import { awning, balusters, blade, cctv, dim, disc, facade, ledge, panel, pipe, room, roundel, streaks, variant, vent } from './parts';
import type { Win } from './parts';
import { stool } from './props';
import { back, mass, terrace } from './rear';
import { bays } from './south';

const G = { top: 3.4, fascia: 4.05, recess: 2.2 };

/** Flat-fronted house with pitched roofs behind its parapet. */
function decoMass(k: Kit, L: Lot, top: number, wall: HeroSurface, side: HeroSurface, tile: Hex, prof: P2[], rear: number, stainL: number) {
  const deck = prof[0][1], end = L.depth + 0.05;
  body(k, L, { prof: [...prof, [end, rear]], wall, side, tile, fire: 0.3, noFront: true, noRear: true, eave: 0, stainL });
  k.use(wall); k.box(L.f, 0, deck, -0.25, L.w, top, 0, 18);
  k.use(side); k.rect(L.left, L.onL(1.6), deck - 0.05, L.onL(0), top); k.rect(L.right, 0, deck - 0.05, L.onR(1.6), top);
  ledge(k, L.f, 0, L.w, top, top + 0.12, -0.28, 0.06, vary(wall, 1.02));
  back(k, L, rear + 0.05);
}

/** Row of narrow vertical lights in a heavy white surround, with an optional vent row above. */
function lights(k: Kit, f: HeroFrame, [s0, h0, s1, h1]: Hole, n: number, fr: HeroSurface, vents = 0) {
  const top = h1 + vents, p = (s1 - s0) / n;
  if (vents && !k.far) {
    k.use(fr); k.rect(f, s0 - 0.14, h1, s1 + 0.14, top, k.near ? 0.02 : 0.04);
    k.use(M.void); for (let i = 0; i < n; i++) { const c = s0 + (i + 0.5) * p; k.rect(f, c - 0.08, h1 + 0.14, c + 0.08, h1 + 0.3, k.near ? 0.035 : 0.07); }
  }
  if (!k.near) return;
  k.use(fr);
  for (const s of [s0 - 0.14, s1]) k.soft(f, s, h0, 0, s + 0.14, top + 0.14, 0.06, 0.02, 29);
  k.soft(f, s0, top, 0, s1, top + 0.14, 0.06, 0.02, 49);
  if (vents) k.box(f, s0, h1, 0, s1, h1 + 0.08, 0.06, 49);
  for (let i = 1; i < n; i++) { const s = s0 + p * i; k.box(f, s - 0.07, h0, -0.2, s + 0.07, h1, -0.05, 13); }
}

/** Higher Ground's open roof deck behind the parapet of 64. */
function roofBar(k: Kit, L: Lot, v0: number, v1: number, h: number, wall: HeroSurface) {
  const g = L.skew(v0), w = g.len, D = v1 - v0, timber = wood('#9a6a40'), leg = paint('#2c2a28', { metal: 0.3 }), seat = paint('#3a302a');
  k.use(S('tile', '#b8a890', { wear: 0.5, rough: 0.7 })); k.cap(L.slice(v0, v1), h + 0.02);
  // Low side walls.
  k.use(wall); for (const s of [0, w - 0.2]) k.box(g, s, h, -D, s + 0.2, h + 1.05, 0, 29);
  if (k.far) return;
  // Timber counters along both sides and across the front.
  k.use(timber);
  k.box(g, 0.2, h + 1.05, -D + 0.3, 0.6, h + 1.11, -0.2, 63); k.box(g, w - 0.6, h + 1.05, -D + 0.3, w - 0.2, h + 1.11, -0.2, 63); k.box(g, 0.6, h + 1.05, -0.6, w - 0.6, h + 1.11, -0.2, 63);
  if (!k.near) return;
  for (let q = -1.2; q > -D + 0.6; q -= 1.4) for (const s of [0.9, w - 0.9]) stool(k, g, s, q, h, seat, leg);
  for (const q of [-2.2, -4.4]) {
    const c = w / 2;
    k.use(timber); k.box(g, c - 0.35, h + 1.05, q - 0.35, c + 0.35, h + 1.11, q + 0.35, 63);
    k.use(leg); for (const [x, z] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) k.post(g, c + x, q + z, 0.025, h, h + 1.05, 4, 0.025, false);
    k.use(lamp('#ffc890', 0.9)); k.lathe2(g, c, q, [[0.1, h + 1.35], [0.06, h + 1.5], [0.001, h + 1.5]], 10);
    k.use(leg); k.post(g, c, q, 0.015, h + 1.11, h + 1.35, 4, 0.015, false);
  }
  k.light(k.p(g, w / 2, h + 2, -D / 2), '#ffc890', 1.2, 7);
}

export function u64(k: Kit, L: Lot) {
  const f = L.f, w = L.w, wall = plaster('#d2c850', 0.6), trim = plaster('#d6cc58', 0.55), side = lime('#dedad2', 1.1), fr = joinery('#e2e0da', 0.3);
  const top = 10.9, grey = plaster('#9ea6a8', 0.5);
  shop(k, L, { ...G, no: 64, bg: '#e8e6e0', sign: 0.55, pier: wall, glow: '#ffd8a8', kelvin: 3200, room: 'restaurant', v: 1, deep: 6, kind: 'banquet', wall: '#b8b0a4', front: 'open', frame: '#3a3430', awn: '#6a3036', reach: 1.1, seat: '#c07a3a', top2: '#b4b0a8', chair: 'tub', round: true, seats: 1, hang: 'pendant', menus: [['mtaste', 4.4, 1.8], ['mhappy', 3.3, 1.7]], spill: true });
  const a = 0.7, b = w - 0.7;
  facade(k, f, 0, G.fascia, w, top, wall, [
    [[a, 4.6, b, 5.9], { frame: fr, cols: 1, fine: k.near ? undefined : [8, 1], depth: 0.2, sill: trim, win: room(0, { seed: variant(1, 4), blind: 0, reflect: 0.3 }) }],
    [[a, 8.0, b, 9.25], { frame: fr, cols: 1, fine: k.near ? undefined : [8, 1], depth: 0.2, sill: trim, foot: 7.8, win: room(0.55, { room: 'restaurant', seed: variant(2, 5), kelvin: 3000, blind: 0 }) }],
  ]);
  lights(k, f, [a, 4.6, b, 5.9], 8, fr); lights(k, f, [a, 8.0, b, 9.25], 8, fr, 0.4);
  // Grey band under the balcony ledge and a deep hood over the upper lights.
  if (!k.far) { k.use(grey); k.rect(f, 0.35, 6.15, w - 0.35, 6.65, k.near ? 0.015 : 0.04); }
  ledge(k, f, 0.3, w - 0.3, 6.65, 6.76, 0, 0.26, trim);
  ledge(k, f, a - 0.25, b + 0.25, 9.82, 9.92, 0, 0.45, grey);
  for (const [x0, y0, x1, y1] of bays(a - 0.1, b + 0.1, 3, (b - a + 0.2) / 3 - 0.15, 6.95, 7.7)) panel(k, f, x0, y0, x1, y1, trim, grey, 0, 0.08);
  // Raised deco frame around the front.
  k.use(trim);
  if (!k.far) { for (const s of [0, w - 0.35]) k.soft(f, s, G.fascia, 0, s + 0.35, top, 0.14, 0.03, 13); k.soft(f, 0.35, top - 0.45, 0, w - 0.35, top, 0.14, 0.03, 33); }
  streaks(k, f, 0.35, w - 0.35, top - 0.45, 0.45, 0, 0.8, 0.25);
  pipe(k, f, w - 0.45, 4.1, top - 0.45, paint('#c0b452', { wear: 0.6 }), 0.08, 0.045);
  blade(k, f, 0.2, 5.7, 1.2, 'roof');
  blade(k, f, 0.2, 4.3, 1.2, 'tasteb', { glow: 0.55 });
  decoMass(k, L, top, wall, side, C.clay4, [[0, top - 1.1], [6.5, top - 1.1], [6.5, 12.2], [11.8, 15.0], [16.8, 12.6], [16.8, 10.4]], 10.4, 1.0);
  roofBar(k, L, 0.3, 6.5, top - 1.1, side);
  // Glazed door from the upper bar onto the deck.
  const t = L.front(6.5);
  if (!k.far) { k.pane(t, 1.0, top - 1.05, t.len - 1.0, 11.7, 0.03, { ...room(0.6, { room: 'restaurant', kelvin: 2700, blind: 0 }), bars: [3, 1], frameColor: '#2c2a28' }); }
  streaks(k, L.left, L.onL(16.8), L.onL(6.5), 12.49, 1.8, 0, 1.0, 0.3);
}

export function u65(k: Kit, L: Lot) {
  const f = L.f, w = L.w, wall = plaster('#c6d2de', 0.7), trim = plaster('#d4dce4', 0.65), side = lime('#d6d4ce', 1.0), fr = joinery('#dedcd8');
  const th = 6.9, tv = 2.8, eave = 9.7, ridge = 12.1;
  shop(k, L, { ...G, no: 65, bg: '#1c1c1e', sign: 1.0, pier: wall, glow: '#ffc890', kelvin: 2900, room: 'restaurant', v: 2, deep: 4.8, kind: 'bar', wall: '#8a6a50', wallMat: 'timber', front: 'glass', frame: '#2e2e30', seats: 2, seat: '#4a3a30', chair: 'slat', stair: 1.3, live: '#ffc890', awn: '#34564e', reach: 1.2, hang: 'bulb', menus: [['mbar', 6.0, 1.1]] });
  const o: Hole = [1.3, 4.8, w - 1.3, 6.2];
  facade(k, f, 0, G.fascia, w, th, wall, [[o, { frame: fr, cols: 1, fine: k.near ? undefined : [6, 1], depth: 0.2, sill: trim, win: room(0.5, { seed: variant(0, 1), blind: 0.1 }) }]]);
  lights(k, f, o, 6, fr);
  k.use(trim); if (!k.far) for (const s of [0, w - 0.4]) k.soft(f, s, G.fascia, 0, s + 0.4, eave - 0.2, 0.15, 0.03, 29);
  ledge(k, f, 0, w, th - 0.14, th, 0, 0.14, trim);
  balusters(k, f, 0.4, w - 0.4, th, 0.95, 0, paint('#4e7a62', { wear: 0.5 }), trim);
  terrace(k, L, 0.05, tv, th, eave + 0.2, wall, side);
  const t = L.front(tv);
  facade(k, t, 0, th, t.len, eave + 0.2, vary(wall, 0.96, 0.1), [[[0.8, th + 0.1, t.len - 0.8, eave - 0.5], { frame: paint('#3c3e40'), cols: 4, sill: null, win: dim() }]]);
  // Steeply pitched canopy over the balcony, carried on slim posts behind the rail.
  awning(k, t, 0.35, t.len - 0.35, eave + 0.1, eave - 1.15, 2.6, '#4a5258', { val: 0.25 });
  if (!k.far) { k.use(M.iron); for (const s of [0.45, t.len / 2, t.len - 0.45]) k.box(t, s - 0.03, th, 2.5, s + 0.03, eave - 1.15, 2.56, 15); }
  blade(k, f, 0.95, 4.4, 1.05, 'exq');
  roundel(k, f, w - 0.3, 4.6, 0.5, 'higher');
  const prof: P2[] = [[0, th - 0.05], [tv, th - 0.05], [tv, eave], [tv + 4.8, ridge], [tv + 9.6, eave]];
  mass(k, L, prof, 9.4, 10.0, { wall, side, fire: 0.3, tile: C.clay, skipStep: tv, eave: 0.6, caps: true, gutter: paint('#9aa8b4', { wear: 0.6 }) });
  back(k, L, 10.05);
}

export function u66(k: Kit, L: Lot) {
  const f = L.f, w = L.w, wall = plaster('#5c6064', 0.7), side = lime('#c8c6c0', 1.1), fr = joinery('#3a3c3e'), pale = plaster('#6a6e72', 0.7);
  const th = 6.8, tv = 2.6, eave = 9.5, ridge = 11.7;
  shop(k, L, { ...G, no: 66, bg: '#e8e4dc', sign: 0.5, pier: wall, glow: '#ffc488', kelvin: 2800, room: 'restaurant', v: 1, front: 'fold', frame: '#4a3c32', seats: 1, seat: '#6a5444', plant: true, menus: [['mind', 0.6, 1.8]] });
  facade(k, f, 0, G.fascia, w, th, wall, bays(0.5, w - 0.5, 2, 1.3, 4.6, 6.4).map((h, i): [Hole, Win] => [h, { frame: fr, cols: 2, fine: [2, 3], sill: vary(wall, 1.05), win: room(i ? 0 : 0.5, { seed: variant(1, i) }) }]));
  // Low iron rails across both French windows.
  if (k.near) for (const [x0, y0, x1] of bays(0.5, w - 0.5, 2, 1.3, 4.6, 6.4)) {
    k.use(M.iron); k.box(f, x0, y0 + 0.8, -0.1, x1, y0 + 0.86, -0.05, 49); k.box(f, x0, y0 + 0.08, -0.09, x1, y0 + 0.12, -0.06, 49);
    for (let s = x0 + 0.12; s < x1 - 0.05; s += 0.15) k.box(f, s - 0.02, y0 + 0.12, -0.09, s + 0.02, y0 + 0.8, -0.06, 13);
  }
  ledge(k, f, 0, w, th - 0.1, th, 0, 0.1, pale);
  balusters(k, f, 0.1, w - 0.1, th, 0.95, 0, pale, pale);
  terrace(k, L, 0.22, tv, th, eave - 0.1, wall, side);
  const t = L.front(tv);
  facade(k, t, 0, th, t.len, eave, vary(wall, 0.97), [[[0.8, th + 0.1, t.len - 0.8, eave - 0.5], { frame: joinery('#4c4e4e'), cols: 3, sill: null, win: dim() }]]);
  awning(k, t, 0.35, t.len - 0.35, eave - 0.15, eave - 0.75, 2.0, '#34383c', { val: 0.2 });
  blade(k, f, 0.25, 4.6, 0.75, 'mahab');
  pipe(k, f, w - 0.15, 0.2, th, M.pvc, 0.1);
  cctv(k, f, w - 0.6, 4.3);
  const prof: P2[] = [[0, th - 0.05], [tv, th - 0.05], [tv, eave], [tv + 4.6, ridge], [tv + 9.2, eave]];
  mass(k, L, prof, 9.2, 9.8, { wall, side, fire: 0.3, tile: C.clay2, skipStep: tv, eave: 0.6, caps: true });
  back(k, L, 9.85);
}

export function u67(k: Kit, L: Lot) {
  const f = L.f, w = L.w, wall = plaster('#e2ddcc', 0.75), trim = plaster('#e6e1d2', 0.7), side = lime('#c8c4bc', 1.5), fr = joinery('#dcdad2', 0.3);
  const top = 10.6, a = 0.75, b = w - 0.75;
  shop(k, L, { ...G, no: 67, bg: '#a8302a', sign: 0.7, pier: wall, glow: '#ffc890', kelvin: 2900, room: 'restaurant', v: 0, front: 'open', stair: 1.0, awn: '#6a3038', reach: 1.6, valance: 'val', seats: 1, seat: '#5a4a40', menus: [['mgrill', 3.0, 1.1]], spill: true, level: 0.85 });
  facade(k, f, 0, G.fascia, w, top, wall, [
    [[a, 4.6, b, 6.2], { frame: fr, cols: 3, transom: 0.42, fine: [6, 3], depth: 0.22, sill: trim, hood: trim, win: room(0.4, { room: 'restaurant', seed: variant(3, 6), kelvin: 3000, blind: 0.3 }) }],
    [[a, 7.5, b, 9.1], { frame: fr, cols: 3, transom: 0.42, fine: [6, 3], depth: 0.22, sill: trim, hood: trim, foot: 7.2, win: room(0, { seed: variant(3) }) }],
  ]);
  for (const [x0, y0, x1, y1] of bays(a, b, 5, 0.12, 9.7, 9.82)) { k.use(M.void); if (!k.far) k.shape(f, disc((x0 + x1) / 2, (y0 + y1) / 2, 0.07, 8), k.near ? 0.02 : 0.04); }
  k.use(trim);
  if (!k.far) { for (const s of [0, w - 0.35]) k.soft(f, s, G.fascia, 0, s + 0.35, top, 0.16, 0.03, 13); k.soft(f, 0.35, top - 0.4, 0, w - 0.35, top, 0.16, 0.03, 33); }
  ledge(k, f, 0.35, w - 0.35, 7.2, 7.3, 0, 0.22, trim);
  streaks(k, f, 0.35, w - 0.35, top - 0.4, 0.35, 0, 0.8, 0.25);
  blade(k, f, 0.2, 5.0, 1.0, 'indian', { d: 0.35, glow: 0.7 });
  decoMass(k, L, top, wall, side, C.clay4, [[0, top - 1.1], [1.2, top - 1.1], [1.2, 10.6], [8.4, 13.8], [15.6, 10.6], [15.6, 10.2]], 10.2, 1.4);
  // The tall stained gable seen over 66, jointed in panels, and the end wall toward 68.
  streaks(k, L.left, L.onL(15.6), L.onL(1.2), 10.89, 1.4, 0, 1.3, 0.3);
  if (k.near) {
    k.use(vary(side, 0.86, 0.1));
    for (let v = 2.8; v < 15; v += 1.6) { const y = 10.8 + (1 - Math.abs(v - 8.4) / 7.2) * 3.2; k.rect(L.left, L.onL(v) - 0.04, 9.8, L.onL(v) + 0.04, y, 0.015); }
    k.rect(L.left, L.onL(13.6), 11.5, L.onL(3.2), 11.58, 0.015);
  }
  streaks(k, L.right, L.onR(1.2), L.onR(15.6), 10.89, 1.6, 0, 1.2, 0.2);
  vent(k, L.right, L.onR(7.9), 11.8, L.onR(8.9), 12.4);
}
