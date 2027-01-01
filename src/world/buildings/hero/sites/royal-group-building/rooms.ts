import { at, type HeroFrame, type HeroMesh, type HeroRoom, type HeroSurface } from '../../api';
import type { Rng } from '../../../core/geom';
import type { Hex, Vec2 } from '../../../core/types';
import { ALL, bevel, bulb, CLEAR, crownMark, DARK, FRAME, GRANITE_D, inner, label, leaves, P2, rngOf, SHELL, SOLID, WARM, type K } from './kit';

export interface Shop {
  room: HeroRoom; kelvin: number; glow: Hex; wall: Hex; floor: Hex; seat: Hex; level: number;
  name: string; board: Hex; ink: Hex; bank?: boolean; outdoor?: Hex;
}
const cafe = { room: 'cafe' as HeroRoom, level: 1 };
export const SHOPS: Shop[] = [
  { ...cafe, kelvin: 2900, glow: '#ffc890', wall: '#8a6a50', floor: '#5a4a3e', seat: '#e0b820', level: 0.8, name: 'luckin coffee', board: '#23367a', ink: '#ffffff', outdoor: '#e8c21e' },
  { room: 'restaurant', kelvin: 2700, glow: '#ffb878', wall: '#4a3428', floor: '#3a302a', seat: '#3a2c26', level: 0.6, name: 'FLASH COFFEE', board: '#1e1c1a', ink: '#f4e6c8', outdoor: '#2a2a2c' },
  { ...cafe, kelvin: 3000, glow: WARM, wall: '#333333', floor: '#333333', seat: '#333333', name: '', board: '#333333', ink: '#ffffff' },
  { ...cafe, kelvin: 3400, glow: '#ffe0b8', wall: '#d8c8a8', floor: '#9a8a74', seat: '#6a4a34', level: 1.3, name: 'TOAST BOX', board: '#3e5a4c', ink: '#ffffff', outdoor: '#3a3430' },
  { ...cafe, kelvin: 3600, glow: '#ffe6c8', wall: '#d8b890', floor: '#b09070', seat: '#e8e4dc', level: 1.2, name: 'TEA PULSE', board: '#8a6a4c', ink: '#fff4e0', bank: true, outdoor: '#eeeeea' },
];

const I = inner;
const lit = (mat: HeroSurface['mat'], tint: Hex, glowColor: Hex, glow: number): HeroSurface => ({ mat, tint, glow, glowColor, indoor: 0.8 });

function shell(m: HeroMesh, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, e: number, wall: HeroSurface, floor: HeroSurface, ceil: HeroSurface) {
  const P = (s: number, h: number, q: number) => at(f, s, h, q);
  m.use(wall); m.rect(f, s0, h0, s1, h1, e);
  m.quad(P(s0, h0, d), P(s0, h0, e), P(s0, h1, e), P(s0, h1, d));
  m.quad(P(s1, h0, e), P(s1, h0, d), P(s1, h1, d), P(s1, h1, e));
  m.use(floor); m.quad(P(s0, h0, d), P(s1, h0, d), P(s1, h0, e), P(s0, h0, e));
  m.use(ceil); m.quad(P(s0, h1, e), P(s1, h1, e), P(s1, h1, d), P(s0, h1, d));
}

function glazing(m: HeroMesh, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, door: number) {
  m.use(CLEAR); m.rect(f, s0, h0, s1, h1, d);
  m.use(FRAME);
  for (const s of [s0 + 0.04, s1 - 0.04, door - 0.95, door, door + 0.95]) m.box(f, s - 0.04, h0, d - 0.06, s + 0.04, h1, d + 0.06, SHELL);
  m.box(f, s0, h1 - 0.08, d - 0.06, s1, h1, d + 0.06, 1 | 32);
  m.box(f, door - 0.95, h0, d - 0.05, door + 0.95, h0 + 0.15, d + 0.05, 1 | 16);
  m.use({ mat: 'steel-brushed' });
  for (const o of [-0.14, 0.14]) {
    m.box(f, door + o - 0.018, h0 + 0.8, d + 0.12, door + o + 0.018, h0 + 1.8, d + 0.155, ALL);
    for (const h of [0.95, 1.6]) m.box(f, door + o - 0.012, h0 + h, d, door + o + 0.012, h0 + h + 0.025, d + 0.12, 4 | 8 | 16 | 32);
  }
}

