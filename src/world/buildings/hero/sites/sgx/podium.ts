import { at, type HeroFrame, type HeroSurface, type HeroWindow } from '../../api';
import type { Hex, Vec2 } from '../../../core/types';
import { planter, steps } from './base';
import {
  ALL, ashlar, bar, bevel, coat, courses, DARK, downlight, FRAME, GRANITE, GROOVE, label, lamp, ledge, lf, LOUVRE, louvres, OUT, P2, PAVE, PLAZA,
  PODIUM, REAR, REAR_D, REAR_SET, rngOf, ROOF, SHELL, SITE_F, SOFF, SOFFIT, STEEL, STEEL_D, STONE, STONE_C, STONE_D, STONE_L, VOID, W, wallWith, WARM, type K,
} from './kit';
import { shop } from './rooms';

/** Extent of the podium front between the two towers, and of its body between their cores. */
export const P0 = 47.9, P1 = 132.3;
const T0 = 52.3, T1 = 127.9, C0 = 56.3, C1 = 123.9;
const HEAD = 7.6, WALL0 = 10.2, BACK = -6.5, REARD = -29.8;
const F = SITE_F;
const box = (s0: number, d0: number, s1: number, d1: number): Vec2[] => [W(s0, d1), W(s1, d1), W(s1, d0), W(s0, d0)];
const DOWN = lamp(WARM, 1.6);
const PGLASS: Hex = '#3f6c6c';
const STONE_M2: HeroSurface = { ...STONE, tint: '#b4b0a8' };

type Hole = [number, number, number, number];

export function podium(k: K) {
  front(k); colonnade(k); rear(k); roof(k);
}

