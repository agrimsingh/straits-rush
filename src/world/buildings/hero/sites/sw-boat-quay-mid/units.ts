// 68-75 Boat Quay, south to north.
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { shop } from './ground';
import type { Shop } from './ground';
import type { Hole, Kit } from './kit';
import { body } from './lot';
import type { Lot, P2 } from './lot';
import { C, cladding, clay, cloth, joinery, lime, M, paint, plaster, S, weathered } from './look';
import { ac, arched, awning, balustrade, blade, cornice, disc, facade, finial, pilaster, pipe, plaque, room, sconce, signboard, spot } from './parts';
import type { Win } from './parts';
import { back } from './rear';

const G = { top: 3.45, fascia: 4.2, floor: '#9a7460' as Hex, glow: '#ffc890' as Hex, kelvin: 2900 };
const front = (k: Kit, L: Lot, o: Omit<Shop, 'top' | 'fascia' | 'floor' | 'glow' | 'kelvin' | 'seed'> & Partial<Shop>) => shop(k, L, { ...G, seed: L.no, ...o });
type Wins = [Hole, Win][];

/** Party-wall cheeks and floor of a recessed verandah, following the skew of the lot. */
function cheeks(k: Kit, L: Lot, v0: number, v1: number, h0: number, h1: number, m: HeroSurface, outer = true) {
  const f = L.sk, t = 0.28;
  for (const side of [0, 1]) {
    const e0 = side ? L.sR(v0) : L.sL(v0), e1 = side ? L.sR(v1) : L.sL(v1), sg = side ? -1 : 1;
    k.use(m);
    k.quadT(k.p(f, e0 + sg * t, h0, -v0), k.p(f, e1 + sg * t, h0, -v1), k.p(f, e1 + sg * t, h1, -v1), k.p(f, e0 + sg * t, h1, -v0), [f.t[0] * sg, 0, f.t[1] * sg]);
    if (outer) k.quadT(k.p(f, e0, h0, -v0), k.p(f, e1, h0, -v1), k.p(f, e1, h1, -v1), k.p(f, e0, h1, -v0), [-f.t[0] * sg, 0, -f.t[1] * sg]);
    k.rect(f, Math.min(e0, e0 + sg * t), h0, Math.max(e0, e0 + sg * t), h1, -v0);
    k.quadT(k.p(f, e0, h1, -v0), k.p(f, e0 + sg * t, h1, -v0), k.p(f, e1 + sg * t, h1, -v1), k.p(f, e1, h1, -v1), [0, 1, 0]);
  }
  k.use(S('timber', '#6e6258', { wear: 0.4 })); k.cap(L.slice(v0, v1), h0 + 0.01);
}

/** Projecting concrete sun hood. */
function hood(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, p: number, m: HeroSurface) {
  if (k.far) return;
  k.use(m);
  if (!k.near) { k.box(f, s0, h, 0, s1, h + 0.14, p, 49); return; }
  k.mould(f, s0, s1, [[0, h], [p - 0.04, h + 0.02], [p, h + 0.05], [p, h + 0.13], [p - 0.04, h + 0.16]]);
  k.use(weathered(m, 0.5)); k.quad(k.p(f, s0, h + 0.16, p - 0.04), k.p(f, s1, h + 0.16, p - 0.04), k.p(f, s1, h + 0.2, 0), k.p(f, s0, h + 0.2, 0));
}

const dark = (lit = 0, o: Partial<HeroWindow> = {}): HeroWindow => room(lit, { room: 'hotel', tint: '#8a9096', blind: lit ? 0.15 : 0.3, reflect: 0.5, kelvin: 2900, ...o });

