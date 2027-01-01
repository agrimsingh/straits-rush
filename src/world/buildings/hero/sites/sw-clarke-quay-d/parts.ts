// Repeated architectural parts.
import type { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { hinge } from './kit';
import type { Kit } from './kit';
import { STEEL, dark, paint, wood, worn } from './look';

/** Panelled shutter leaf hinged at (s, d). side -1 hangs left of the opening, +1 right. `open` 0 = flat on wall, 1 = square out. */
export function shutter(k: Kit, f: HeroFrame, s: number, d: number, side: -1 | 1, w: number, h0: number, h1: number, open: number, col: Hex, louvre = false, fold = 0) {
  const turn = (o: number) => (side > 0 ? o * 1.5708 : Math.PI - o * 1.5708);
  let g = hinge(f, s, d, turn(open));
  const m = (h0 + h1) / 2 + (h1 - h0) * 0.1;
  const leafAt = (q: HeroFrame, lw: number) => {
    k.use(wood(col));
    k.box(q, 0, h0, -0.022, lw, h1, 0.022, 1 | 2 | 8 | 16);
    k.use(louvre ? { mat: 'louvre', tint: col, scale: 0.6 } : wood(dark(col, 0.88)));
    const e = Math.min(0.08, lw * 0.2);
    for (const [a, b] of [[h0 + 0.12, m - 0.06], [m + 0.06, h1 - 0.12]]) k.box(q, e, a, -0.03, lw - e, b, 0.03, 3);
  };
  if (fold > 0) {
    // bi-fold pair: the second leaf kicks back toward the wall
    leafAt(g, w / 2);
    const a1 = turn(open), a2 = turn(Math.max(-0.3, open - fold));
    g = hinge(g, w / 2, 0, a2 - a1);
    leafAt(g, w / 2);
  } else leafAt(g, w);
}

/** Tall French window recessed into a wall at depth d. The wall hole must already exist. */
export function frenchWindow(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, wall: HeroSurface, col: Hex, w: HeroWindow, r: Rng, o: { open?: number; rail?: boolean; louvre?: boolean; depth?: number; fold?: number; trim?: HeroSurface; closed?: boolean } = {}) {
  const rec = o.depth ?? 0.28, g = d - rec, c = (s0 + s1) / 2, wd = s1 - s0;
  k.use(worn(wall, 0.45)); k.reveal(f, s0, h0, s1, h1, g, d);
  k.pane(f, s0, h0, s1, h1, g, w);
  k.use(wood(col));
  k.box(f, s0, h0, g, s0 + 0.08, h1, g + 0.08, 9); k.box(f, s1 - 0.08, h0, g, s1, h1, g + 0.08, 5);
  k.box(f, s0, h1 - 0.08, g, s1, h1, g + 0.08, 33);
  k.box(f, c - 0.045, h0, g, c + 0.045, h1, g + 0.09, 13);
  const tr = h0 + (h1 - h0) * 0.36;
  k.box(f, s0, tr, g, s1, tr + 0.08, g + 0.07, 49);
  if (o.rail) {
    k.box(f, s0, h0 + 0.85, d - 0.12, s1, h0 + 0.92, d - 0.04, 49);
    for (let i = 1; i < 5; i++) { const x = s0 + (wd * i) / 5; k.box(f, x - 0.025, h0, d - 0.1, x + 0.025, h0 + 0.85, d - 0.06, 13); }
  }
  k.box(f, s0, h0, g, s1, h0 + 0.14, g + 0.08, 17);
  // sill and architrave
  // weathered apron under the sill
  k.use(worn(wall, 0.7)); k.rect(f, s0, h0 - 0.5, s1, h0 - 0.1, d + 0.005);
  k.use(o.trim ?? wall); k.box(f, s0 - 0.1, h0 - 0.12, d - 0.02, s1 + 0.1, h0, d + 0.12, 61);
  if (o.trim) {
    k.box(f, s0 - 0.12, h1, d, s1 + 0.12, h1 + 0.14, d + 0.06, 61);
    k.box(f, s0 - 0.16, h1 + 0.14, d, s1 + 0.16, h1 + 0.22, d + 0.12, 61);
  }
  const base = o.open ?? 0.45, lw = wd / 2;
  const closed = o.closed ?? r.chance(0.08);
  for (const side of [-1, 1] as const) {
    const x = side < 0 ? s0 : s1;
    if (closed) {
      k.use(wood(col)); const a = side < 0 ? s0 : c;
      k.box(f, a + 0.01, h0, d - 0.1, a + lw - 0.01, h1, d - 0.05, 1);
      k.box(f, a + 0.1, h0 + 0.12, d - 0.05, a + lw - 0.1, tr, d - 0.02, 29); k.box(f, a + 0.1, tr + 0.12, d - 0.05, a + lw - 0.1, h1 - 0.12, d - 0.02, 29);
    } else shutter(k, f, x, d + 0.04, side, o.fold ? lw * 1.1 : lw * 0.95, h0, h1, Math.min(1, Math.max(0.05, base + r.range(-0.12, 0.12))), col, o.louvre, o.fold);
  }
}

/** Square pier with moulded plinth and capital. */
export function pier(k: Kit, f: HeroFrame, s: number, w: number, h1: number, d0: number, d1: number, surf: HeroSurface, trim: HeroSurface = surf) {
  const a = s - w / 2, b = s + w / 2;
  k.use(surf); k.bevel(f, a, 0.5, d0, b, h1, d1, 0.04, 13); k.box(f, a, 0.5, d0, b, h1, d1, 2);
  k.use(worn(trim, 0.75));
  k.box(f, a - 0.1, -0.4, d0 - 0.1, b + 0.1, 0.32, d1 + 0.1, 31);
  k.box(f, a - 0.05, 0.32, d0 - 0.05, b + 0.05, 0.5, d1 + 0.05, 31);
  k.use(trim);
  k.box(f, a - 0.06, h1 - 0.35, d0 - 0.06, b + 0.06, h1 - 0.2, d1 + 0.06, 63);
  k.box(f, a - 0.1, h1 - 0.2, d0 - 0.1, b + 0.1, h1, d1 + 0.1, 47);
}

/** Round projecting blade sign, perpendicular to the wall. */
export function blade(k: Kit, f: HeroFrame, s: number, h: number, d: number, lit: boolean, mark: Hex = '#6a3a24', hex = false) {
  k.use(STEEL); k.box(f, s - 0.03, h - 0.04, d, s + 0.03, h + 0.04, d + 0.5, 60);
  const g = hinge(f, s, d + 0.75, Math.PI / 2), g2 = hinge(f, s, d + 0.75, -Math.PI / 2);
  const n = hex ? 6 : 12;
  k.disc(g, 0, h, 0.38, -0.07, 0.07, n);
  k.use(lit ? { mat: 'paint', tint: '#f2eee6', glow: 0.8, glowColor: '#fff0dc' } : paint('#e8e4dc'));
  k.disc(g, 0, h, 0.33, 0.07, 0.08, n); k.disc(g2, 0, h, 0.33, 0.07, 0.08, n);
  k.use(paint(mark));
  for (const q of [g, g2]) {
    if (hex) k.sign(q, -0.26, h - 0.1, 0.26, h + 0.1, 0.1, 'HUONE', '#7a3a1a', 0.8, 'sans');
    else k.shape(q, [[-0.1, h - 0.16], [0.1, h - 0.16], [0.13, h + 0.06], [0.1, h + 0.17], [0, h + 0.11], [-0.1, h + 0.17], [-0.13, h + 0.06]], 0.09);
  }
}

/** "D BLOCK" marker. */
export function blockSign(k: Kit, f: HeroFrame, s: number, h: number, d: number, sc = 1) {
  k.use(paint('#1c1c1e', 0.4)); k.box(f, s - 0.45 * sc, h, d, s + 0.45 * sc, h + 0.45 * sc, d + 0.15, 61);
  k.slab(f, [[s - 0.36 * sc, h + 0.55 * sc], [s + 0.12 * sc, h + 0.55 * sc], [s + 0.34 * sc, h + 0.75 * sc], [s + 0.38 * sc, h + 1.1 * sc], [s + 0.34 * sc, h + 1.45 * sc], [s + 0.12 * sc, h + 1.65 * sc], [s - 0.36 * sc, h + 1.65 * sc]], d, d + 0.15);
  k.sign(f, s - 0.4 * sc, h + 0.45 * sc, s + 0.4 * sc, h + 1.65 * sc, d + 0.17, 'D', '#f4f4f0', 1.0, 'condensed', 700);
  k.sign(f, s - 0.4 * sc, h + 0.1 * sc, s + 0.4 * sc, h + 0.4 * sc, d + 0.17, 'BLOCK', '#f4f4f0', 0.8, 'sans', 700);
}

export function downpipe(k: Kit, f: HeroFrame, s: number, h0: number, h1: number, d: number, col: Hex) {
  k.use(paint(col, 0.4));
  const [x, , z] = k.p(f, s, 0, d);
  k.cyl(x, z, 0.06, h0, h1, 6, 0.06, false);
}

/** Enamelled street name plate. */
export function streetPlate(k: Kit, f: HeroFrame, s: number, h: number, d: number, text: string, w = 1.5) {
  k.use(paint('#1a1a1a')); k.box(f, s - w / 2 - 0.04, h - 0.04, d, s + w / 2 + 0.04, h + 0.32, d + 0.03, 29);
  k.use(paint('#f0eee6')); k.rect(f, s - w / 2, h, s + w / 2, h + 0.28, d + 0.04);
  k.sign(f, s - w / 2 + 0.06, h + 0.04, s + w / 2 - 0.06, h + 0.24, d + 0.06, text, '#1a1a1a', 0.15, 'condensed');
}

/** Tall red lightbox fixed to a pier. */
export function redTotem(k: Kit, f: HeroFrame, s: number, h0: number, h1: number, d: number, text: string) {
  k.use({ mat: 'paint', tint: '#d0202a', glow: 0.9, glowColor: '#ff2a20' }); k.box(f, s - 0.32, h0, d, s + 0.32, h1, d + 0.14, 61);
  k.use({ mat: 'paint', tint: '#ffffff', glow: 0.8, glowColor: '#ffffff' }); k.disc(f, s, h1 - 0.4, 0.22, d + 0.14, d + 0.15, 12);
  k.sign(f, s - 0.16, h1 - 0.52, s + 0.16, h1 - 0.28, d + 0.17, 'Hi', '#d0202a', 0.8, 'sans');
  k.sign(f, s - 0.16, h0 + 0.15, s + 0.16, h1 - 0.75, d + 0.16, text, '#ffffff', 1.2, 'sans', 700, true);
}
