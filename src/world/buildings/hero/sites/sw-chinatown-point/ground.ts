// Ground floor under the podium: framed shopfronts, furnished rooms on the curved end, entrances and drives.
import { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroRoom, HeroSurface, HeroWindow } from '../../api';
import { F, Q } from './kit';
import type { Kit } from './kit';
import * as L from './look';
import { SOF } from './plan';

export const FL = 0.12, BACK = -2.0;
const HEADY = SOF - 0.55, TRANSOM = 2.75;

const BULB: HeroSurface = { mat: 'emissive', tint: '#f2e6d2', glow: 1.4, glowColor: '#ffd2a0', indoor: 1 };
const BRONZE: HeroSurface = { mat: 'bronze', tint: '#6a5640', rough: 0.4, metal: 0.5, bounce: 0.35 };
const PORTAL: HeroSurface = { mat: 'granite-polished', tint: '#5a524c', rough: 0.35, detail: 0.4, bounce: 0.45 };
const MAT: HeroSurface = { mat: 'fabric', tint: '#3a3634', rough: 0.95, bounce: 0.4 };
const inner = (mat: HeroSurface['mat'], tint: Hex, o: Partial<HeroSurface> = {}) => L.inside(mat, tint, o);
const backlit = (name: string, glow = 0.9) => L.lit(name, glow * 0.6, { indoor: 1, bounce: 0 });

/** Uprights and rails of a run of glazing. */
export function mullions(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, pitch = 1.7, transom = TRANSOM, surf: HeroSurface = L.FRAME) {
  const n = Math.max(1, Math.round((s1 - s0) / pitch));
  k.use(surf);
  for (let i = 0; i <= n; i++) { const x = s0 + ((s1 - s0) * i) / n; k.box(f, x - 0.05, h0, d - 0.05, x + 0.05, h1, d + 0.08, 13); }
  if (transom < h1 - 0.3) k.box(f, s0, transom, d - 0.05, s1, transom + 0.1, d + 0.08, 49);
  k.box(f, s0, h0, d - 0.05, s1, h0 + 0.14, d + 0.08, 17);
  k.box(f, s0, h1 - 0.1, d - 0.05, s1, h1, d + 0.08, 33);
}

/** Floor and soffit of the covered walkway. */
export function walk(k: Kit, f: HeroFrame, s0: number, s1: number, d = BACK, top = SOF) {
  if (k.far) return;
  k.use(L.PAVE).flat(f, s0 - 0.6, s1 + 0.6, d - 0.5, 0.4, FL - 0.005);
  k.use(L.STEP).rect(f, s0, -0.4, s1, FL, 0.4);
  k.use(L.CEIL).flat(f, s0 - 0.8, s1 + 0.8, d - 0.6, 0, top, true);
  if (!k.near) return;
  k.use(L.LAMP);
  for (let x = s0 + 1.4; x < s1 - 1; x += 2.2) k.flat(f, x - 0.14, x + 0.14, d * 0.5 - 0.14, d * 0.5 + 0.14, top - 0.02, true);
}

/** A pair of glazed doors in a heavy frame, with pull handles and a mat outside. */
function doors(k: Kit, f: HeroFrame, c: number, hw: number, y: number, d: number, surf: HeroSurface = L.FRAME) {
  const top = y + 2.5;
  k.use(surf);
  for (const x of [c - hw, c + hw]) k.box(f, x - 0.08, y, d - 0.05, x + 0.08, top + 0.1, d + 0.14, 13);
  k.box(f, c - hw, top, d - 0.05, c + hw, top + 0.16, d + 0.14, 49);
  for (const [a, b] of [[c - hw + 0.08, c], [c, c + hw - 0.08]]) {
    k.box(f, a, y, d, a + 0.05, top, d + 0.1, 1); k.box(f, b - 0.05, y, d, b, top, d + 0.1, 1);
    k.box(f, a, y, d, b, y + 0.18, d + 0.1, 17); k.box(f, a, top - 0.07, d, b, top, d + 0.1, 33);
  }
  k.use(L.STEEL);
  for (const x of [c - 0.2, c + 0.2]) k.box(f, x - 0.025, y + 0.8, d + 0.1, x + 0.025, y + 1.8, d + 0.17, 1);
  k.use(MAT).flat(f, c - hw, c + hw, d + 0.15, d + 1.0, y + 0.015);
}

