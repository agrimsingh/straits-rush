// Surfaces and repeated facade elements of Merchant Court.
import { Rng, inset, orient } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame, HeroModule, HeroRoom, HeroSurface, HeroWindow } from '../../api';
import { Kit, OUTB, edges } from './kit';
import type { Hole } from './kit';

/** Top of the podium and floor pitch of the guest rooms. */
export const POD = 9.4;
const FL = 3.0;
export const fl = (i: number) => POD + i * FL;
/** Brick band sits at the head of floor 7. */
export const BAND = fl(8) - 0.95;

const WALL_C: Hex = '#e4d6c4';
export const WALL: HeroSurface = { mat: 'plaster', tint: WALL_C, wear: 0.24, scale: 1.6 };
/** Slight repaint differences between bays. */
const WALLS: Partial<HeroSurface>[] = [{}, { tint: '#e0d2c0', wear: 0.3 }, { tint: '#e7dac9', wear: 0.2 }, { tint: '#e2d1bd', wear: 0.36 }];
/** Street-level render, a little more weathered than the floors above. */
const BASE: HeroSurface = { mat: 'plaster', tint: '#e1d3c1', wear: 0.42, scale: 1.6 };
/** Splashed and scuffed render just above the skirting. */
const FOOT: HeroSurface = { mat: 'plaster-rough', tint: '#dccdbb', wear: 0.75, detail: 0.7 };
/** Older render on the rear and service walls. */
export const AGED: HeroSurface = { mat: 'plaster-rough', tint: '#dccfbf', wear: 0.55, detail: 0.75 };
export const TRIM: HeroSurface = { mat: 'plaster', tint: '#eae0d2', wear: 0.18, scale: 1.6 };
/** Render under a sill, streaked by run-off. */
const PANEL: HeroSurface = { mat: 'plaster', tint: '#cbb9a6', wear: 0.7 };
export const SOFFIT: HeroSurface = { mat: 'plaster', tint: '#dacebe', wear: 0.15 };
/** Painted boards under the eaves. */
const BOARDS: HeroSurface = { mat: 'timber-painted', tint: '#d8ccbc', wear: 0.2 };
const BRACKET: HeroSurface = { mat: 'timber-painted', tint: '#e4d9ca', wear: 0.2 };
export const BRICK_C: Hex = '#9c6658';
export const BRICK: HeroSurface = { mat: 'brick', tint: BRICK_C, wear: 0.28 };
const CLAY: HeroSurface = { mat: 'clay-roof', tint: '#935f50', wear: 0.3 };
const CLAY2: HeroSurface = { mat: 'clay-roof', tint: '#8e5b4d', wear: 0.4 };
const CLAY_RIDGE: HeroSurface = { mat: 'clay-roof', tint: '#7d5045', wear: 0.25, detail: 0.4 };
/** Terracotta tiles on balconies and terraces. */
export const TILES: HeroSurface = { mat: 'terracotta-floor', tint: '#a07a66', wear: 0.35 };
export const FRAME: HeroSurface = { mat: 'paint', tint: '#414b4a', rough: 0.4, wear: 0.12 };
export const RAIL: HeroSurface = { mat: 'paint', tint: '#333839', rough: 0.42, metal: 0.3, wear: 0.12 };
export const BRASS: HeroSurface = { mat: 'bronze', tint: '#a8885a', rough: 0.28 };
export const LOUVRE: HeroSurface = { mat: 'louvre', tint: '#4b4744' };
export const DECK: HeroSurface = { mat: 'roof', tint: '#8f8a82', wear: 0.45 };
export const PLINTH: HeroSurface = { mat: 'granite', tint: '#875a50', wear: 0.45 };
export const VOID: HeroSurface = { mat: 'plaster', tint: '#2e2c2a' };
export const GLASS: HeroSurface = { mat: 'glass-clear', tint: '#bcc8c5', rough: 0.06 };
export const LAMP: HeroSurface = { mat: 'emissive', tint: '#f6ead8', glow: 1.3, glowColor: '#ffd6a0' };
const GLAZE: Hex = '#789c9a';
export const WARM: Hex = '#ffc890';
const LEAF: HeroSurface = { mat: 'foliage', tint: '#415c30', scale: 0.5, ao: 1.3 };
const LEAF2: HeroSurface = { mat: 'foliage', tint: '#5a783c', scale: 0.5, ao: 1.3 };
/** Recess surfaces washed by a balcony downlight at night. */
const WASH: HeroSurface = { ...SOFFIT, glow: 0.1, glowColor: '#ffb870' };

const hash = (a: number, b: number, c: number) => new Rng((Math.imul(a + 11, 73856093) ^ Math.imul(b + 7, 19349663) ^ Math.imul(c + 3, 83492791)) >>> 0);
const q = (v: number, n: number) => Math.round(v * n) / n;