function front(k: K) {
  const { m, lod, g } = k, y0 = g + WALL0, y1 = g + PODIUM;
  const tall: Hole[] = [[68, g + 12.4, 75, g + 20.6], [49.2, g + 12.4, 54.6, g + 20.6]];
  const ribbon: Hole = [92, g + 14.6, 126, g + 16.6];
  const slots: Hole[] = [60, 82, 96, 110, 124].map((s) => [s, g + 20.6, s + 3, g + 21.3]);
  const holes = [...tall, ribbon, ...(lod < 2 ? slots : [])];
  wallWith(holes, P0, y0, P1, y1, (a, b, c, e) => ashlar(k, F, a, b, c, e, 0, 0.7, 2.1, 3, undefined, undefined, 0.02, 0));
  // Returns where the front wraps onto the towers.
  m.use(STONE);
  m.box(F, P0, y0, -1.5, P1, y1, 0, 4 | 8 | 32);
  m.box(F, T0, y0, -3, T1, y1, -1.5, 32);
  if (lod < 2) {
    // Coping and base course.
    m.use(STONE_L);
    if (lod) {
      m.box(F, P0, y1 - 0.4, 0, P1, y1 + 0.1, 0.2, 1 | 16 | 32); m.box(F, P0, y0, 0, P1, y0 + 0.4, 0.2, 1 | 16);
      m.use(GROOVE);
      for (let h = g + 10.5; h < y1 - 0.5; h += 2.1) wallWith(holes.filter((o) => o[1] < h && o[3] > h - 0.16).map((o) => [o[0], h - 0.16, o[2], h] as Hole), P0, h - 0.16, P1, h, (a, b, c, e) => m.rect(F, a, b, c, e, 0.03));
    } else { ledge(m, F, P0, P1, y1 - 0.45, y1 + 0.1, 0, 0.25, 0.06); ledge(m, F, P0, P1, y0, y0 + 0.4, 0, 0.2, 0.05); }
  }
  [...tall, ribbon].forEach(([a, b, c, e], i) => {
    const d = lod === 2 ? 0 : -1.1, n = Math.max(2, Math.round((c - a) / 1.75)), rows = Math.max(1, Math.round((e - b) / 2.05));
    const win = (j: number): HeroWindow => ({ room: 'office-open', tint: PGLASS, reflect: 0.55, depth: 6, lit: (i === 0 && j % 3 === 1) || (i === 2 && j > 8 && j < 12) ? 0.7 : 0, kelvin: i ? 4200 : 3500, blind: [0, 0.3, 0, 0.6, 0.15][(j + i) % 5], seed: 400 + i * 50 + j });
    if (lod === 2) { m.pane(F, a, b, c, e, 0, { ...win(1), bars: [n, rows], frame: [0.03, 0.05], frameColor: STONE_C }); return; }
    m.use(STONE_D); m.reveal(F, a, b, c, e, d, 0);
    if (!lod) {
      // Stepped inner reveal.
      m.use(STONE_M2);
      m.box(F, a, b, d, a + 0.25, e, -0.45, 1 | 8); m.box(F, c - 0.25, b, d, c, e, -0.45, 1 | 4);
      m.box(F, a, e - 0.25, d, c, e, -0.45, 1 | 32); m.box(F, a, b, d, c, b + 0.2, -0.45, 1 | 16);
    }
    const w = (c - a) / n, hh = (e - b) / rows;
    if (lod) {
      for (let j = 0; j < n; j += 2) m.pane(F, a + j * w, b, Math.min(c, a + (j + 2) * w), e, d, { ...win(j), bars: [2, rows] });
      m.use(STEEL_D); for (let j = 1; j < n; j++) m.box(F, a + j * w - 0.08, b, d, a + j * w + 0.08, e, d + 0.3, SHELL);
      m.use(STONE_L); m.box(F, a - 0.2, b - 0.25, 0, c + 0.2, b, 0.25, OUT);
      return;
    }
    for (let j = 0; j < n; j++) for (let r = 0; r < rows; r++) m.pane(F, a + j * w, b + r * hh, a + (j + 1) * w, b + (r + 1) * hh, d, win(j + r * n));
    m.use(STEEL_D);
    for (let j = 1; j < n; j++) bevel(m, F, a + j * w - 0.08, b, d, a + j * w + 0.08, e, d + (j % 2 ? 0.25 : 0.45), 0.03, 0);
    for (let r = 1; r < rows; r++) ledge(m, F, a, c, b + r * hh - 0.07, b + r * hh + 0.07, d, d + 0.3, 0.03, false);
    m.use(STONE_L); ledge(m, F, a - 0.2, c + 0.2, b - 0.25, b, -0.1, 0.25);
  });
  if (lod < 2) for (const [a, b, c, e] of slots) {
    m.use(STONE_D); m.reveal(F, a, b, c, e, -0.6, 0); m.use(VOID); m.rect(F, a, b, c, e, -0.6);
    if (!lod) { m.use(FRAME); louvres(m, F, a, b, c, e, -0.3, 0.18, 0.15); }
  }

  // Shadow slot over the canopy.
  const yh = g + HEAD;
  m.use(VOID); m.rect(F, P0, yh, P1, y0, -1.4);
  m.use(STONE); m.box(F, P0, yh, -1.5, P1, y0, 0, 4 | 8);
  if (lod < 2) {
    m.use(STEEL_D);
    for (let s = P0 + 2; s < P1; s += 4.2) m.box(F, s - 0.12, yh, -1.4, s + 0.12, y0, -0.2, SHELL);
    m.use(STEEL); m.box(F, P0, yh + 1.5, -1.4, P1, yh + 1.8, -0.1, 1 | 16 | 32);
  }
  // Continuous metal canopy.
  m.use(STEEL);
  if (lod) m.box(F, P0, yh + 0.3, -1.5, P1, yh + 1.2, 2.6, OUT);
  else {
    ledge(m, F, P0, P1, yh + 0.3, yh + 1.2, -1.5, 2.6, 0.1);
    m.use(STEEL_D); m.box(F, P0, yh + 0.05, -1.5, P1, yh + 0.3, 1.8, 1 | 32 | 4 | 8);
    for (let s = P0 + 3; s < P1; s += 8.4) { m.box(F, s - 0.15, yh - 0.3, -1.5, s + 0.15, yh + 0.3, 2.4, 1 | 4 | 8 | 32); }
    m.box(F, P0, yh + 0.72, 2.6, P1, yh + 0.78, 2.63, 1 | 16 | 32);
    for (let s = P0 + 4.2; s < P1; s += 4.2) m.box(F, s, yh + 0.4, 2.6, s + 0.05, yh + 1.1, 2.62, 1);
    for (let s = P0 + 1.5; s < P1; s += 3) downlight(m, F, s, yh + 0.05, 1.0, DOWN, 0.14);
  }
  m.use(STEEL_D); m.box(F, 51, yh + 0.25, 2.6, 64, yh + 0.33, 2.8, OUT);
  label(m, F, 57.5, yh + 0.3, 13, 1.3, 2.85, { text: 'SGX CENTRE 2', color: '#eef0f2', glow: 2.4, font: 'sans', weight: 700 });
}

