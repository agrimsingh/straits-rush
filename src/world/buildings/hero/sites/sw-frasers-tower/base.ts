// Ground storeys of the tower: the lobby wrapped around the lift core, and the covered walkway
// under the raked louvre screen on Cecil Street. Layout follows the published ground plan.
import { Rng, lerp } from '../../../core/geom';
import type { Hex, Vec3 } from '../../../core/types';
import { at, frameOn } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import { FOLD_C as C, FOLD_OUT, LD } from './front';
import { DOWN, F0, LEDGE, M, NE, NW, SE, SW, UP, along, bar, beam, bev, both, chamfer, art, crop, cropRect, face, hedge, indoors, lit, openSeed, out, pane4, panels, pot, rail, tree, variant, vary, xz } from './kit';
import { bamboo, bench, bin, bollard, busPole, cabinet, cctv, grate, planter } from './props';
import type { K } from './kit';
import { downlight, gate, glazing, glow, light, sofa, surf } from './rooms';
import { CB, COLS } from './sides';

const FLR = 0.45, LOBBY = F0 - 0.1;
const CEIL = 4.6, RAKE = 1.8, CD = -3.0; // Cecil walkway
// Lobby plan in the front frame: west glass, east glass, core sides and core front.
const LW = 3.0, LE = SW.len + CD, K0 = C - 7.5, K1 = C + 7.5, KD = -10.5, END = -COLS[2], WEND = -30;

const STONE: HeroSurface = surf('limestone', '#8c8274', { rough: 0.6, scale: 2, detail: 0.5 });
const FLOOR: HeroSurface = surf('granite-polished', '#44474b', { rough: 0.22, scale: 2.5, detail: 0.5 });
const CEILING: HeroSurface = surf('panel', '#5e6264', { rough: 0.5, metal: 0.1 });
const CHROME: HeroSurface = surf('steel-brushed', '#a8acae', { rough: 0.25, metal: 0.9 });
const GLASS: HeroSurface = { ...M.smoke, frost: 0.3 };
const MULL: HeroSurface = surf('paint', '#8a9096', { rough: 0.45, metal: 0.3, detail: 0 });
const WALK: HeroSurface = surf('granite', '#5c5d60', { wear: 0.45, rough: 0.7, scale: 1.5 });
const PIER: HeroSurface = surf('granite', '#8a827a', { wear: 0.35, scale: 1.5, rough: 0.6, glow: 0.045, glowColor: '#fff0e4' });
const FOOT: HeroSurface = surf('granite', '#4c4a49', { wear: 0.7, scale: 1.5, rough: 0.75 });

/** Frame on the core's side walls, facing into each hall. */
const westCore = frameOn(xz(SW, K0, WEND), xz(SW, K0, KD)), eastCore = frameOn(xz(SW, K1, KD), xz(SW, K1, END));

function liftPortal(k: K, f: HeroFrame, s: number, y: number) {
  const m = k.m;
  m.use(surf('granite-polished', '#2e2c2b', { rough: 0.35 })).box(f, s - 1.9, y, 0, s + 1.9, y + 8.5, 0.25, 13);
  m.use(surf('limestone', '#8a7c66', { glow: 0.05, glowColor: '#ffd8a8' })).rect(f, s - 1.3, y, s + 1.3, y + 7.6, 0.27);
  m.use(M.dark).rect(f, s - 1.3, y + 4.2, s + 1.3, y + 4.5, 0.29);
  for (const o of [-1.0, 0.2]) m.use(M.steel).rect(f, s + o, y, s + o + 0.8, y + 2.8, 0.29);
  m.sign(f, s + 1.35, y + 3.4, s + 1.85, y + 4.2, 0.3, { text: '29', color: '#d8d8d8', glow: 0.4 });
}