/** Stone jambs either side of a unit and a header over its glass. */
function surround(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, head: number, top: number, headSurf: HeroSurface) {
  k.use(PORTAL);
  k.box(f, s0 - 0.9, 0, d - 0.1, s0, top, d + 0.3, 9); k.box(f, s1, 0, d - 0.1, s1 + 0.9, top, d + 0.3, 5);
  k.use(headSurf).box(f, s0, head, d - 0.1, s1, top, d + 0.22, 33);
}

/** Glazed shop unit with a stall riser, display windows and a pair of doors. */
export function shop(k: Kit, f: HeroFrame, s0: number, s1: number, room: HeroRoom, seed: number, d = BACK, top = SOF) {
  const r = new Rng(seed + 900), w = L.shopGlass(seed, r.pick([0.5, 0.6, 0.7]), { room, kelvin: r.pick([2900, 3200, 3600]) });
  if (!k.near) { k.pane(f, s0, 0, s1, top, k.far ? -0.3 : d, { ...w, bars: [4, 1], frameColor: '#33353a' }); return; }
  const a = s0 + 0.45, b = s1 - 0.45, head = top - 0.55, W = b - a;
  const c = a + W * r.pick([0.5, 0.5, 0.32, 0.68]), hw = Math.min(1.05, W * 0.2);
  k.pane(f, a, FL, b, head, d, w);
  surround(k, f, a, b, d, head, top, L.paint(r.pick<Hex>(['#3a3532', '#4a3a30', '#2f3638', '#5a4a3e']), { bounce: 0.45 }));
  for (const [p, q] of [[a, c - hw], [c + hw, b]]) {
    if (q - p < 0.4) continue;
    k.use(L.DARKSTONE).box(f, p, 0, d, q, FL + 0.45, d + 0.12, 29);
    mullions(k, f, p, q, FL + 0.45, head, d);
  }
  k.use(L.FRAME).box(f, c - hw, TRANSOM, d - 0.05, c + hw, TRANSOM + 0.1, d + 0.08, 49);
  doors(k, f, c, hw, FL, d);
}

/** Inward lean of a room's left and right walls, in metres per metre of depth, so rooms on the curve stay apart. */
export type Taper = [number, number];

/** Shell of a modelled room opening at depth d. */
function shell(k: Kit, f: HeroFrame, s0: number, s1: number, y: number, top: number, d: number, b: number, wall: Hex, floor: Hex, [tl, tr]: Taper) {
  const D = d - b, l = (q: number) => s0 + tl * (d - q), r = (q: number) => s1 - tr * (d - q);
  const R = [Q(f, s0, d), Q(f, s1, d), Q(f, r(b), b), Q(f, l(b), b)];
  k.use(inner('marble', floor, { rough: 0.3 })).cap(R, y);
  k.use(inner('plaster', '#a89e90')).cap(R, top, true);
  k.use(inner('plaster', wall)).rect(f, l(b), y, r(b), top, b);
  for (const [x0, x1, dir] of [[s0, l(b), 1], [s1, r(b), -1]]) {
    const lean = Math.abs(x1 - x0) / D;
    k.quadT(k.p(f, x0, y, d), k.p(f, x1, y, b), k.p(f, x1, top, b), k.p(f, x0, top, d), [f.t[0] * dir + f.n[0] * lean, 0, f.t[1] * dir + f.n[1] * lean]);
  }
  for (let q = d - 1.4; q > b + 0.5; q -= 2.2) k.use(inner('timber', '#7c5e46')).box(f, l(q), top - 0.22, q - 0.12, r(q), top, q + 0.12, 35);
  k.use(BULB);
  for (let q = d - 2.5; q > b + 0.4; q -= 2.2) for (let x = l(q) + 0.6; x < r(q) - 1.2; x += 2.0) k.flat(f, x, x + 1.1, q - 0.08, q + 0.08, top - 0.03, true);
}