/** Seeds that select the sitting-room variants of the `home` set. */
const SUITES = [5, 14, 18, 35, 44, 48, 1, 8, 9, 11, 16, 19];
/** One hotel room, or a sitting room in the wider suite bays. Most are dark; curtains vary. */
function guest(zone: number, floor: number, col: number, suite: boolean, share = 0.2): HeroWindow {
  const r = hash(zone, floor, col), on = r.chance(share), seed = r.int(1, 8) + (on ? r.int(0, 400) : 0);
  return {
    room: suite ? 'home' : 'hotel', tint: GLAZE, reflect: 0.6, seed: suite ? SUITES[seed % SUITES.length] : seed,
    lit: on ? q(r.range(0.25, 0.75), 8) : 0, kelvin: on ? r.pick([2600, 2800, 3000, 3200, 3600, 4200]) : 2900,
    blind: r.chance(0.3) ? 0.9 : r.chance(0.6) ? q(r.range(0.15, 0.6), 8) : 0,
  };
}
export function cells(cw: number, ch: number, fr: [number, number], seed: number, color: Hex = WALL_C, share = 0.2, bars: [number, number] = [3, 1]): HeroWindow {
  return { room: 'hotel', tint: GLAZE, reflect: 0.6, lit: 0.55, kelvin: 3000, blind: 0.3, seed, cell: [cw, ch], litShare: share, bars, frame: fr, frameColor: color };
}
export function ground(room: HeroRoom, seed: number, lit = 0.5, kelvin = 3000): HeroWindow { return { room, lit, kelvin, seed, tint: '#606e6c', reflect: 0.25 }; }

const G0: HeroWindow = { room: 'hotel', lit: 0, tint: GLAZE, reflect: 0.6 };

/** Three-light window with transom, in a recess from d back to d - rec. */
export function glazing(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, rec = 0.22, door = false, cheap = false) {
  const g = d - rec;
  k.use(SOFFIT);
  if (cheap) k.box(f, s0, h1, g, s1, h1 + 0.1, d, 32); else k.reveal(f, s0, h0, s1, h1, g, d);
  k.pane(f, s0, h0, s1, h1, g, G0);
  k.use(FRAME);
  const w = s1 - s0, side = Math.min(0.62, w * 0.24), t = 0.07, dd = g + 0.07;
  const vs = door ? [s0 + w / 2] : [s0 + side, s1 - side];
  for (const v of vs) k.box(f, v - t / 2, h0, g, v + t / 2, h1, dd, 1);
  const tr = h1 - (door ? 0.45 : 0.38);
  k.rect(f, s0, tr - t / 2, s1, tr + t / 2, dd);
  if (!cheap) {
    k.rect(f, s0, h1 - 0.09, s1, h1, g + 0.03); k.rect(f, s0, h0, s1, h0 + 0.09, g + 0.03);
  }
}

export type BayKind = 'win' | 'loggia' | 'balc' | 'deep' | 'open' | 'brick' | 'door' | 'low' | 'juliet';

