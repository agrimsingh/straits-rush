// Furnished ground-floor rooms behind the main entrances.
import { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroMat, HeroSurface } from '../../api';
import { ART } from './art';
import type { Kit } from './kit';
import { inner, lamp } from './look';
import { across, moved, variant } from './parts';
import { drum, pendant, table } from './props';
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

const bulb = (c: Hex, g: number, tint: Hex = '#e8dcc4'): HeroSurface => ({ ...lamp(c, g, tint), indoor: 1 });

/** Cluster of red blossom hanging as a chandelier. */
function blossom(k: Kit, f: HeroFrame, s: number, d: number, y: number, ceil: number) {
  const r = new Rng(Math.round(s * 31 + d * 17) + 99);
  k.use(inner('paint', '#2a2422')); k.post(f, s, d, 0.015, y, ceil, 3, 0.015, false);
  const reds = ['#b02a2c', '#c83a34', '#962226'].map((c): HeroSurface => ({ mat: 'fabric', tint: c as Hex, indoor: 1, glow: 0.35, glowColor: '#ff5040', wear: 0 }));
  for (let i = 0; i < 16; i++) {
    const a = r.range(0, 6.28), q = r.range(0.05, 0.55), h = y + r.range(-0.3, 0.2) - q * 0.3, z = r.range(0.1, 0.17);
    k.use(reds[i % 3]); k.lathe2(f, s + Math.cos(a) * q, d + Math.sin(a) * q, [[0.001, h - z], [z, h], [0.001, h + z * 0.8]], 5);
  }
}

/** Fu Yuan: charcoal dining hall, red blossom chandeliers, curved cove lights and cloth-laid round tables. */
export function fuyuan(k: Kit, f: HeroFrame, a: number, b: number, d0: number, depth: number, ceil: number) {
  const glow: Hex = '#ffc890', { I, fin, art } = tools(k, glow), e = d0 - depth, c = (a + b) / 2;
  shell(k, f, a, b, d0, e, ceil, I, '#6a625c', '#5a5652', '#3a3838', 'concrete');
  const B = moved(f, e), L = across(f, a, e, depth, 1), R = across(f, b, e, depth, -1);
  const cloth = I('fabric', '#3e4a4c', 0.1), seat = I('fabric', '#4e6a68', 0.1), leg = I('timber', '#3a2a22');
  // Cove light rings on the ceiling.
  for (const q of [d0 - 2.2, d0 - 4.6]) {
    k.use(bulb('#ffd8a8', 1.1)); k.lathe2(f, c, q, [[1.1, ceil - 0.12], [1.15, ceil - 0.08], [1.1, ceil - 0.04]], 18);
    k.use(I('plaster', '#5a5654', 0.12)); k.lathe2(f, c, q, [[0.001, ceil - 0.14], [1.08, ceil - 0.14], [1.08, ceil]], 18);
  }
  for (const s of [c - 1.6, c, c + 1.6]) art('ink', B, s, FL + 1.9, 1.3, 0.18);
  k.use(I('paint', '#9a4a34', 0.12)); k.rect(B, a + 0.2, FL + 1.1, a + 0.9, FL + 2.8, 0.01); k.rect(B, b - 0.9, FL + 1.1, b - 0.2, FL + 2.8, 0.01);
  k.use(I('timber', '#7a5034', 0.1)); k.box(B, c - 1.4, FL, 0, c + 1.4, FL + 0.9, 0.5, 29);
  for (const g of [L, R]) { k.pic('slats', g, 0.4, FL, 2.2, FL + 2.8, 0.015, 0.1, { indoor: 1, glowColor: glow }); art('ink', g, depth - 1.8, FL + 1.9, 1.2, 0.15); }
  k.use(I('concrete', '#7a7470', 0.08)); k.box(f, c + 1.5, FL, d0 - 3.6, c + 1.9, ceil, d0 - 3.2, 15);
  ([[c - 1.2, d0 - 2.0], [c + 1.3, d0 - 1.8], [c - 0.6, d0 - 4.4]] as const).forEach(([s, q], i) => {
    table(k, f, s, q, FL, cloth, seat, leg, { fin, round: true, big: 0.6, lazy: true, kind: 'tub', seed: 3 + i, a: i });
    blossom(k, f, s, q, ceil - 0.75, ceil);
    k.light(k.p(f, s, ceil - 1.3, q), glow, 1.6, 4.5, [0, -1, 0], 1.3);
  });
  k.light(k.p(f, c, ceil - 0.6, d0 - 0.6), glow, 0.8, 5);
}