function lobby(k: K) {
  const m = k.m, f = SW, g = k.g, y0 = g + FLR, y1 = g + LOBBY, L = f.len;
  // Forecourt.
  m.use(M.paving).box(f, -3, g - 0.4, LD, L + 5.4, g + 0.12, 11, 29);
  m.use(M.soffit).box(f, 0, y1, LD, L, y1 + 0.1, 0, 32);
  m.use(M.soffit).box(f, 0, y1, WEND, LW, y1 + 0.1, LD, 32);
  m.use(M.aluDark).box(f, 0, y1 - 0.3, -0.3, L, g + F0, 0.02, k.lod ? 1 : 33);
  if (k.lod) m.use(M.graniteFoot).box(f, LW, g, LD, LE, y0, LD + 1.2, 29);
  else {
    rail(m.use(M.graniteFoot), f, LW, g, LD, LE, y0, LD + 1.2, 0.03, 29, WALK);
    rail(m.use(M.granite2), f, C - 8, g, LD + 1.2, C + 8, g + 0.28, LD + 1.6, 0.025, 29);
    grate(k, f, 2, L, g + 0.12, 1.0);
  }
  // Tall dark glazing across the whole front.
  // Only the entrance bay is see-through; the rest is dark reflective glass over the halls.
  const mid = y0 + 5.6, w0 = { bay: 1.82, lit: 0.3, kelvin: 3600, seed: 21, glass: CLEAR, reflect: 0.5, frame: MULL, slim: 0.025 };
  const side = { ...w0, mapped: true, reflect: 0.6, tint: '#2a343c', group: 4, lit: 0.2, photo: 'lobby', seeds: [variant(1, 3), variant(0, 5), variant(1, 8)] };
  for (const [a, b] of [[LW, C - 6.3], [C + 6.3, LE]]) {
    const o = k.lod ? side : { ...w0, glass: CLEAR };
    glazing(k, f, a, b, y0, mid, LD, { ...o, rows: [y0 + 3.0] }); glazing(k, f, a, b, mid, y1, LD, { ...o, rows: [y0 + 8.6], lit: 0.15 });
  }
  glazing(k, f, C - 6.3, C + 6.3, y0, mid, LD, { ...w0, rows: [y0 + 3.0], doorAt: [C - 2.6, C, C + 2.6] });
  glazing(k, f, C - 6.3, C + 6.3, mid, y1, LD, { ...w0, rows: [y0 + 8.6] });
  // The two stainless drums that flank the entrance.
  for (const o of [-6.3, 6.3]) {
    const [x, z] = xz(f, C + o, LD + 0.3), n = k.lod ? 10 : 28;
    if (k.lod) { m.use(CHROME).cyl(x, z, 1.55, y0, y0 + 5.6, n, 1.55, true); continue; }
    const pos: Vec3[] = [], nrm: Vec3[] = [], uv: [number, number][] = [], idx: number[] = [];
    for (let i = 0; i <= 32; i++) {
      const c = Math.cos((i / 32) * 6.2832), s = -Math.sin((i / 32) * 6.2832);
      pos.push([x + c * 1.55, y0, z + s * 1.55], [x + c * 1.55, y0 + 5.6, z + s * 1.55]); nrm.push([c, 0, s], [c, 0, s]); uv.push([i / 32, 0], [i / 32, 1]);
      if (i < 32) idx.push(i * 2, i * 2 + 2, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 1);
    }
    m.use(art('drum', { metal: 0.35 })).raw(pos, nrm, uv, idx);
    m.use(CHROME).cyl(x, z, 1.55, y0 + 5.59, y0 + 5.6, 32);
    m.use(M.graniteDark).cyl(x, z, 1.57, y0, y0 + 0.25, 32, 1.57, false);
  }
  // Freestanding name sign.
  const ss = 13.6, sd = 2.0;
  m.use(M.graniteDark).box(f, ss - 2, g, sd - 0.5, ss + 2, g + 3.0, sd, k.lod ? 29 : 31);
  if (k.lod < 2) m.use(lit('name', 0.6, '#fff0dc')).rect(f, ss - 1.9, g + 1.35, ss + 1.9, g + 2.9, sd + 0.02);
  if (k.lod) return;
  for (const s of [C - 5, C - 2.5, C + 2.5, C + 5, 30, 34.5, 39]) bollard(k, f, s, g + 0.12, 2.2);
  for (const [s, d] of [[5, 6], [39, 5]]) planter(k, f, s, g + 0.12, d);
  for (const [s, d, h] of [[2.5, 4, 6.5], [41.5, 7, 6]]) { const [x, z] = xz(f, s, d); tree(k, x, g + 0.12, z, h); }
  for (const s of [LW + 1, LE - 1]) cctv(k, f, s, y0 + 3.4, LD + 0.08);

  indoors(k, () => {
    const P = (s: number, h: number, d: number) => at(f, s, h, d);
    // Floor and ceiling of the U-shaped hall.
    for (const [a, b, d0, d1] of [[LW, LE, KD, LD], [LW, K0, WEND, KD], [K1, LE, END, KD]]) {
      m.use(FLOOR).box(f, a, y0 - 0.1, d0, b, y0, d1, 16);
      m.use(CEILING).box(f, a, y1, d0, b, y1 + 0.1, d1, 32);
    }
    m.use(STONE).rect(f, LW, y0, K0, y1, WEND); m.rect(f, K1, y0, LE, y1, END); m.rect(f, K0, y0, K1, y1, KD);
    m.rect(westCore, 0, y0, westCore.len, y1); m.rect(eastCore, 0, y0, eastCore.len, y1);
    liftPortal(k, westCore, 6, y0); liftPortal(k, westCore, 15, y0);
    // Warm timber portal on the core front, with the stainless wave sculpture.
    m.use(lit('timber', 0.8, '#ffd0a0')).rect(f, C - 4.6, y0, C + 4.6, y0 + 10.5, KD + 0.05);
    m.use(M.dark).box(f, C - 4.6, y0 + 3.0, KD, C + 4.6, y0 + 3.5, KD + 0.3, LEDGE);
    m.use(CHROME);
    for (let i = 0; i < 9; i++) {
      const q = (t: number, o: number) => { const a = t * 4.2 + i * 0.28; return P(C - 0.6 + i * 0.12 + Math.sin(a) * 2.6 * (0.4 + t) + o, y0 + 3.8 + t * 6.2, KD + 0.7 + Math.cos(a) * 0.45); };
      for (let j = 0; j < 8; j++) { const t = j / 8, u = t + 1 / 8; both(m, [q(t, -0.12), q(t, 0.12), q(u, 0.12), q(u, -0.12)]); }
    }
    // Dark linear slots across each hall's ceiling.
    const slot = (a: number, b: number, d0: number, d1: number) => {
      m.use(M.shadow).box(f, a, y1 - 0.02, d0, b, y1, d1, 32);
      const n = 5;
      for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, wide = b - a > d1 - d0; downlight(k, P(wide ? lerp(a, b, t) : (a + b) / 2, y1 - 0.02, wide ? (d0 + d1) / 2 : lerp(d0, d1, t)), M.lamp, 0.12); }
    };
    for (let d = WEND + 2; d < KD; d += 3.2) slot(LW + 2.5, K0 - 2.5, d, d + 0.45);
    for (let d = END + 2; d < KD; d += 3.2) slot(K1 + 2, LE - 2, d, d + 0.45);
    for (let s = LW + 3; s < LE - 2; s += 4) slot(s, s + 0.45, KD + 1.8, LD - 1.8);
    // Raking stainless piers inside the side glazing.
    m.use(CHROME);
    for (const c of COLS.slice(0, 3)) bar(m, P(LW + 0.8, y0, -c), P(LW + 2.6, y1, -c), out(f), 1.3, 0.9, false, 0.06);
    // Pale concierge desk in the west hall.
    const dk = frameOn(xz(f, LW + 4.2, -13), xz(f, LW + 4.2, -19));
    bev(m.use(STONE), dk, 0, y0, -0.9, 5, y0 + 1.05, 0, 0.04, 31, M.marble);
    m.use(glow('#d8c8b0', 0.25, '#ffd8a0')).rect(dk, 0.1, y0 + 0.75, 4.9, y0 + 0.8, 0.01);
    bev(m.use(STONE), dk, 5, y0, -0.9, 6.4, y0 + 0.75, 0, 0.04, 31);
    // Seating at the front.
    const fab = surf('fabric', '#8a7c6c');
    sofa(k, f, 8, y0, -7.5, 2.4, fab); sofa(k, f, 35.5, y0, -8, 2.4, fab);
    for (const s of [8, 35.5]) { const [x, z] = xz(f, s, -6); m.use(M.timber).cyl(x, z, 0.55, y0 + 0.38, y0 + 0.44, 16); m.use(M.dark).cyl(x, z, 0.3, y0, y0 + 0.38, 10, 0.3, false); }
    m.use(surf('fabric', '#3e3f41')).box(f, C - 4, y0, LD - 1.8, C + 4, y0 + 0.015, LD - 0.1, 16);
  }, 1);
  for (let s = LW + 3.5; s < K0 - 1; s += 1.0) gate(k, f, s, y0, -22);
  for (const s of [8, 16, 23, 30, 36]) light(k, f, s, y1 - 3, -6.5, 0.45, 13, '#ffe6c8');
  light(k, f, C, y0 + 7, KD + 2.5, 4, 11, '#ffb870'); light(k, f, C, y0 + 2.5, KD + 2.5, 2.5, 8, '#ffb870');
  for (const d of [-15, -24]) light(k, f, 9, y1 - 3, d, 0.3, 13, '#fff0e0');
  light(k, f, 10, g + 5, 2, 1.8, 16, '#ffe8cc', true);
  light(k, f, 35, g + 5, 2, 1.8, 16, '#ffe8cc', true);
  hall(k);
  westHall(k);
  m.light({ pos: at(f, C, g + 7, FOLD_OUT - 1.5), color: '#ffe6c8', intensity: 1.1, range: 16, live: true, dir: [0, -1, 0], cone: 1.0 });
}