/** One guest-room bay, w wide and FL tall, with the wall face at d = 0. */
function bay(k: Kit, kind: BayKind, w: number, cheap = false): HeroModule {
  w = Math.round(w * 10) / 10;
  return k.mod(`${kind}${w}${cheap ? 'c' : ''}`, (m, f) => {
    const c = w / 2, gw = Math.min(2.7, w - 1.1), a = c - gw / 2, b = c + gw / 2, sill = 0.85, head = 2.4;
    const flatWin = (d: number, surf: HeroSurface, panel: boolean) => {
      m.use(surf);
      m.wall(f, 0, 0, w, FL, d, [[a, panel ? 0.3 : sill, b, head]]);
      if (panel) {
        m.use(PANEL); m.rect(f, a - 0.1, 0.3, b + 0.1, sill, d - 0.08);
        m.use(surf); m.box(f, a, 0.2, d - 0.08, b, 0.3, d, 16);
        m.use(TRIM); m.box(f, a - 0.08, sill - 0.08, d - 0.24, b + 0.08, sill, d + 0.06, 49);
      }
      glazing(m, f, a, sill, b, head, d, 0.24, false, cheap);
    };
    switch (kind) {
      case 'win': flatWin(0, WALL, !cheap); break;
      case 'brick': flatWin(0, BRICK, false); break;
      case 'loggia': case 'deep': case 'open': {
        // recessed bay between piers
        const pier = kind === 'loggia' ? 0.45 : 0.55, rec = kind === 'loggia' ? 0.75 : kind === 'deep' ? 1.5 : 2.2, top = kind === 'open' ? 2.75 : 2.55;
        const o0 = pier, o1 = w - pier;
        m.use(WALL); m.wall(f, 0, 0, w, FL, 0, [[o0, 0, o1, top]]);
        m.use(cheap ? SOFFIT : WASH); m.reveal(f, o0, 0, o1, top, -rec, 0);
        if (kind !== 'loggia' && !cheap) { m.use(TILES); m.box(f, o0, 0, -rec, o1, 0.03, -0.25, 16); }
        if (kind === 'loggia') {
          const x0 = o0 + 0.25, x1 = o1 - 0.25;
          m.use(PANEL); m.rect(f, o0, 0, o1, 0.8, -rec);
          m.use(WALL); m.rect(f, o0, 0.8, x0, top, -rec); m.rect(f, x1, 0.8, o1, top, -rec); m.rect(f, x0, 2.35, x1, top, -rec);
          glazing(m, f, x0, 0.8, x1, 2.35, -rec, 0.12, false, cheap);
          if (!cheap) { m.use(LAMP); m.box(f, c - 0.1, top - 0.03, -0.45, c + 0.1, top, -0.25, 32); }
        } else {
          const x0 = o0 + 0.3, x1 = o1 - 0.3;
          m.use(cheap ? WALL : WASH); m.wall(f, o0, 0, o1, top, -rec, [[x0, 0.05, x1, 2.35]]);
          glazing(m, f, x0, 0.05, x1, 2.35, -rec, 0.1, true, cheap);
          m.use(TRIM); m.box(f, o0, 0, -0.25, o1, cheap ? 0.95 : 0.78, -0.05, 19);
          if (!cheap) { m.box(f, o0, 0.78, -0.3, o1, 0.88, 0.03, 49); m.use(RAIL); m.box(f, o0, 1.08, -0.18, o1, 1.14, -0.12, 49); for (let x = o0 + 0.5; x < o1 - 0.2; x += 0.7) m.rect(f, x, 0.88, x + 0.05, 1.08, -0.14); }
          if (!cheap) { m.use(LAMP); m.box(f, c - 0.12, top - 0.03, -0.8, c + 0.12, top, -0.56, 32); }
        }
        break;
      }
      case 'balc': case 'low': {
        const o0 = 0.4, o1 = w - 0.4, rec = 0.45, x0 = o0 + 0.2, x1 = o1 - 0.2, s = kind === 'low' ? 0.85 : 0.3;
        m.use(WALL); m.wall(f, 0, 0, w, FL, 0, [[o0, 0.25, o1, 2.6]]);
        m.use(cheap || kind === 'low' ? SOFFIT : WASH); m.reveal(f, o0, 0.25, o1, 2.6, -rec, 0);
        m.use(WALL); m.wall(f, o0, 0.25, o1, 2.6, -rec, [[x0, s, x1, 2.4]]);
        glazing(m, f, x0, s, x1, 2.4, -rec, 0.1, false, cheap);
        if (kind === 'balc') {
          parapet(m, f, 0.45, w - 0.45, 0.15, -rec, 0.75, cheap);
          if (!cheap) { m.use(LAMP); m.box(f, c - 0.1, 2.57, -0.32, c + 0.1, 2.6, -0.12, 32); }
        }
        break;
      }
      case 'door': case 'juliet': {
        const x0 = c - 1.3, x1 = c + 1.3;
        m.use(WALL); m.wall(f, 0, 0, w, FL, 0, [[x0, 0.1, x1, 2.5]]);
        glazing(m, f, x0, 0.1, x1, 2.5, 0, 0.35, true, cheap);
        if (kind === 'juliet') { m.use(RAIL); m.box(f, x0, 1.05, -0.1, x1, 1.12, -0.03, 49); for (let i = 1; i < 8; i++) m.rect(f, x0 + i * 0.325 - 0.025, 0.1, x0 + i * 0.325 + 0.025, 1.05, -0.06); }
        break;
      }
      default: { const never: never = kind; throw new Error(never); }
    }
  });
}

/** Solid moulded balcony front projecting to d1. */
export function parapet(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d0: number, d1: number, cheap = false) {
  k.use(TRIM);
  if (cheap) { k.box(f, s0, h - 0.2, d0, s1, h + 0.95, d1, OUTB | 2); return; }
  k.box(f, s0 + 0.1, h - 0.28, d0, s1 - 0.1, h - 0.1, d1 - 0.1, 45);
  k.box(f, s0, h - 0.1, d0, s1, h + 0.8, d1, 47);
  k.box(f, s0 - 0.06, h + 0.8, d0, s1 + 0.06, h + 0.92, d1 + 0.07, 61);
  k.box(f, s0 - 0.04, h - 0.1, d0, s1 + 0.04, h + 0.02, d1 + 0.05, 17);
}

/** Run of n bays over floors [i0, i1). */
export function run(k: Kit, f: HeroFrame, s0: number, s1: number, i0: number, i1: number, n: number, kind: BayKind | ((i: number, j: number) => BayKind), zone: number, d = 0, cheap = false) {
  const w = (s1 - s0) / n, K = (i: number, j: number) => (typeof kind === 'string' ? kind : kind(i, j));
  if (!k.near) {
    // group floors of the same kind
    let i = i0;
    while (i < i1) {
      const kd = K(i, 0); let e = i + 1;
      while (e < i1 && (K(e, 0) === kd || k.far)) e++;
      const fr: [number, number] = kd === 'win' || kd === 'brick' || kd === 'low' ? [Math.max(0.3, 1 - 2.7 / w), 0.45] : kd === 'loggia' ? [0.3, 0.42] : [0.28, 0.38];
      const dd = k.lod === 1 && (kd === 'deep' || kd === 'open') ? d - 0.3 : d;
      k.pane(f, s0, fl(i) - 0.5, s1, fl(e) - 0.5, dd, cells(w, FL, fr, zone * 7 + i, kd === 'brick' ? BRICK_C : WALL_C));
      if (k.lod === 1 && kd === 'balc') { k.use(TRIM); for (let r = i; r < e; r++) k.box(f, s0 + 0.2, fl(r) - 0.1, d, s1 - 0.2, fl(r) + 1.0, d + 0.8, 61); }
      i = e;
    }
    return;
  }
  for (let i = i0; i < i1; i++) for (let j = 0; j < n; j++) {
    const kd = K(i, j), mod = bay(k, kd, w, cheap), mw = Math.round(w * 10) / 10;
    const r = hash(zone, i, j + 50), dim = r.chance(0.4), tone = WALLS[r.int(0, WALLS.length - 1)];
    const surf = (s: HeroSurface) => (s === WALL ? tone : dim && s === WASH ? { glow: 0.02 } : undefined);
    k.place(mod, f, s0 + j * w, fl(i), d, { scale: [w / mw, 1, 1], win: guest(zone, i, j, kd === 'deep' || kd === 'open'), surf });
  }
}