function stool(m: HeroMesh, f: HeroFrame, s: number, h: number, d: number, S: HeroSurface, tall = 0.7) {
  const [x, z] = P2(f, s, d);
  m.use(S); m.cyl(x, z, 0.19, h + tall, h + tall + 0.05, 10);
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.box(f, s + i * 0.13 - 0.015, h, d + j * 0.13 - 0.015, s + i * 0.13 + 0.015, h + tall, d + j * 0.13 + 0.015, 15);
  m.box(f, s - 0.13, h + tall * 0.4, d + 0.12, s + 0.13, h + tall * 0.4 + 0.02, d + 0.14, 1 | 16);
}

function table(m: HeroMesh, f: HeroFrame, s: number, h: number, d: number, top: HeroSurface, leg: HeroSurface, seat: HeroSurface, tall = 0.75) {
  const [x, z] = P2(f, s, d);
  m.use(top); m.cyl(x, z, 0.38, h + tall, h + tall + 0.04, 12);
  m.use(leg); m.cyl(x, z, 0.035, h, h + tall, 6, 0.035, false); m.cyl(x, z, 0.22, h, h + 0.03, 8);
  stool(m, f, s - 0.62, h, d, seat, tall - 0.3); stool(m, f, s + 0.62, h, d + 0.1, seat, tall - 0.3);
}

function counter(m: HeroMesh, f: HeroFrame, a: number, b: number, h: number, e: number, u: Shop, r: Rng) {
  m.use(I('timber', '#7a5638')); m.box(f, a, h, e + 1.3, b, h + 1.0, e + 1.9, SHELL);
  m.use(I('marble', '#d8d2c8')); m.box(f, a - 0.04, h + 1.0, e + 1.25, b + 0.04, h + 1.05, e + 1.98, SOLID);
  m.use(bulb(u.glow, 0.9)); m.rect(f, a + 0.05, h + 0.9, b - 0.05, h + 0.96, e + 1.91);
  m.use(I('steel-brushed', '#a0a4a8')); m.box(f, a + 0.3, h + 1.05, e + 1.4, a + 1.0, h + 1.5, e + 1.8, SOLID);
  m.use(bulb('#fff0d8', 0.7, '#e8d8b8')); m.box(f, b - 1.2, h + 1.05, e + 1.4, b - 0.2, h + 1.45, e + 1.85, SHELL);
  // Shelves and menu boards.
  for (let row = 0; row < 2; row++) {
    const y = h + 1.2 + row * 0.45;
    m.use(I('timber', '#5a3e2a')); m.box(f, a, y, e, b, y + 0.04, e + 0.3, 1 | 16 | 32);
    for (let s = a + 0.1; s < b - 0.2; s += r.range(0.15, 0.3)) {
      m.use(I('paint', r.pick(['#8a3a2a', '#3a6a4a', '#d0a860', '#e8e0d0', u.board])));
      m.box(f, s, y + 0.04, e + 0.08, s + 0.1, y + 0.04 + r.range(0.18, 0.32), e + 0.2, SHELL | 16);
    }
  }
  for (let s = a + 0.1; s + 0.9 < b; s += 1.05) {
    m.use(bulb(r.pick(['#ffe2b0', '#fff4e0', '#ffd090']), 0.6, '#e8dcc8')); m.rect(f, s, h + 2.2, s + 0.9, h + 2.75, e + 0.05);
  }
}

