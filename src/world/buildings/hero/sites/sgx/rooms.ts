import { at, type HeroFrame, type HeroMesh, type HeroSurface } from '../../api';
import type { Hex } from '../../../core/types';
import { ALL, bar, bevel, bulb, CLEAR, downlight, FRAME, inner as I, leaves, lit, P2, rngOf, SHELL, SOLID, STEEL, WARM, type K } from './kit';

export function shell(m: HeroMesh, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, e: number, wall: HeroSurface, floor: HeroSurface, ceil: HeroSurface, sides = 3) {
  const P = (s: number, h: number, q: number) => at(f, s, h, q);
  m.use(wall); m.rect(f, s0, h0, s1, h1, e);
  if (sides & 1) m.quad(P(s0, h0, d), P(s0, h0, e), P(s0, h1, e), P(s0, h1, d));
  if (sides & 2) m.quad(P(s1, h0, e), P(s1, h0, d), P(s1, h1, d), P(s1, h1, e));
  m.use(floor); m.quad(P(s0, h0, d), P(s1, h0, d), P(s1, h0, e), P(s0, h0, e));
  m.use(ceil); m.quad(P(s0, h1, e), P(s1, h1, e), P(s1, h1, d), P(s0, h1, d));
}

/** Tall curtain glazing with mullions, transoms and pairs of doors. */
export function curtain(m: HeroMesh, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, doors: number[] = [], pitch = 1.8, frame: HeroSurface = STEEL) {
  m.use(CLEAR); m.rect(f, s0, h0, s1, h1, d);
  const n = Math.max(1, Math.round((s1 - s0) / pitch)), w = (s1 - s0) / n, head = h0 + 2.8;
  m.use(frame);
  for (let i = 0; i <= n; i++) {
    const s = s0 + i * w;
    if (doors.some((c) => Math.abs(c - s) < 1.3)) m.box(f, s - 0.04, head, d - 0.1, s + 0.04, h1, d + 0.08, SHELL);
    else m.box(f, s - 0.04, h0, d - 0.1, s + 0.04, h1, d + (i % 3 ? 0.1 : 0.2), SHELL);
  }
  for (let h = head; h < h1 - 0.5; h += 1.6) m.box(f, s0, h - 0.04, d - 0.08, s1, h + 0.04, d + 0.07, 1 | 16 | 32);
  m.box(f, s0, h1 - 0.12, d - 0.1, s1, h1, d + 0.08, 1 | 32);
  m.box(f, s0, h0, d - 0.08, s1, h0 + 0.12, d + 0.07, 1 | 16);
  for (const c of doors) {
    m.use(frame);
    for (const o of [-1.2, 0, 1.2]) m.box(f, c + o - 0.05, h0, d - 0.08, c + o + 0.05, head, d + 0.08, SHELL);
    m.box(f, c - 1.2, h0, d - 0.06, c + 1.2, h0 + 0.22, d + 0.06, 1 | 16);
    m.use(STEEL);
    for (const o of [-0.16, 0.16]) {
      bar(m, at(f, c + o, h0 + 0.7, d + 0.16), at(f, c + o, h0 + 1.9, d + 0.16), 0.04);
      for (const h of [0.9, 1.7]) m.box(f, c + o - 0.015, h0 + h, d, c + o + 0.015, h0 + h + 0.03, d + 0.16, 4 | 8 | 16 | 32);
    }
  }
}

export function sofa(m: HeroMesh, f: HeroFrame, s: number, h: number, d: number, w: number, S: HeroSurface, back = -1) {
  m.use(S);
  m.box(f, s - w / 2, h + 0.1, d - 0.42, s + w / 2, h + 0.45, d + 0.42, ALL);
  const q = d + back * 0.32;
  m.box(f, s - w / 2, h + 0.45, q - 0.1, s + w / 2, h + 0.85, q + 0.1, SOLID);
  for (const o of [-1, 1]) m.box(f, s + o * w / 2 - 0.1, h + 0.45, d - 0.42, s + o * w / 2 + 0.1, h + 0.65, d + 0.42, SOLID);
  m.use(I('paint', '#222224')); m.box(f, s - w / 2 + 0.1, h, d - 0.35, s + w / 2 - 0.1, h + 0.1, d + 0.35, 15);
}

export function pot(m: HeroMesh, f: HeroFrame, s: number, h: number, d: number, seed: number, size = 1) {
  const [x, z] = P2(f, s, d), r = rngOf(seed);
  m.use(I('concrete', '#5a5650')); m.cyl(x, z, 0.32 * size, h, h + 0.7 * size, 10, 0.42 * size);
  m.use(I('timber', '#5a4430')); m.cyl(x, z, 0.05, h + 0.7 * size, h + 1.6 * size, 5, 0.04, false);
  m.use(I('foliage', '#4a7a30')); leaves(m, [x, h + 1.8 * size, z], 0.65 * size, r, 60, 0.3 * size, [1, 1.2, 1]);
}