function colonnade(k: K) {
  const { m, lod, g } = k, y = g + PLAZA, yh = g + HEAD;
  m.use(PAVE); m.cap(box(P0, BACK, P1, 0), y);
  m.use(STONE_D); m.rect(F, P0, g - 0.5, P1, y, 0);
  m.use(SOFF); m.cap(box(P0, BACK, P1, -1.4), yh, true);
  // Fascia band under the canopy.
  m.use(coat('#c8cacb', 0.45, 0.2)); m.box(F, P0, yh - 1.3, -1.6, P1, yh + 0.3, -1.0, 1 | 32 | 4 | 8);

  // Bays along the back wall.
  const units: [number, number, string][] = [
    [P0 + 0.3, 60, 'lobby'], [60.6, 70, 'shop'], [70.6, 86, 'mural'], [86.6, 96, 'shop'], [96.6, 112, 'mural'], [112.6, 121.5, 'shop'], [122.1, P1 - 0.3, 'lobby'],
  ];
  const top = yh - 0.4;
  wallWith(units.map(([a, b]) => [a, y, b, top] as Hole), P0, y, P1, yh, (a, b, c, e) => { m.use(GRANITE); m.rect(F, a, b, c, e, BACK); });
  units.forEach(([a, b, kind], i) => {
    if (kind === 'mural') mural(k, a, b, y, top, i);
    else if (kind === 'lobby') shop(k, F, a, b, y, top, BACK, 60 + i, '#ffdcb0', 3300);
    else shop(k, F, a, b, y, top, BACK, 60 + i, i === 3 ? '#ffe8cc' : '#ffc890', i === 3 ? 3800 : 2900);
  });

  // Stone piers and steel posts.
  const piers = [60.3, 86.3, 112.3, 131.2];
  for (const s of piers) {
    m.use(STONE);
    if (lod) m.box(F, s - 1, y, -2.2, s + 1, yh + 0.3, -0.2, 15);
    else {
      bevel(m, F, s - 1, y, -2.2, s + 1, yh + 0.3, -0.2, 0.08, 0); m.box(F, s - 1, y, -2.2, s + 1, yh + 0.3, -2, 2);
      m.use(GROOVE); for (let h = y + 1.05; h < yh; h += 1.05) m.box(F, s - 1.02, h, -2.22, s + 1.02, h + 0.06, -0.18, 15);
      m.use(GRANITE); m.box(F, s - 1.05, y, -2.25, s + 1.05, y + 0.4, -0.15, 31 | 2);
    }
  }
  if (lod < 2) for (let s = 65.5; s < 128; s += 6.5) {
    if (piers.some((p) => Math.abs(p - s) < 2.5)) continue;
    m.use(STEEL);
    if (lod) m.box(F, s - 0.2, y, -2.6, s + 0.2, yh, -2.2, 15);
    else {
      const [x, z] = P2(F, s, -2.4); m.cyl(x, z, 0.25, y, yh, 14, 0.25, false);
      m.use(STEEL_D); m.cyl(x, z, 0.31, y, y + 0.3, 14, 0.31); m.cyl(x, z, 0.25, yh - 0.5, yh - 0.2, 14, 0.4, false); m.cyl(x, z, 0.4, yh - 0.2, yh, 14, 0.4, false);
    }
  }
  // Lower glazed canopy along the colonnade.
  const ch = y + 3.6;
  for (const [a, b] of [[61.5, 85.1], [87.5, 111.1], [113.5, 130]]) {
    m.use(STEEL); m.box(F, a, ch, -2.1, b, ch + 0.3, -1.8, lod ? 1 | 32 : ALL);
    m.use(lod ? coat('#9aa2a4', 0.3, 0.4) : { mat: 'glass-clear', tint: '#dfe8e8', frost: 0.4 });
    m.cap(box(a, BACK, b, -2.1), ch + 0.2); if (lod) m.cap(box(a, BACK, b, -2.1), ch + 0.18, true);
    if (lod < 2) { m.use(STEEL); for (let s = a; s <= b; s += 2.6) m.box(F, s - 0.06, ch + 0.05, BACK, s + 0.06, ch + 0.2, -2.1, 4 | 8 | 32); }
  }
  if (lod === 0) {
    for (let s = P0 + 2; s < P1; s += 3) downlight(m, F, s, yh, -4.2, DOWN, 0.15);
    m.use(STONE_D); for (let s = P0 + 0.5; s < P1; s += 3) m.box(F, s, yh - 0.35, BACK, s + 0.3, yh, -1.6, 4 | 8 | 32);
    m.use(GRANITE); for (let s = P0 + 2; s < P1; s += 4.2) m.cap(box(s, BACK, s + 0.25, 0), y + 0.01);
    for (let s = P0 + 6; s < P1; s += 12) m.light({ pos: at(F, s, yh - 1.5, -3.5), color: WARM, intensity: 0.8, range: 13 });
    m.light({ pos: at(F, 56, g + 5, 1), color: WARM, intensity: 1.3, range: 16, live: true });
    m.light({ pos: at(F, 126, g + 5, 1), color: WARM, intensity: 1.3, range: 16, live: true });
  }
  // Steps, ramp and planters at the pavement.
  const gaps = [54, 91, 126.5];
  for (const s of gaps) steps(k, F, s - 2.5, s + 2.5, y, 0, STONE);
  const edges = [P0, ...gaps.flatMap((s) => [s - 2.7, s + 2.7]), P1];
  for (let i = 0; i < edges.length; i += 2) {
    const a = edges[i], b = edges[i + 1];
    if (i === 2) { ramp(k, a, a + 11, y); planter(k, F, a + 11.5, b, y, -1.3, -0.1, 0.5); }
    else planter(k, F, a, b, y, -1.3, -0.1, 0.5);
  }
}

