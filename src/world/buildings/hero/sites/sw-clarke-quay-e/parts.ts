// Repeated architectural parts.
import type { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { hinge } from './kit';
import type { Kit, P2 } from './kit';
import { STEEL, art, dark, paint, wood, worn } from './look';

/** Shutter leaf hinged at (s, d). `open` 0 lies flat on the wall, 1 stands square out. */
export function shutter(k: Kit, f: HeroFrame, s: number, d: number, side: -1 | 1, w: number, h0: number, h1: number, open: number, col: Hex, louvre: boolean) {
  const g = hinge(f, s, d, side > 0 ? open * 1.5708 : Math.PI - open * 1.5708);
  const n = h1 - h0 > 1.8 ? 3 : 2, e = 0.07, ph = (h1 - h0) / n;
  k.use(wood(col)); k.box(g, 0, h0, -0.02, w, h1, 0.02, 27);
  k.use(louvre ? { mat: 'louvre', tint: dark(col, 0.92), scale: 0.5 } : wood(dark(col, 0.9)));
  for (let i = 0; i < n; i++) k.box(g, e, h0 + i * ph + 0.07, -0.028, w - e, h0 + (i + 1) * ph - 0.07, 0.028, 3);
}

export interface WinOpt { open?: number; louvre?: boolean; arch?: boolean; rail?: boolean; trim?: HeroSurface; closed?: boolean; leaf?: number; rec?: number }

/** Tall window in a wall hole. With `arch` the hole must reach h1 + (s1-s0)/2. */
export function window(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, wall: HeroSurface, col: Hex, w: HeroWindow, r: Rng, o: WinOpt = {}) {
  const g = d - (o.rec ?? 0.25), c = (s0 + s1) / 2, wd = s1 - s0, top = o.arch ? h1 + wd / 2 : h1;
  k.use(worn(wall, 0.45));
  k.side(f, s0, h0, h1, g, d, 1); k.side(f, s1, h0, h1, g, d, -1); k.flat(f, s0, s1, g, d, h0);
  if (!o.arch) k.flat(f, s0, s1, g, d, h1, true);
  k.pane(f, s0, h0, s1, top, g, w);
  if (o.arch) {
    k.use(wall); k.arch(f, s0, s1, h1, wd / 2, top, g, d, 8);
    k.use(o.trim ?? wall); k.archivolt(f, s0, s1, h1, wd / 2, 0.09, d, d + 0.05, 8);
    k.box(f, c - 0.07, top - 0.04, d, c + 0.07, top + 0.16, d + 0.08, 61);
    k.use(wood(col));
    k.archivolt(f, s0 + 0.05, s1 - 0.05, h1, wd / 2 - 0.05, 0.05, g, g + 0.05, 6);
    for (let i = 1; i < 5; i++) { const a = (i / 5) * Math.PI; k.bar(f, c + Math.cos(a) * 0.14, h1 + Math.sin(a) * 0.14, c + Math.cos(a) * wd / 2, h1 + Math.sin(a) * wd / 2, 0.03, g, g + 0.04); }
  } else if (o.trim) {
    k.use(o.trim); k.mould(f, s0 - 0.1, s1 + 0.1, [[d, h1], [d + 0.05, h1 + 0.02], [d + 0.05, h1 + 0.1], [d + 0.1, h1 + 0.14], [d + 0.1, h1 + 0.18], [d, h1 + 0.2]]);
  }
  k.use(wood(col));
  k.box(f, s0, h0, g, s0 + 0.06, h1, g + 0.07, 9); k.box(f, s1 - 0.06, h0, g, s1, h1, g + 0.07, 5);
  k.box(f, s0, h1 - 0.06, g, s1, h1, g + 0.07, 49);
  k.box(f, c - 0.035, h0, g, c + 0.035, h1, g + 0.08, 13);
  k.box(f, s0, h0, g, s1, h0 + 0.1, g + 0.07, 17);
  if (o.rail) {
    k.box(f, s0, h0 + 0.86, d - 0.1, s1, h0 + 0.91, d - 0.04, 49);
    const n = 6;
    for (let i = 1; i < n; i++) { const x = s0 + (wd * i) / n; k.box(f, x - 0.018, h0, d - 0.09, x + 0.018, h0 + 0.86, d - 0.055, 13); k.box(f, x - 0.03, h0 + 0.5, d - 0.1, x + 0.03, h0 + 0.62, d - 0.045, 13); }
  }
  k.use(worn(wall, 0.5)); k.rect(f, s0 + 0.05, h0 - 0.3, s1 - 0.05, h0 - 0.08, d + 0.006);
  k.use(o.trim ?? wall); k.box(f, s0 - 0.08, h0 - 0.08, d - 0.02, s1 + 0.08, h0, d + 0.09, 61);
  const lw = o.leaf ?? wd / 2, base = o.open ?? 0.2;
  for (const side of [-1, 1] as const) {
    if (o.closed) {
      const a = side < 0 ? s0 : c;
      k.use(wood(col)); k.box(f, a + 0.005, h0, d - 0.16, a + wd / 2 - 0.005, h1, d - 0.12, 1);
      k.use(o.louvre ? { mat: 'louvre', tint: dark(col, 0.92), scale: 0.5 } : wood(dark(col, 0.9)));
      for (let i = 0; i < 2; i++) k.rect(f, a + 0.07, h0 + 0.1 + (i * (h1 - h0)) / 2, a + wd / 2 - 0.07, h0 + ((i + 1) * (h1 - h0)) / 2 - 0.08, d - 0.11);
    } else shutter(k, f, side < 0 ? s0 : s1, d + 0.035, side, lw, h0, h1, Math.min(1, Math.max(0.04, base + r.range(-0.08, 0.1))), col, !!o.louvre);
  }
}

/** Square pier with plinth and slim capital. */
export function pier(k: Kit, f: HeroFrame, s: number, w: number, h1: number, d0: number, d1: number, surf: HeroSurface, trim: HeroSurface = surf) {
  const a = s - w / 2, b = s + w / 2;
  k.use(surf); k.bevel(f, a, 0.4, d0, b, h1, d1, 0.035, 13); k.box(f, a, 0.4, d0, b, h1, d1, 2);
  k.use(worn(trim, 0.75));
  k.box(f, a - 0.06, -0.4, d0 - 0.06, b + 0.06, 0.3, d1 + 0.06, 31);
  k.box(f, a - 0.03, 0.3, d0 - 0.03, b + 0.03, 0.42, d1 + 0.03, 31);
  k.use(trim);
  k.box(f, a - 0.03, h1 - 0.3, d0 - 0.03, b + 0.03, h1 - 0.22, d1 + 0.03, 63);
  k.box(f, a - 0.06, h1 - 0.14, d0 - 0.06, b + 0.06, h1, d1 + 0.06, 47);
}

/** Pilaster on an upper wall. */
export function pilaster(k: Kit, f: HeroFrame, s: number, w: number, h0: number, h1: number, d: number, wall: HeroSurface, trim: HeroSurface) {
  k.use(wall); k.bevel(f, s - w / 2, h0, d, s + w / 2, h1, d + 0.12, 0.03, 13);
  k.use(trim);
  k.box(f, s - w / 2 - 0.03, h0, d, s + w / 2 + 0.03, h0 + 0.22, d + 0.15, 29);
  k.box(f, s - w / 2 - 0.02, h1 - 0.4, d, s + w / 2 + 0.02, h1 - 0.33, d + 0.14, 61);
  k.box(f, s - w / 2 - 0.06, h1 - 0.16, d, s + w / 2 + 0.06, h1, d + 0.18, 45);
}

export function cornice(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d = 0, sc = 1) {
  const p: P2[] = [[0, 0], [0.04, 0.02], [0.04, 0.1], [0.1, 0.16], [0.16, 0.2], [0.16, 0.28], [0, 0.34]];
  k.mould(f, s0, s1, p.map(([a, b]) => [d + a * sc, h + b * sc] as P2));
}

/** "E BLOCK" marker. */
export function blockSign(k: Kit, f: HeroFrame, s: number, h: number, d: number) {
  k.use(paint('#1c1c1e', 0.45));
  k.box(f, s - 0.42, h, d, s + 0.42, h + 0.42, d + 0.14, 61);
  k.box(f, s - 0.36, h + 0.55, d, s - 0.06, h + 1.85, d + 0.14, 61);
  for (const y of [0.55, 1.07, 1.58]) k.slab(f, [[s - 0.06, h + y], [s + 0.26, h + y], [s + 0.36, h + y + 0.27], [s - 0.06, h + y + 0.27]], d, d + 0.14);
  k.sign(f, s - 0.36, h + 0.1, s + 0.36, h + 0.33, d + 0.16, 'BLOCK', '#f4f4f0', 0.8, 'sans', 700);
}

export function downpipe(k: Kit, f: HeroFrame, s: number, h0: number, h1: number, d: number, col: Hex, out = 0) {
  k.use(paint(col, 0.5));
  const pts = [k.p(f, s, h0, d), k.p(f, s, h1 - 0.5, d)];
  if (out) pts.push(k.p(f, s, h1 - 0.25, d + out), k.p(f, s, h1, d + out)); else pts.push(k.p(f, s, h1, d));
  k.tube(pts, 0.055, 6);
  for (let y = h0 + 1; y < h1 - 0.6; y += 2.2) k.box(f, s - 0.07, y, d - 0.1, s + 0.07, y + 0.05, d + 0.07, 29);
}

export function streetPlate(k: Kit, f: HeroFrame, s: number, h: number, d: number, text: string, w = 1.3) {
  k.use(paint('#1a1a1a')); k.box(f, s - w / 2 - 0.03, h - 0.03, d, s + w / 2 + 0.03, h + 0.27, d + 0.03, 29);
  k.use(paint('#f0eee6')); k.rect(f, s - w / 2, h, s + w / 2, h + 0.24, d + 0.04);
  k.sign(f, s - w / 2 + 0.06, h + 0.04, s + w / 2 - 0.06, h + 0.2, d + 0.06, text, '#1a1a1a', 0.1, 'condensed');
}

export function cctv(k: Kit, f: HeroFrame, s: number, h: number, d: number) {
  k.use(paint('#e6e6e2', 0.5));
  k.box(f, s - 0.03, h, d, s + 0.03, h + 0.06, d + 0.3, 60);
  const g = hinge(f, s, d + 0.3, 0.6);
  k.box(g, -0.06, h - 0.14, -0.12, 0.06, h, 0.18, 63);
  k.use(STEEL); k.rect(g, -0.04, h - 0.12, 0.04, h - 0.03, 0.19);
}

/** Small flood fitting on a bracket. */
export function spot(k: Kit, f: HeroFrame, s: number, h: number, d: number, col: Hex = '#ffc080', power = 0.6, range = 3.5) {
  k.use(STEEL);
  k.box(f, s - 0.02, h - 0.1, d, s + 0.02, h - 0.06, d + 0.3, 60);
  k.box(f, s - 0.12, h - 0.08, d + 0.22, s + 0.12, h + 0.08, d + 0.36, 63);
  k.light(k.p(f, s, h + 0.1, d + 0.7), col, power, range, [-f.n[0] * 0.45, 1, -f.n[1] * 0.45], 0.75);
}

/** Air-con condenser on wall brackets with insulated pipework. */
export function condenser(k: Kit, f: HeroFrame, s: number, h: number, d: number, flip = 1) {
  k.use({ mat: 'paint', tint: '#cfccc4', rough: 0.6, wear: 0.5 });
  k.bevel(f, s - 0.42, h, d + 0.12, s + 0.42, h + 0.56, d + 0.42, 0.03, 61); k.box(f, s - 0.42, h, d + 0.12, s + 0.42, h + 0.56, d + 0.42, 2);
  const c = s - 0.1 * flip;
  k.use(art('grille', 0, { rough: 0.7 })); k.rect(f, c - 0.23, h + 0.05, c + 0.23, h + 0.51, d + 0.43);
  k.use(paint('#b8b5ad'));
  for (let i = 0; i < 4; i++) k.rect(f, c - 0.23, h + 0.1 + i * 0.12, c + 0.23, h + 0.115 + i * 0.12, d + 0.445);
  k.use(STEEL);
  for (const x of [s - 0.3, s + 0.3]) {
    k.box(f, x - 0.02, h - 0.04, d, x + 0.02, h, d + 0.46, 60);
    k.rod(k.p(f, x, h - 0.4, d), k.p(f, x, h - 0.03, d + 0.4), 0.018, 4);
  }
  k.use(paint('#d8d4c8', 0.8));
  const e = s + 0.42 * flip;
  k.tube([k.p(f, e, h + 0.15, d + 0.25), k.p(f, e + 0.15 * flip, h + 0.15, d + 0.2), k.p(f, e + 0.22 * flip, h + 0.3, d + 0.06), k.p(f, e + 0.22 * flip, h + 1.3, d + 0.06), k.p(f, e + 0.22 * flip, h + 1.35, d)], 0.035, 5);
}

/** Folded fabric drop with a hem. */
export function drape(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, col: Hex, amp = 0.05) {
  const n = Math.max(4, Math.round((s1 - s0) / 0.12));
  const at = (i: number, h: number, e = 0) => k.p(f, s0 + (s1 - s0) * i, h, d + e + Math.sin(i * n * 1.5708) * amp);
  k.use({ mat: 'fabric', tint: col });
  k.grid(n, 1, (i, j) => at(i, h0 + 0.08 + (h1 - h0 - 0.08) * j), s1 - s0, h1 - h0);
  k.grid(n, 1, (i, j) => at(i, h0 + 0.08 + (h1 - h0 - 0.08) * j), s1 - s0, h1 - h0, true);
  k.use({ mat: 'fabric', tint: dark(col, 0.8) });
  k.grid(n, 1, (i, j) => at(i, h0 + 0.08 * j, 0.01), s1 - s0, 0.1);
  k.grid(n, 1, (i, j) => at(i, h0 + 0.08 * j, -0.01), s1 - s0, 0.1, true);
}
