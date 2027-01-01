// Surfaces and repeated details.
import type { Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { Kit, W as plan, flip, shift, OUTB, ALL } from './kit';
import type { Hole, Zone } from './kit';

// The historic block is clean white painted masonry. Courses and carving come from Blender bakes in the site atlas.
const WHITE = '#f6f7f7', FILL = 0.2, BOUNCE = 1.2;
export const STONE: HeroSurface = { mat: 'plaster', tint: WHITE, detail: 0, wear: 0, rough: 0.8, sculpt: { tile: 'ashlar', normal: 0.8, ao: 0.6 }, fill: FILL, bounce: BOUNCE, age: 0.35 };
export const TRIM: HeroSurface = { mat: 'plaster', tint: WHITE, detail: 0, wear: 0, rough: 0.8, sculpt: 'smooth', fill: FILL, bounce: BOUNCE, age: 0.25 };
export const SHADE: HeroSurface = { ...TRIM, fill: 0.3 };
/** Foot of the piers, where a little grime gathers. */
export const FOOT: HeroSurface = { ...STONE, age: 0.9 };
export const PLINTH: HeroSurface = { mat: 'granite', tint: '#e4e3de', detail: 0.3, wear: 0.05, rough: 0.7, fill: 0.15, bounce: 0.8, age: 0.5 };
export const PAVE: HeroSurface = { mat: 'paving', tint: '#cfcdc7', detail: 0, sculpt: 'paving', fill: 0.2, bounce: 0.5 };
// White coated panels. At night the tower reads as a dim, nearly neutral grey in the city's light.
export const WASH = { glow: 0.042, glowColor: '#f6eef0' };
export const CLAD: HeroSurface = { mat: 'paint', tint: '#eeefee', detail: 0, rough: 0.55, wear: 0, sculpt: 'clad', fill: 0.18, bounce: 0.35, age: 0.12, ...WASH };
export const CLAD2: HeroSurface = { mat: 'paint', tint: '#e6e7e6', detail: 0, rough: 0.55, wear: 0, fill: 0.22, bounce: 0.35, ...WASH };
export const FRAME: HeroSurface = { mat: 'paint', tint: '#e4e4e0', detail: 0, rough: 0.5, fill: 0.4, bounce: 0.6 };
export const DARK: HeroSurface = { mat: 'steel-dark', tint: '#2c3036' };
export const STEEL: HeroSurface = { mat: 'steel-brushed', tint: '#b4b6b8' };
export const BRASS: HeroSurface = { mat: 'bronze', tint: '#9a7a4c', rough: 0.4, metal: 0.6, fill: 0.4 };
export const RED: HeroSurface = { mat: 'paint', tint: '#a8141f', detail: 0, rough: 0.7, fill: 0.15, bounce: 1.2, glow: 1.6, glowColor: '#ff2a1e' };
export const LETTER: HeroSurface = { mat: 'paint', tint: '#1c1d20', detail: 0, rough: 0.6, bounce: 0.3 };
export const VOID: HeroSurface = { mat: 'plaster', tint: '#6a6966', ao: 0.8 };
export const GREY: HeroSurface = { mat: 'plaster', tint: '#a9a8a4' };
export const ROOF: HeroSurface = { mat: 'roof', tint: '#8a8984' };
export const GLASS: HeroSurface = { mat: 'glass-clear' };
export const LAMP: HeroSurface = { mat: 'emissive', tint: '#fff1dc', glow: 2.5, glowColor: '#ffdcae' };
export const INK = '#232323';

const carved = new Map<string, HeroSurface>();
/** A surface showing one baked carving. */
export function carve(tile: string, base: HeroSurface = TRIM, recess?: [number, number]): HeroSurface {
  const k = tile + JSON.stringify(base) + recess; let c = carved.get(k);
  if (!c) carved.set(k, (c = { ...base, sculpt: recess ? { tile, recess } : tile }));
  return c;
}

export const OLD: Zone = { seed: 54, share: 0.16, tint: '#4a5058', reflect: 0.4, rooms: ['office', 'office', 'meeting'], grade: { gain: 0.85 }, blinds: 0.12, vary: 0.22 };
export const NEW: Zone = { seed: 2000, share: 0.07, tint: '#26344e', reflect: 0.45, rooms: ['office-open', 'office', 'office-open', 'meeting'], grade: { gain: 0.72, chroma: 0.16, steady: 0.9 }, blinds: 0 };

/** Punched window: reveal, pane, sill and frame. The wall hole must already exist. */
export function punched(k: Kit, f: HeroFrame, o: Hole, d: number, depth: number, w: HeroWindow, wall: HeroSurface, frame: HeroSurface | null = FRAME, sill = true) {
  const [s0, h0, s1, h1] = o;
  if (k.far) { k.pane(f, s0, h0, s1, h1, d + 0.05, w); return; }
  w = { ...w, grade: { ...w.grade, recess: [depth, depth] } };
  k.use(wall); k.reveal(f, s0, h0, s1, h1, d - depth, d);
  if (!k.near) { k.pane(f, s0, h0, s1, h1, d - depth, frame ? { ...w, bars: [2, 1], frame: [0.08, 0.04], frameColor: frame.tint } : w); return; }
  k.pane(f, s0, h0, s1, h1, d - depth, w);
  if (sill) { k.use(TRIM); k.soft(f, s0 - 0.08, h0 - 0.1, d - depth, s1 + 0.08, h0, d + 0.08, 0.025, OUTB); k.box(f, s0 - 0.06, h1, d, s1 + 0.06, h1 + 0.08, d + 0.04, OUTB); }
  if (frame) mullions(k, f, o, d - depth, frame, s1 - s0 > 0.8 ? 1 : 0, h1 - h0 > 1.3 ? 0.74 : 0);
}
export function mullions(k: Kit, f: HeroFrame, o: Hole, d: number, frame: HeroSurface, nv: number, tr: number, t = 0.04) {
  const [s0, h0, s1, h1] = o; k.use(frame);
  for (let i = 1; i <= nv; i++) { const s = s0 + ((s1 - s0) * i) / (nv + 1); k.box(f, s - t / 2, h0, d, s + t / 2, h1, d + 0.06, 13); }
  if (tr > 0) { const h = h0 + (h1 - h0) * tr; k.box(f, s0, h - t / 2, d, s1, h + t / 2, d + 0.05, 49); }
  k.box(f, s0, h0, d, s0 + t, h1, d + 0.04, 9); k.box(f, s1 - t, h0, d, s1, h1, d + 0.04, 5);
  k.box(f, s0 + t, h1 - t, d, s1 - t, h1, d + 0.04, 33); k.box(f, s0 + t, h0, d, s1 - t, h0 + t, d + 0.04, 17);
}

/** Chinese lattice grille, baked from a modelled lattice. */
export function fret(k: Kit, f: HeroFrame, o: Hole, d: number, wall: HeroSurface, tile?: string) {
  const [s0, h0, s1, h1] = o, a = (s1 - s0) / (h1 - h0);
  if (!k.near) { if (tile === 'lattice' && !k.far) k.tile(f, carve(tile, wall), s0, h0, s1, h1, d + 0.04); else { k.use(GREY); k.rect(f, s0, h0, s1, h1, d + 0.04); } return; }
  const dep = 0.08; k.use(wall); k.reveal(f, s0, h0, s1, h1, d - dep, d);
  k.tile(f, carve(tile ?? (a > 1.15 ? 'fret' : a < 0.7 ? 'fret-tall' : 'fret-sq'), wall), s0, h0, s1, h1, d - dep);
}

/** Rectangular raised frame around an opening. */
export function surround(k: Kit, f: HeroFrame, o: Hole, d: number, w: number, out: number) {
  if (k.far) return;
  const [s0, h0, s1, h1] = o;
  k.box(f, s0 - w, h0 - w, d, s0, h1 + w, d + out, OUTB); k.box(f, s1, h0 - w, d, s1 + w, h1 + w, d + out, OUTB);
  k.box(f, s0, h1, d, s1, h1 + w, d + out, 49); k.box(f, s0, h0 - w, d, s1, h0, d + out, 49);
}

/** The bank's coin emblem. */
export function logo(k: Kit, f: HeroFrame, cs: number, ch: number, r: number, d: number) {
  if (k.near) { k.piece('emblem', RED, f, cs, ch, d, r); return; }
  // distant LODs stay self-contained so neighbours can bake against them
  k.use(RED); const n = k.far ? 10 : 16, P = (i: number, q: number) => k.p(f, cs + Math.cos((i / n) * 6.2832) * q, ch + Math.sin((i / n) * 6.2832) * q, d + r * 0.12);
  for (let i = 0; i < n; i++) k.quad(P(i, r * 0.72), P(i, r), P(i + 1, r), P(i + 1, r * 0.72));
  const q = r * 0.42, e = d + r * 0.12; k.rect(f, cs - q, ch - q, cs + q, ch + q, e); k.rect(f, cs - r * 0.12, ch - r * 0.8, cs + r * 0.12, ch + r * 0.8, e);
}

const SIGN: HeroSurface = { ...TRIM, age: 0, glow: 0.35, glowColor: '#fff4e6' };
/** Baked lettering on the wall plane, filtered so it stays steady at distance. */
export function letters(k: Kit, f: HeroFrame, kind: 'zh' | 'en' | 'boc', s0: number, h0: number, s1: number, h1: number, d: number, base: HeroSurface = SIGN) {
  if (!k.far) { k.tile(f, carve(kind, base), s0, h0, s1, h1, d + (k.near ? 0.02 : 0.08)); return; }
  const w = (s1 - s0) * 0.03, h = (h1 - h0) * 0.1;
  k.sign(f, s0 + w, h0 + h, s1 - w, h1 - h, d + 0.12, kind === 'zh' ? '中國銀行' : kind === 'en' ? 'BANK OF CHINA' : 'BOC', INK, 0.8, 'serif', 800);
}

/** Free-standing raised letters, for signs that cross glazing. */
export function raised(k: Kit, f: HeroFrame, kind: 'zh' | 'en', s0: number, h0: number, s1: number, h1: number, d: number, depth = 1, surf: HeroSurface = { ...LETTER, glow: 1.2, glowColor: '#fff4e6' }) {
  if (!k.near) { k.sign(f, s0, h0, s1, h1, d + 0.15, kind === 'zh' ? '中國銀行' : 'BANK OF CHINA', INK, 1.0, 'serif', 900); return; }
  const [w, h] = kind === 'zh' ? [3.4, 1.0] : [3.2, 0.38];
  k.piece(`${kind}-far`, surf, f, (s0 + s1) / 2, h0, d, [(s1 - s0) / w, (h1 - h0) / h, depth]);
}

/** Emblem and stacked wordmark, centred on cs. `size` is the height of the Chinese characters. */
export function wordmark(k: Kit, f: HeroFrame, cs: number, ch: number, size: number, d: number, base?: HeroSurface) {
  const tw = size * 4.4, r = size * 0.95, gap = size * 0.4, total = 2 * r + gap + tw, s0 = cs - total / 2;
  logo(k, f, s0 + r, ch, r, d);
  const a = s0 + 2 * r + gap, b = base ? { ...base, glow: 1.4, glowColor: '#f4f6ff' } : SIGN;
  letters(k, f, 'zh', a, ch - size * 0.2, a + tw, ch + size * 0.95, d, b);
  letters(k, f, 'en', a, ch - size * 0.85, a + tw, ch - size * 0.25, d, b);
}

/** Row of brackets under a cornice. */
export function dentils(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d: number, pitch: number, sc = 0.6) {
  if (!k.near) return;
  const n = Math.max(1, Math.round((s1 - s0) / pitch)), st = (s1 - s0) / n;
  for (let i = 0; i < n; i++) k.piece('bracket', TRIM, f, s0 + (i + 0.5) * st, h, d, sc);
}

/** Shallow carved cartouche in a frieze. */
export function cartouche(k: Kit, f: HeroFrame, c: number, h: number, d: number, w = 0.9, ht = 0.46, base: HeroSurface = TRIM) {
  if (!k.near) return;
  if (base === TRIM) {
    // the baked rim keeps the carving legible in flat shade
    k.tile(f, carve('cartouche', { ...TRIM, bounce: 0.9 }), c - w * 0.62, h - ht * 0.57, c + w * 0.62, h + ht * 0.57, d + 0.01);
    k.piece('cartouche', TRIM, f, c, h, d, [w / 0.76, ht / 0.42, 1]); return;
  }
  k.tile(f, carve('cartouche', base), c - w / 2, h - ht / 2, c + w / 2, h + ht / 2, d + 0.015);
}

/** Arched head filling the top corners of a rectangular opening. */
export function archHead(k: Kit, f: HeroFrame, s0: number, s1: number, spring: number, top: number, rise: number, d0: number, d1: number) {
  const n = k.near ? 10 : 4, c = (s0 + s1) / 2, hw = (s1 - s0) / 2;
  const y = (i: number) => spring + rise * Math.sqrt(Math.max(0, 1 - ((i / n) * 2 - 1) ** 2));
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n;
    k.quad(k.p(f, a, y(i), d1), k.p(f, b, y(i + 1), d1), k.p(f, b, top, d1), k.p(f, a, top, d1));
    k.quadT(k.p(f, a, y(i), d0), k.p(f, b, y(i + 1), d0), k.p(f, b, y(i + 1), d1), k.p(f, a, y(i), d1), [f.t[0] * (c - (a + b) / 2) * 0.1, -1, f.t[1] * (c - (a + b) / 2) * 0.1]);
    k.quad(k.p(f, b, y(i + 1), d0), k.p(f, a, y(i), d0), k.p(f, a, top, d0), k.p(f, b, top, d0));
  }
}