const CLEAR: HeroSurface = { mat: 'glass-clear', tint: '#c8d4d8', rough: 0.06, photo: 'clear' };
const WARM: Hex = '#fff4e8';
/** Depth of the back wall of the east hall seen from Cecil Street. */
const HALL = -12.5;

/** Run of backdrop tiles along a wall, alternating mirrored copies. */
function backdrop(m: K['m'], f: HeroFrame, s0: number, s1: number, y0: number, y1: number, d: number, tiles: string[], g: number, w: number, c: Hex = WARM) {
  const n = Math.max(1, Math.round((s1 - s0) / w)), p = (s1 - s0) / n;
  for (let i = 0; i < n; i++) cropRect(m.use(lit(tiles[i % tiles.length], g, c)), f, s0 + i * p, y0, s0 + (i + 1) * p, y1, d, i % 2, 0, 1 - (i % 2), 1);
}
/** Tiled horizontal surface inside a frame. */
function deck(m: K['m'], f: HeroFrame, s0: number, s1: number, d0: number, d1: number, y: number, down: boolean, size = 6) {
  const n = Math.max(1, Math.round((s1 - s0) / size)), q = Math.max(1, Math.round((d1 - d0) / size)), a = (s1 - s0) / n, b = (d1 - d0) / q;
  for (let i = 0; i < n; i++) for (let j = 0; j < q; j++) {
    const s = s0 + i * a, d = d0 + j * b;
    if (down) m.quad(at(f, s, y, d), at(f, s + a, y, d), at(f, s + a, y, d + b), at(f, s, y, d + b));
    else m.quad(at(f, s, y, d + b), at(f, s + a, y, d + b), at(f, s + a, y, d), at(f, s, y, d));
  }
}

const LOBBY_G = 0.28;
/** Mean emission of a non-atlas surface lit from within the room. */
const lamp = (s: HeroSurface, g: number, c: Hex = WARM): HeroSurface => ({ ...s, glow: g, glowColor: c, indoor: 0.5 });
const STRIP: HeroSurface = { mat: 'emissive', tint: '#d8d6d2', glow: 0.4, glowColor: WARM, indoor: 0.6 };
const PALE: HeroSurface = lamp(surf('limestone', '#b8b0a4', { rough: 0.6 }), 0.16);
const SATIN: HeroSurface = lamp(surf('steel-brushed', '#a4a8ac', { rough: 0.35, metal: 0.5 }), 0.1);
const INK: HeroSurface = lamp(surf('granite-polished', '#2c2d30', { rough: 0.35 }), 0.12);
const L_ = (tile: string, g: number, c: Hex = WARM) => lit(tile, g, c, { wear: 0 });
/** Wall across the depth of the Cecil frontage at s, facing back toward the approach. */
const facing = (s: number, d0: number, d1: number) => frameOn(xz(SE, s, d0), xz(SE, s, d1));
const away = (s: number, d0: number, d1: number) => frameOn(xz(SE, s, d1), xz(SE, s, d0));

/** Lit walls of the west hall and the core front, seen through the entrance glazing. */
function westHall(k: K) {
  const m = k.m, f = SW, y0 = k.g + FLR, y1 = k.g + LOBBY - 0.1;
  cropRect(m.use(lit('endwall', LOBBY_G, WARM)), f, LW + 0.1, y0, K0 - 0.1, y1, WEND + 0.05, 0.1, 0, 0.9, 1);
  backdrop(m, westCore, 0, westCore.len, y0, y1, 0.32, ['core'], LOBBY_G * 0.85, 20);
  for (const [a, b] of [[K0, C - 4.6], [C + 4.6, K1]]) cropRect(m.use(lit('stone', LOBBY_G * 0.6, WARM)), f, a, y0, b, y1, KD + 0.03);
  deck(m.use(lit('floor', LOBBY_G * 0.55, WARM)), f, LW, K1, KD, LD, y0 + 0.02, false, 8);
  deck(m.use(lit('ceil', LOBBY_G * 0.7, WARM)), f, LW, LE, KD, LD, y1 - 0.03, true, 6);
  deck(m, f, LW, K0, WEND, KD, y1 - 0.03, true, 6);
  // Cove light along the head of the core.
  m.use(STRIP).box(f, K0 + 0.2, y1 - 0.5, KD + 0.1, K1 - 0.2, y1 - 0.4, KD + 0.3, 33);
}

/** Escalator rising along a frame from (s0, y0) to (s1, y1), centred on depth d. `g` scales its light. */
function escalator(m: K['m'], f: HeroFrame, s0: number, y0: number, s1: number, y1: number, d: number, w = 1.5, g = 1) {
  const P = (s: number, y: number, o: number) => at(f, s, y, d + o), h = w / 2;
  m.use(g === 1 ? SATIN : lamp(surf('steel-brushed', '#8c9094', { rough: 0.4, metal: 0.4 }), 0.1 * g));
  for (const o of [-h, h]) {
    face(m, [P(s0, y0 - 0.6, o), P(s1, y1 - 0.6, o), P(s1, y1 + 0.25, o), P(s0, y0 + 0.25, o)], out(f, Math.sign(o)));
    face(m, [P(s0, y0 + 0.25, o), P(s1, y1 + 0.25, o), P(s1, y1 + 0.25, o * 0.7), P(s0, y0 + 0.25, o * 0.7)], UP);
  }
  face(m, [P(s0, y0 - 0.6, -h), P(s1, y1 - 0.6, -h), P(s1, y1 - 0.6, h), P(s0, y0 - 0.6, h)], DOWN);
  // Steps.
  const n = Math.round((y1 - y0) / 0.22), tread = lamp(surf('steel-dark', '#5a5c60'), 0.3 * g), riser = lamp(surf('steel-dark', '#34363a'), 0.2 * g);
  for (let i = 0; i < n; i++) {
    const a = lerp(s0, s1, i / n), b = lerp(s0, s1, (i + 1) / n), ya = lerp(y0, y1, i / n), yb = lerp(y0, y1, (i + 1) / n);
    face(m.use(riser), [P(a, ya, -h * 0.7), P(a, ya, h * 0.7), P(a, yb, h * 0.7), P(a, yb, -h * 0.7)], along(f, -1));
    face(m.use(tread), [P(a, yb, -h * 0.7), P(b, yb, -h * 0.7), P(b, yb, h * 0.7), P(a, yb, h * 0.7)], UP);
  }
  const strip = { ...STRIP, glow: 0.4 * Math.max(0.6, g) };
  for (const o of [-h * 0.8, h * 0.8]) {
    m.use(strip); bar(m, P(s0, y0 + 0.3, o), P(s1, y1 + 0.3, o), out(f), 0.08, 0.08);
    m.use(INK); bar(m, P(s0, y0 + 1.0, o), P(s1, y1 + 1.0, o), out(f), 0.1, 0.08);
    m.use({ ...M.clear, tint: '#b8c4c8' }); face(m, [P(s0, y0 + 0.25, o), P(s1, y1 + 0.25, o), P(s1, y1 + 1.0, o), P(s0, y0 + 1.0, o)], out(f, Math.sign(o)));
  }
}