/** Close the half-metre offsets left by LOD cells. */
export function skirt(k: Kit, f: HeroFrame, s0: number, s1: number, i0: number, i1: number, d = 0) {
  if (k.near) return;
  k.use(WALL); k.rect(f, s0, fl(i1) - 0.5, s1, fl(i1), d);
}

export function band(k: Kit, f: HeroFrame, s0: number, s1: number, h = BAND, d = 0, ht = 1.25) {
  k.use(BRICK); k.box(f, s0, h, d - 0.4, s1, h + ht, d + 0.12, k.far ? 1 : 61);
  if (k.near) { k.use(TRIM); k.box(f, s0, h + ht, d - 0.4, s1, h + ht + 0.14, d + 0.2, 61); k.box(f, s0, h - 0.14, d - 0.4, s1, h, d + 0.2, 61); }
}

// ---------- mouldings ----------
function cornice(h: number, s = 1, lod = 0): [number, number][] {
  const P: [number, number][] = lod === 0
    ? [[0, -1.25], [0.1, -1.2], [0.1, -1.0], [0.22, -0.95], [0.22, -0.8], [0.42, -0.62], [0.5, -0.6], [0.5, -0.42], [0.18, -0.38], [0.18, 0.55], [0.26, 0.58], [0.26, 0.72], [-0.15, 0.72], [-0.15, 0]]
    : lod === 1 ? [[0, -1.2], [0.45, -0.6], [0.45, -0.4], [0.18, -0.38], [0.18, 0.7], [-0.15, 0.7], [-0.15, 0]] : [[0.2, -1], [0.2, 0.7], [0, 0.7]];
  return P.map(([d, y]) => [d * s, h + y * (lod === 2 ? 1 : Math.min(1, 0.4 + s * 0.6))]);
}
export function string(h: number, s = 1): [number, number][] { return [[0, h - 0.7], [0.12 * s, h - 0.65], [0.12 * s, h - 0.45], [0.35 * s, h - 0.25], [0.35 * s, h], [0, h + 0.05]]; }

/** Cornice around a ring with a parapet above h. */
export function crown(k: Kit, r: Vec2[], h: number, s = 1, deck = true) {
  if (k.far) { if (deck) { k.use(DECK); k.cap(r, h); } return; }
  k.use(TRIM); k.mouldRing(r, cornice(h, s, k.lod));
  if (deck) { k.use(DECK); k.cap(inset(r, 0.15 * s), h); }
}

// ---------- roofs ----------
const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const up = (a: Vec3, y: number): Vec3 => [a[0], a[1] + y, a[2]];

/** Tiled slope from eave a-b (left to right from outside) to ridge c-d (c above b). A pitch of 0 leaves the courses to the texture. */
export function slope(k: Kit, a: Vec3, b: Vec3, c: Vec3, d: Vec3, pitch = 0.9) {
  const w = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, u: Vec3 = [(b[0] - a[0]) / w, 0, (b[2] - a[2]) / w];
  const run = ((d[0] - a[0]) * -u[2] + (d[2] - a[2]) * u[0]), len = Math.hypot(run, d[1] - a[1]);
  const tri = Math.hypot(c[0] - d[0], c[2] - d[2]) < 0.05;
  if (!k.near || pitch <= 0) { k.use(CLAY); k.mapped(tri ? [a, b, c] : [a, b, c, d], a, u); return; }
  const n = Math.max(2, Math.round(len / (pitch * 1.3))), lip = 0.05;
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, A = mix(a, d, t0), B = mix(b, c, t0), C = mix(b, c, t1), D = mix(a, d, t1);
    k.use(i % 3 === 1 ? CLAY2 : CLAY);
    const A1 = up(A, lip), B1 = up(B, lip);
    k.mapped(tri && i === n - 1 ? [A1, B1, C] : [A1, B1, C, D], a, u);
    k.use(CLAY_RIDGE); k.quad(A, B, B1, A1);
  }
}
function ridge(k: Kit, a: Vec3, b: Vec3, w = 0.16) {
  if (!k.near) return;
  const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, ox = (-dz / l) * w, oz = (dx / l) * w;
  const s = (p: Vec3, m: number, y: number): Vec3 => [p[0] + ox * m, p[1] + y, p[2] + oz * m];
  k.use(CLAY_RIDGE);
  k.quadT(s(a, 1, -0.02), s(b, 1, -0.02), s(b, 0, 0.2), s(a, 0, 0.2), [ox, 0.3, oz]);
  k.quadT(s(a, -1, -0.02), s(b, -1, -0.02), s(b, 0, 0.2), s(a, 0, 0.2), [-ox, 0.3, -oz]);
}