/** Double-height banking lobby. `open` marks which side walls are glazed (1 left, 2 right). */
export function lobby({ m, lod }: K, f: HeroFrame, s0: number, s1: number, h: number, top: number, d: number, depth: number, open: number, seed: number) {
  const c = (s0 + s1) / 2, e = d - depth;
  if (lod > 0) { m.pane(f, s0, h, s1, top, d, { room: 'lobby', lit: 1, kelvin: 3200, depth: 10, seed, tint: '#8a8a84', reflect: 0.25, bars: [Math.round((s1 - s0) / 1.8), 4] }); return; }
  const stone = I('limestone', '#a89a86'), ceil = I('plaster', '#b8ae9e');
  shell(m, f, s0, s1, h, top, d, e, stone, { ...I('marble', '#a89e90'), rough: 0.25 }, ceil, 3 & ~open);
  curtain(m, f, s0, s1, h, top, d, [c - 1.4, c + 1.4]);

  // Backlit onyx wall behind reception, framed by bronze fins.
  m.use(lit('marble', '#c8a878', '#ffc27a', 0.35)); m.rect(f, c - 5, h, c + 5, top - 0.6, e + 0.05);
  m.use(lit('bronze', '#a07a48', '#ffc880', 0.25));
  for (let s = c - 5; s <= c + 5.01; s += 1.25) m.box(f, s - 0.04, h, e, s + 0.04, top - 0.6, e + 0.25, SHELL);
  m.use(I('timber', '#6a4a32'));
  for (const sg of [-1, 1]) for (let i = 0; i < 14; i++) { const s = c + sg * (5.4 + i * 0.3); if (s > s0 + 0.3 && s < s1 - 0.3) m.box(f, s - 0.07, h, e, s + 0.07, top, e + 0.2, SHELL); }
  // LED market screen hung from the ceiling a few metres inside the doors.
  const r = rngOf(seed), y = h + 4.3, cols: Hex[] = ['#1c2c80', '#24389a', '#3a2a80', '#1a4a80'], sd = d - 7.5;
  m.use(I('paint', '#15161a')); m.box(f, c - 5.2, y - 0.15, sd - 0.3, c + 5.2, top - 0.4, sd, ALL);
  m.use(I('steel-brushed', '#9a9ea2'));
  for (const o of [-4, 4]) m.box(f, c + o - 0.06, top - 0.4, sd - 0.2, c + o + 0.06, top, sd - 0.08, 15);
  const rows = 5, rh = (top - 0.55 - y) / rows;
  for (let j = 0; j < rows; j++) for (let i = 0; i < 10; i++) {
    const col = r.pick(cols), a = c - 5 + i;
    m.use(bulb(col, r.range(0.6, 0.9), '#20283a')); m.rect(f, a + 0.03, y + j * rh + 0.03, a + 0.97, y + (j + 1) * rh - 0.03, sd + 0.02);
    m.use(bulb(r.chance(0.6) ? '#50c890' : '#e06050', 0.7)); m.rect(f, a + 0.15, y + j * rh + rh * 0.45, a + 0.15 + r.range(0.2, 0.6), y + j * rh + rh * 0.55, sd + 0.04);
  }
  // Reception desk.
  m.use(I('marble', '#e2dccf')); bevel(m, f, c - 2.6, h, e + 3, c + 2.6, h + 1.1, e + 3.9, 0.15, 16);
  m.use(I('timber', '#5a3c28')); m.box(f, c - 2.7, h + 1.1, e + 2.95, c + 2.7, h + 1.16, e + 4, ALL);
  m.use(bulb(WARM, 1.2)); m.rect(f, c - 2.4, h + 0.06, c + 2.4, h + 0.14, e + 3.92);
  // Security gates.
  for (const sg of [-1, 1]) for (let i = 0; i < 4; i++) {
    const s = c + sg * (4.6 + i * 1.1);
    if (s < s0 + 1 || s > s1 - 1) continue;
    m.use(I('steel-brushed', '#b0b4b8')); m.box(f, s - 0.1, h, e + 5, s + 0.1, h + 1, e + 6.4, SOLID);
    m.use(bulb('#60e0a0', 1)); m.rect(f, s - 0.06, h + 0.8, s + 0.06, h + 0.9, e + 6.42);
  }
  // Lounge groups.
  const seat = I('fabric', '#6a5a4c'), rug = I('fabric', '#3e4650');
  for (const sg of [-1, 1]) {
    const s = c + sg * Math.min(6.5, (s1 - s0) / 2 - 2.4), q = d - 4.5;
    m.use(rug); m.box(f, s - 1.8, h, q - 1.6, s + 1.8, h + 0.02, q + 1.6, 16);
    sofa(m, f, s, h, q - 1.1, 2.2, seat, -1); sofa(m, f, s, h, q + 1.1, 2.2, seat, 1);
    m.use(I('timber', '#4a3424')); m.box(f, s - 0.7, h + 0.38, q - 0.35, s + 0.7, h + 0.43, q + 0.35, ALL); m.box(f, s - 0.5, h, q - 0.2, s + 0.5, h + 0.38, q + 0.2, 15);
    pot(m, f, sg < 0 ? s0 + 1.2 : s1 - 1.2, h, d - 1.5, seed + sg + 5, 1.4);
  }
  // Coffered ceiling with linear lights and a hanging cluster.
  m.use(I('plaster', '#b0a898'));
  for (let q = d - 2; q > e + 1; q -= 3) m.box(f, s0, top - 0.5, q - 0.2, s1, top, q + 0.2, 1 | 2 | 32);
  for (let s = s0 + 3; s < s1 - 1; s += 3) m.box(f, s - 0.15, top - 0.4, e, s + 0.15, top, d, 4 | 8 | 32);
  m.use(bulb(WARM, 1.4));
  for (let q = d - 3.5; q > e + 1; q -= 3) m.box(f, s0 + 1, top - 0.05, q - 0.1, s1 - 1, top, q + 0.1, 32 | 1);
  for (let i = 0; i < 18; i++) {
    const [x, z] = P2(f, c + r.range(-2.5, 2.5), d - depth * 0.55 + r.range(-2, 2)), y2 = h + r.range(4.2, 5.8);
    m.use(I('paint', '#2a2a2a')); m.cyl(x, z, 0.01, y2, top, 3, 0.01, false);
    m.use(bulb('#ffcf90', 1.8)); m.cyl(x, z, 0.07, y2 - 0.6, y2, 6, 0.07, false);
  }
  // Lift core and a second lounge further in.
  if (depth > 20) {
    const wallS = open === 1 ? s1 : s0, sg = open === 1 ? -1 : 1;
    for (let q = d - 9; q > e + 8; q -= 3.4) {
      const a = Math.min(wallS, wallS + sg * 0.08), b = Math.max(wallS, wallS + sg * 0.08);
      m.use(lit('bronze', '#9a7a50', '#ffc880', 0.2)); m.box(f, a, h, q, b, h + 3, q + 1.6, 4 | 8 | 1);
      m.use(I('granite-polished', '#3a3632')); m.box(f, a - 0.04, h + 3, q - 0.3, b + 0.04, h + 3.4, q + 1.9, 4 | 8 | 32 | 1);
    }
    const q = d - depth * 0.5, s = c + (open === 1 ? -3 : 3);
    m.use(rug); m.box(f, s - 2.2, h, q - 1.8, s + 2.2, h + 0.02, q + 1.8, 16);
    sofa(m, f, s, h, q - 1.2, 3, seat, -1); sofa(m, f, s, h, q + 1.2, 3, seat, 1);
    m.use(I('marble', '#d8d0c4')); m.box(f, s - 0.9, h, q - 0.4, s + 0.9, h + 0.4, q + 0.4, SOLID);
    for (const o of [-8, 0, 8]) pot(m, f, c + (open === 1 ? -5.8 : 5.8), h, q + o * 0.6 + 0.1 * o, seed + o + 20, 1.5);
    // Sculpture on a plinth.
    const [x, z] = P2(f, c + (open === 1 ? 2.5 : -2.5), q);
    m.use(I('granite-polished', '#2e2c2a')); m.cyl(x, z, 1.0, h, h + 0.5, 16);
    m.use({ ...lit('bronze', '#c09858', '#ffc880', 0.2), metal: 0.6 });
    for (let i = 0; i < 7; i++) { const an = i * 0.9; bar(m, [x + Math.cos(an) * 0.5, h + 0.5, z + Math.sin(an) * 0.5], [x + Math.cos(an + 1.6) * 0.6, h + 2.6 + (i % 3) * 0.5, z + Math.sin(an + 1.6) * 0.6], 0.18); }
  }
  // Floor inlay bands.
  m.use({ ...I('granite-polished', '#4a443e'), rough: 0.25 });
  for (let q = d - 1; q > e + 1; q -= 4.5) m.box(f, s0, h, q - 0.12, s1, h + 0.01, q + 0.12, 16);
  for (const t of [0.15, 0.5, 0.82]) m.light({ pos: at(f, c, top - 1.5, d - depth * t), color: WARM, intensity: 1.1, range: 15 });
}