function ramp(k: K, s0: number, s1: number, y: number) {
  const { m, lod, g } = k, P = (s: number, h: number, d: number) => at(F, s, h, d), d1 = 1.8;
  m.use(PAVE); m.quad(P(s0, g + 0.02, d1), P(s1, y, d1), P(s1, y, 0), P(s0, g + 0.02, 0));
  m.use(STONE_D); m.poly([P(s0, g - 0.3, d1), P(s1, g - 0.3, d1), P(s1, y, d1), P(s0, g + 0.02, d1)]);
  m.box(F, s1 - 0.1, g - 0.3, 0, s1, y, d1, 8);
  if (lod) return;
  m.use(STEEL);
  for (const d of [0.1, d1 - 0.1]) {
    bar(m, P(s0, g + 1, d), P(s1, y + 1, d), 0.05); bar(m, P(s0, g + 0.6, d), P(s1, y + 0.6, d), 0.04);
    for (let i = 0; i <= 5; i++) { const t = i / 5, s = s0 + (s1 - s0) * t, h = g + (y - g) * t; bar(m, P(s, h, d), P(s, h + 1, d), 0.05); }
  }
}

/** Abstract relief panels standing in for the long urban mural. */
function mural(k: K, s0: number, s1: number, y: number, top: number, seed: number) {
  const { m, lod } = k, pal: Hex[] = ['#7a2c38', '#2c4474', '#a86a34', '#2c6664', '#5a3a66', '#b09a50'];
  const S = (c: Hex): HeroSurface => ({ ...coat(c, 0.5), glow: 0.12, glowColor: c });
  m.use(S(seed === 2 ? '#3a2a5a' : '#1f3a5a')); m.rect(F, s0, y, s1, top, BACK);
  if (lod === 2) return;
  const r = rngOf(seed * 31);
  for (let i = 0; i < (lod ? 14 : 26); i++) {
    const w = r.range(1, 4), h = r.range(0.6, 2.6), s = r.range(s0, s1 - w), b = r.range(y + 0.3, top - h - 0.3), o = 0.04 + (i % 5) * 0.05;
    m.use(S(r.pick(pal)));
    if (lod) m.rect(F, s, b, s + w, b + h, BACK + o);
    else if (i % 3 === 0) {
      const c = s + w / 2, cy = b + h / 2, rr = Math.min(w, h) / 2 + 0.3;
      const pts = Array.from({ length: 14 }, (_, j) => at(F, c + Math.cos((j / 14) * 6.283) * rr, cy + Math.sin((j / 14) * 6.283) * rr, BACK + o));
      m.poly(pts);
    } else m.box(F, s, b, BACK, s + w, b + h, BACK + o, 1 | 4 | 8 | 16 | 32);
  }
  if (lod === 0) { m.use(FRAME); for (let s = s0; s <= s1 + 0.01; s += (s1 - s0) / 5) m.box(F, s - 0.06, y, BACK, s + 0.06, top, BACK + 0.4, SHELL); }
}