function table(k: Kit, f: HeroFrame, x: number, q: number, y: number, seat: Hex) {
  k.use(inner('timber', '#a88460')).box(f, x - 0.45, y + 0.72, q - 0.4, x + 0.45, y + 0.77, q + 0.4, 63);
  k.use(inner('paint', '#2a2a2a')).box(f, x - 0.05, y, q - 0.05, x + 0.05, y + 0.72, q + 0.05, 15);
  k.use(inner('paint', '#e4e0d8', { detail: 0 }));
  for (const o of [-0.22, 0.22]) k.box(f, x + o - 0.1, y + 0.77, q - 0.1, x + o + 0.1, y + 0.8, q + 0.1, 31);
  k.use(inner('paint', seat, { detail: 0 }));
  for (const o of [-0.75, 0.75]) {
    k.box(f, x + o - 0.2, y + 0.42, q - 0.2, x + o + 0.2, y + 0.47, q + 0.2, 63);
    k.box(f, x + o * 1.25 - 0.03, y + 0.47, q - 0.2, x + o * 1.25 + 0.03, y + 0.9, q + 0.2, 15);
    k.box(f, x + o - 0.04, y, q - 0.04, x + o + 0.04, y + 0.42, q + 0.04, 15);
  }
}

function counter(k: Kit, f: HeroFrame, a: number, b: number, q: number, y: number, col: Hex) {
  k.use(inner('paint', col)).box(f, a, y, q - 0.7, b, y + 1.0, q, 31);
  k.use(inner('marble', '#d8d0c2', { rough: 0.3 })).box(f, a - 0.05, y + 1.0, q - 0.75, b + 0.05, y + 1.06, q + 0.05, 31);
  k.use(inner('paint', '#262626')).box(f, a + 0.5, y + 1.06, q - 0.4, a + 0.9, y + 1.36, q - 0.3, 31);
}

function menus(k: Kit, f: HeroFrame, a: number, b: number, h: number, q: number) {
  const n = Math.max(1, Math.floor((b - a) / 1.45)), x0 = (a + b) / 2 - (n * 1.45) / 2;
  k.use(inner('paint', '#222222')).box(f, x0 - 0.05, h - 0.05, q - 0.15, x0 + n * 1.45, h + 0.9, q, 63);
  for (let i = 0; i < n; i++) k.use(backlit('menu')).rect(f, x0 + i * 1.45 + 0.05, h, x0 + i * 1.45 + 1.4, h + 0.85, q + 0.02);
}

function shelves(k: Kit, f: HeroFrame, a: number, b: number, y: number, q: number) {
  const n = Math.max(1, Math.round((b - a) / 2.2)), w = (b - a) / n;
  k.use(inner('timber', '#5e4634')).box(f, a - 0.05, y, q - 0.3, b + 0.05, y + 2.5, q, 31);
  for (let i = 0; i < n; i++) k.use(backlit('shelf', 0.45)).rect(f, a + i * w + 0.04, y + 0.3, a + (i + 1) * w - 0.04, y + 2.42, q + 0.02);
}

export type Room = 'lobby' | 'food' | 'store';
const ROOM_OF: Record<Room, HeroRoom> = { lobby: 'lobby', food: 'cafe', store: 'shop' };
const ACCENT: Record<Room, Hex> = { lobby: '#4a4038', food: '#8e2a2c', store: '#7a3038' };

