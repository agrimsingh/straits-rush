// Furnished ground-floor rooms behind the main entrances.
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroMat, HeroSurface } from '../../api';
import { ART } from './art';
import type { Kit } from './kit';
import { inner, lamp } from './look';
import { across, moved, variant } from './parts';
import { drum, pendant, stool, table } from './props';
import type { Fin } from './props';

export const FL = 0.06;

/** Room shell from depth d0 back to d1, its fill falling off with depth. */
function shell(k: Kit, f: HeroFrame, a: number, b: number, d0: number, d1: number, ceil: number, I: In, wall: Hex, floor: Hex, top: Hex, mat: HeroMat = 'plaster') {
  for (let i = 0; i < 3; i++) {
    const q1 = d0 + ((d1 - d0) * i) / 3, q0 = d0 + ((d1 - d0) * (i + 1)) / 3, fall = 0.8 - i * 0.25;
    k.use(I(mat, wall, 0.09 * fall)); k.side(f, a, q0, q1, FL, ceil, 1); k.side(f, b, q0, q1, FL, ceil, -1);
    k.use(I('concrete', floor, 0.07 * fall)); k.floor(f, a, q0, b, q1, FL);
    k.use(I('plaster', top, 0.06 * fall)); k.floor(f, a, q0, b, q1, ceil, true);
  }
  k.use(I(mat, wall, 0.05)); k.rect(f, a, FL, b, ceil, d1);
}
type In = (m: HeroMat, c: Hex, g?: number) => HeroSurface;

function tools(k: Kit, glow: Hex) {
  const I: In = (m, c, g = 0.07) => inner(m, c, +g.toFixed(3), glow);
  const fin: Fin = (m) => ({ ...m, indoor: 1, glow: 0.07, glowColor: glow, wear: 0 });
  const art = (name: string, g: HeroFrame, s: number, h: number, ht: number, lv = 0.12, frame: HeroSurface | null = I('timber', '#3a2c22'), d = 0.03) => {
    const w = (ht * ART[name]) / 2;
    if (frame) { k.use(frame); k.box(g, s - w - 0.05, h - ht / 2 - 0.05, 0, s + w + 0.05, h + ht / 2 + 0.05, d, 61); }
    k.pic(name, g, s - w, h - ht / 2, s + w, h + ht / 2, d + 0.008, lv, { indoor: 1, glowColor: lv > 0.25 ? '#ffffff' : glow });
  };
  return { I, fin, art };
}