/** Member with the current lit tile on each long face. */
function pierBar(m: K['m'], a: Vec3, b: Vec3, w: number, t: number) {
  const T = along(SE, w / 2), N = out(SE, t / 2);
  const c = (p: Vec3, i: number, j: number): Vec3 => [p[0] + T[0] * i + N[0] * j, p[1], p[2] + T[2] * i + N[2] * j];
  const R = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
  R.forEach(([i, j], q) => { const [i2, j2] = R[(q + 1) % 4]; m.quad(c(a, i, j), c(a, i2, j2), c(b, i2, j2), c(b, i, j)); });
}

/** The east hall behind the Cecil glazing, open up to the head of the louvre screen. */
function hall(k: K) {
  const m = k.m, f = SE, y0 = k.g + FLR, y1 = k.g + LOBBY - 0.1, s0 = -LD + 0.1, s1 = -END - 0.1;
  const far = facing(s1, HALL, CD);
  // Tall washed stone over a furnished ground band of timber, planting and lift doors.
  cropRect(m.use(L_('upper', LOBBY_G * 1.15)), f, s0, y0 + 5.2, s0 + 12, y1, HALL);
  cropRect(m.use(L_('core', LOBBY_G * 1.15)), f, s0 + 12, y0 + 5.2, s1, y1, HALL, 0.05, 0.4, 0.6, 1);
  cropRect(m.use(L_('hall', LOBBY_G * 0.95)), f, s0, y0, s1, y0 + 5.2, HALL);
  m.use(INK).box(f, s0, y0 + 5.0, HALL, s1, y0 + 5.4, HALL + 0.4, 49);
  cropRect(m.use(L_('endwall', LOBBY_G)), far, 0, y0, far.len, y0 + 6.0, 0);
  cropRect(m.use(L_('upper', LOBBY_G * 1.1)), far, 0, y0 + 6.0, far.len, y1, 0, 0, 0.2, 0.8, 1);
  deck(m.use(L_('floor', LOBBY_G * 0.6)), f, s0, s1, HALL, CD, y0 + 0.02, false, 8);
  deck(m.use(L_('ceil', LOBBY_G * 0.7)), f, s0, s1, HALL, CD, y1, true, 6);
  // Light lines along the head of the core and across the ceiling.
  m.use(STRIP);
  m.box(f, s0, y1 - 0.45, HALL + 0.05, s1, y1 - 0.33, HALL + 0.3, 33);
  for (const d of [HALL + 3.5, HALL + 6.5]) m.box(f, s0 + 0.5, y1 - 0.12, d, s1 - 0.5, y1 - 0.04, d + 0.22, 37);
  // Broad raking stainless piers inside the glazing.
  m.use(L_('steel', LOBBY_G * 0.45));
  for (const c of COLS.slice(0, 2)) pierBar(m, at(f, c, y0, CD - 1.6), at(f, c, y1, CD - 3.6), 0.9, 0.8);
  // A mezzanine crosses the end of the hall, reached by a pair of escalators.
  const ym = y0 + 5.6, e1 = 20.4;
  m.use(PALE).box(f, e1, ym - 0.6, HALL, s1, ym, CD - 3.6, 37);
  m.use(STRIP).box(f, e1 + 0.2, ym - 0.66, CD - 4.2, s1 - 0.2, ym - 0.6, CD - 4.0, 37);
  m.use(SATIN).box(f, e1, ym + 1.0, CD - 3.7, s1, ym + 1.07, CD - 3.62, 49);
  m.box(f, e1, ym + 1.0, HALL, e1 + 0.08, ym + 1.07, CD - 3.62, 60);
  m.use(M.clear).rect(f, e1, ym, s1, ym + 1.0, CD - 3.66);
  m.box(f, e1, ym, HALL, e1 + 0.02, ym + 1.0, CD - 3.66, 4);
  m.use(INK).rect(f, e1 + 0.2, ym - 0.55, s1 - 0.2, ym - 0.05, CD - 3.59);
  m.sign(f, e1 + 0.4, ym - 0.48, s1 - 0.4, ym - 0.12, CD - 3.57, { text: 'MRT', color: '#e8e8e8', glow: 0.6 });
  for (const d of [CD - 4.6, CD - 6.3]) escalator(m, f, 13.5, y0, e1, ym, d, 1.6);
  // Reception counter and seating.
  bev(m.use(lamp(surf('limestone', '#c4bcae'), 0.3)), f, 5.2, y0, CD - 4.6, 9.6, y0 + 1.05, CD - 3.8, 0.04, 31, M.marble);
  m.use(STRIP).rect(f, 5.3, y0 + 0.8, 9.5, y0 + 0.86, CD - 3.79);
  m.use(M.dark).rect(f, 5.3, y0, 9.5, y0 + 0.12, CD - 3.79);
  const fab = lamp(surf('fabric', '#6e665e'), 0.12);
  sofa(k, f, 8, y0, CD - 2.0, 2.6, fab);
  // Low planted trough inside the glazing.
  m.use(INK).box(f, 14.6, y0, CD - 1.1, 18.4, y0 + 0.5, CD - 0.4, 29);
  indoors(k, () => {
    hedge(k, f, 14.7, 18.3, y0 + 0.45, CD - 0.75, 0.7, 0.6, 12);
    for (const [s, d] of [[4.2, CD - 4.5], [10.6, CD - 3.4], [22.0, CD - 1.2]]) { const [x, z] = xz(f, s, d); pot(k, x, y0, z, 1.5); }
  }, 1);
  // Speed gates across the hall.
  const gf = frameOn(xz(f, 10.4, CD - 0.8), xz(f, 10.4, CD - 3.0));
  for (let s = 0.3; s < gf.len; s += 1.1) gate(k, gf, s, y0, 0);
  for (const s of [6, 14, 20]) light(k, f, s, y0 + 3.5, CD - 3, 0.8, 10, '#fff0e0');
}

/** Depth of the raked screen at height h. */
const H0 = CEIL + 0.35, H1 = F0 - 0.45;
const rake = (h: number) => lerp(RAKE, 0.25, (h - H0) / (H1 - H0));
const BLADE: HeroSurface = surf('paint', '#a8abb0', { rough: 0.58, wear: 0.3 });
const CLAD: HeroSurface = surf('paint', '#a8abaf', { rough: 0.45, metal: 0.25, wear: 0.25, detail: 0 });
const UNDER: HeroSurface = surf('paint', '#55585c', { rough: 0.65, wear: 0.3 });
/** Mean backlight behind each module north of the lobby, falling off as measured in night photos. */
const SCREEN = [0.12, 0.085, 0.05, 0.04];
/** Light caught by the blade undersides over the lobby. */
const BLADE_G = 0.11;
/** Backing behind the northern louvres. */
const GAL = -2.8;