/** Carved corbels in the upper corners of an opening. */
export function corbels(k: Kit, f: HeroFrame, s0: number, s1: number, top: number, d0: number, d1: number, sc = 1) {
  if (k.far) return;
  if (k.near) { const q: Vec3 = [sc, sc, (d1 - d0) / 0.4]; k.piece('corbel', TRIM, f, s0, top, d0, q); k.piece('corbel', TRIM, f, s1, top, d0, q, true); return; }
  k.box(f, s0, top - 0.4 * sc, d0, s0 + 0.25 * sc, top, d1, 41); k.box(f, s1 - 0.25 * sc, top - 0.4 * sc, d0, s1, top, d1, 37);
}

/** Glazed screen with doors, in front of a modelled interior. */
export function screen(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, frame: HeroSurface = DARK, door = 0, pitch = 1.4) {
  if (!k.near) { k.pane(f, s0, h0, s1, h1, d, { room: 'lobby', tint: '#4a4a48', lit: 0.9, kelvin: 3200, seed: 7, reflect: 0.3 }); return; }
  k.use(GLASS); k.rect(f, s0, h0, s1, h1, d);
  k.use(frame);
  const n = Math.max(1, Math.round((s1 - s0) / pitch)), tr = Math.min(h1, h0 + 2.7);
  for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; k.box(f, s - 0.04, h0, d - 0.06, s + 0.04, h1, d + 0.06, 15); }
  k.box(f, s0, h1 - 0.08, d - 0.06, s1, h1, d + 0.06, 49); k.box(f, s0, h0, d - 0.06, s1, h0 + 0.12, d + 0.06, 49);
  if (h1 - tr > 0.4) k.box(f, s0, tr - 0.05, d - 0.06, s1, tr + 0.05, d + 0.06, 49);
  if (door > 0) {
    const c = (s0 + s1) / 2;
    for (const sg of [-1, 1]) {
      const a = sg < 0 ? c - door / 2 : c + 0.01, b = sg < 0 ? c - 0.01 : c + door / 2;
      k.use(frame); k.box(f, a, h0, d, a + 0.1, tr, d + 0.1, 13); k.box(f, b - 0.1, h0, d, b, tr, d + 0.1, 13);
      k.box(f, a, h0, d, b, h0 + 0.25, d + 0.1, 17); k.box(f, a, tr - 0.15, d, b, tr, d + 0.1, 33);
      k.use(BRASS); const hs = c + sg * 0.22; k.rod(k.p(f, hs, h0 + 0.8, d + 0.18), k.p(f, hs, h0 + 1.7, d + 0.18), 0.025);
      for (const y of [0.9, 1.6]) k.box(f, hs - 0.015, h0 + y, d + 0.08, hs + 0.015, h0 + y + 0.03, d + 0.18, ALL);
    }
  }
}

