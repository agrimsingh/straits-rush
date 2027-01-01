// Cheaper repeated pieces for the long fitted frontages: steel windows, open shutters, rusticated piers and weathering.
import { louvres } from '../../core/detail';
import { shadeHex } from '../../core/geom';
import { F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, frameBetween } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Hex } from '../../core/types';
import { W2 } from './fitted';
import type { Field, M } from './fitted';
import { hz, lit } from './kit';
import { HORZ, VERT, blk, joinery, reveal4 } from './relief';

/** Uplight pools rising from height `h` at every multiple of `pitch` along a face. */
export const uplights = (pitch: number, h: number, base: number, peak: number, reach = 3, step = 1.6, phase = 0): Field => ({
  step, k: (s, y) => {
    const x = ((((s - phase) / pitch + 0.5) % 1) + 1) % 1 - 0.5, u = Math.max(0, y - h);
    return base + peak * Math.exp(-(((x * pitch) / (0.8 + u * 0.35)) ** 2)) * Math.exp(-u / reach);
  },
});

/** Glazed opening cut into the face at d, with heavy mullions in the base mesh and the outer frame close up. */
export function steel(m: M, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, depth: number, slot: number, seed: number, cols = 3, transom = 0.72, col: Hex = m.frame, k = m.k) {
  const g = m.g, back = m.cut(f, s0, h0, s1, h1, d, depth);
  if (back === null) { g.pane(f, slot, s0, h0, s1, h1, d + 0.04, { bars: true, seed }); return d + 0.04; }
  reveal4(g, f, s0, h0, s1, h1, d, back, 0.45);
  g.pane(f, slot, s0, h0, s1, h1, back, { bars: true, seed });
  m.s('metal', col, k * 0.5);
  for (let i = 1; i < cols; i++) { const s = s0 + ((s1 - s0) * i) / cols; blk(g, f, s - 0.05, h0, s + 0.05, h1, back, back + 0.1, VERT); }
  if (transom) { const y = h0 + (h1 - h0) * transom; blk(g, f, s0, y - 0.05, s1, y + 0.05, back, back + 0.09, HORZ); }
  m.fine(f, s0, () => joinery(g, f, { s0, h0, s1, h1 }, back, 1, 1, 0.07, 0.08), false, 0.8);
  return back;
}

/** Louvred leaf hinged at (s, d) and swung out from the wall. `dir` is the side it folds toward; `open` in radians from the wall. */
export function leaf(m: M, f: Frame, s: number, d: number, h0: number, h1: number, w: number, dir: number, open: number, col: Hex, k = 0.04) {
  const g = m.g, a = W2(f, s, d), b = W2(f, s + dir * Math.cos(open) * w, d + Math.sin(open) * w);
  const q = dir > 0 ? frameBetween(a, b, f.y) : frameBetween(b, a, f.y), r = dir > 0 ? frameBetween(b, a, f.y) : frameBetween(a, b, f.y);
  m.s('shutter', col, k);
  g.rect(q, 0, h0, w, h1, 0.025); g.rect(r, 0, h0, w, h1, 0.025);
  m.s('paint', shadeHex(col, 0.85), k);
  const e = dir > 0 ? w : 0;
  blk(g, q, e - 0.03, h0, e + 0.03, h1, -0.03, 0.03, F_LEFT | F_RIGHT | F_FRONT, 0.9);
  hz(g, q, 0, w, h1, -0.03, 0.03, true, 1, 1);
  m.fine(f, s, () => {
    m.s('shutter', shadeHex(col, 1.05), k);
    louvres(g, q, { s0: 0.07, h0: h0 + 0.1, s1: w - 0.07, h1: h1 - 0.1 }, 0.06, 0.2, 0.035, false, true);
    louvres(g, r, { s0: 0.07, h0: h0 + 0.1, s1: w - 0.07, h1: h1 - 0.1 }, 0.06, 0.2, 0.035, false, true);
  }, false, 0.6);
}

/** Raised courses on the face of a pier standing out to d. */
export function rustic(m: M, f: Frame, s0: number, s1: number, h0: number, h1: number, d: number, out = 0.06, pitch = 0.6, sides = true) {
  const g = m.g, n = Math.max(1, Math.round((h1 - h0) / pitch)), st = (h1 - h0) / n, e = sides ? out : 0;
  for (let i = 0; i < n; i++) blk(g, f, s0 - e, h0 + i * st + 0.05, s1 + e, h0 + (i + 1) * st - 0.05, d - (sides ? 0.5 : 0), d + out, (sides ? VERT : F_FRONT) | F_TOP | F_BOTTOM, 0.5);
}

/** Front of a pier lit from its foot. */
export function litPier(m: M, f: Frame, s0: number, s1: number, h0: number, h1: number, d: number, k0: number, k1: number) {
  const mid = h0 + (h1 - h0) * 0.4, km = k1 + (k0 - k1) * 0.35;
  lit(m.g, f, s0, h0, s1, mid, d, k0 * m.on, k0 * m.on, km * m.on, km * m.on);
  lit(m.g, f, s0, mid, s1, h1, d, km * m.on, km * m.on, k1 * m.on, k1 * m.on);
}

/** Slot drawing a row of balusters. */
export const balusterSlot = (m: M, col: Hex) => m.spec({ pattern: 'punched', mat: 'plaster', bay: 0.3, floor: 1, win: [0.45, 1], sill: 0, recess: 0, split: [1, 1], wall: col, trim: col, frame: '#4a4844', glass: '#2a2a2a', lit: 0, interior: 'dark', blinds: 0, frameW: 0, reflect: 0.3 });