/** Rooftop plant on a slope or deck: condensers on a stand, a vent cowl or a water tank. */
function plant(k: Kit, L: Lot, u: number, v: number, h: number, kind: 0 | 1 | 2) {
  if (k.far) return;
  const f = L.front(v), s = f.len * u;
  if (kind === 0) {
    k.use(M.galv); k.box(f, s - 1.1, h - 0.5, -0.6, s + 1.1, h, 0.05, k.near ? 31 : 17);
    for (const o of [-0.6, 0.45]) ac(k, f, s + o, h + 0.42, undefined, (L.no + (o > 0 ? 1 : 0)) % 2);
    if (k.near) { k.use(M.galv); k.box(f, s - 1.1, h, -0.05, s + 1.1, h + 0.5, 0, 15); }
  } else if (kind === 1) {
    k.use(S('aluminium', '#9c9a96', { rough: 0.55, metal: 0.5, wear: 0.5 }));
    k.box(f, s - 0.3, h - 0.6, -0.3, s + 0.3, h + 0.9, 0.3, 15);
    k.box(f, s - 0.42, h + 0.9, -0.42, s + 0.42, h + 1.1, 0.42, 63);
    if (k.near) { k.use(S('louvre', '#4a4a48')); k.box(f, s - 0.31, h + 0.5, -0.31, s + 0.31, h + 0.85, 0.31, 15); }
  } else {
    const [x, , z] = k.p(f, s, 0, 0);
    k.use(M.galv); k.box(f, s - 0.6, h - 0.6, -0.6, s + 0.6, h + 0.3, 0.6, 31);
    k.use(S('steel-brushed', '#a8a8a4', { rough: 0.5, wear: 0.5 })); k.cyl(x, z, 0.6, h + 0.3, h + 1.5, k.near ? 12 : 6); k.cyl(x, z, 0.6, h + 1.5, h + 1.7, k.near ? 12 : 6, 0.1);
  }
}

/** Masonry parapet pierced by a row of openings, each filled with balusters or left as a vent. */
function pierced(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, ht: number, spans: [number, number][], m: HeroSurface, bal?: HeroSurface, lo = 0.4, hi = 0.18) {
  const t = 0.25, y0 = h + lo, y1 = h + ht - hi;
  k.use(m);
  if (k.far) { k.rect(f, s0, h, s1, h + ht); return; }
  k.box(f, s0, h, -t, s1, y0, 0, 19); k.box(f, s0, y1, -t, s1, h + ht, 0, 51);
  let c = s0;
  for (const [a, b] of [...spans, [s1, s1]]) { k.box(f, c, y0, -t, a, y1, 0, 15); c = b; }
  for (const [a, b] of spans) {
    if (bal) balustrade(k, f, a, b, y0 - 0.18, y1 - y0 + 0.34, -0.12, bal, 0.24);
    else { k.use(M.void); k.rect(f, a, y0, b, y1, -t + 0.02); }
  }
  if (k.near) { k.use(m); k.box(f, s0, h + ht, -t - 0.04, s1, h + ht + 0.08, 0.06, 63); }
}

/** Short tiled lean-to over a window. */
function tileHood(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, p: number, col: Hex) {
  if (k.far) return;
  k.use(clay(col, 0.35)); k.sheet(f, [s0, h - 0.3, p], [s1, h - 0.3, p], [s1, h, 0], [s0, h, 0], [f.n[0], 1.5, f.n[1]]);
  k.box(f, s0, h - 0.4, p - 0.08, s1, h - 0.3, p + 0.02, 49);
  if (k.near) { k.use(M.iron); for (let i = 0; i < 5; i++) { const s = s0 + 0.3 + ((s1 - s0 - 0.6) * i) / 4; k.stick(f, [s, h - 0.75, 0], [s, h - 0.36, p - 0.1], 0.04, 4); } }
}