/** Cafe or shop behind the colonnade. */
export function shop({ m, lod }: K, f: HeroFrame, s0: number, s1: number, h: number, top: number, d: number, seed: number, glow: Hex = WARM, kelvin = 3200) {
  if (lod > 0) { m.pane(f, s0, h, s1, top, d, { room: 'cafe', lit: 0.9, kelvin, depth: 7, seed, tint: '#8a8a84', reflect: 0.25, bars: [4, 2] }); return; }
  const r = rngOf(seed), e = d - 8, c = (s0 + s1) / 2, ceil = Math.min(top, h + 3.8);
  const wall = r.pick<Hex>(['#8a6a50', '#c8b8a0', '#5a4a40', '#a8a090']);
  shell(m, f, s0, s1, h, ceil, d, e, I('plaster', wall), I('tile', '#5a5048'), I('plaster', '#4a4440'));
  if (top > ceil) {
    // Mezzanine glazing over the shop.
    const u0 = ceil + 0.3;
    m.use(I('plaster', '#3a3632')); m.rect(f, s0, ceil, s1, u0, d - 0.05);
    shell(m, f, s0, s1, u0, top, d, d - 4, I('plaster', '#6e665c'), I('timber', '#5a4636'), I('plaster', '#8a847a'));
    m.use(bulb(glow, 0.8)); m.box(f, s0 + 0.8, top - 0.06, d - 2.2, s1 - 0.8, top, d - 2, 32 | 1);
    m.use(I('timber', '#6a4c34'));
    for (let s = s0 + 1.2; s < s1 - 1.5; s += 2.6) m.box(f, s, u0, d - 3.9, s + 1.4, u0 + 1.1, d - 3.4, SHELL | 16);
    m.light({ pos: at(f, c, top - 0.6, d - 2), color: glow, intensity: 0.5, range: 8 });
  }
  curtain(m, f, s0, s1, h, top, d, [c], 1.6, FRAME);
  // Counter and lit shelving.
  m.use(I('timber', '#7a5638')); m.box(f, s0 + 0.8, h, e + 1.6, s1 - 0.8, h + 1, e + 2.3, SHELL);
  m.use(I('marble', '#d8d2c8')); m.box(f, s0 + 0.75, h + 1, e + 1.55, s1 - 0.75, h + 1.06, e + 2.38, SOLID);
  m.use(bulb(glow, 0.5, '#d8c8b0')); m.rect(f, s0 + 0.6, h + 1.3, s1 - 0.6, h + 3.1, e + 0.04);
  for (let j = 0; j < 3; j++) {
    const y = h + 1.4 + j * 0.55;
    m.use(I('timber', '#4a3222')); m.box(f, s0 + 0.6, y, e, s1 - 0.6, y + 0.05, e + 0.35, 1 | 16 | 32);
    for (let s = s0 + 0.8; s < s1 - 1; s += r.range(0.3, 0.6)) {
      m.use(I('paint', r.pick<Hex>(['#8a3a2a', '#3a6a4a', '#c0a060', '#e8e0d0', '#2a3a5a'])));
      m.box(f, s, y + 0.05, e + 0.1, s + 0.16, y + 0.05 + r.range(0.2, 0.38), e + 0.28, SHELL);
    }
  }
  const seat = I('fabric', r.pick<Hex>(['#7a3a2a', '#3a5a4a', '#a08050']));
  for (let s = s0 + 1.6; s < s1 - 1.2; s += 2.8) for (const q of [d - 1.8, d - 3.8]) {
    if (Math.abs(s - c) < 1.3 && q > d - 2) continue;
    const [x, z] = P2(f, s, q);
    m.use(I('timber', '#8a6444')); m.cyl(x, z, 0.4, h + 0.74, h + 0.78, 10);
    m.use(I('paint', '#26262a')); m.cyl(x, z, 0.04, h, h + 0.74, 5, 0.04, false); m.cyl(x, z, 0.01, h + 2.6, ceil, 3, 0.01, false);
    m.use(seat); for (const o of [-0.7, 0.7]) { m.box(f, s + o - 0.2, h, q - 0.2, s + o + 0.2, h + 0.46, q + 0.2, SOLID); }
    m.use(bulb(glow, 1.6)); m.cyl(x, z, 0.18, h + 2.35, h + 2.6, 8, 0.06, false);
  }
  for (let s = s0 + 1; s < s1 - 0.5; s += 2) downlight(m, f, s, ceil, e + 2.8, bulb(glow, 1.2));
  m.light({ pos: at(f, c, ceil - 0.7, d - 3.5), color: glow, intensity: 0.9, range: 10 });
}