/** Hall behind a screen, after the first-floor gallery: pale walls, a cove-lit ceiling, an emblem wall and display cases. */
export function lobby(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d1: number, depth: number, warm = true, power = 1, day = 1) {
  if (!k.near) return;
  const lamp = { ...LAMP, glow: 1.2 };
  const d0 = d1 - depth, wall: HeroSurface = { mat: 'plaster', tint: '#dcd8d0', indoor: day };
  const floor: HeroSurface = { mat: 'marble', tint: '#8f8c88', indoor: day };
  const ceil: HeroSurface = { mat: 'plaster', tint: '#e2dfd8', indoor: day };
  k.use(wall); k.reveal(f, s0, h0, s1, h1, d0, d1); k.rect(f, s0, h0, s1, h1, d0);
  k.use(floor); k.box(f, s0, h0 - 0.1, d0, s1, h0 + 0.02, d1, 16);
  k.use(ceil); k.box(f, s0, h1 - 0.02, d0, s1, h1, d1, 32);
  const W = s1 - s0, c = (s0 + s1) / 2;
  // dropped ceiling border with a light cove
  const e = Math.min(0.8, depth * 0.2, W * 0.15), y = h1 - 0.35;
  k.box(f, s0, y, d0, s1, h1, d0 + e, 33); k.box(f, s0, y, d0 + e, s0 + e, h1, d1, 40); k.box(f, s1 - e, y, d0 + e, s1, h1, d1, 36);
  k.use(lamp); k.box(f, s0 + e, h1 - 0.12, d0 + e, s1 - e, h1, d0 + e + 0.1, 33);
  k.box(f, s0 + e, h1 - 0.12, d0 + e, s0 + e + 0.1, h1, d1, 40); k.box(f, s1 - e - 0.1, h1 - 0.12, d0 + e, s1 - e, h1, d1, 36);
  const fw = Math.min(W * 0.45, 4);
  k.use({ mat: 'marble', tint: warm ? '#c9b48e' : '#b9b5ae', indoor: day }); k.box(f, c - fw / 2, h0, d0, c + fw / 2, y, d0 + 0.15, 13);
  logo(k, f, c, h0 + Math.min(2.6, (y - h0) * 0.7), Math.min(0.5, fw * 0.14), d0 + 0.15);
  // framed panels along the back wall and a display case
  const np = Math.max(2, Math.round(W / 1.6));
  for (let i = 0; i < np; i++) {
    const x = s0 + ((i + 0.5) * W) / np; if (Math.abs(x - c) < fw / 2 + 0.5) continue;
    k.use({ mat: 'paint', tint: i % 3 ? '#8a8178' : '#6f6a66', indoor: day }); k.rect(f, x - 0.45, h0 + 1.2 + (i % 2) * 0.15, x + 0.45, h0 + 2.0 + (i % 2) * 0.15, d0 + 0.02);
  }
  const cw = Math.min(W * 0.3, 2.2), cd = d0 + Math.min(2.4, depth * 0.4);
  k.use({ mat: 'paint', tint: '#cfcac2', indoor: day }); k.box(f, c - cw / 2, h0, cd - 0.7, c + cw / 2, h0 + 0.9, cd, 29);
  k.use(GLASS); k.box(f, c - cw / 2, h0 + 0.9, cd - 0.7, c + cw / 2, h0 + 1.3, cd, 29);
  const nl = Math.max(1, Math.round(W / 6));
  for (let i = 0; i < nl; i++) k.light(k.p(f, s0 + ((i + 0.5) * W) / nl, h1 - 0.9, d1 - depth * 0.45), warm ? '#ffdcb4' : '#ffe8cc', 1.6 * power, Math.max(9, depth * 1.6));
}