function screen(k: K) {
  const m = k.m, f = SE, g = k.g, L = f.len, end = -END;
  const P = (s: number, h: number, o = 0): Vec3 => at(f, s, g + h, rake(h) + o);
  const Q = (s: number, h: number, d: number): Vec3 => at(f, s, g + h, d);
  const mods = [end, COLS[3], COLS[4], COLS[5], L];
  const u = (s: number) => (s - end) / (L - end);
  const backing = (d: number, k2 = 1) => SCREEN.forEach((v, i) => {
    const a = mods[i], b = Math.min(mods[i + 1], L - 0.1);
    cropRect(m.use(L_('screen', v * k2)), f, a, g + CEIL, b, g + F0, d, u(a), 0, u(b), 1);
  });
  if (k.lod === 2) {
    // The same falloff in flat bands, without the atlas.
    m.use(glow('#121417', 0.6, '#f2f0ec')).rect(f, 0, g + CEIL, end, g + F0, 0.3);
    SCREEN.forEach((v, i) => m.use(glow('#121417', Math.round(v * 25) / 10, '#f2f0ec')).rect(f, mods[i], g + CEIL, mods[i + 1], g + F0, 0.3));
  } else if (k.lod) {
    cropRect(m.use(L_('upper', LOBBY_G * 0.9)), f, 0, g + CEIL, end, g + F0, -1.6, 0, 0.2, 1, 1);
    backing(-1.6);
    face(m.use(M.aluDark), [P(L - 0.1, H0 - 0.3), P(L - 0.1, F0), Q(L - 0.1, F0, -1.6), Q(L - 0.1, CEIL, -1.6)], along(f, 1));
  } else {
    // Over the lobby the screen looks straight into the tall hall.
    deck(m.use(L_('ceil', LOBBY_G * 0.7)), f, 0, end, CD, 0.3, g + LOBBY - 0.1, true);
    crop(m.use(L_('stone', LOBBY_G * 0.8)), [Q(end, CEIL, CD), Q(end, CEIL, rake(CEIL)), Q(end, F0, rake(F0)), Q(end, F0, CD)], 0, 0.3, 1, 1);
    // A low beam and a line of light just inside the foot of the screen.
    m.use(INK).box(f, 0.5, g + CEIL, CD - 0.3, end, g + CEIL + 0.5, CD, 19);
    m.use(STRIP).box(f, 1, g + CEIL + 0.5, CD - 0.25, end - 0.5, g + CEIL + 0.62, CD - 0.1, 17);
    // North of the lobby: a shallow lit void with its own level in every module.
    backing(GAL);
    SCREEN.forEach((v, i) => {
      const a = mods[i], b = Math.min(mods[i + 1], L - 0.1);
      deck(m.use(L_('ceil', v * 0.8)), f, a, b, GAL, 0.3, g + F0 - 0.05, true);
      crop(m.use(L_('stairs', v * 0.7)), [Q(b - 0.02, CEIL, GAL), Q(b - 0.02, CEIL, rake(CEIL)), Q(b - 0.02, F0, 0.2), Q(b - 0.02, F0, GAL)], 0, 0, 0.6, 1);
      // Slim inner posts give the void some parallax.
      m.use(lamp(surf('paint', '#4a4a4c'), v * 0.8));
      for (let s = a + CB * 1.5; s < b - 1; s += CB * 1.5) m.box(f, s - 0.15, g + CEIL, GAL, s + 0.15, g + F0, GAL + 0.5, 13);
    });
    face(m.use(M.aluDark), [Q(end + 0.05, CEIL, CD), Q(end + 0.05, CEIL, GAL), Q(end + 0.05, F0, GAL), Q(end + 0.05, F0, CD)], along(f, 1));
    face(m.use(M.aluDark), [P(L - 0.05, H0 - 0.3), P(L - 0.05, F0), Q(L - 0.05, F0, GAL), Q(L - 0.05, CEIL, GAL)], along(f, 1));
  }
  if (k.lod === 2) face(m.use({ mat: 'louvre', tint: '#6c7076', scale: 3 }), [P(0, H0), P(L, H0), P(L, H1), P(0, H1)], out(f));
  else {
    const N = k.lod ? 7 : 14, p = (H1 - H0) / N, t = k.lod ? 0.3 : 0.13, dep = -0.3;
    const runs = [0, ...mods];
    for (let i = 0; i < N; i++) {
      const h = H0 + (i + 0.6) * p;
      for (let c = 0; c < 5; c++) {
        const a = runs[c], b = runs[c + 1];
        face(m.use(k.lod ? BLADE : vary(BLADE, i * 5 + c)), [P(a, h - t), P(b, h - t), P(b, h), P(a, h)], out(f));
        // Undersides catch the light from behind the screen.
        const v = c ? SCREEN[c - 1] * 0.6 : BLADE_G;
        m.use(L_('blades', Math.round(v * (i % 2 ? 0.85 : 1.1) * 500) / 500)).quad(P(a, h - 0.04, dep), P(b, h - 0.04, dep), P(b, h - t), P(a, h - t));
      }
      if (!k.lod) face(m.use(BLADE), [P(0, h), P(L, h), P(L, h + 0.1, dep), P(0, h + 0.1, dep)], UP);
    }
    for (let b = 1; b < 18; b++) { m.use(UNDER); bar(m, P(b * CB, H0, -0.22), P(b * CB, H1, -0.22), along(f), 0.16, 0.36); }
  }
  // Raking columns clad in metal panels carry on down to the pavement.
  const col = (s: number, w: number, t: number) => { m.use(CLAD); bar(m, at(f, s, g - 0.2, rake(-0.2) + 0.15), P(s, F0 + 0.3, 0.15), along(f), w, t, false, k.lod ? 0 : 0.05); };
  if (k.lod < 2) COLS.forEach((s) => col(s, 0.28, 0.65));
  col(0.4, 0.7, 1.1); col(L - 0.4, 0.7, 1.1);
  m.use(M.alu2); bar(m, P(0, H1 + 0.2, -0.1), P(L, H1 + 0.2, -0.1), UP, 0.4, 0.8, false, k.lod ? 0 : 0.05);
  // Layered dark lower edge.
  m.use(M.aluDark); bar(m, P(0, H0 - 0.2, -0.5), P(end, H0 - 0.2, -0.5), UP, 0.4, 1.2, false, k.lod ? 0 : 0.04);
  bar(m, P(end, H0 + 0.05, -0.3), P(L, H0 + 0.05, -0.3), UP, 0.16, 0.7, false, k.lod ? 0 : 0.03);
  if (!k.lod) { m.use(M.aluGrey); bar(m, P(0, H0 - 0.05, 0.1), P(L, H0 - 0.05, 0.1), UP, 0.12, 0.2); }
  // The south end is glazed up to the corner column.
  if (k.lod < 2) {
    const e = SW, Q = (h: number, d: number): [number, number] => [d, g + h], end = frameOn(xz(f, 0, CD), xz(f, 0, 4));
    const ret: [number, number][] = [[e.len + CD, g + FLR], [e.len + rake(FLR), g + FLR], [e.len + rake(CEIL), g + CEIL], [e.len + CD, g + CEIL]];
    m.use(FOOT).box(e, e.len + CD, g, -0.3, e.len + rake(FLR), g + FLR, 0.05, 17);
    if (k.lod) {
      pane4(m, e, ret, [e.len + CD, g + FLR, e.len + 3, g + CEIL], () => 0, { room: 'lobby', tint: '#2a343c', lit: 0.4, kelvin: 3600, reflect: 0.6, depth: 6, seed: variant(1, 3), bars: [3, 1], frameColor: '#6a7078', photo: 'lobby' });
      pane4(m, end, [Q(CEIL, 0), Q(CEIL, rake(CEIL) - CD), Q(F0, rake(F0) - CD), Q(F0, 0)], [0, g + CEIL, 5, g + F0], () => 0, { room: 'office-open', tint: '#2c3640', lit: 0.2, kelvin: 3600, reflect: 0.8, depth: 8, seed: openSeed(5), bars: [3, 4], frameColor: '#6a7078' });
    } else {
      // See-through corner glazing into the hall.
      const G = (s: number, h: number) => at(end, s - CD, g + h, 0);
      face(m.use(CLEAR), [G(CD, FLR), G(rake(FLR), FLR), G(rake(F0), F0), G(CD, F0)], out(end));
      m.use(MULL);
      for (let d = CD; d < 2.5; d += 1.5) { const top = d < 0.3 ? F0 : H0 + ((RAKE - d) / (RAKE - 0.25)) * (H1 - H0); m.box(end, d - CD - 0.04, g + FLR, -0.06, d - CD + 0.04, g + top, 0.04, 13); }
      for (let h = 3.4; h < F0; h += 2.2) m.box(end, 0, g + h - 0.04, -0.06, rake(h) - CD, g + h + 0.04, 0.04, LEDGE);
      m.use(WALK).box(f, -0.05, g, CD, 0.3, g + FLR, rake(FLR), 16);
      deck(m.use(lit('floor', LOBBY_G * 0.6, WARM)), f, 0, -LD, CD, 2.6, g + FLR + 0.02, false);
    }
  }
  m.use(M.soffit).box(f, 0, g + CEIL, CD, end, g + CEIL + 0.1, RAKE - 0.8, 16);
  m.box(f, end, g + CEIL, CD, L, g + CEIL + 0.1, 0.1, 16);
}

