// Twin open crown frames around the roof garden, split by the notch over the central slot.
import { Rng } from '../../../core/geom';
import { at } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import { C0, C1 } from './front';
import { M, ROOF, SW, TOP, V0, V1, beam, frames, lit, louvres, hedge, rectRing, strut, tree, xz } from './kit';
import type { K } from './kit';

const BANDS = 6, PITCH = (TOP - ROOF) / BANDS;
const SLAT: HeroSurface = { mat: 'paint', tint: '#a4acb4', rough: 0.55, metal: 0.1, detail: 0, glow: 0.05, glowColor: '#d8e4f4' };
const POST: HeroSurface = { ...SLAT, tint: '#949ca4', glow: 0 };

/**
 * Open crown screen of clean horizontal bands. Faces are drawn outward only, so the far side of each frame
 * never shows through the near one as a broken lattice.
 */
function cage(k: K, f: HeroFrame, rich: boolean) {
  const m = k.m, y0 = k.g + ROOF, y1 = k.g + TOP, n = Math.max(2, Math.round(f.len / 4.5)), w = f.len / n;
  for (let i = 0; i < BANDS; i++) {
    const y = y0 + (i + 1) * PITCH;
    m.use(SLAT).box(f, 0, y - 1.7, -0.4, f.len, y, 0.15, k.lod === 2 ? 1 : 33);
    if (k.lod === 2 || !rich) continue;
    const yy = y - PITCH + (PITCH - 1.7) / 2;
    m.use(POST).rect(f, 0, yy - 0.4, f.len, yy + 0.4, -0.1);
  }
  m.use(POST);
  for (let j = 0; j <= n; j++) {
    const big = j === 0 || j === n, hw = big ? 0.45 : 0.25;
    if (!big && (!rich || k.lod === 2)) continue;
    m.rect(f, Math.max(0, j * w - hw), y0, Math.min(f.len, j * w + hw), y1, big ? 0.2 : -0.3);
  }
  if (k.lod < 2 && rich && f.len < 30) {
    const s = f.len / 2;
    for (let i = 0; i < 2; i++) {
      const a = y0 + i * PITCH * 2, b = a + PITCH * 2 - 1.7;
      strut(m, f, [i % 2 ? s + 6 : s - 6, a], [i % 2 ? s - 6 : s + 6, b], 0.5, -0.6, -0.5);
    }
  }
}

function plant(k: K, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number, y: number, surf: HeroSurface = M.sheetPaint) {
  const m = k.m;
  m.use(surf).box(f, s0, y, d0, s1, y + h, d1, 31);
  if (k.lod === 2) return;
  m.use(M.aluDark).box(f, s0 - 0.15, y + h, d0 - 0.15, s1 + 0.15, y + h + 0.3, d1 + 0.15, 61);
  louvres(k, f, s0 + 0.8, s1 - 0.8, y + h * 0.3, y + h * 0.8, d1 + 0.2, 0.9);
}