/** Closes the front of a lobby around its openings. */
export function lobbyFront(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, holes: Hole[]) {
  if (!k.near) return;
  const b = flip(shift(f, s0, 0, s1 - s0), d);
  k.use({ mat: 'marble', tint: '#d8cfc0', indoor: 1 });
  k.wall(b, 0, h0, b.len, h1, 0, holes.map(([a, y0, c, y1]) => [s1 - c, y0, s1 - a, y1]));
}

/** Shrub in a planter. */
export function shrub(k: Kit, x: number, z: number, h = 0, sc = 1) {
  if (!k.near) return;
  k.use({ mat: 'granite', tint: '#4b4a48' }); k.lathe(x, z, [[0.3 * sc, h], [0.38 * sc, h + 0.6 * sc], [0.42 * sc, h + 0.6 * sc], [0.42 * sc, h + 0.7 * sc], [0.36 * sc, h + 0.7 * sc]], 12);
  k.use({ mat: 'timber', tint: '#5a4636' }); k.cyl(x, z, 0.05, h + 0.7 * sc, h + 1.3 * sc, 6, 0.04, false);
  const c: Vec3 = [x, k.g + h + 1.65 * sc, z];
  k.use({ mat: 'foliage', tint: '#1f3616', scale: 0.5 }); k.blob(c, 0.33 * sc, 0.39 * sc, 0.33 * sc, 10, 0.2);
  k.use({ mat: 'foliage', tint: '#3a5c26', scale: 0.5 }); k.leaves(c, 0.4 * sc, 0.46 * sc, 0.4 * sc, 520, 0.06 * sc);
  k.use({ mat: 'foliage', tint: '#567a34', scale: 0.5 }); k.leaves(c, 0.42 * sc, 0.48 * sc, 0.42 * sc, 200, 0.055 * sc);
}