/** 68: ochre second floor under a glazed verandah. */
export function u68(k: Kit, L: Lot) {
  const f = L.f, w = L.w, wall = plaster('#e4e2dc', 0.38), th = 8.1, tv = 0.9, eave = 10.5, ridge = 12.8;
  front(k, L, { sign: ['s68', 6.86], bg: '#4a3424', pier: wall, room: 'restaurant', dine: 'chinese', wall: '#cdb898', frame: '#5a3a2c', top2: '#dcd6ca', kind: 'round', seat: '#6a4a3a', menu: 'm68', awn: '#7a4a4a', canopy: '#8a4e48', lights: 'curtain', live: true });
  const fr = joinery('#dcd8cc', 0.3), ochre = plaster(C.ochre, 0.35);
  facade(k, f, 0, G.fascia, w, 6.95, ochre, [[[0.7, 5.35, w - 0.7, 6.72], { frame: fr, cols: 4, bars: [8, 3], depth: 0.22, sill: null, win: room(0.6, { room: 'restaurant', kelvin: 2900, blind: 0.1, reflect: 0.4 }) }]]);
  if (!k.far) { k.sign(f, 1.3, 4.72, w - 1.3, 5.22, 0.05, '北京烤鸭楼', '#f6f0e4', 1.5); k.sign(f, 1.4, 4.48, w - 1.4, 4.68, 0.05, 'BEIJING ROAST DUCK HOUSE', '#f6f0e4', 1.2, 'condensed'); }
  for (const c of [0.22, w - 0.22]) pilaster(k, f, c, 0.44, G.fascia, 6.85, M.trim, 0.16);
  cornice(k, f, 0, w, 6.8, M.trim, 0.26);
  const dk = joinery('#34322f');
  facade(k, f, 0, 6.95, w, th, wall, [0.3, 0.7].map((u): [Hole, Win] => [[w * u - 0.65, 7.45, w * u + 0.65, 7.85], { frame: dk, cols: 3, depth: 0.18, sill: null, win: dark() }]));
  hood(k, f, 0, w, th - 0.1, 0.12, M.trim);
  for (const u of [0.5, 0.92]) spot(k, f, w * u, 7.3);
  blade(k, f, 0.22, 4.6, 6.4, 0.75, 'hand', 1.0, 0.3);
  cheeks(k, L, 0.05, tv, th, eave - 0.5, wall);
  const t = L.front(tv);
  facade(k, t, 0, th, t.len, eave, wall, [[[0.35, th + 0.1, t.len - 0.35, eave - 0.5], { frame: dk, cols: 6, depth: 0.12, sill: null, win: dark(0.4, { room: 'restaurant', blind: 0.12 }) }]]);
  awning(k, t, 0.3, t.len - 0.3, eave - 0.3, eave - 0.55, 0.75, '#d8d6d0', { val: 0.2, arms: false, scallop: true });
  const side = lime('#d0cdc6', 0.6);
  const prof: P2[] = [[0, th - 0.02], [tv, th - 0.02], [tv, eave], [6.5, ridge], [11.5, eave], [11.5, 9.8], [15.5, 11.6], [L.depth + 0.05, 9.6]];
  body(k, L, { prof, wall, side, tile: C.clay2, skipStep: tv, noFront: true, noRear: true, fire: 0.35, eave: 0.7 });
  finial(k, L.right, L.onR(6.5), ridge + 0.35, side);
  plant(k, L, 0.4, 16.5, 11.2, 1);
  back(k, L, 9.65);
}

