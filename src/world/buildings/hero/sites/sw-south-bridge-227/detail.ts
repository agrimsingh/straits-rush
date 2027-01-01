// Relief and small fixtures that give the plainer facades depth.
import { pane } from './art';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { OUTB } from './kit';
import type { Hole, Kit } from './kit';
import { C, G, M } from './look';

/** Deep reveal, occluded more toward the glazing. */
export function recess(k: Kit, f: HeroFrame, [p, q, r, t]: Hole, d0: number, d1: number, wall: HeroSurface) {
  const m = d1 + (d0 - d1) * 0.45;
  k.use({ ...wall, ao: 0.92 }); k.reveal(f, p, q, r, t, m, d1);
  k.use({ ...wall, ao: 0.8 }); k.reveal(f, p, q, r, t, d0, m);
}

/** Rectangular frame standing proud of d. */
export function ring4(k: Kit, f: HeroFrame, p: number, q: number, r: number, t: number, w: number, d: number, e: number) {
  k.box(f, p, q, d, p + w, t, e, 13); k.box(f, r - w, q, d, r, t, e, 13);
  k.box(f, p + w, q, d, r - w, q + w, e, 49); k.box(f, p + w, t - w, d, r - w, t, e, 49);
}

/** Outer frame with a stepped sash in each bay. A null window leaves clear glass. */
export function sash(k: Kit, f: HeroFrame, [p, q, r, t]: Hole, d: number, surf: HeroSurface, win: HeroWindow | string | null, across = 2, up = 1, w = 0.08) {
  if (typeof win === 'string') pane(k, f, [p, q, r, t], d, win, 0.55); else if (win) k.pane(f, p, q, r, t, d, win); else { k.use(M.glass); k.rect(f, p, q, r, t, d); }
  k.use(surf);
  const e = d + 0.1, bw = (r - p - 2 * w) / across;
  ring4(k, f, p, q, r, t, w, d, e);
  for (let i = 0; i < across; i++) {
    const a = p + w + i * bw, b = a + bw;
    if (i) k.box(f, a - 0.035, q + w, d, a + 0.035, t - w, e - 0.01, 13);
    ring4(k, f, a, q + w, b, t - w, 0.06, d, d + 0.05);
    for (let j = 1; j < up; j++) { const y = q + ((t - q) * j) / up; k.box(f, a + 0.06, y - 0.02, d, b - 0.06, y + 0.02, d + 0.035, 49); }
  }
}

/** Stepped plaster cornice of height h and projection e. */
export function cornice(k: Kit, f: HeroFrame, a: number, b: number, y: number, h: number, e: number, d = 0) {
  k.mould(f, a, b, [[d, y], [d + e * 0.35, y], [d + e * 0.35, y + h * 0.3], [d + e * 0.75, y + h * 0.6], [d + e, y + h * 0.65], [d + e, y + h], [d, y + h]]);
}

/** Wall-mounted CCTV camera. */
export function cctv(k: Kit, f: HeroFrame, s: number, h: number, d = 0) {
  k.use(C('#dcdcd8')); k.box(f, s - 0.02, h - 0.02, d, s + 0.02, h + 0.02, d + 0.12, 60); k.box(f, s - 0.06, h - 0.1, d + 0.08, s + 0.06, h + 0.03, d + 0.32, 63);
  k.use(M.iron); k.rect(f, s - 0.04, h - 0.08, s + 0.04, h + 0.01, d + 0.325);
}

/** Meter or junction box with a conduit rising from it. */
export function meter(k: Kit, f: HeroFrame, s: number, h: number, top: number, d = 0) {
  k.use(C('#b4b2aa', { wear: 0.3 })); k.box(f, s - 0.14, h - 0.18, d, s + 0.14, h + 0.18, d + 0.12, OUTB);
  k.use(C('#c4c2bc')); k.post(f, s, d + 0.03, 0.02, h + 0.18, top, 5);
}

/** Small wall lantern. */
export function lantern(k: Kit, f: HeroFrame, s: number, h: number, d: number) {
  k.use(M.iron); k.box(f, s - 0.05, h - 0.15, d, s + 0.05, h + 0.15, d + 0.03, OUTB); k.box(f, s - 0.015, h, d, s + 0.015, h + 0.03, d + 0.12, 60);
  k.box(f, s - 0.1, h + 0.12, d + 0.08, s + 0.1, h + 0.17, d + 0.28, 63); k.box(f, s - 0.08, h - 0.16, d + 0.1, s + 0.08, h - 0.12, d + 0.26, 63);
  k.use(G('#e8c898', 2.4, { glowColor: '#ffc888' })); k.box(f, s - 0.07, h - 0.12, d + 0.11, s + 0.07, h + 0.12, d + 0.25, 15);
}

/** Louvred panel: shallow slats with narrow shadow gaps. */
export function louvres(k: Kit, f: HeroFrame, a: number, y0: number, b: number, y1: number, d: number, surf: HeroSurface, dark: HeroSurface) {
  k.use(dark); k.rect(f, a, y0, b, y1, d + 0.01);
  const n = Math.max(2, Math.round((y1 - y0) / 0.12)), h = (y1 - y0) / n;
  k.use(surf);
  for (let i = 0; i < n; i++) { const y = y0 + i * h; k.quad(k.p(f, a, y + h * 0.25, d + 0.05), k.p(f, b, y + h * 0.25, d + 0.05), k.p(f, b, y + h, d + 0.035), k.p(f, a, y + h, d + 0.035)); }
}

/** Raised panel inside a frame. */
export function panel(k: Kit, f: HeroFrame, a: number, y0: number, b: number, y1: number, d: number, surf: HeroSurface) {
  k.use({ ...surf, ao: 0.8 }); k.rect(f, a, y0, b, y1, d + 0.01);
  k.use(surf); k.box(f, a + 0.07, y0 + 0.08, d, b - 0.07, y1 - 0.08, d + 0.04, OUTB);
}