/** Bracketed eave around a ring. Returns the outer eave ring. */
export function eave(k: Kit, r: Vec2[], h: number, over: number, spacing = 1.5): Vec2[] {
  const o = inset(r, -over), E = edges(r);
  for (let i = 0; i < r.length; i++) {
    const j = (i + 1) % r.length, y = k.g + h;
    k.use(SOFFIT); k.quad([o[i][0], y, o[i][1]], [o[j][0], y, o[j][1]], [o[j][0], y + 0.28, o[j][1]], [o[i][0], y + 0.28, o[i][1]]);
    if (k.near) k.use(BOARDS);
    if (!k.far) k.quad([r[i][0], y, r[i][1]], [r[j][0], y, r[j][1]], [o[j][0], y, o[j][1]], [o[i][0], y, o[i][1]]);
  }
  if (k.far) { k.use(SOFFIT); k.cap(o, h, true); }
  if (k.near && spacing > 0) {
    const br = k.mod(`br${over}`, (m, f) => {
      m.use(BRACKET); const w = 0.11, L = over - 0.15;
      // tapered bracket
      const P = (s: number, y: number, d: number) => m.p(f, s, y, d);
      const T: Vec3 = [1, 0, 0], N: Vec3 = [-1, 0, 0];
      m.quadT(P(w, -0.42, 0), P(w, -0.14, L), P(w, 0, L), P(w, 0, 0), T);
      m.quadT(P(-w, -0.42, 0), P(-w, -0.14, L), P(-w, 0, L), P(-w, 0, 0), N);
      m.quad(P(-w, -0.42, 0), P(w, -0.42, 0), P(w, -0.14, L), P(-w, -0.14, L));
    });
    E.forEach((f) => {
      const n = Math.max(1, Math.round(f.len / spacing));
      for (let b = 0; b < n; b++) k.place(br, f, ((b + 0.5) / n) * f.len, h);
    });
  }
  return o;
}

const P3 = (k: Kit, p: Vec2, h: number): Vec3 => [p[0], k.g + h, p[1]];

/** Hipped roof over a rectangular ring. */
export function hip(k: Kit, r: Vec2[], h: number, rise: number, over = 1.3, spacing = 1.5, pitch = 0.9) {
  let o = eave(k, r, h, over, spacing);
  const d = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  if (d(o[0], o[1]) < d(o[1], o[2])) o = [o[1], o[2], o[3], o[0]];
  const L = d(o[0], o[1]), D = d(o[1], o[2]), t: Vec2 = [(o[1][0] - o[0][0]) / L, (o[1][1] - o[0][1]) / L];
  const m0: Vec2 = [(o[0][0] + o[3][0]) / 2, (o[0][1] + o[3][1]) / 2], m1: Vec2 = [(o[1][0] + o[2][0]) / 2, (o[1][1] + o[2][1]) / 2];
  const y = h + 0.28, ins = Math.min(D / 2, L / 2 - 0.1);
  const R0 = P3(k, [m0[0] + t[0] * ins, m0[1] + t[1] * ins], y + rise), R1 = P3(k, [m1[0] - t[0] * ins, m1[1] - t[1] * ins], y + rise);
  const E = o.map((p) => P3(k, p, y));
  slope(k, E[0], E[1], R1, R0, pitch); slope(k, E[1], E[2], R1, R1, pitch); slope(k, E[2], E[3], R0, R1, pitch); slope(k, E[3], E[0], R0, R0, pitch);
  ridge(k, R0, R1); ridge(k, E[0], R0); ridge(k, E[3], R0); ridge(k, E[1], R1); ridge(k, E[2], R1);
}

/** Hipped skirt from ring to an inner ring. */
export function skirtRoof(k: Kit, o: Vec2[], inner: Vec2[], h0: number, h1: number, pitch = 0.9) {
  for (let i = 0; i < o.length; i++) {
    const j = (i + 1) % o.length;
    slope(k, P3(k, o[i], h0), P3(k, o[j], h0), P3(k, inner[j], h1), P3(k, inner[i], h1), pitch);
    ridge(k, P3(k, o[i], h0), P3(k, inner[i], h1));
  }
}

/** Regular octagon with a flat face toward angle `rot` (world radians). */
export function oct(c: Vec2, apo: number, rot: number): Vec2[] {
  const R = apo / Math.cos(Math.PI / 8);
  return orient(Array.from({ length: 8 }, (_, i) => { const a = rot + Math.PI / 8 + (i * Math.PI) / 4; return [c[0] + Math.cos(a) * R, c[1] + Math.sin(a) * R] as Vec2; }));
}