/** Tomo Tokyo: dark exposed ceiling, red-lit line mural, curved teal banquette and timber tables. */
export function izakaya(k: Kit, f: HeroFrame, a: number, b: number, d0: number, depth: number, ceil: number) {
  const glow: Hex = '#ffb070', T = tools(k, glow), e = d0 - depth, c = (a + b) / 2;
  const I: In = (m, col, g = 0.07) => T.I(m, col, g * 0.6), fin: Fin = (m) => ({ ...T.fin(m), glow: 0.04 }), art = T.art;
  shell(k, f, a, b, d0, e, ceil, I, '#5a544e', '#4a4642', '#2e2c2c', 'concrete');
  const B = moved(f, e), L = across(f, a, e, depth, 1), R = across(f, b, e, depth, -1);
  const top = I('timber', '#a8743e', 0.1), seat = I('fabric', '#3a3a3c'), leg = I('paint', '#222224'), teal = I('fabric', '#3e6a64', 0.1);
  // Exposed ducts.
  k.use(I('paint', '#4a4a4c', 0.04));
  for (const q of [d0 - 1.4, d0 - 3.2]) k.box(f, a, ceil - 0.35, q - 0.25, b, ceil - 0.05, q + 0.25, 35);
  // Mural across the back and down one side.
  k.pic('faces', B, a + 0.2, FL + 1.2, b - 0.2, FL + 1.2 + (b - a - 0.4) / 4, 0.02, 0.4, { indoor: 1, glowColor: '#ffb0a0' });
  k.use({ ...lamp('#ff5040', 0.8), indoor: 1 }); k.box(B, a + 0.2, FL + 1.15, 0, b - 0.2, FL + 1.2, 0.08, 17);
  k.light(k.p(B, c, FL + 1.6, 0.8), '#ff7058', 0.9, 4);
  // Painted screen behind the host counter.
  const sc = d0 - 2.3;
  k.use(I('timber', '#3a2c22')); k.box(f, c - 1.2, FL, sc - 0.08, c + 1.0, FL + 2.4, sc, 31);
  k.pic('wave', f, c - 1.1, FL + 1.3, c + 0.9, FL + 2.3, sc + 0.01, 0.12, { indoor: 1, glowColor: glow });
  art('bottles', L, depth / 2, FL + 1.9, 1.0, 0.2);
  k.use(I('timber', '#4a3426')); k.box(L, 0.8, FL, 0.7, depth - 1.0, FL + 1.05, 1.2, 29);
  k.use(top); k.box(L, 0.75, FL + 1.05, 0.65, depth - 0.95, FL + 1.1, 1.3, 63);
  for (let s = 1.2; s < 2.5; s += 0.7) stool(k, L, s, 1.6, FL, seat, leg);
  k.use(teal); k.box(R, 0.4, FL, 0, depth - 0.6, FL + 0.45, 0.55, 29); k.box(R, 0.4, FL + 0.45, 0, depth - 0.6, FL + 1.15, 0.18, 29);
  art('shoji', R, depth * 0.35, FL + 2.0, 1.2, 0.35); art('shoji', R, depth * 0.7, FL + 2.0, 1.2, 0.35);
  for (const q of [d0 - 1.3, d0 - 3.0]) {
    table(k, f, b - 1.05, q, FL, top, seat, leg, { fin, a: 0, skip: true, set: true, seed: 4 });
    pendant(k, f, b - 1.1, q, ceil, 0.9, glow, 0.16, I('paint', '#2a2a2a'));
    k.light(k.p(f, b - 1.2, ceil - 1.1, q), glow, 1.5, 4, [0, -1, 0], 1.25);
  }
  table(k, f, c + 0.3, d0 - 3.6, FL, top, seat, leg, { fin, round: true, set: true, seed: 5, a: 0.4 });
  pendant(k, f, c + 0.3, d0 - 3.6, ceil, 1.0, glow, 0.16, I('paint', '#2a2a2a'));
  k.light(k.p(f, c, ceil - 1.1, d0 - 1.6), glow, 1.1, 4.5, [0, -1, 0], 1.25);
  k.light(k.p(f, a + 1.2, FL + 2.2, d0 - 2.2), glow, 0.5, 3.5);
}

/** Seafood Paradise: pale dining room with cloth-covered tables, slatted walls and drum pendants. */
export function seafood(k: Kit, f: HeroFrame, a: number, b: number, d0: number, depth: number, ceil: number) {
  const glow: Hex = '#ffd09a', { I, fin, art } = tools(k, glow), e = d0 - depth, c = (a + b) / 2;
  shell(k, f, a, b, d0, e, ceil, I, '#c4b6a0', '#8a7a68', '#d8d2c8');
  const B = moved(f, e), L = across(f, a, e, depth, 1), R = across(f, b, e, depth, -1);
  const cloth = I('fabric', '#d8ccb4', 0.1), seat = I('fabric', '#8a7a6a', 0.08), leg = I('timber', '#4a3628');
  art('mural', B, c, FL + 1.9, 1.3, 0.15, { ...lamp('#ffd8a8', 0.5, '#d8c8b0'), indoor: 1 });
  for (const g of [L, R]) {
    k.pic('slats', g, 0.3, FL, 2.3, FL + 2.6, 0.015, 0.08, { indoor: 1, glowColor: glow });
    art('lattice', g, depth - 1.3, FL + 1.8, 1.2, 0.3);
  }
  for (const [s, q] of [[c - 0.2, d0 - 1.7], [c + 1.2, d0 - 3.5], [c - 1.4, d0 - 3.6]] as const) {
    table(k, f, s, q, FL, cloth, seat, leg, { fin, round: true, big: 0.65, lazy: true, kind: 'tub', seed: 3 });
    drum(k, f, s, q, ceil, 0.4, glow, 0.32);
    k.light(k.p(f, s, ceil - 0.9, q), glow, 1.6, 4.5, [0, -1, 0], 1.3);
  }
  k.light(k.p(f, c, ceil - 0.6, d0 - 0.8), glow, 0.6, 5);
}

/** Mapped room seen through an opening. */
export const mapped = (room: 'restaurant' | 'cafe' | 'lobby' | 'shop' | 'office-open', v: number, lit = 0.8, kelvin = 2900) =>
  ({ room, lit, kelvin, seed: variant(v, v + 2), depth: 7, reflect: 0.2, grade: { gain: 0.8, chroma: 0.1, steady: 0.5 } });
