// Shared relief: ledges, raised panels, frames and contact shade. Everything here goes into the base mesh so it casts shadows.
import { bevelBox, moulding, trimBox } from '../../../core/detail';
import { clamp, shadeHex } from '../../../core/geom';
import { F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at } from '../../../core/sink';
import type { Frame } from '../../../core/sink';
import type { Hex, Material, Vec2 } from '../../../core/types';
import { rngFor } from '../util';
import { FACE3, LIP, SHELL5, col, ledge, paint } from './pen';
import type { Pen } from './pen';
import type { Col } from './types';

const UNDER = F_FRONT | F_LEFT | F_RIGHT | F_BOTTOM;

/** Wall rectangle with a band of contact shade under its top edge. */
export function shaded(k: Pen, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, uv?: [number, number, number?], band = 0.9, ao = 0.55, lo = 1) {
  const g = k.g, m = h1 - Math.min(band, (h1 - h0) * 0.6);
  if (h1 - h0 < 0.5) { g.rect(f, s0, h0, s1, h1, d, uv, lo, ao); return; }
  g.rect(f, s0, h0, s1, m, d, uv, lo, 1);
  g.rect(f, s0, m, s1, h1, d, uv, 1, ao);
}

/** Projecting ledge whose underside sits at h. The top face is what casts the shadow. */
export function lip(k: Pen, f: Frame, s0: number, s1: number, h: number, d: number, out: number, th = 0.22, ends = false) {
  if (out < 0.03 || s1 - s0 < 0.1) return;
  trimBox(k.g, f, s0, h, d, s1, h + th, d + out, ends ? SHELL5 : LIP, 0.6);
}

/** Stepped cornice from the wall line out to `out`. */
export function cornice(k: Pen, f: Frame, s0: number, s1: number, h: number, th: number, out: number, face = 0) {
  const a = Math.min(face, out * 0.8), p = out - a;
  const prof: Vec2[] = [[0, 0], [a + p * 0.35, 0], [a + p * 0.35, th * 0.3], [a + p * 0.7, th * 0.42], [out, th * 0.5], [out, th], [0, th]];
  moulding(k.g, f, s0, s1, h, prof, 0);
}

/** Raised panels over a wall face, parted by shadow gaps. Tone varies a little from panel to panel. */
export function plates(k: Pen, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, w: number, c: Col | undefined, mat?: Material, out = 0.1) {
  const len = s1 - s0, H = h1 - h0;
  if (len < 2 || H < 0.8) return;
  const nx = Math.max(1, Math.round(len / w)), ny = Math.max(1, Math.round(H / Math.max(1.6, Math.min(w, 3)))), cw = len / nx, ch = H / ny;
  if (!k.bud.can(nx * ny * 8, 1500)) return;
  const r = rngFor(k.ctx.b.seed, Math.round(f.x + s0), Math.round(h0 * 3)), base = col(k, c), gap = 0.07;
  paint(k, c, mat);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = s0 + i * cw, y = h0 + j * ch, o = out * (r.chance(0.18) ? 1.8 : 1);
    k.g.color(shadeHex(base, r.range(0.95, 1.04)));
    trimBox(k.g, f, x + gap, y + gap, d, x + cw - gap, y + ch - gap, d + o, UNDER, 0.55);
  }
}