/** 69: three arched windows and a set-back third floor. */
export function u69(k: Kit, L: Lot) {
  const f = L.f, w = L.w, wall = plaster('#e8e8e4', 0.3), th = 8.0, tv = 3.0, eave = 11.0, ridge = 12.9;
  front(k, L, { bg: '#3a2a24', pier: wall, room: 'restaurant', dine: 'shandong', wall: '#d4c8b4', frame: '#4a3428', top2: '#d8d2c6', kind: 'round', seat: '#5e4a40', menu: 'm69', awn: '#7a4a48', canopy: '#6e4a44', screen: 2.7, lights: 'zigzag', spill: true });
  const pitch = (w - 1.1) / 3, holes: Hole[] = [0, 1, 2].map((i) => { const c = 0.55 + pitch * (i + 0.5); return [c - 0.52, 4.6, c + 0.52, 7.2]; });
  k.use(wall); k.wall(f, 0, G.fascia, w, th, 0, k.near ? holes : [], 0.5);
  holes.forEach((o, i) => arched(k, f, o, { wall, cols: 2, depth: 0.32, frame: joinery('#3e3630'), sill: M.trim, foot: 4.3, win: dark(i === 1 ? 0.55 : 0, i === 1 ? { room: 'restaurant', reflect: 0.4 } : { blind: i ? 0.45 : 0.2 }) }));
  pilaster(k, f, 0.24, 0.44, G.fascia, th - 0.35, M.trim, 0.18, true); pilaster(k, f, w - 0.24, 0.44, G.fascia, th - 0.35, M.trim, 0.18, true);
  cornice(k, f, 0, w, th - 0.42, M.trim, 0.32);
  pierced(k, f, 0, w, th, 1.05, [0, 1, 2].map((i): [number, number] => [0.55 + pitch * i + 0.2, 0.55 + pitch * (i + 1) - 0.2]), wall, M.trim, 0.42, 0.22);
  for (const i of [1, 2]) spot(k, f, 0.55 + pitch * i, 6.95);
  if (!k.far) {
    k.use(wall); for (const c of [0.18, w - 0.18]) k.bevel(f, c - 0.18, th, -0.32, c + 0.18, th + 1.25, 0.06, 0.03);
    signboard(k, f, w / 2 - 1.7, 3.6, w / 2 + 1.7, 4.195, 0.02, 's69', '#3a2a24', 1.3);
  }
  blade(k, f, 0.24, 4.6, 6.4, 0.75, 'hand', 1.0, 0.3);
  cheeks(k, L, 0.3, tv, th, th + 2.3, wall);
  const t = L.front(tv);
  facade(k, t, 0, th, t.len, eave, wall, [[[1.1, th + 0.1, t.len - 1.1, eave - 0.8], { frame: joinery('#3e3834'), cols: 3, depth: 0.2, sill: null, win: dark(0.45, { room: 'restaurant', blind: 0.2 }) }]]);
  awning(k, t, 0.6, t.len - 0.6, eave - 0.4, eave - 1.15, 1.5, '#6e4a44', { cheeks: true, val: 0.2 });
  const side = lime('#d4d2cc', 0.6);
  const prof: P2[] = [[0, th - 0.02], [tv, th - 0.02], [tv, eave], [7.5, ridge], [12, eave], [12, 10.4], [16.5, 12.4], [L.depth + 0.05, 10.2]];
  body(k, L, { prof, wall, side, tile: C.clay, skipStep: tv, noFront: true, noRear: true, fire: 0.35, eave: 0.6 });
  finial(k, L.right, L.onR(7.5), ridge + 0.35, side);
  plant(k, L, 0.6, 18, 11.7, 0);
  back(k, L, 10.25);
}

/** 70: three shuttered openings under a pierced parapet. */
export function u70(k: Kit, L: Lot) {
  const f = L.f, w = L.w, wall = plaster(C.grey2, 0.4), th = 7.6, tv = 2.2, eave = 10.3, ridge = 12.2;
  front(k, L, { sign: ['s70', 5.71], bg: '#34262e', small: true, pier: wall, room: 'restaurant', dine: 'tandoor', wall: '#b08a68', frame: '#3a3430', glazed: 0.3, top2: '#a88c50', over: '#3a3040', kind: 'cloth', seat: '#3e3a38', menu: 'm70', awn: '#764a48', canopy: '#6a4a3a', lights: 'pendant' });
  const fr = joinery('#3c3836');
  facade(k, f, 0, G.fascia, w, th, wall, ([[0.22, 0.32], [0.5, 0.6], [0.78, 0.32]] as P2[]).map(([u, h], i): [Hole, Win] => [[w * u - h, 4.6, w * u + h, 7.0], { frame: fr, cols: i === 1 ? 2 : 1, depth: 0.22, sill: null, ...(i === 1 ? {} : { shut: fr }), win: dark(0.5) }]), 0, [], 0.6);
  for (const u of [0.36, 0.64]) spot(k, f, w * u, 6.3);
  blade(k, f, 0.3, 4.5, 6.1, 0.67, 'b70');
  pipe(k, f, w - 0.25, G.fascia, th - 0.42, paint('#8a8c90', { wear: 0.4 }), 0.08, 0.045);
  cornice(k, f, 0, w, th - 0.42, wall, 0.22);
  pierced(k, f, 0, w, th, 1.0, [[0.6, 1.8], [2.1, w - 2.1], [w - 1.8, w - 0.6]], wall, undefined, 0.3, 0.2);
  cheeks(k, L, 0.2, tv, th, eave - 0.5, wall);
  const t = L.front(tv);
  facade(k, t, 0, th, t.len, eave, wall, [[[0.8, th + 0.1, t.len - 0.8, eave - 0.7], { frame: fr, cols: 3, depth: 0.18, sill: null, win: dark(0.4) }]]);
  awning(k, t, 0.35, t.len - 0.35, eave - 0.4, eave - 1.05, 1.6, '#4e5054', { val: 0.2 });
  const side = lime('#b4b4b2', 0.6);
  const prof: P2[] = [[0, th - 0.02], [tv, th - 0.02], [tv, eave], [6.8, ridge], [11.5, eave], [11.5, 11.4], [17.5, 14.0], [L.depth + 0.05, 11.2]];
  body(k, L, { prof, wall, side, tile: C.clay4, skipStep: tv, noFront: true, noRear: true, fire: 0.3, eave: 0.8 });
  plant(k, L, 0.5, 19.5, 12.9, 2);
  back(k, L, 11.25);
}