function rear(k: K) {
  const { m, lod, g } = k, y1 = g + PODIUM;
  // Runs the full length of the site behind both towers.
  const f = lf(165.3, REARD - 0.05, 14.9, REARD - 0.05);
  const X = (s: number) => 165.3 - s;
  const H = (s0: number, h0: number, s1: number, h1: number): Hole => [X(s1), g + h0, X(s0), g + h1];
  const shutter = H(136, 0.3, 144, 5.2);
  const arcade = H(100, 0, 132, 5.4), vents = H(100, 6.6, 132, 7.8);
  const slots: Hole[] = [62, 72, 82, 92, 106, 118].map((s) => H(s, 13, s + 7, 15.5));
  const slits: Hole[] = [66, 80, 94, 112].map((s) => H(s, 18.6, s + 0.5, 20.4));
  const doors: Hole[] = [30, 70, 86, 155].map((s) => H(s, 0, s + 1.6, 2.4));
  const holes = lod === 2 ? [shutter, arcade, ...slots] : [shutter, arcade, vents, ...slots, ...(lod ? [] : [...doors, ...slits])];
  const low = g + SOFFIT, hi = g + PODIUM - 0.5;
  const fill = (a: number, b: number, c: number, e: number) => {
    if (lod === 0 && b < low) {
      m.use(REAR_D); m.rect(f, a, b, c, Math.min(e, low), -0.15);
      ashlar(k, f, a, b, c, Math.min(e, low), 0, 1.4, 2.1, 3, REAR_SET, REAR_D, 0.025, 0);
      if (e > low) courses(k, f, a, low, c, e, 0, 2.1, REAR, REAR_D);
    } else courses(k, f, a, b, c, e, 0, 2.1, REAR, REAR_D);
  };
  const [u0, u1] = [X(C1), X(C0)];
  wallWith(holes, 0, g - 0.5, f.len, low, fill);
  // Behind the towers the wall closes up to the tower's own rear face.
  fill(0, low, u0, hi); fill(u1, low, f.len, hi);
  wallWith(holes.filter((o) => o[1] >= low), u0, low, u1, y1, fill);
  if (lod < 2) { m.use(REAR_D); m.box(f, 0, low - 0.1, 0, f.len, low + 0.3, 0.15, 1 | 16 | 32); }

  for (const [a, b, c, e] of holes) {
    const w = c - a;
    if (w > 20) { service(k, f, a, b, c, e); continue; }
    const big = w > 7.5, vent = !big && b > g + 5 && w > 1, d = lod === 2 ? 0 : big ? -0.5 : vent ? -0.7 : -0.3;
    if (lod < 2) { m.use(REAR_D); m.reveal(f, a, b, c, e, d, 0); }
    m.use(big ? DARK : vent ? (lod ? LOUVRE : VOID) : b > g + 5 ? VOID : STEEL); m.rect(f, a, b, c, e, d);
    if (lod) continue;
    if (big) {
      m.use(coat('#3a3c40', 0.6)); for (let h = b; h < e - 0.1; h += 0.2) m.box(f, a, h, d, c, h + 0.14, d + 0.05, 1 | 16);
      m.use(STEEL_D); for (const s of [a, c - 0.2]) m.box(f, s, b, d, s + 0.2, e, -0.1, SHELL);
      m.box(f, a, e - 0.5, d, c, e, -0.05, 1 | 32);
      m.use(GRANITE); m.box(f, a, g - 0.5, d, c, b, 0.05, 1 | 16);
    } else if (vent) {
      m.use(STEEL_D); louvres(m, f, a, b, c, e, -0.2, 0.3, 0.25);
      for (let s = a + 3.5; s < c - 1; s += 3.5) m.box(f, s - 0.15, b, d, s + 0.15, e, -0.05, SHELL);
    } else if (b < g + 1) {
      m.use(STEEL_D); m.box(f, a, b, d, c, b + 0.3, d + 0.03, 1 | 16); m.box(f, c - 0.35, b + 1, d, c - 0.15, b + 1.05, d + 0.1, OUT);
      m.use(lamp('#fff0dc', 1.2)); m.box(f, (a + c) / 2 - 0.2, e + 0.3, 0, (a + c) / 2 + 0.2, e + 0.45, 0.15, OUT);
    }
  }
}