/** Frame, mullions and transoms standing proud of glazing at d. */
export function joinery(k: Pen, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, c: Hex, step: number, row = 0, p = 0.16) {
  const cols = Math.max(1, Math.round((s1 - s0) / step)), rows = row > 0 ? Math.max(1, Math.round((h1 - h0) / row)) : 1;
  if (!k.bud.can((cols + rows) * 6 + 16, 800)) return false;
  const g = k.g, w = 0.12, e = d + p;
  g.surf({ mat: 'metal', color: c, rough: -0.2 });
  trimBox(g, f, s0, h0, d, s1, h0 + w, e, F_FRONT | F_TOP);
  trimBox(g, f, s0, h1 - w, d, s1, h1, e, F_FRONT | F_BOTTOM, 0.6);
  trimBox(g, f, s0, h0, d, s0 + w, h1, e, F_FRONT | F_RIGHT);
  trimBox(g, f, s1 - w, h0, d, s1, h1, e, F_FRONT | F_LEFT);
  for (let i = 1; i < cols; i++) { const x = s0 + ((s1 - s0) * i) / cols; trimBox(g, f, x - 0.07, h0, d, x + 0.07, h1, e + 0.06, FACE3, 0.6); }
  for (let i = 1; i < rows; i++) { const y = h0 + ((h1 - h0) * i) / rows; trimBox(g, f, s0, y - 0.08, d, s1, y + 0.08, e, LIP, 0.6); }
  return true;
}

/** Sill below and hood above an opening whose wall face is at d. */
export function dressOpening(k: Pen, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, hood: number, sill = true, sur?: [number, number]) {
  if (!k.bud.can(40, 800)) return;
  ledge(k);
  if (sill) lip(k, f, s0 - 0.15, s1 + 0.15, h0 - 0.2, d, 0.28, 0.22, true);
  if (hood > 0) lip(k, f, s0 - 0.2, s1 + 0.2, h1, d, hood, clamp(hood * 0.4, 0.16, 0.3), true);
  if (sur) {
    const [w, o] = sur;
    bevelBox(k.g, f, s0 - w, h0, d, s0, h1, d + o, { bevel: 0.05, faces: FACE3 });
    bevelBox(k.g, f, s1, h0, d, s1 + w, h1, d + o, { bevel: 0.05, faces: FACE3 });
  }
}

/** Ribs across a soffit. */
export function ribs(k: Pen, f: Frame, s0: number, s1: number, d0: number, d1: number, h: number, step: number, drop = 0.25, w = 0.2) {
  const n = Math.round((s1 - s0) / step);
  if (n < 2 || d1 - d0 < 0.4 || !k.bud.can(n * 6, 600)) return;
  for (let i = 1; i < n; i++) { const x = s0 + ((s1 - s0) * i) / n; k.g.box(f, x - w / 2, h - drop, d0, x + w / 2, h, d1, F_LEFT | F_RIGHT | F_BOTTOM, 0.6); }
}

/** Stepped pier: a broad shaft with a narrower raised face, a plinth and a capital. */
export function pier(k: Pen, f: Frame, x: number, w: number, h0: number, h1: number, d0: number, d1: number, c: Col | undefined, mat?: Material, glow = 0) {
  const g = k.g, r = w / 2, st = Math.min(0.3, (d1 - d0) * 0.35);
  paint(k, shadeHex(col(k, c, 'trim'), 0.9), mat, glow);
  g.box(f, x - r, h0, d0, x + r, h1, d1 - st, SHELL5, 0.6);
  paint(k, c ?? 'trim', mat, glow);
  bevelBox(g, f, x - r * 0.72, h0, d1 - st, x + r * 0.72, h1, d1, { bevel: 0.08, faces: FACE3 | F_BOTTOM });
  if (h1 - h0 < 5) return;
  ledge(k);
  g.box(f, x - r - 0.12, h0, d0, x + r + 0.12, h0 + 0.6, d1 + 0.12, SHELL5);
  g.box(f, x - r - 0.15, h1 - 0.7, d0, x + r + 0.15, h1, d1 + 0.18, SHELL5);
}

/** Floor inside a recess, darker toward the back. */
export function inset(k: Pen, f: Frame, s0: number, s1: number, d0: number, d1: number, h: number) {
  k.g.quad(at(f, s0, h, d1), at(f, s1, h, d1), at(f, s1, h, d0), at(f, s0, h, d0), [0.95, 0.95, 0.6, 0.6]);
}