const COVE_G = 0.2, COVE_C: Hex = '#fbf2ff';
/** The cove eases off toward the north end. */
const COVE_RUN = [1, 0.85, 0.6, 0.5];
const CORR_G = 0.07, NORTH_G = 0.035, STAIR_G = 0.035, PIER_G = 0.026;

function walkway(k: K) {
  const m = k.m, f = SE, g = k.g, L = f.len, y = g + CEIL, y0 = g + 0.12, up = g + FLR, end = -END;
  m.use(WALK).box(f, -LD, g - 0.4, CD, L + 8, y0, 5.4, 29);
  // The cove north of the third pier: a broad recess under the blades, washed upward from its lower lip.
  const c0 = end, c1 = L - 1.0, yc = y - 0.15, yt = g + H0 + 0.05, dc = 0.3, dt = 1.15;
  if (k.lod === 2) {
    m.use({ ...M.soffitPale, tint: '#8a8a8c', glow: 0.3, glowColor: '#f4eef0' }).box(f, 0, y, CD, L, y + 0.1, RAKE - 0.9, 32);
    m.use(glow('#8a8a8c', 0.25, COVE_C)).rect(f, c0, yc, c1, y + 0.3, 1.0);
  } else if (k.lod) {
    deck(m.use(L_('soffit', 0.1, '#f6f0ee')), f, 0, end, CD, RAKE - 0.9, y, true, 6);
    deck(m, f, end, L, CD, dc, y, true, 6);
    m.use(L_('cove', COVE_G, COVE_C));
    for (let i = 0; i < 3; i++) { const w = (c1 - c0) / 3; m.quad(at(f, c0 + i * w, yc, dc), at(f, c0 + (i + 1) * w, yc, dc), at(f, c0 + (i + 1) * w, yt, dt), at(f, c0 + i * w, yt, dt)); }
  } else {
    // Panelled soffit with a pool under each downlight.
    const r = new Rng(77);
    for (let b = 0; b < 18; b++) {
      const a = b * CB, c = a + CB, lvl = Math.round((b < 7 ? r.range(0.11, 0.14) : r.range(0.06, 0.09)) * 100) / 100;
      m.use(L_('soffit', lvl, '#f6f0ee'));
      for (const [p, q, o] of [[a, Math.min(c, end), RAKE - 0.9], [Math.max(a, end), c, dc]]) if (q > p) m.quad(at(f, p, y, CD), at(f, q, y, CD), at(f, q, y, o), at(f, p, y, o));
    }
    const cuts = [c0, COLS[3], COLS[4], COLS[5], c1];
    for (let i = 0; i < 4; i++) {
      const a = cuts[i], b = cuts[i + 1];
      m.use(L_('cove', COVE_G * COVE_RUN[i], COVE_C));
      m.quad(at(f, a, yc, dc), at(f, b, yc, dc), at(f, b, yt, dt), at(f, a, yt, dt));
      // Lit return under the lip, so the band also reads from along the street.
      crop(m, [at(f, a, yc - 0.01, dc - 0.4), at(f, b, yc - 0.01, dc - 0.4), at(f, b, yc - 0.01, dc), at(f, a, yc - 0.01, dc)], 0, 0.18, 1, 0.3);
    }
    m.use(M.aluDark).box(f, c0, yc, dc - 0.4, c1, y, dc, 6);
    m.box(f, c1, y, dc, L, y + 0.1, RAKE - 0.8, 48);
  }
  // Raised landing along the lobby, ramping down past the third pier.
  const rd = -0.6, r1 = 29.5;
  if (k.lod) m.use(FOOT).box(f, -LD, g, CD, end, up, rd, 29);
  else {
    rail(m.use(FOOT), f, -LD, g, CD, end, up, rd, 0.03, 21, WALK);
    face(m.use(FOOT), [at(f, end, g, rd), at(f, r1, g, rd), at(f, r1, y0, rd), at(f, end, up, rd)], out(f));
    face(m.use(WALK), [at(f, end, up, rd), at(f, r1, y0, rd), at(f, r1, y0, CD), at(f, end, up, CD)], UP);
    grate(k, f, 22, 53, y0, 0.6);
    m.use(M.steel);
    for (const d of [rd - 0.1, CD + 0.5]) {
      for (const hh of [0.95, 0.65]) {
        beam(m, at(f, end - 0.8, up + hh, d), at(f, end, up + hh, d), 0.06, 6);
        beam(m, at(f, end, up + hh, d), at(f, r1, y0 + hh, d), 0.06, 6);
        beam(m, at(f, r1, y0 + hh, d), at(f, r1 + 0.5, y0 + hh, d), 0.06, 6);
      }
      for (let i = 0; i <= 4; i++) { const s = lerp(end, r1, i / 4), b = lerp(up, y0, i / 4); m.box(f, s - 0.03, b, d - 0.03, s + 0.03, b + 0.95, d + 0.03, 13); }
    }
  }
  // Stone piers behind the heavy columns, washed from the soffit.
  COLS.forEach((s, i) => {
    if (k.lod === 2) { m.use(PIER).box(f, s - 0.6, g, CD - 0.4, s + 0.6, y, CD + 0.6, 5); return; }
    m.use(L_('pier', PIER_G * (i < 3 ? 1.2 : 1))).box(f, s - 0.6, g, CD - 0.4, s + 0.6, y, CD + 0.6, k.lod ? 5 : 13);
    if (!k.lod && (i === 1 || i === 4)) cctv(k, f, s, y - 0.35, CD + 0.6);
  });
  if (k.lod === 2) {
    glazing(k, f, -LD, end, up, y, CD, { bay: 1.8, room: 'lobby', lit: 0.4, kelvin: 3800, seed: 30, rows: [up + 3.0], reflect: 0.1 });
    const dimG = (a: number, b: number, v: number, seed: number) => glazing(k, f, a, b, y0, y, CD, { bay: 1.8, room: 'lobby', lit: v, kelvin: 4000, seed, reflect: 0.1 });
    dimG(end, COLS[3], 0.2, 31); dimG(COLS[3], COLS[4], 0.25, 32); dimG(COLS[4], L, 0.12, 33);
  } else if (k.lod) {
    // The same interiors, flattened onto the glass line.
    cropRect(m.use(L_('hall', LOBBY_G * 0.8)), f, -LD, up, end, y, CD, 0, 0, 1, 0.85);
    cropRect(m.use(L_('corr', CORR_G)), f, end, y0, COLS[3], y, CD);
    cropRect(m.use(L_('esc', STAIR_G * 1.2)), f, COLS[3], y0, COLS[4], y, CD, 0, 0, 1, 0.8);
    cropRect(m.use(L_('service', NORTH_G)), f, COLS[4], y0, COLS[5], y, CD);
    cropRect(m.use(L_('corr', NORTH_G)), f, COLS[5], y0, L, y, CD, 0, 0, 0.5, 1);
  } else {
    // The lobby's east glazing looks into the deep hall.
    glazing(k, f, -LD, end, up, y, CD, { bay: 1.8, rows: [up + 3.0], glass: CLEAR, frame: MULL, slim: 0.035 });
    corridor(k, end, COLS[3], CORR_G, ['corr']);
    corridor(k, COLS[4], COLS[5], NORTH_G, ['service']);
    corridor(k, COLS[5], L, NORTH_G * 1.1, ['corr']);
    stair(k, f, COLS[3] + 0.6, COLS[4] - 0.6);
  }
  m.use(PIER).box(f, L - 0.5, g, CD - 0.2, L, y, CD + 0.2, 13);
  // Bamboo in low planters along the glazing, uplit from the bed.
  if (!k.lod) {
    for (const [a, b] of [[COLS[4] + 1, COLS[4] + 4.2], [COLS[3] - 3.4, COLS[3] - 1]]) {
      rail(m.use(FOOT), f, a, y0, CD + 0.1, b, y0 + 0.55, CD + 1.0, 0.03, 29, M.soil);
      hedge(k, f, a + 0.1, b - 0.1, y0 + 0.5, CD + 0.55, 0.8, 0.5, 12);
      for (let s = a + 0.6; s < b - 0.3; s += 1.0) bamboo(k, f, s, y0 + 0.5, CD + 0.55, 0.8 + ((s * 7) % 1) * 0.25);
      m.light({ pos: at(f, (a + b) / 2, y0 + 0.7, CD + 1.3), color: '#fff0d8', intensity: 0.5, range: 4, dir: [-f.n[0] * 0.4, 1, -f.n[1] * 0.4], cone: 1.0 });
    }
  }
  bin(k, f, 21.2, y0, 4.6);
  busPole(k, f, 30, y0, 4.6);
  for (let s = 30.8; s < 57; s += 3.5) bollard(k, f, s, y0, 5.0);
  cabinet(k, f, 53.6, y0, 2.4, true);
  busStop(k);
  // Dark link canopy toward the neighbouring bank.
  m.use(M.aluDark).box(f, L, g + 4.3, -2.5, L + 7.5, g + 4.6, 1.5, k.lod ? 49 : 63);
  if (k.lod < 2) m.use(M.dark).box(f, L + 6.8, g, -0.6, L + 7.0, g + 4.3, -0.4, 15);
  for (const s of [10, 34]) m.light({ pos: at(f, s, g + 3.8, 1.5), color: '#f4ece4', intensity: 0.7, range: 10, live: true, dir: [f.n[0] * 0.4, -1, f.n[1] * 0.4], cone: 1.1 });
  light(k, f, 42, g + 3.0, 3.4, 1.6, 14, '#e8eef6', true);
}