/** 71: the grey tower, entrance to CUBE Social. */
export function u71(k: Kit, L: Lot) {
  const f = L.f, w = L.w, wall = plaster(C.grey, 0.4), trim = plaster('#8e9298', 0.35), par = 12.3;
  front(k, L, { sign: ['s71', 5.71], bg: '#5a4030', small: true, pier: wall, room: 'lobby', dine: 'lobby', wall: '#a89c8c', frame: '#34343a', glazed: 0.6, glow: '#ffd6a8', kelvin: 3200, level: 0.9, top2: '#44708e', kind: 'cloth', seat: '#5e8a90', seats: ['#4f8a94', '#c8c6c0', '#b08a48'], awn: '#7a4c4a', screen: 2.5, lights: 'festoon', spill: true });
  const fr = joinery('#3a3c40', 0.3), a = 0.55, b = w - 0.55, m = (b - a) / 3.4, cuts = [a, a + m, b - m, b], wins: Wins = [];
  for (const [row, y] of [[0, 4.8], [1, 8.1]]) for (let i = 0; i < 3; i++) {
    wins.push([[cuts[i] + (i ? 0.1 : 0), y, cuts[i + 1] - (i < 2 ? 0.1 : 0), y + 2.35], { frame: fr, cols: 2, transom: 0.6, depth: 0.3, sill: null, win: dark((row * 3 + i) % 4 === 1 ? 0.5 : 0) }]);
  }
  facade(k, f, 0, G.fascia, w, par, wall, wins, 0, [], 0.6);
  for (const s of [cuts[1], cuts[2]]) spot(k, f, s, 10.6);
  k.use(trim);
  if (!k.far) {
    for (const s of [0, w - 0.26]) k.bevel(f, s, G.fascia, 0, s + 0.26, par, 0.18, 0.03);
    k.box(f, 0, par - 0.26, 0, w, par, 0.2, 61);
    // Round emblem of the hotel, after the operator's image.
    const c = w / 2, y = 11.25;
    k.use(cladding('#2c2a2a')); k.slab(f, disc(c, y, 0.5, k.near ? 24 : 10), 0, 0.05);
    plaque(k, f, c, y, 0.5, 0.06, 'emblem', 0.8);
  }
  k.use(wall); k.box(f, 0, 11.8, -0.25, w, par, 0, 30);
  // The long side wall climbs gently from the parapet.
  const side = lime('#7c8086', 0.6);
  const prof: P2[] = [[0, 11.9], [0.3, 11.9], [15, 14.4], [20, 12.8], [20, 12.6], [22.5, 13.6], [L.depth + 0.05, 12.2]];
  body(k, L, { prof, wall, side, tile: C.clay2, noFront: true, noRear: true, fire: 0.4, eave: 0 });
  plant(k, L, 0.5, 21, 13.0, 1);
  back(k, L, 12.25);
}

