import { at, type HeroFrame, type HeroRoom, type HeroSurface } from '../../api';
import type { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import { ALL, CLEAR, DARK, leaves, inner, bulb, P2, rngOf, SHELL, type K } from './kit';

export interface Unit { room: HeroRoom; kelvin: number; glow: Hex; wall: Hex; floor: Hex; depth: number; name?: string }

/** Shell of a room behind the opening [s0,s1] at depth d. */
export function shell({ m }: K, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, depth: number, wall: HeroSurface, floor: HeroSurface, ceil: HeroSurface) {
  const e = d - depth, P = (s: number, h: number, q: number) => at(f, s, h, q);
  m.use(wall); m.rect(f, s0, h0, s1, h1, e);
  m.quad(P(s0, h0, d), P(s0, h0, e), P(s0, h1, e), P(s0, h1, d));
  m.quad(P(s1, h0, e), P(s1, h0, d), P(s1, h1, d), P(s1, h1, e));
  m.use(floor); m.quad(P(s0, h0, d), P(s1, h0, d), P(s1, h0, e), P(s0, h0, e));
  m.use(ceil); m.quad(P(s0, h1, e), P(s1, h1, e), P(s1, h1, d), P(s0, h1, d));
}

/** Mullioned glazing with an optional pair of doors. */
export function glazing({ m }: K, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, door = -1, pitch = 1.6, frame: HeroSurface = DARK) {
  const n = Math.max(1, Math.round((s1 - s0) / pitch)), w = (s1 - s0) / n, tr = h0 + 2.9;
  m.use(CLEAR); m.rect(f, s0, h0, s1, h1, d);
  m.use(frame);
  for (let i = 0; i <= n; i++) { const s = s0 + i * w; m.box(f, s - 0.04, h0, d - 0.1, s + 0.04, h1, d + 0.06, SHELL); }
  m.box(f, s0, h0, d - 0.08, s1, h0 + 0.12, d + 0.05, 1 | 16);
  m.box(f, s0, h1 - 0.1, d - 0.08, s1, h1, d + 0.05, 1 | 32);
  if (h1 - tr > 0.6) m.box(f, s0, tr, d - 0.08, s1, tr + 0.08, d + 0.05, 1 | 16 | 32);
  if (door >= 0) doors(m, f, door, h0, d, frame);
}

export function doors(m: K['m'], f: HeroFrame, c: number, h0: number, d: number, frame: HeroSurface = DARK) {
  m.use(frame);
  for (const o of [-1.1, 0, 1.1]) m.box(f, c + o - 0.05, h0, d - 0.06, c + o + 0.05, h0 + 2.6, d + 0.08, SHELL);
  m.box(f, c - 1.15, h0 + 2.6, d - 0.06, c + 1.15, h0 + 2.72, d + 0.08, 1 | 16 | 32);
  m.box(f, c - 1.1, h0, d - 0.05, c + 1.1, h0 + 0.18, d + 0.07, 1 | 16);
  m.use({ mat: 'steel-brushed' });
  for (const o of [-0.16, 0.16]) {
    m.box(f, c + o - 0.02, h0 + 0.7, d + 0.14, c + o + 0.02, h0 + 1.9, d + 0.18, ALL);
    for (const h of [0.85, 1.7]) m.box(f, c + o - 0.015, h0 + h, d, c + o + 0.015, h0 + h + 0.03, d + 0.14, 4 | 8 | 16 | 32);
  }
}

function table({ m }: K, f: HeroFrame, s: number, h: number, d: number, r: Rng, top: HeroSurface, seat: HeroSurface) {
  const [x, z] = P2(f, s, d), round = r.chance(0.5);
  m.use(top);
  if (round) m.cyl(x, z, 0.5, h + 0.72, h + 0.76, 10); else m.box(f, s - 0.6, h + 0.72, d - 0.4, s + 0.6, h + 0.76, d + 0.4, ALL);
  m.use(inner('paint', '#2b2a29')); m.cyl(x, z, 0.04, h, h + 0.72, 5, 0.04, false); m.cyl(x, z, 0.25, h, h + 0.03, 6);
  m.use(seat);
  for (const o of [-1, 1]) {
    const c = s + o * 0.85;
    m.box(f, c - 0.22, h + 0.42, d - 0.22, c + 0.22, h + 0.48, d + 0.22, 31);
    m.box(f, c + o * 0.2 - 0.03, h + 0.48, d - 0.22, c + o * 0.2 + 0.03, h + 0.9, d + 0.22, 31);
    m.box(f, c - 0.03, h, d - 0.03, c + 0.03, h + 0.42, d + 0.03, 15);
  }
}

export function planter({ m }: K, f: HeroFrame, s: number, h: number, d: number, r: Rng, size = 1, inside = false) {
  const [x, z] = P2(f, s, d), S = (mat: HeroSurface['mat'], tint: Hex): HeroSurface => (inside ? inner(mat, tint) : { mat, tint });
  m.use(S('concrete', '#4a4744')); m.cyl(x, z, 0.35 * size, h, h + 0.6 * size, 12, 0.45 * size, false);
  m.use(S('soil', '#4a3a2c')); m.cyl(x, z, 0.43 * size, h + 0.5 * size, h + 0.55 * size, 12);
  m.use(S('timber', '#5a4634')); m.cyl(x, z, 0.04, h + 0.5 * size, h + 1.6 * size, 5, 0.03, false);
  for (let i = 0; i < 5; i++) {
    m.use(S('foliage', r.pick(['#3f6a2a', '#4d7a30', '#355c26'])));
    leaves(m, [x + r.range(-0.25, 0.25) * size, h + (1.2 + r.range(0, 0.7)) * size, z + r.range(-0.25, 0.25) * size], 0.4 * size, r, 16, 0.22 * size);
  }
}

/** One ground-floor tenancy: modelled at LOD0, an interior-mapped pane beyond. */
export function unit(k: K, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, u: Unit, seed: number) {
  const { m, lod } = k;
  if (lod > 0) { m.pane(f, s0, h0, s1, h1, d, { room: u.room, lit: 0.9, kelvin: u.kelvin, depth: u.depth, seed, tint: '#9aa8a6', reflect: 0.2 }); return; }
  const r = rngOf(seed), e = d - u.depth, W = s1 - s0, c = (s0 + s1) / 2;
  const I = inner;
  shell(k, f, s0, s1, h0, h1, d, u.depth, I('plaster', u.wall), I('limestone', u.floor), I('plaster', '#a89884'));
  glazing(k, f, s0, s1, h0, h1, d, c);
  // Ceiling slats and light lines.
  m.use(I('timber', '#8a6444'));
  for (let s = s0 + 0.3; s < s1 - 0.2; s += 0.6) m.box(f, s, h1 - 0.25, e + 0.3, s + 0.08, h1, d - 0.4, 4 | 8 | 32);
  m.use(bulb(u.glow, 1.1));
  for (let q = d - 1.2; q > e + 0.5; q -= 2.4) m.box(f, s0 + 0.6, h1 - 0.3, q - 0.05, s1 - 0.6, h1 - 0.26, q + 0.05, 32 | 1);
  // Back bar with lit shelving.
  const bw = Math.min(W - 2, 6);
  if (u.room === 'restaurant') {
    // Lit arch over the bar.
    m.use(bulb(u.glow, 1.2));
    const R = bw / 2, base = h0 + 3.1, rise = Math.min(1.4, h1 - base - 0.5);
    for (let i = 0; i < 14; i++) {
      const A = (j: number, o: number) => at(f, c - Math.cos((j / 14) * Math.PI) * (R + o), base + Math.sin((j / 14) * Math.PI) * (rise + o), e + 0.08);
      m.quad(A(0 + i, -0.08), A(i + 1, -0.08), A(i + 1, 0.08), A(i, 0.08));
    }
  }
  m.use(I('timber', '#6e4c34')); m.box(f, c - bw / 2, h0, e + 1.2, c + bw / 2, h0 + 1.05, e + 1.9, 1 | 4 | 8);
  m.use(I('marble', '#d8d0c4')); m.box(f, c - bw / 2 - 0.05, h0 + 1.05, e + 1.15, c + bw / 2 + 0.05, h0 + 1.12, e + 2, 31);
  m.use(I('plaster', '#d8c8b0')); m.rect(f, c - bw / 2, h0 + 1.3, c + bw / 2, h0 + 3.1, e + 0.03);
  for (let row = 0; row < 3; row++) {
    const h = h0 + 1.4 + row * 0.55;
    m.use(I('timber', '#5a3e2a')); m.box(f, c - bw / 2, h, e, c + bw / 2, h + 0.05, e + 0.35, 1 | 16 | 32);
    for (let s = c - bw / 2 + 0.2; s < c + bw / 2 - 0.2; s += r.range(0.18, 0.4)) {
      m.use(I('paint', r.pick(['#7a2e22', '#2f5a3a', '#c9a060', '#e0d8c8', '#3a4a6a'])));
      m.box(f, s, h + 0.05, e + 0.1, s + 0.1, h + 0.05 + r.range(0.2, 0.38), e + 0.22, SHELL | 16);
    }
  }
  const food = u.room === 'restaurant' || u.room === 'cafe';
  const top = I('timber', r.pick(['#9a7048', '#5c4030', '#b89a78'])), seat = I('fabric', r.pick(['#7a3b2e', '#3d5a55', '#8a7a60', '#4a4a50']));
  if (food) {
    for (let q = d - 1.6; q > e + 3; q -= 2.3) for (let s = s0 + 1.6; s < s1 - 1.4; s += 2.8) {
      if (Math.abs(s - c) < 1.3 && q > d - 2) continue;
      table(k, f, s, h0, q, r, top, seat);
      const [x, z] = P2(f, s, q);
      m.use(DARK); m.cyl(x, z, 0.01, h0 + 2.5, h1 - 0.2, 3, 0.01, false);
      m.use(bulb(u.glow, 1.4)); m.cyl(x, z, 0.22, h0 + 2.3, h0 + 2.55, 8, 0.08);
    }
    m.use(seat); m.box(f, s0, h0, e + 2.5, s0 + 0.6, h0 + 0.45, d - 1, 31); m.box(f, s0, h0 + 0.45, e + 2.5, s0 + 0.15, h0 + 1.1, d - 1, 31);
  } else {
    for (let s = s0 + 1.5; s < s1 - 1.2; s += 2.6) {
      if (Math.abs(s - c) < 1.2) continue;
      m.use(I('marble', '#cfc8bc')); m.box(f, s - 0.7, h0, d - 3.4, s + 0.7, h0 + 0.9, d - 2.6, 31);
      m.use(seat); m.box(f, s - 0.3, h0 + 0.9, d - 3.2, s + 0.3, h0 + 1.3, d - 2.8, 31);
    }
    for (const side of [0, 1]) for (let row = 0; row < 4; row++) {
      const a = side ? s1 - 0.4 : s0, h = h0 + 0.5 + row * 0.5;
      m.use(I('paint', '#d8d4cc')); m.box(f, a, h, e + 2.5, a + 0.4, h + 0.04, d - 1, 31);
      for (let q = e + 2.7; q < d - 1.4; q += 0.7) { m.use(I('paint', r.pick(['#a33a30', '#d0a040', '#3a6a8a', '#e8e4dc']))); m.box(f, a + 0.05, h + 0.04, q, a + 0.35, h + 0.34, q + 0.45, 1 | 4 | 8 | 16); }
    }
  }
  if (u.name) {
    m.use(DARK); m.box(f, c - 2.6, h1 - 0.95, d, c + 2.6, h1 - 0.2, d + 0.15, 61);
    m.sign(f, c - 2.4, h1 - 0.85, c + 2.4, h1 - 0.3, d + 0.17, { text: u.name, color: '#f3e6cc', glow: 1, font: 'sans', weight: 600 });
  }
  for (const t of [0.3, 0.7]) m.light({ pos: at(f, s0 + W * t, h0 + 3.6, d - u.depth * (t < 0.5 ? 0.35 : 0.65)), color: u.glow, intensity: 0.9, range: 13 });
  m.light({ pos: at(f, c, h0 + 3.2, d + 1.0), color: u.glow, intensity: 0.8, range: 9 });
}