/** Pyramidal octagonal roof with a louvred cupola. */
export function turretRoof(k: Kit, c: Vec2, apo: number, rot: number, h: number, over = 1.4) {
  const o = eave(k, oct(c, apo, rot), h, over, 1.25);
  const y = h + 0.28, ca = apo * 0.36, y1 = y + (apo + over - ca) * 0.55;
  skirtRoof(k, o, oct(c, ca, rot), y, y1, 0.8);
  const cup = oct(c, ca * 0.92, rot);
  k.use(k.near ? LOUVRE : VOID); k.prism(cup, y1 - 0.2, y1 + 0.85, false);
  if (k.near) { k.use(TRIM); for (const f of edges(cup)) k.box(f, -0.05, y1 - 0.1, -0.1, 0.22, y1 + 0.85, 0.06, 13); }
  const o2 = eave(k, cup, y1 + 0.85, 0.55, 0), top = P3(k, c, y1 + 1.13 + ca * 0.55);
  for (let i = 0; i < 8; i++) { const a = P3(k, o2[i], y1 + 1.13), b = P3(k, o2[(i + 1) % 8], y1 + 1.13); slope(k, a, b, top, top, 0.8); ridge(k, a, top, 0.1); }
}

/** Bow-fronted balcony with moulded slab and metal rail. */
export function bowBalcony(k: Kit, w: number): HeroModule {
  return k.mod(`bow${w}`, (m, f) => {
    const hw = w / 2, N = 6, pts: Vec2[] = [];
    for (let i = 0; i <= N; i++) { const t = i / N, x = -hw + t * w, e = Math.abs(t * 2 - 1); pts.push([x, 1.55 - 0.75 * e ** 3]); }
    const ringAt = (g: number): Vec2[] => [[-hw - g, -0.05], ...pts.map(([x, d]) => [x + Math.sign(x) * g * (Math.abs(x) / hw), d + g] as Vec2), [hw + g, -0.05]];
    const sweep = (g0: number, y0: number, g1: number, y1: number) => {
      const A = ringAt(g0), B = ringAt(g1);
      for (let i = 0; i + 1 < A.length; i++) m.quadT([A[i][0], y0, A[i][1]], [A[i + 1][0], y0, A[i + 1][1]], [B[i + 1][0], y1, B[i + 1][1]], [B[i][0], y1, B[i][1]], [(A[i][0] + A[i + 1][0]) / 2, g1 - g0 > 0.01 ? -1 : g0 - g1 > 0.01 ? 1 : 0, (A[i][1] + A[i + 1][1]) / 2]);
    };
    m.use(TRIM);
    sweep(-0.2, -0.5, -0.08, -0.3); sweep(-0.08, -0.3, 0, -0.2); sweep(0, -0.2, 0, 0.12);
    m.polyT(ringAt(-0.2).map(([x, d]) => [x, -0.5, d] as Vec3), [0, -1, 0]);
    m.use(TILES); m.polyT(ringAt(0).map(([x, d]) => [x, 0.12, d] as Vec3), [0, 1, 0]);
    m.use(LAMP); m.box(f, -0.12, -0.53, 0.6, 0.12, -0.5, 0.84, 32);
    m.use(RAIL);
    const R = ringAt(-0.1);
    for (let i = 0; i + 1 < R.length; i++) {
      const A = R[i], B = R[i + 1], fr = frameOn(A, B);
      for (const [y0, y1] of [[1.08, 1.15], [0.88, 0.92]]) { m.rect(fr, 0, y0, fr.len, y1); m.rect(frameOn(B, A), 0, y0, fr.len, y1); }
      const n = Math.max(1, Math.round(fr.len / 0.4)), bk = frameOn(B, A);
      for (let j = 0; j < n; j++) { const s = (j / n) * fr.len; m.rect(fr, s, 0.12, s + 0.045, 1.08); m.rect(bk, fr.len - s - 0.045, 0.12, fr.len - s, 1.08); }
    }
  });
}

// ---------- ground floor ----------
/** Stepped-head opening outline parameters. */
export function stepHoles(c: number, w: number, h0: number, h1: number): Hole[] {
  const st = Math.min(0.35, w * 0.08);
  return [[c - w / 2, h0, c + w / 2, h1 - 2 * st], [c - w / 2 + st, h1 - 2 * st, c + w / 2 - st, h1 - st], [c - w / 2 + 2 * st, h1 - st, c + w / 2 - 2 * st, h1]];
}