/** Recessed loading arcade with piers. */
function service(k: K, f: HeroFrame, a: number, b: number, c: number, e: number) {
  const { m, lod, g } = k, d = -5;
  if (lod === 2) { m.use(VOID); m.rect(f, a, b, c, e, 0); return; }
  if (e - b < 2) {
    m.use(REAR_D); m.reveal(f, a, b, c, e, -0.7, 0);
    m.use(lod ? LOUVRE : VOID); m.rect(f, a, b, c, e, -0.7);
    if (!lod) { m.use(STEEL_D); louvres(m, f, a, b, c, e, -0.25, 0.25, 0.25); }
    for (let s = a + 8; s < c - 1; s += 8) { m.use(REAR); m.box(f, s - 0.4, b, -0.7, s + 0.4, e, 0, SHELL); }
    return;
  }
  m.use(REAR_D); m.reveal(f, a, b, c, e, d, 0);
  m.use({ mat: 'concrete', tint: '#6e6c68', detail: 0.5 }); m.rect(f, a, b, c, e, d);
  m.use({ mat: 'concrete', tint: '#5a5a58', detail: 0.5 }); m.box(f, a, b, d, c, b + 0.03, 0, 16);
  for (let i = 1; i < 4; i++) {
    const s = a + i * 8; m.use(REAR);
    if (lod) m.box(f, s - 0.6, b, -1.4, s + 0.6, e, -0.2, 15); else { bevel(m, f, s - 0.6, b, -1.4, s + 0.6, e, -0.2, 0.08, 0); m.box(f, s - 0.6, b, -1.4, s + 0.6, e, -1, 2); }
  }
  m.use(REAR); m.box(f, a, e - 0.6, -1.4, c, e, -0.1, 1 | 32);
  for (let i = 0; i < 4; i++) {
    const s = a + 4 + i * 8;
    m.use(i % 2 ? LOUVRE : FRAME); m.rect(f, s - 2.5, b, s + 2.5, b + 3.8, d + 0.05);
    m.use(lamp('#e8f0ff', 1.2)); m.box(f, s - 1, e - 0.12, -3.2, s + 1, e, -3, 1 | 32);
    if (lod) continue;
    m.light({ pos: at(f, s, e - 1, -2.6), color: '#e8f0ff', intensity: 0.8, range: 9 });
    m.use(STEEL_D); for (const o of [-2.6, 2.5]) m.box(f, s + o, b, d, s + o + 0.12, b + 3.9, d + 0.2, SHELL);
    m.box(f, s - 2.6, b + 3.8, d, s + 2.6, b + 4.2, d + 0.3, 1 | 32);
    m.use(coat('#d0a020', 0.5)); for (const o of [-3, 3]) { const [x, z] = P2(f, s + o, -1.8); m.cyl(x, z, 0.12, g, g + 1.1, 8); }
  }
  if (!lod) { m.use(STEEL_D); bar(m, at(f, a, e - 0.9, d + 0.5), at(f, c, e - 0.9, d + 0.5), 0.2); }
}