/** Modelled room behind clear glass. */
export function room(k: Kit, f: HeroFrame, g0: number, g1: number, d: number, depth: number, kind: Room, seed: number, y = FL, taper: Taper = [0, 0]) {
  const top = kind === 'lobby' ? SOF - 0.15 : HEADY, b = d - depth, r = new Rng(seed);
  if (!k.near) { shop(k, f, g0, g1, ROOM_OF[kind], seed, d); return; }
  // furnishing keeps inside the width left at the back of the room
  const s0 = g0 + taper[0] * depth * 0.85, s1 = g1 - taper[1] * depth * 0.85, c = (s0 + s1) / 2, W = s1 - s0;
  const wall: Hex = kind === 'lobby' ? '#a89a88' : '#a48c74';
  shell(k, f, g0, g1, y, top, d, b, wall, '#948a7c', taper);
  surround(k, f, g0, g1, d, top, SOF, L.paint(ACCENT[kind], { bounce: 0.45 }));
  const back = (rm: HeroRoom, a: number, e: number): void => {
    const w: HeroWindow = { room: rm, tint: '#6a645c', lit: 0.7, kelvin: 3200, depth: 8, seed: seed + 7, reflect: 0.1, bars: [3, 1], frameColor: '#33353a', grade: { gain: 1.8 } };
    k.pane(f, a, y, e, top - 0.4, b + 0.05, w);
  };
  if (kind === 'lobby') {
    back('lobby', g0 + taper[0] * depth + 0.2, g1 - taper[1] * depth - 0.2);
    // shop windows along both walls of the passage
    for (const [x, t, dir] of [[g0, taper[0], 1], [g1, -taper[1], -1]]) for (let q = d - 1.2; q - 3 > b; q -= 3.6) {
      const A = Q(f, x + t * (d - q) + dir * 0.04, q), B = Q(f, x + t * (d - q + 3) + dir * 0.04, q - 3), g = dir > 0 ? F(A, B) : F(B, A);
      k.pane(g, 0, y, g.len, top - 0.6, 0, { room: (Math.round(q) + dir) % 2 ? 'shop' : 'cafe', tint: '#5a544c', lit: 0.6, kelvin: 3100, depth: 5, seed: seed + Math.round(-q * 3) + dir, reflect: 0.15, bars: [2, 1], frameColor: '#33353a', grade: { gain: 1.6 } });
    }
    if (W > 4.5) {
      k.use(inner('granite', '#9a8e80'));
      for (const [x, t, dir] of [[g0, taper[0], 1], [g1, -taper[1], -1]]) for (const q of [d - 4.5, d - 8.1]) if (q > b + 0.5) { const m = x + t * (d - q) + dir * 0.2; k.box(f, m - 0.3, y, q - 0.3, m + 0.3, top, q + 0.3, 15); }
      // directory totem and a wayfinding board hung over the passage
      k.use(inner('paint', '#2c2c2e')).box(f, s1 - 1.9, y, d - 2.4, s1 - 0.9, y + 2.2, d - 2.2, 31);
      k.use(backlit('dir')).rect(f, s1 - 1.8, y + 0.9, s1 - 1.0, y + 2.1, d - 2.18);
      k.use(inner('paint', '#2c2c2e')).box(f, c - 1.4, top - 0.9, d - 5.1, c + 1.4, top - 0.45, d - 5, 63);
      k.sign(f, c - 1.3, top - 0.82, c + 1.3, top - 0.53, d - 4.98, 'MALL  ·  MRT', '#f0e6d0', 0.8);
      k.use(inner('timber', '#8a6a4c')).box(f, s0 + 0.8, y, d - 6.5, s0 + 1.3, y + 0.45, d - 4.8, 31);
      k.use(inner('granite-polished', '#5a5048', { rough: 0.3 })).flat(f, c - 1.2, c + 1.2, b, d, y + 0.01);
    }
  } else if (kind === 'store') {
    shelves(k, f, s0 + 0.4, s1 - 0.4, y, b + 0.35);
    for (const x of [s0 + 1.3, s1 - 1.3]) shelves(k, f, x - 0.9, x + 0.9, y, d - 3.4);
    counter(k, f, s0 + 0.5, c, d - 1.0, y, ACCENT.store);
  } else {
    counter(k, f, s0 + 0.8, s1 - 0.8, b + 2.2, y, ACCENT[kind]);
    k.use(inner('steel-brushed', '#a8aaaa')).box(f, s0 + 0.5, y, b, s1 - 0.5, y + 1.0, b + 0.7, 17);
    menus(k, f, s0 + 1, s1 - 1, y + 2.3, b + 1.2);
    for (let x = s0 + 1.4; x < s1 - 1; x += 2.4) for (const q of [d - 1.5, d - 3.6]) if (q > b + 3) {
      table(k, f, x, q, y, r.pick<Hex>(['#9a3a34', '#c8b8a0', '#5a5a5a']));
    }
  }
  if (kind !== 'lobby') for (const [x, t, dir] of [[g0, taper[0], 1], [g1, -taper[1], -1]]) {
    // dress both side walls
    const at = (q: number) => Q(f, x + t * (d - q) + dir * 0.03, q), A = at(d - 0.8), B = at(b + 2.4), g = dir > 0 ? F(A, B) : F(B, A);
    if (kind === 'store') shelves(k, g, 0.1, g.len - 0.1, y, 0.3);
    else {
      k.use(inner('timber', '#8a6a4e')).box(g, 0, y, 0, g.len, y + 1.1, 0.08, 17);
      const n = Math.max(1, Math.floor(g.len / 1.6));
      for (let i = 0; i < n; i++) {
        const m = (g.len * (i + 0.5)) / n;
k.use(backlit('menu', 0.6)).rect(g, m - 0.6, y + 1.6, m + 0.6, y + 2.35, 0.04);
      }
    }
  }
  for (const q of [d - 1.8, b + 2.2]) k.light(k.p(f, c, top - 0.6, q), '#ffd6aa', 1.6, 8);
  frontage(k, f, g0, g1, d, y, top, kind);
}