/** Tall stepped-head gridded window. `clear` leaves the glass clear for a modelled room behind. */
export function stepWindow(k: Kit, f: HeroFrame, c: number, w: number, h0: number, h1: number, win: HeroWindow | null, d = 0, rec = 0.4) {
  const H = stepHoles(c, w, h0, h1), g = d - rec;
  if (!k.near) { k.pane(f, c - w / 2, h0, c + w / 2, h1, d + 0.06, { ...(win ?? ground('lobby', 3)), bars: [3, 3], frameColor: '#3d4a4a' }); return; }
  k.use(SOFFIT);
  H.forEach(([a, y0, b, y1], i) => {
    k.box(f, a - 0.1, y0, g, a, y1, d, 8); k.box(f, b, y0, g, b + 0.1, y1, d, 4);
    k.box(f, a, y1, g, b, y1 + 0.1, d, 32);
    if (i === 0) k.box(f, a, y0 - 0.1, g, b, y0, d, 16);
  });
  for (const [a, y0, b, y1] of H) { if (win) k.pane(f, a, y0, b, y1, g, win); else { k.use(GLASS); k.rect(f, a, y0, b, y1, g); } }
  k.use(FRAME);
  const [a, , b, ym] = H[0], cols = w > 4.5 ? 4 : 3, rows = Math.max(2, Math.round((ym - h0) / 1.6)), cw = w / cols, rh = (ym - h0) / rows;
  for (let i = 1; i < cols; i++) { const x = a + i * cw, top = x > H[2][0] && x < H[2][2] ? h1 : x > H[1][0] && x < H[1][2] ? H[1][3] : ym; k.box(f, x - 0.07, h0, g, x + 0.07, top, g + 0.14, 13); }
  for (let j = 1; j <= rows; j++) { const y = h0 + j * rh; k.box(f, a, y - 0.07, g, b, y + (j === rows ? 0.02 : 0.07), g + 0.12, 33); }
  k.rect(f, a, h0, b, h0 + 0.12, g + 0.04); k.rect(f, a, h0, a + 0.1, ym, g + 0.04); k.rect(f, b - 0.1, h0, b, ym, g + 0.04);
  // fine glazing bars
  const nx = cols * 3, ny = rows * 3;
  for (let i = 1; i < nx; i++) { if (i % 3 === 0) continue; const x = a + (i / nx) * w; k.rect(f, x - 0.025, h0, x + 0.025, ym, g + 0.05); }
  for (let j = 1; j < ny; j++) { if (j % 3 === 0) continue; const y = h0 + (j / ny) * (ym - h0); k.rect(f, a, y - 0.025, b, y + 0.025, g + 0.05); }
  k.use(TRIM); k.box(f, a - 0.12, h0 - 0.16, d - 0.1, b + 0.12, h0, d + 0.12, OUTB);
}

/** Podium wall with stepped windows. */
export function podiumFace(k: Kit, f: HeroFrame, s0: number, s1: number, n: number, o: { w?: number; h0?: number; h1?: number; room?: HeroRoom; clear?: boolean | ((i: number) => boolean); seed?: number; lit?: number; surf?: HeroSurface } = {}) {
  const top = POD, d = 0, pitch = (s1 - s0) / Math.max(1, n), w = Math.min(o.w ?? 4.2, pitch - 1.0), h0 = o.h0 ?? 1.6, h1 = o.h1 ?? 6.4;
  const holes: Hole[] = [], seed = o.seed ?? 1, r = hash(seed, 5, 5);
  if (k.far && n > 1) k.pane(f, s0, h0 - 1, s1, h1, d + 0.06, { ...ground(o.room ?? 'lobby', seed, o.lit ?? 0.45), cell: [pitch, h1 - h0 + 1], litShare: 0.8, frame: [1 - w / pitch, 1 / (h1 - h0 + 1)], frameColor: WALL_C });
  for (let i = 0; i < n; i++) {
    if (k.far && n > 1) break;
    const c = s0 + (i + 0.5) * pitch, clear = typeof o.clear === 'function' ? o.clear(i) : o.clear;
    holes.push(...stepHoles(c, w, h0, h1));
    const win = ground(o.room ?? 'lobby', seed * 13 + i, (o.lit ?? 0.45) * r.range(0.6, 1.2), r.pick([2700, 3000, 3400]));
    stepWindow(k, f, c, w, h0, h1, clear && k.near ? null : win, d);
  }
  const surf = o.surf ?? BASE;
  if (k.near) { baseWall(k, f, s0, s1, top, holes, surf); plinth(k, f, s0, s1, d); } else { k.use(surf); k.rect(f, s0, -0.6, s1, POD, d); }
}

/** Street-level wall with a more weathered strip at its foot. */
export function baseWall(k: Kit, f: HeroFrame, s0: number, s1: number, top: number, holes: Hole[], surf: HeroSurface = BASE) {
  k.use(FOOT); k.wall(f, s0, -0.6, s1, 1.1, 0, holes);
  k.use(surf); k.wall(f, s0, 1.1, s1, top, 0, holes);
}

/** Stone skirting at the foot of a wall. */
export function plinth(k: Kit, f: HeroFrame, s0: number, s1: number, d = 0) {
  k.use({ mat: 'granite', tint: '#8d8276', wear: 0.55 }); k.box(f, s0, -0.6, d, s1, 0.45, d + 0.05, 17);
}

/** Segmental arch spandrel filling above an opening. */
export function arch(k: Kit, f: HeroFrame, s0: number, s1: number, spring: number, rise: number, top: number, d0: number, d1: number, seg = 8, back = false, coursed = false) {
  const c = (s0 + s1) / 2, hw = (s1 - s0) / 2, R = (hw * hw + rise * rise) / (2 * rise), cy = spring + rise - R;
  const Y = (s: number) => cy + Math.sqrt(Math.max(0, R * R - (s - c) ** 2));
  for (let i = 0; i < seg; i++) {
    const a = s0 + ((s1 - s0) * i) / seg, b = s0 + ((s1 - s0) * (i + 1)) / seg, ya = Y(a), yb = Y(b);
    if (coursed) k.face4(f, [[a, ya], [b, yb], [b, top], [a, top]], d1); else k.quad(k.p(f, a, ya, d1), k.p(f, b, yb, d1), k.p(f, b, top, d1), k.p(f, a, top, d1));
    if (back) k.quad(k.p(f, b, yb, d0), k.p(f, a, ya, d0), k.p(f, a, top, d0), k.p(f, b, top, d0));
    k.quad(k.p(f, a, ya, d0), k.p(f, b, yb, d0), k.p(f, b, yb, d1), k.p(f, a, ya, d1));
  }
  return Y;
}