/** 72: tall gabled house with a terrace. */
export function u72(k: Kit, L: Lot) {
  const f = L.f, w = L.w, wall = plaster('#b8bac0', 0.4), th = 8.6, tv = 2.6, eave = 11.8, ridge = 15.8, rv = 10.5;
  front(k, L, { bg: '#3a3a3a', pier: wall, room: 'cafe', dine: 'bar', wall: '#a8a49c', frame: '#34343a', glazed: -0.45, top2: '#44708e', kind: 'cloth', seat: '#5e8a90', seats: ['#4f8a94', '#c8c6c0', '#a86a48', '#6a8a6a'], bunting: true, awn: '#7e4c4c', level: 0.8, lights: 'festoon' });
  const fr = joinery('#34343a');
  facade(k, f, 0, G.fascia, w, th, wall, [[[1.0, 5.9, w - 1.0, 7.7], { frame: fr, cols: 3, bars: [6, 3], depth: 0.26, sill: wall, win: dark(0.45) }]], 0, [], 0.6);
  cornice(k, f, 0, w, th - 0.42, wall, 0.22);
  for (const s of [0.55, w - 0.55]) sconce(k, f, s, 6.6);
  pierced(k, f, 0, w, th, 1.05, [[0.8, 1.9], [2.3, w - 2.3], [w - 1.9, w - 0.8]], wall, undefined, 0.4, 0.22);
  cheeks(k, L, 0, tv, th, eave - 0.8, wall);
  const t = L.front(tv);
  facade(k, t, 0, th, t.len, eave, wall, [[[0.5, th + 0.1, t.len - 0.5, eave - 0.6], { frame: fr, cols: 4, depth: 0.18, sill: null, win: dark() }]]);
  const side = lime('#d2d3d2', 0.55);
  const prof: P2[] = [[0, th - 0.02], [tv, th - 0.02], [tv, eave], [rv, ridge], [17.5, eave + 0.6], [17.5, 12.4], [22, 14.2], [L.depth + 0.05, 11.8]];
  body(k, L, { prof, wall, side, tile: C.clay3, skipStep: tv, noFront: true, noRear: true, fire: 0.2, eave: 0.8 });
  // The tall plain gable over the low roofs, seen from the route.
  if (k.near) {
    pipe(k, L.right, L.onR(17.8), 10, 12.4, paint('#b0b0ac'));
  }
  plant(k, L, 0.5, 23.5, 13.3, 0);
  back(k, L, 11.85);
}

/** 73 and 74 share one long, low stepped roof. */
function low(k: Kit, L: Lot, a: boolean) {
  const f = L.f, w = L.w, wall = lime(a ? '#e2e0da' : '#dcdad4', a ? 0.45 : 0.5), eave = 6.2;
  if (a) front(k, L, { sign: ['s73', 4.8], bg: '#1a1818', pier: wall, room: 'restaurant', dine: 'turkish', wall: '#c8ae8c', frame: '#3e322a', top2: '#44708e', kind: 'cloth', seat: '#6e8a8c', seats: ['#4f8a94', '#b08a48', '#a86a48', '#c8c6c0'], menu: 'm73', bunting: true, awn: '#7e4c4c', lights: 'colour', live: true });
  else front(k, L, { sign: ['s74', 5.71], bg: '#302c28', small: true, pier: wall, room: 'restaurant', dine: 'indian', wall: '#a87a64', frame: '#3e342c', glazed: -0.3, top2: '#4a4038', kind: 'wood', seat: '#3e3c3a', menu: 'm74', awn: '#7a4a46', canopy: '#4e5a50', valance: '#8e8c88', lights: 'strip', spill: true });
  const sh = joinery(a ? '#4e4a46' : '#7a5c44', 0.35);
  facade(k, f, 0, G.fascia, w, eave, wall, [[[w * 0.24, 4.75, w * 0.76, 5.65], { frame: sh, cols: 4, bars: [8, 3], depth: 0.2, sill: wall, win: dark(a ? 0 : 0.45, { blind: 0.2 }) }]], 0, [], 0.5);
  if (a) { blade(k, f, 0.45, 4.3, 5.8, 0.62, 'b73'); sconce(k, f, w * 0.87, 5.2); }
  else { blade(k, f, w - 0.6, 4.3, 5.8, 0.62, 'b74'); sconce(k, f, w * 0.14, 5.2); pipe(k, f, 0.42, G.fascia, eave, paint('#c8c6c0', { wear: 0.5 }), 0.08, 0.045); }
  if (!a) for (const c of [0.18, w - 0.18]) pilaster(k, f, c, 0.34, G.fascia, eave, wall, 0.1);
  const side = lime('#cfccc6', 0.6);
  const prof: P2[] = [[0, eave], [7, 9.0], [7, 9.5], [14, 12.2], [20, 9.8], [20, 9.6], [23.5, 11.0], [L.depth + 0.05, 9.4]];
  body(k, L, { prof, wall, side, tile: C.clay3, noFront: true, noRear: true, eave: 0.8, noRight: a });
  if (a) plant(k, L, 0.5, 21.5, 10.2, 1);
  if (k.near) {
    k.use(S('louvre', '#5e5048')); const g = L.front(7); k.rect(g, 0.4, 9.1, g.len - 0.4, 9.4, 0.02);
    const [x, z] = L.at(w * (a ? 0.7 : 0.3), 6.1); k.use(paint('#c8c6c0')); k.cyl(x, z, 0.08, 8.5, 9.4, 8); k.cyl(x, z, 0.14, 9.4, 9.5, 8, 0.02);
  }
  back(k, L, 9.45);
}
export const u73 = (k: Kit, L: Lot) => low(k, L, true);
export const u74 = (k: Kit, L: Lot) => low(k, L, false);