export function shop(k: K, f: HeroFrame, s0: number, s1: number, h: number, head: number, d: number, u: Shop, seed: number) {
  const { m, lod } = k, split = u.bank ? s0 + (s1 - s0) * 0.55 : s1, top = h + 2.7, board = h + 3.25;
  const sign = (a: number, b: number, text: string, bg: Hex, ink: Hex, glow: number) => {
    m.use({ mat: 'paint', tint: bg, glow, glowColor: bg, rough: 0.4 }); m.box(f, a, top, d - 0.1, b, board, d + 0.15, 1 | 32 | 16);
    label(m, f, (a + b) / 2, top + 0.12, b - a - 0.6, 0.32, d + 0.18, { text, color: ink, glow: 1.4, font: 'sans', weight: 700 });
  };
  sign(s0, split, u.name, u.board, u.ink, 0.25);
  if (u.bank) sign(split, s1, 'HBL  HABIB BANK', '#1f9a94', '#ffffff', 0.8);
  if (head > board + 0.01) { m.use(DARK); m.rect(f, s0, board, s1, head, d); }
  if (lod > 0) { m.pane(f, s0, h, s1, top, d, { room: u.room, lit: 0.9, kelvin: u.kelvin, depth: 7, seed, tint: '#9aa4a6', reflect: 0.2 }); return; }

  const r = rngOf(seed), e = d - 8, c = (s0 + split) / 2, ceil = h + 3.3;
  shell(m, f, s0, split, h, ceil, d, e, I('plaster', u.wall), I('tile', u.floor), I('plaster', u.level < 1 ? '#2e2824' : '#d8d0c4'));
  m.use(I('plaster', u.wall)); m.box(f, s0, top, d, split, ceil, d + 0.05, 2);
  const door = u.bank ? split - 1.1 : c + 0.8;
  glazing(m, f, s0, split, h, top, d, door);
  counter(m, f, s0 + 0.5, split - 0.5, h, e, u, r);
  const seat = I('fabric', u.seat), wood = I('timber', '#8a6444'), leg = I('paint', '#26262a');
  for (let q = d - 1.3; q > e + 3; q -= 1.9) for (let s = s0 + 1.2; s < split - 1.0; s += 2.4) {
    if (Math.abs(s - door) < 1.1 && q > d - 2) continue;
    table(m, f, s, h, q, wood, leg, seat);
    const [x, z] = P2(f, s, q);
    m.use(leg); m.cyl(x, z, 0.01, h + 2.45, ceil, 3, 0.01, false);
    m.use(bulb(u.glow, 1.5)); m.cyl(x, z, 0.16, h + 2.25, h + 2.45, 8, 0.06);
  }
  // Banquette and framed pictures on the left wall.
  m.use(seat); m.box(f, s0, h, e + 2.6, s0 + 0.5, h + 0.45, d - 0.6, SOLID); m.box(f, s0, h + 0.45, e + 2.6, s0 + 0.12, h + 1.05, d - 0.6, SOLID);
  m.use(lit('timber', '#a07a58', u.glow, 0.2)); m.box(f, s0, h + 1.3, e + 2.6, s0 + 0.03, h + 2.6, d - 0.6, 8);
  for (let q = e + 3; q < d - 1.4; q += 1.3) { m.use(I('paint', r.pick(['#a0503a', '#4a6a5a', '#c8a060', '#3a4a6a']))); m.box(f, s0, h + 1.6, q, s0 + 0.06, h + 2.3, q + 0.6, 8 | 1); }
  m.use(bulb(u.glow, 1.1));
  for (let q = d - 0.8; q > e + 0.5; q -= 1.6) for (let s = s0 + 0.8; s < split - 0.5; s += 1.5) m.box(f, s - 0.08, ceil - 0.03, q - 0.08, s + 0.08, ceil, q + 0.08, 32 | 1);
  for (const t of [0.3, 0.72]) m.light({ pos: at(f, c, h + 2.7, d - 8 * t), color: u.glow, intensity: u.level, range: 9 });

  if (u.bank) {
    const a = split + 0.1, b = s1, bc = (a + b) / 2, be = d - 7;
    m.use(GRANITE_D); m.box(f, split - 0.05, h, d - 0.2, a + 0.05, top, d + 0.1, SHELL);
    shell(m, f, a, b, h, ceil, d, be, I('plaster', '#d8dcd8'), I('marble', '#c8c8c4'), I('plaster', '#e8e8e4'));
    m.use(I('plaster', '#d8dcd8')); m.box(f, a, top, d, b, ceil, d + 0.05, 2);
    glazing(m, f, a, b, h, top, d, bc);
    m.use({ mat: 'glass-clear', tint: '#5ab0aa', rough: 0.5 }); m.rect(f, a, h + 1.0, b, h + 1.5, d + 0.01);
    m.use(lit('paint', '#1f9a94', '#60e0d8', 0.4)); m.rect(f, a, h + 1.2, b, ceil, be + 0.03);
    m.use(I('paint', '#e8e8e4')); m.box(f, a + 0.3, h, be + 1.5, b - 0.3, h + 1.05, be + 2.1, SOLID);
    m.use(I('fabric', '#2f6a66')); m.box(f, b - 0.7, h, d - 3.5, b, h + 0.45, d - 1.5, SOLID); m.box(f, b - 0.15, h + 0.45, d - 3.5, b, h + 0.9, d - 1.5, SOLID);
    m.use(bulb('#eef4ff', 1)); for (let q = d - 1; q > be + 0.5; q -= 1.8) m.box(f, bc - 0.6, ceil - 0.03, q - 0.15, bc + 0.6, ceil, q + 0.15, 32 | 1);
    m.light({ pos: at(f, bc, h + 2.7, d - 3), color: '#eef4ff', intensity: 1.2, range: 9 });
  }
  // Seating out on the pavement.
  if (u.outdoor) {
    const S: HeroSurface = { mat: 'paint', tint: u.outdoor, rough: 0.5 }, T: HeroSurface = u.bank ? S : { mat: 'timber', tint: '#8a6444' };
    table(m, f, s0 + 1.2, h, d + 1.0, T, DARK, S, 1.05);
    if (!u.bank) table(m, f, s1 - 1.1, h, d + 1.0, T, DARK, S, 1.05);
  }
}