/** Small tiled canopy on brackets. */
export function canopy(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, depth: number, rise = 0.9) {
  k.use(TRIM); k.box(f, s0, h, 0, s1, h + 0.35, depth, 45);
  const A = k.p(f, s0 - 0.1, h + 0.35, depth + 0.1), B = k.p(f, s1 + 0.1, h + 0.35, depth + 0.1), ins = Math.min(depth, (s1 - s0) / 3);
  const C = k.p(f, s1 - ins, h + 0.35 + rise, 0), D = k.p(f, s0 + ins, h + 0.35 + rise, 0);
  slope(k, A, B, C, D, 0); slope(k, k.p(f, s0 - 0.1, h + 0.35, 0), A, D, D, 0); slope(k, B, k.p(f, s1 + 0.1, h + 0.35, 0), C, C, 0);
  ridge(k, A, D, 0.1); ridge(k, B, C, 0.1);
  if (k.near) {
    k.use(TRIM); for (let s = s0 + 0.4; s < s1; s += 1.0) k.box(f, s - 0.08, h - 0.25, 0, s + 0.08, h, depth - 0.2, 45);
    k.use(LAMP); for (let s = s0 + 1.4; s < s1 - 1; s += 2.5) k.box(f, s, h - 0.03, depth * 0.5, s + 0.3, h, depth * 0.5 + 0.3, 32);
  }
}

/** Clipped hedge in a low planter along a wall. */
export function hedge(k: Kit, f: HeroFrame, s0: number, s1: number, h = 0, depth = 1.0, ht = 1.0) {
  if (k.far || s1 - s0 < 1) return;
  const d0 = 0.1, d1 = d0 + depth;
  k.use(k.near ? FOOT : TRIM); k.box(f, s0, h - (h ? 0 : 0.4), d0, s1, h + 0.35, d1, 29);
  if (!k.near) { k.use(LEAF); k.box(f, s0 + 0.1, h + 0.35, d0, s1 - 0.1, h + ht, d1 - 0.1, 29); return; }
  // rounded clipped profile with a few loose tufts
  k.use(LEAF); k.mould(f, s0 + 0.08, s1 - 0.08, [[d1 - 0.15, h + 0.3], [d1 - 0.02, h + ht * 0.65], [d1 - 0.15, h + ht - 0.12], [d1 - depth * 0.45, h + ht], [d0, h + ht - 0.08]]);
  const tuft = k.mod('tuft', (m) => { m.use(LEAF2); m.leaves([0, 0, 0], 0.8, 0.4, 0.5, 12, 0.14); });
  const n = Math.max(1, Math.round((s1 - s0) / 1.5));
  for (let i = 0; i < n; i++) k.place(tuft, f, s0 + ((i + 0.5) / n) * (s1 - s0), h + ht - 0.36, (d0 + d1) / 2 + 0.05, { scale: [(s1 - s0) / n / 1.6, 1, depth] });
}

/** Planter shrubs sitting on a balcony. */
export function shrubs(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d: number) {
  const bush = k.mod('shrub', (m) => { m.use(LEAF); m.blob([0, 0, 0], 0.9, 0.3, 0.3, 6, 0.35); m.use(LEAF2); m.leaves([0, 0.05, 0], 0.9, 0.3, 0.3, 8, 0.14); });
  const n = Math.max(1, Math.floor((s1 - s0) / 1.6));
  for (let i = 0; i < n; i++) k.place(bush, f, s0 + ((i + 0.5) / n) * (s1 - s0), h, d);
}

/** Lantern on a wall bracket. */
export function lantern(k: Kit, f: HeroFrame, s: number, h: number) {
  if (!k.near) return;
  const L = k.mod('lantern', (m, g) => {
    m.use(RAIL);
    m.box(g, -0.08, -0.2, 0, 0.08, 0.2, 0.04, 13);
    m.box(g, -0.025, -0.03, 0.04, 0.025, 0.03, 0.25, 60);
    m.box(g, -0.13, -0.3, 0.2, 0.13, -0.24, 0.46, 61);
    m.cyl(0, 0.33, 0.2, 0.2, 0.36, 4, 0.03, false);
    for (const [x, z] of [[-0.11, 0.22], [0.11, 0.22], [-0.11, 0.44], [0.11, 0.44]]) m.box(g, x - 0.015, -0.24, z - 0.015, x + 0.015, 0.2, z + 0.015, 13);
    m.use({ ...LAMP, tint: '#e8d2a8', glow: 1.6 }); m.box(g, -0.09, -0.24, 0.24, 0.09, 0.2, 0.42, 15);
  });
  k.place(L, f, s, h);
}