/** Corridor behind the glazing of the service half: downlit stone over planting. */
function corridor(k: K, a: number, b: number, lvl: number, tiles: string[]) {
  const m = k.m, f = SE, g = k.g, y0 = g + 0.12, y = g + CEIL, d = CD - 3.6, side = facing(b - 0.05, d, CD);
  backdrop(m, f, a, b, y0, y, d, tiles, lvl, 8.5);
  cropRect(m.use(L_('corr', lvl * 0.9)), side, 0, y0, side.len, y, 0, 0.5, 0, 0.95, 1);
  cropRect(m, away(a + 0.05, d, CD), 0, y0, side.len, y, 0, 0.5, 0, 0.95, 1);
  deck(m.use(L_('floor', lvl * 0.8)), f, a, b, d, CD, y0 + 0.02, false);
  deck(m.use(L_('ceil', lvl * 1.1)), f, a, b, d, CD, y - 0.02, true, 4);
  glazing(k, f, a, b, y0, y, CD, { bay: 1.8, rows: [g + 3.2], glass: CLEAR, slim: 0.04 });
}

/** Open hall to the MRT link: an escalator and a flight climb inward under a coffered ceiling. */
function stair(k: K, f: HeroFrame, s0: number, s1: number) {
  const m = k.m, g = k.g, y = g + CEIL, D = 8, d = CD - D, y0 = g + 0.12, top = g + 6.4;
  const side = facing(s1, d, CD), near = away(s0, d, CD);
  cropRect(m.use(L_('esc', STAIR_G)), side, 0, y0, D, top, 0, 1, 0, 0.1, 0.9);
  cropRect(m.use(L_('stairs', STAIR_G)), f, s0, y0, s1, top, d);
  cropRect(m, near, 0, y0, D, top, 0);
  m.use(M.dark).box(f, s0, y, CD - 0.3, s1, top, CD, 2);
  m.use(lamp(surf('paint', '#5a5a5c'), STAIR_G)).box(f, s0, y - 0.3, CD - 0.3, s1, y, CD, 33);
  const d0 = CD - 1.0, n = 14, run = 0.36, rise = 0.17, land = y0 + n * rise, dl = d0 - n * run;
  deck(m.use(L_('floor', STAIR_G * 0.7)), f, s0, s1, d0, CD, y0 + 0.02, false);
  deck(m.use(L_('floor', STAIR_G * 0.7)), f, s0, s1, d, dl, land + 0.01, false);
  deck(m.use(L_('coffer', STAIR_G * 1.2)), f, s0, s1, d, CD, top, true, 4);
  const sw = lamp(surf('granite', '#6a6864', { wear: 0.3 }), STAIR_G * 1.5), nose = lamp(surf('granite', '#b0aca4'), STAIR_G * 3);
  const e = s0 + 3.6;
  for (let i = 0; i < n; i++) {
    const h = y0 + (i + 1) * rise, dd = d0 - i * run;
    m.use(sw).rect(f, s0, h - rise, e, h - 0.04, dd);
    m.use(nose).rect(f, s0, h - 0.04, e, h, dd);
    m.use(sw).box(f, s0, h - rise, dd - run, e, h, dd, 16);
  }
  const ef = frameOn(xz(f, e, d0), xz(f, e, dl));
  for (const o of [1.0, 2.8]) escalator(m, ef, 0, y0, ef.len, land, o, 1.6, 0.6);
  m.use(SATIN);
  for (const s of [s0 + 0.15, (s0 + e) / 2]) {
    beam(m, at(f, s, y0 + 1.0, d0), at(f, s, land + 0.95, dl), 0.06, 6);
    for (const t of [0.05, 0.5, 0.95]) { const q = d0 - t * n * run, b = y0 + 0.1 + t * n * rise; m.box(f, s - 0.02, b, q - 0.02, s + 0.02, b + 0.9, q + 0.02, 13); }
  }
  m.use(INK).box(f, s0, y - 0.75, CD - 0.9, s1, y - 0.3, CD - 0.7, 49);
  m.sign(f, s0 + 1.2, y - 0.7, s1 - 1.2, y - 0.35, CD - 0.68, { text: 'Telok Ayer MRT', color: '#f0f0f0', glow: 0.8 });
  light(k, f, (s0 + s1) / 2, y - 0.4, CD - 3, 0.3, 9, '#fff0e0');
}