export function urn(k: Kit, f: HeroFrame, s: number, h: number, d: number) {
  if (k.near) k.piece('urn', TRIM, f, s, h, d, 1.1);
}

/** Seated guardian lion on a moulded pedestal, facing outward. */
export function lion(k: Kit, f: HeroFrame, s: number, d: number, mirror = false) {
  if (k.far) return;
  if (!k.near) { k.use(TRIM); k.box(f, s - 0.5, 0, d - 0.64, s + 0.5, 1.06, d + 0.64); k.box(f, s - 0.35, 1.06, d - 0.5, s + 0.35, 2.5, d + 0.45); return; }
  k.piece('pedestal', TRIM, f, s, 0, d, [1, 0.9, 0.95]);
  k.piece('lion', { ...TRIM, tint: '#f2f2ee', sculpt: 'lion' }, f, s, 1.06, d, 1.05, mirror);
}

/** Rooftop plant: louvred enclosure and condensers. */
export function plant(k: Kit, u0: number, v0: number, u1: number, v1: number, h: number, ht: number) {
  k.use({ mat: 'louvre', tint: '#a9abac' }); k.block(u0, v0, u1, v1, h, h + ht);
  if (!k.near) return;
  k.use(STEEL); k.block(u0 - 0.1, v0 - 0.1, u1 + 0.1, v1 + 0.1, h + ht, h + ht + 0.15);
  // condenser fans and ducts on top
  const n = Math.max(1, Math.floor((u1 - u0) / 2.5));
  for (let i = 0; i < n; i++) {
    const u = u0 + ((i + 0.5) * (u1 - u0)) / n, v = (v0 + v1) / 2, p = plan(u, v);
    k.use(STEEL); k.block(u - 0.8, v - 0.8, u + 0.8, v + 0.8, h + ht + 0.15, h + ht + 0.7);
    k.use(DARK); k.cyl(p[0], p[1], 0.6, h + ht + 0.7, h + ht + 0.85, 14);
  }
  k.use(STEEL); k.block(u0 + 0.3, v0 + 0.3, u1 - 0.3, v0 + 0.8, h + ht + 0.15, h + ht + 0.55);
}