/** 75: green balustrade and a striped blind under the eave. */
export function u75(k: Kit, L: Lot) {
  const f = L.f, w = L.w, wall = plaster('#e6e6e2', 0.35), th = 7.5, tv = 1.8, eave = 10.5, ridge = 12.2;
  front(k, L, { sign: ['s75', 6.86], bg: '#2c3a46', small: true, pier: wall, room: 'restaurant', dine: 'seafood', wall: '#d0ccc4', frame: '#3e3a36', glow: '#ffd4a0', kelvin: 3200, top2: '#dcd8d0', kind: 'round', seat: '#6a4a42', menu: 'm75', awn: '#80504a', canopy: '#4a5a68', screen: 2.5, lights: 'zigzag', live: true });
  const fr = joinery('#4a4a48'), dk = paint('#3a3a3c', { wear: 0.3 });
  facade(k, f, 0, G.fascia, w, th, wall, [[[0.55, 5.0, w - 0.55, 6.5], { frame: joinery('#6a5a4a'), cols: 4, bars: [12, 4], depth: 0.2, sill: null, win: dark(0.45) }]], 0, [], 0.5);
  for (const c of [0.2, w - 0.2]) pilaster(k, f, c, 0.38, G.fascia, th - 0.3, M.trim, 0.14);
  for (const u of [0.3, 0.7]) spot(k, f, w * u, 4.4);
  blade(k, f, w - 0.2, 4.4, 6.0, 0.67, 'b75', 1.0, 0.6);
  tileHood(k, f, 0.5, w - 0.5, 7.1, 0.5, '#46605a');
  cornice(k, f, 0, w, th - 0.4, dk, 0.2);
  pierced(k, f, 0, w, th, 1.0, [[0.6, w - 0.6]], wall, plaster('#56706a', 0.4), 0.22, 0.16);
  cheeks(k, L, 0, tv, th, eave - 0.75, wall);
  const t = L.front(tv);
  facade(k, t, 0, th, t.len, eave, wall, [[[0.9, th + 0.1, t.len - 0.9, eave - 1.0], { frame: fr, cols: 3, depth: 0.18, sill: null, win: dark() }]]);
  // Striped blind hanging from the eave.
  if (!k.far) {
    const n = 14, y = eave - 0.8, g = L.front(0.1);
    for (let i = 0; i < n; i++) { k.use(cloth(i % 2 ? '#d8d6d0' : '#2e2e30', 0.3)); const s0 = 0.35 + ((g.len - 0.7) * i) / n, s1 = 0.35 + ((g.len - 0.7) * (i + 1)) / n; k.sheet(g, [s0, y - 0.4, 0], [s1, y - 0.4, 0], [s1, y, 0], [s0, y, 0], [g.n[0], 0, g.n[1]]); }
  }
  const side = lime('#d6d6d2', 0.55);
  const prof: P2[] = [[0, th - 0.02], [tv, th - 0.02], [tv, eave], [6.5, ridge], [10, eave], [10, 11.0], [15.5, 13.4], [21, 10.8], [21, 10.2], [L.depth + 0.05, 10.0]];
  body(k, L, { prof, wall, side, tile: C.clay5, skipStep: tv, noFront: true, noRear: true, fire: 0.3, eave: 0.5, porch: 2.1 });
  plant(k, L, 0.5, 18, 12.3, 1);
  back(k, L, 10.05);
}