export function lobby(k: K, f: HeroFrame, s0: number, s1: number, h: number, head: number, d: number) {
  const { m, lod } = k, c = (s0 + s1) / 2, a = c - 2.3, b = c + 2.3, top = h + 2.95;
  m.use(GRANITE_D);
  m.rect(f, s0, h, a, head, d); m.rect(f, b, h, s1, head, d); m.rect(f, a, top, b, head, d);
  if (lod > 0) { m.pane(f, a, h, b, top, d, { room: 'lobby', lit: 1, kelvin: 3000, depth: 10, seed: 7, tint: '#a8a8a0', reflect: 0.2 }); return; }
  // Patterned stone apron of nested diamonds.
  const white: HeroSurface = { mat: 'marble', tint: '#d4d2cc', rough: 0.3 }, black: HeroSurface = { mat: 'granite-polished', tint: '#26262a', rough: 0.3 };
  const y = h + 0.012, P = (s: number, q: number) => at(f, s, y, q);
  m.use(white); m.quad(P(s0, d + 3.6), P(s1, d + 3.6), P(s1, d), P(s0, d));
  m.use(black);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) {
    const cs = s0 + ((i + 0.5) * (s1 - s0)) / 8, cd = d + 0.45 + j * 0.9, w = (s1 - s0) / 16;
    for (const [r0, r1] of [[1, 0.72], [0.45, 0.18]]) {
      const D = (t: number, n: number) => at(f, cs + [0, 1, 0, -1][n % 4] * w * t, y + 0.008, cd + [0.45, 0, -0.45, 0][n % 4] * t);
      for (let n = 0; n < 4; n++) m.quad(D(r0, n), D(r0, n + 1), D(r1, n + 1), D(r1, n));
    }
  }
  // Portal.
  m.use(GRANITE_D);
  bevel(m, f, a - 0.45, h, d, a, top + 0.4, d + 0.3, 0.04, 16); bevel(m, f, b, h, d, b + 0.45, top + 0.4, d + 0.3, 0.04, 16);
  m.box(f, a, top, d, b, top + 0.4, d + 0.3, 1 | 16 | 32);
  const e = d - 11, ceil = h + 4.0, dark: HeroSurface = { ...I('granite-polished', '#3a3634'), rough: 0.4 };
  shell(m, f, s0, s1, h, ceil, d - 0.3, e, dark, I('marble', '#8a847a'), I('plaster', '#5a524a'));
  m.use(dark); m.reveal(f, a, h, b, top, d - 0.3, d);
  m.box(f, s0, h, d - 0.3, a, ceil, d - 0.2, 2); m.box(f, b, h, d - 0.3, s1, ceil, d - 0.2, 2); m.box(f, a, top, d - 0.3, b, ceil, d - 0.2, 2);
  glazing(m, f, a, b, h, top, d - 0.15, c);
  // Gilded screen behind the reception desk.
  m.use(lit('marble', '#6a5440', '#ffc070', 0.25)); m.rect(f, c - 2.2, h + 0.4, c + 2.2, ceil - 0.3, e + 0.04);
  m.use(lit('bronze', '#c89a48', '#ffc860', 0.45));
  for (let s = c - 2.1; s < c + 2.1; s += 0.3) m.box(f, s, h + 0.4, e + 0.1, s + 0.06, ceil - 0.3, e + 0.2, SHELL);
  crownMark(k, f, c, h + 2.0, 1.3, e + 0.25);
  m.use(I('marble', '#e0d8cc')); bevel(m, f, c - 1.6, h, e + 2.2, c + 1.6, h + 1.1, e + 2.9, 0.1, 16);
  m.use(bulb(WARM, 1)); m.rect(f, c - 1.4, h + 0.05, c + 1.4, h + 0.12, e + 2.91);
  // Lift doors and cove lights.
  for (const side of [0, 1]) for (let q = e + 3.8; q < d - 3; q += 2.4) {
    const s = side ? s1 - 0.05 : s0;
    m.use(lit('bronze', '#b08a50', '#ffc880', 0.3)); m.box(f, s, h, q, s + 0.05, h + 2.5, q + 1.3, 4 | 8 | 1);
    m.use(bulb(WARM, 1.1)); m.box(f, side ? s1 - 0.4 : s0 + 0.3, ceil - 0.08, q - 0.5, side ? s1 - 0.3 : s0 + 0.4, ceil, q + 1.9, 1 | 4 | 8 | 32);
  }
  m.use(I('steel-brushed', '#a0a4a8'));
  for (const o of [-1.2, 0, 1.2]) m.box(f, c + o - 0.1, h, d - 4.6, c + o + 0.1, h + 1.0, d - 3.4, SOLID);
  const r = rngOf(3);
  for (const s of [s0 + 0.6, s1 - 0.6]) {
    const [x, z] = P2(f, s, d - 1.2);
    m.use(I('concrete', '#6a645c')); m.cyl(x, z, 0.3, h, h + 0.6, 10, 0.38);
    m.use(I('foliage', '#3f6a2a')); leaves(m, [x, h + 1.2, z], 0.5, r, 50, 0.25, [1, 1.3, 1]);
  }
  for (const t of [3, 8]) m.light({ pos: at(f, c, h + 3.3, d - t), color: WARM, intensity: 1.0, range: 11 });
}