function busStop(k: K) {
  const m = k.m, f = SE, g = k.g, a = 31, b = 51.5, h = g + 3.3, d0 = 1.6, d1 = 4.8;
  if (k.lod) { m.use(M.alu2).box(f, a, h, d0, b, h + 0.3, d1, k.lod === 2 ? 49 : 63); return; }
  bev(m.use(M.alu2), f, a, h, d0, b, h + 0.3, d1, 0.05, 63, M.dust);
  for (let s = a + 2.5; s < b; s += 2.5) m.use(M.aluGrey).box(f, s, h - 0.01, d0, s + 0.04, h + 0.25, d1 + 0.01, 33);
  m.use({ ...M.lampCool, glow: 0.5 }).box(f, a + 0.5, h - 0.03, 3.5, b - 0.5, h, 3.9, 32);
  for (const s of [34, 41, 48.4]) {
    chamfer(m.use(M.aluGrey), f, s - 0.1, g, 2.6, s + 0.1, h, 2.85, 0.03, false);
    m.use(surf('paint', '#a04a44')).rect(f, s - 0.08, g + 2.8, s + 0.08, g + 3.0, 2.86);
    bench(k, f, s + (s > 45 ? -1.8 : 1.8), g + 0.12, 2.3);
  }
  // Route map cases.
  for (const c of [37.6, 44.6]) {
    bev(m.use(M.aluDark), f, c - 0.5, g + 0.12, 2.6, c + 0.5, g + 2.7, 2.8, 0.02, 31);
  }
}

function others(k: K) {
  const m = k.m, g = k.g, L = NW.len;
  // Rear: plain party wall toward the neighbouring towers.
  panels(k, NE, 0, NE.len, g - 0.3, g + F0, 0, M.board, 5, 1);
  m.use(M.graniteFoot).box(NE, 0, g - 0.3, 0, NE.len, g + 1.2, 0.12, k.lod ? 1 : 17);
  if (k.lod < 2) {
    m.use(M.aluGrey).box(NE, 0, g + F0 - 0.5, 0, NE.len, g + F0, 0.4, LEDGE);
    for (let s = 2.5; s < NE.len; s += 9.6) m.use(vary(M.granite2, s)).box(NE, s - 0.5, g, 0, s + 0.5, g + F0 - 0.5, 0.45, 13);
  }
  // North-west: the west hall's glazing beside the podium.
  const a = L + WEND, e = L + LD;
  m.use(M.board).rect(NW, 0, g - 0.3, a, g + F0, 0);
  m.use(M.board).box(NW, a - 0.1, g - 0.3, -LW, a, g + F0, 0, 8);
  glazing(k, NW, a, e, g + FLR, g + LOBBY, -LW, { bay: 1.82, lit: 0.4, kelvin: 3800, seed: 34, rows: [g + FLR + 3.0, g + FLR + 5.6, g + FLR + 8.6], glass: GLASS, reflect: 0.55 });
  m.use(M.aluDark).box(NW, a, g + LOBBY - 0.3, -0.3, L, g + F0, 0.02, k.lod ? 1 : 33);
  m.use(WALK).box(NW, a, g - 0.4, -LW, L + 1, g + 0.12, 4, 17);
  m.use(M.graniteFoot).box(NW, a, g, -LW, e, g + FLR, -LW + 0.6, 17);
  if (!k.lod) {
    rail(m.use(M.granite2), NW, L - 11, g, -LW + 0.6, L - 4, g + 0.6, -LW + 1.6, 0.03, 29, M.soil);
    hedge(k, NW, L - 10.8, L - 4.2, g + 0.55, -LW + 1.1, 0.9, 0.7);
  }
}

export function base(k: K) { lobby(k); screen(k); walkway(k); others(k); }