/** Entrance hall of the River House: paper lanterns, dark drapes and a laid banquet table. */
export function hall(k: Kit, f: HeroFrame, a: number, b: number, d0: number, depth: number, ceil: number, fl: number) {
  const glow: Hex = '#ffb870', { I, fin, art } = tools(k, glow), e = d0 - depth, c = (a + b) / 2;
  shell(k, f, a, b, d0, e, ceil, I, '#a89880', '#6a5a4c', '#4a3a2e');
  k.use(I('terracotta-floor', '#7a5a48', 0.08)); k.floor(f, a, e, b, d0, fl);
  const B = moved(f, e), L = across(f, a, e, depth, 1), R = across(f, b, e, depth, -1);
  k.pic('curtain', B, a, fl, b, ceil, 0.02, 0.08, { indoor: 1, glowColor: glow });
  for (const g of [L, R]) { art('screen', g, depth * 0.3, fl + 1.6, 2.2, 0.35); art('screen', g, depth * 0.3 + 0.85, fl + 1.6, 2.2, 0.35); art('ink', g, depth * 0.75, fl + 1.8, 1.3, 0.15); }
  k.use(I('timber', '#3a2a20')); for (let q = d0 - 1; q > e; q -= 1.6) k.box(f, a, ceil - 0.25, q - 0.1, b, ceil, q + 0.1, 35);
  const top = I('fabric', '#d8ccb4', 0.1), seat = I('timber', '#3a2a22'), leg = I('timber', '#2a201a');
  table(k, f, c, d0 - 2.6, fl, top, seat, leg, { fin, round: true, big: 0.7, lazy: true, kind: 'slat', seed: 8 });
  table(k, f, c + 0.4, d0 - 5.0, fl, top, seat, leg, { fin, round: true, big: 0.7, lazy: true, kind: 'slat', seed: 9 });
  const r = new Rng(5);
  for (let i = 0; i < 9; i++) {
    const s = c + r.range(-1.1, 1.1), q = d0 - r.range(1.5, 5.2), y = ceil - r.range(0.6, 1.3), z = r.range(0.14, 0.24);
    k.use(I('paint', '#222222')); k.post(f, s, q, 0.008, y, ceil, 3, 0.008, false);
    k.use(bulb('#ffc080', 1.0)); k.lathe2(f, s, q, [[0.001, y - z], [z * 0.8, y - z * 0.6], [z, y], [z * 0.8, y + z * 0.6], [0.001, y + z]], 8);
  }
  for (const q of [d0 - 2.6, d0 - 5]) k.light(k.p(f, c, ceil - 1.5, q), glow, 1.6, 5, [0, -1, 0], 1.3);
  k.light(k.p(f, c, ceil - 0.8, d0 - 0.6), glow, 0.9, 5);
}

/** Wildseed cafe: pale counter with a cake case, timber shelving and small tables. */
export function cafe(k: Kit, f: HeroFrame, a: number, b: number, d0: number, depth: number, ceil: number) {
  const glow: Hex = '#ffd09a', { I, fin, art } = tools(k, glow), e = d0 - depth, c = (a + b) / 2;
  shell(k, f, a, b, d0, e, ceil, I, '#cfc4b0', '#8a7058', '#d8d2c6');
  const B = moved(f, e), L = across(f, a, e, depth, 1), R = across(f, b, e, depth, -1);
  const top = I('timber', '#a87a50', 0.1), seat = I('fabric', '#b89a70', 0.1), leg = I('timber', '#6a4a30');
  k.pic('slats', B, a, FL, b, ceil, 0.01, 0.1, { indoor: 1, glowColor: glow });
  art('bottles', B, c, FL + 2.0, 1.1, 0.25);
  k.use(I('plaster', '#d8d0c0', 0.1)); k.box(B, a + 0.6, FL, 1.0, b - 1.2, FL + 1.0, 1.6, 31);
  k.use(top); k.box(B, a + 0.55, FL + 1.0, 0.95, b - 1.15, FL + 1.05, 1.68, 63);
  art('cakes', B, c - 0.6, FL + 1.3, 0.5, 0.4, I('paint', '#3a3a3a'), 1.6);
  k.use(I('steel-brushed', '#a0a0a0')); k.box(B, b - 2.2, FL + 1.05, 1.1, b - 1.5, FL + 1.5, 1.5, 31);
  for (const g of [L, R]) { k.use(I('fabric', '#7a8a68', 0.1)); k.box(g, 1.6, FL, 0, depth - 0.4, FL + 0.45, 0.5, 29); k.box(g, 1.6, FL + 0.45, 0, depth - 0.4, FL + 1.1, 0.15, 29); art('ink', g, depth - 1.5, FL + 1.9, 0.9, 0.15); }
  table(k, f, a + 1.0, d0 - 1.3, FL, top, seat, leg, { fin, a: 0, skip: true, set: true, seed: 4 });
  table(k, f, b - 1.0, d0 - 1.5, FL, top, seat, leg, { fin, a: Math.PI, skip: true, set: true, seed: 6 });
  for (const s of [a + 1.1, c, b - 1.1]) { pendant(k, f, s, d0 - 1.5, ceil, 0.8, glow, 0.22, I('fabric', '#c8a878')); k.light(k.p(f, s, ceil - 1.2, d0 - 1.5), glow, 1.4, 4.5, [0, -1, 0], 1.3); }
  drum(k, f, c, e + 1.3, ceil, 0.5, glow, 0.3);
  k.light(k.p(f, c, ceil - 1.0, e + 1.8), glow, 1.2, 4.5, [0, -1, 0], 1.3);
}

/** Mapped room seen through an opening. */
export const mapped = (room: 'restaurant' | 'cafe' | 'lobby' | 'shop' | 'office-open', v: number, lit = 0.8, kelvin = 2900) =>
  ({ room, lit, kelvin, seed: variant(v, v + 2), depth: 7, reflect: 0.2, grade: { gain: 0.8, chroma: 0.1, steady: 0.5 } });