function roof(k: K) {
  const { m, lod, g } = k, y = g + PODIUM - 1, f: HeroFrame = F;
  const ring: Vec2[] = [W(T0, 0), W(T1, 0), W(T1, -20.4), W(C1, -20.4), W(C1, REARD), W(C0, REARD), W(C0, -20.4), W(T0, -20.4)];
  m.use(ROOF); m.cap(ring, y);
  m.use(STONE_D);
  m.box(f, T0, y, -0.5, T1, g + PODIUM, -0.4, 2); m.box(f, T0, g + PODIUM - 0.05, -0.5, T1, g + PODIUM, 0, 16);
  m.box(f, C0, y, REARD, C1, g + PODIUM, REARD + 0.5, 1 | 16);
  // Plant enclosures and a skylight.
  const plant: [number, number, number, number][] = [[60, -27, 78, -17], [102, -27, 120, -17]];
  for (const [a, b, c, e] of plant) {
    m.use(LOUVRE); m.box(f, a, y, b, c, y + 3.5, e, 15);
    m.use(coat('#8e9296', 0.5, 0.3)); m.box(f, a, y + 3.5, b, c, y + 3.7, e, 31 | 2);
    if (lod < 2) for (let s = a + 3; s < c - 1; s += 4) {
      const [x, z] = W(s, (b + e) / 2);
      m.use(STEEL_D); m.cyl(x, z, 1.5, y + 3.7, y + 4.7, lod ? 8 : 14, 1.5, false);
      m.use(DARK); m.cyl(x, z, 1.4, y + 3.7, y + 4.6, lod ? 8 : 14);
    }
    if (lod === 0) {
      m.use(STEEL_D); louvres(m, f, a, y, c, y + 3.5, e + 0.3, 0.5, 0.3);
    }
  }
  m.use({ ...coat('#3e5a60', 0.15, 0.6), glow: 0.15, glowColor: WARM });
  m.quad(at(f, 98, y, -12), at(f, 82, y, -12), at(f, 82, y + 2.5, -8), at(f, 98, y + 2.5, -8));
  m.quad(at(f, 82, y + 2.5, -8), at(f, 98, y + 2.5, -8), at(f, 98, y, -4), at(f, 82, y, -4));
  m.use(STEEL_D);
  m.poly([at(f, 82, y, -12), at(f, 82, y, -4), at(f, 82, y + 2.5, -8)]); m.poly([at(f, 98, y, -4), at(f, 98, y, -12), at(f, 98, y + 2.5, -8)]);
  if (lod === 0) {
    for (let s = 82; s <= 98; s += 2) { bar(m, at(f, s, y, -12), at(f, s, y + 2.55, -8), 0.12); bar(m, at(f, s, y + 2.55, -8), at(f, s, y, -4), 0.12); }
    m.use(coat('#a0a4a8', 0.45, 0.5));
    m.box(f, 78, y + 0.5, -23, 102, y + 1.5, -21.8, 1 | 2 | 16);
    for (const s of [64, 72, 106, 114]) m.box(f, s, y, -10, s + 4, y + 1.6, -6, 31 | 2);
  }
}