/** Open-plan office behind the tall second-level glazing. */
export function officeFloor({ m }: K, f: HeroFrame, s0: number, s1: number, h: number, ceil: number, d: number, bays: Vec2[]) {
  const e = d - 10, r = rngOf(21);
  shell(m, f, s0, s1, h, ceil, d, e, I('plaster', '#7c7a74'), I('fabric', '#3c3f44'), I('plaster', '#84847e'));
  const desk = I('paint', '#a8a49a'), chair = I('fabric', '#2e3238'), screen = I('paint', '#1c1e22'), part = I('fabric', '#6a7a80');
  bays.forEach(([a, b], i) => {
    const on = i === 1 || i === 2, c = (a + b) / 2;
    m.use(on ? bulb('#f0f4ff', 1.0) : I('paint', '#b8b8b4'));
    for (let q = d - 1.5; q > e + 1; q -= 2.6) for (const o of [-1.5, 1.5]) m.box(f, c + o - 0.6, ceil - 0.04, q - 0.15, c + o + 0.6, ceil, q + 0.15, 32 | 1);
    m.light({ pos: at(f, c, ceil - 0.8, d - 4), color: '#eef2ff', intensity: on ? 0.8 : 0.25, range: on ? 10 : 8 });
    // Roller blinds at varied drops.
    m.use(I('fabric', '#8e8c86'));
    [a, c].forEach((s, j) => { const drop = [1.6, 0.6, 0.4, 2.4, 1.2][i] * (j ? 1.3 : 0.8); m.rect(f, s + 0.1, ceil - drop, s + (b - a) / 2 - 0.1, ceil, d - 0.4); });
    // Columns between bays.
    if (i > 0) { m.use(I('plaster', '#8c8a84')); m.box(f, a - 1.1, h, d - 5, a - 0.4, ceil, d - 4.3, SHELL); }
    for (const q of [d - 2.6, d - 6.4]) {
      m.use(desk); m.box(f, c - 2.2, h + 0.72, q - 0.75, c + 2.2, h + 0.76, q + 0.75, ALL);
      m.use(part); m.box(f, c - 2.2, h + 0.76, q - 0.02, c + 2.2, h + 1.2, q + 0.02, SHELL | 16);
      m.use(chair); for (const o of [-2, 0, 2]) m.box(f, c + o - 0.03, h, q - 0.6, c + o + 0.03, h + 0.72, q + 0.6, SHELL);
      for (let s = c - 1.5; s < c + 2; s += 1.5) {
        m.use(screen); m.box(f, s - 0.3, h + 0.9, q + 0.2, s + 0.3, h + 1.25, q + 0.24, SHELL | 16);
        m.use(chair); m.box(f, s - 0.24, h + 0.42, q + 0.9, s + 0.24, h + 0.5, q + 1.35, SOLID); m.box(f, s - 0.22, h + 0.5, q + 1.3, s + 0.22, h + 1.05, q + 1.36, SOLID);
        m.box(f, s - 0.03, h, q + 1.1, s + 0.03, h + 0.42, q + 1.16, SHELL);
      }
    }
    // Cabinets and a meeting room front on the back wall.
    if (i % 2) { m.use(I('timber', '#a88a68')); m.box(f, a, h, e, b, h + 1.1, e + 0.5, SHELL | 16); m.use(I('paint', r.pick(['#6a8aa0', '#a08a6a', '#7a9a80']))); m.rect(f, c - 1.5, h + 1.6, c + 1.5, h + 3, e + 0.03); }
    else {
      m.use(lit('plaster', '#a8a49c', '#fff0dc', on ? 0.3 : 0.1)); m.rect(f, a + 0.3, h, b - 0.3, h + 3.2, e + 0.03);
      m.use(screen); for (let s = a + 0.3; s <= b - 0.29; s += (b - a - 0.6) / 4) m.box(f, s - 0.04, h, e, s + 0.04, h + 3.2, e + 1.2, SHELL);
      m.box(f, a + 0.3, h + 3.2, e, b - 0.3, h + 3.3, e + 1.2, 1 | 32);
    }
  });
}