export function crown(k: K) {
  const m = k.m, y = k.g + ROOF, L = SW.len, D = V0 - V1, r = new Rng(39);
  // Deck.
  m.use(M.roof).cap(rectRing(SW, 0, -D, L, 0), y);
  for (const f of frames(rectRing(SW, 0, -D, L, 0))) m.use(M.alu).box(f, 0, y - 0.2, -0.4, f.len, y + 1.3, 0.2, k.lod === 2 ? 1 : 19);
  // Notch head.
  m.use(M.aluGrey).box(SW, C0, y - 0.2, -1, C1, y + 1.3, -0.6, 19);

  for (const [a, b] of [[0, C0], [C1, L]]) {
    const ring = rectRing(SW, a, -D, b, 0);
    for (const f of frames(ring)) {
      const facingFront = f.n[0] * SW.n[0] + f.n[1] * SW.n[1] > 0.9, facingCecil = f.n[0] * SW.t[0] + f.n[1] * SW.t[1] > 0.9 && b === L;
      cage(k, f, facingFront || facingCecil);
    }
    // Cross beams over the top.
    if (k.lod < 2) for (let d = -11; d > -D; d -= 11) m.use(M.aluGrey).box(SW, a, k.g + TOP - 1.2, d - 0.3, b, k.g + TOP - 0.4, d + 0.3, 16);
    if (!k.lod) for (const s of [a + 0.4, b - 0.4]) for (const d of [-0.4, -D + 0.4]) {
      const [x, z] = xz(SW, s, d);
      m.use(M.red).cyl(x, z, 0.25, k.g + TOP, k.g + TOP + 0.5, 6);
    }
  }

  // Roof garden "The Sky" in the front half, plant behind.
  if (k.lod < 2) {
    m.use(M.deck).box(SW, 1.5, y, -20, L - 1.5, y + 0.25, -1.5, 29);
    for (const [a, b, d0, d1] of [[2, 18, -4, -2], [28, 42, -4, -2], [2, 4.5, -18, -6], [40, 42.5, -18, -6], [8, 16, -14, -11], [29, 36, -12, -9]]) {
      m.use(M.concrete).box(SW, a, y, d0, b, y + 0.9, d1, 15);
      m.use(M.lawn).box(SW, a, y, d0, b, y + 0.85, d1, 16);
      if (!k.lod && b - a > 4) hedge(k, SW, a + 0.3, b - 0.3, y + 0.8, (d0 + d1) / 2, 1.6, r.range(0.7, 1), 4);
    }
    for (const [s, d] of [[6, -9], [12, -17], [33, -16], [37, -7]]) { const [x, z] = xz(SW, s, d); tree(k, x, y + 0.2, z, 5.5, true); }
    // Pergola.
    m.use(M.dark);
    for (const s of [7, 17]) for (const d of [-9.5, -5.5]) m.box(SW, s - 0.1, y, d - 0.1, s + 0.1, y + 3.2, d + 0.1, 15);
    for (let s = 7; s <= 17; s += k.lod ? 2.5 : 0.6) m.box(SW, s, y + 3.2, -9.8, s + 0.15, y + 3.45, -5.2, 45);
  }
  // Lift overrun and glazed pavilion.
  plant(k, SW, 14, 30, -36, -24, 9, y, M.concrete);
  if (k.lod < 2) {
    m.pane(SW, 15, y + 0.3, 29, y + 4, -23.95, { room: 'lobby', lit: 0.4, kelvin: 3000, seed: 77, reflect: 0.3, bars: [7, 1], frameColor: '#4a4e54' });
  }
  plant(k, SW, 3, 12, -50, -40, 6, y); plant(k, SW, 32, 41, -50, -41, 7, y); plant(k, SW, 4, 11, -34, -26, 4, y, M.aluGrey); plant(k, SW, 33, 40, -33, -25, 4.5, y, M.aluGrey);
  plant(k, SW, 16, 28, -51, -42, 5, y, M.concrete);
  if (k.lod < 2) {
    for (const s of [5.5, 9.5, 34.5, 38.5]) { const [x, z] = xz(SW, s, -45.5), h = s < 20 ? 6.3 : 7.3; m.use(M.aluGrey).cyl(x, z, 1.7, y + h, y + h + 1.2, k.lod ? 8 : 14, 1.6, false); m.use(M.shadow).cyl(x, z, 1.6, y + h + 0.8, y + h + 0.9, k.lod ? 8 : 14); }
    m.use(M.sheet).box(SW, 11, y + 1, -31, 14, y + 2.4, -29.5, 51); m.box(SW, 30, y + 1, -30, 33, y + 2.4, -28.5, 51);
    // Maintenance crane.
    m.use(M.alu).box(SW, 20, y + 9.3, -31, 23, y + 11.3, -28, 31);
    beam(m, at(SW, 21.5, y + 11, -29.5), at(SW, 21.5, y + 16, -29.5), 0.6);
    beam(m, at(SW, 21.5, y + 16, -33), at(SW, 21.5, y + 17, -14), 0.45);
  }

  // Frasers Property sign on the right-hand frame.
  const sy = k.g + TOP - 6.6, s0 = C1 + 0.6, s1 = L - 0.6, e = s0 + 4.0, t = sy + 4.8;
  m.use(M.dark).box(SW, s0, sy, 0.2, s1, t, 0.5, k.lod ? 2 : 60);
  if (k.lod < 2) {
    m.use(lit('emblem', 0.8, '#ffffff')).rect(SW, s0, sy, e, t, 0.5);
    m.use(lit('logo', 0.7, '#f4f4f0')).rect(SW, e, sy, s1, t, 0.5);
  } else m.sign(SW, s0 + 1, sy + 0.4, s1 - 1, t - 0.4, 0.52, { text: 'FRASERS', color: '#e6e6e4', glow: 0.6, weight: 700 });
}