/** Display windows either side of the doors of a modelled room. */
function frontage(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, y: number, top: number, kind: Room) {
  const W = s1 - s0, c = (s0 + s1) / 2, hw = kind === 'lobby' ? Math.min(1.4, W / 2 - 0.1) : 1.05, dc = kind === 'store' ? s1 - hw - 0.3 : c;
  k.use(L.CLEAR).rect(f, s0, y, s1, top, d);
  const fr = kind === 'lobby' ? BRONZE : L.FRAME;
  for (const [p, q] of [[s0, dc - hw], [dc + hw, s1]]) {
    if (q - p < 0.4) continue;
    if (kind !== 'lobby') k.use(L.DARKSTONE).box(f, p, 0, d, q, y + 0.4, d + 0.12, 29);
    mullions(k, f, p, q, kind === 'lobby' ? y : y + 0.4, top, d, 1.8, y + 2.6, fr);
  }
  k.use(fr).box(f, s0, top - 0.1, d - 0.05, s1, top, d + 0.08, 33);
  doors(k, f, dc, hw, y, d, fr);
}

/** Covered drive into the block. */
export function drive(k: Kit, f: HeroFrame, s0: number, s1: number, depth = 12) {
  const b = -depth, c = (s0 + s1) / 2;
  if (k.far) { k.use(L.SHADE).rect(f, s0, 0, s1, SOF, -0.3); return; }
  k.use(L.ASPHALT).flat(f, s0, s1, b, 0.4, 0.14);
  k.use(L.CEIL).flat(f, s0, s1, b, 0, SOF, true);
  k.use(L.STONE_FOOT); k.jamb(f, s0, 0, SOF, b, 0, 1); k.jamb(f, s1, 0, SOF, b, 0, -1);
  k.use(L.SHADE).rect(f, s0, 0, s1, SOF, b);
  if (!k.near) return;
  k.pane(f, c - 1.5, 0.14, c + 1.5, 3.2, b + 0.05, L.shopGlass(77, 0.5, { room: 'lobby', bars: [3, 1], frameColor: '#33353a' }));
  k.use(L.LAMP); for (let q = -2; q > b; q -= 4) k.flat(f, c - 1, c + 1, q - 0.08, q + 0.08, SOF - 0.03, true);
  k.use(L.paint('#c8c8c4')).box(f, s0 + 0.6, 0.1, -6, s0 + 0.9, 1.1, -5.7, 31);
  k.use(L.paint('#b03a30')).box(f, s0 + 0.9, 1.0, -5.9, c, 1.08, -5.82, 63);
  k.light(k.p(f, c, SOF - 0.6, -5), L.LAMPW, 1.0, 10);
}
