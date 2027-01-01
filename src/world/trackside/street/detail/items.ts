// Extra paint laid over the rebuilt street, and its packing for the shader. Pure: no three.js.
import { FH, FW } from './atlas';
import { STEP, type Layout, type Run } from '../layout';

export const KIND = { glyph: 1, across: 2, line: 3, outline: 4, box: 5, gore: 6, bars: 7, teeth: 8 } as const;
export type Kind = keyof typeof KIND;
export const INK = { white: 0, yellow: 1, red: 2 } as const;
/** Patterns of a `line`. */
export const LINE = { solid: 0, double: 1, short: 2, dashed: 3 } as const;

/**
 * One marking in the frame of a traffic group. `u` counts lanes from the group's own kerb, so
 * markings follow the fitted lanes. `s0 < s1` along the route.
 */
export interface Item {
  kind: Kind;
  run: Run;
  g: number;
  s0: number; s1: number;
  u0: number; u1: number;
  ink: number;
  /** glyph: atlas cell. line: pattern. across: 1 when dashed. gore: width in metres at s1. bars: pitch. */
  p?: number;
  /** Half width of the stroke, or for a gore its width at s0. */
  w?: number;
  /** Replace the street's own paint underneath. */
  clear?: boolean;
}

/** Lateral offset on the route of lane coordinate `u`. */
export function dOf(l: Layout, r: Run, g: number, u: number, s: number) {
  const row = l.rows[Math.max(r.i0, Math.min(r.i1, Math.round(s / STEP)))]!, G = r.groups[g]!;
  const start = g ? r.groups[0]!.n * row.laneW + r.median : 0;
  return row.left - start - (G.dir > 0 ? u : G.n - u) * row.laneW;
}

export const SLOTS = 6, STORE = 16;
/** Columns added to the street's layout texture: two of cross-section, a count, two per slot, then glyph storage. */
export const EXTRA = 3 + SLOTS * 2 + STORE;

/** Widen the street's packed layout (`base` texels per row) with the extra markings. */
export function packDetail(base: Float32Array, width: number, l: Layout, items: Item[], fields: Float32Array[]) {
  const n = l.rows.length, W = width + EXTRA, data = new Float32Array(n * W * 4);
  const col = (i: number, c: number) => (i * W + width + c) * 4;
  l.rows.forEach((w, i) => {
    data.set(base.subarray(i * width * 4, (i + 1) * width * 4), i * W * 4);
    const r = w.run;
    if (r) data.set([w.left, w.laneW, r.median, w.w, r.groups[0]!.n, r.groups[1]?.n ?? 0, 0, 0], col(i, 0));
  });
  const room = Math.floor((n * STORE * 4) / (FW * FH));
  fields.slice(0, room).forEach((f, k) => {
    for (let t = 0; t < f.length / 4; t++) {
      const at = k * (f.length / 4) + t;
      data.set(f.subarray(t * 4, t * 4 + 4), col(Math.floor(at / STORE), EXTRA - STORE + (at % STORE)));
    }
  });
  let dropped = 0;
  // Markings that clear the paint beneath come first.
  for (const it of [...items].sort((a, b) => Number(!!b.clear) - Number(!!a.clear))) {
    if (it.kind === 'glyph' && (it.p ?? 0) >= room) { dropped++; continue; }
    const G = it.run.groups[it.g]!;
    for (let i = Math.max(0, Math.floor((it.s0 - 1) / STEP)); i <= Math.min(n - 1, Math.ceil((it.s1 + 1) / STEP)); i++) {
      const k = data[col(i, 2)]!;
      if (k >= SLOTS) { dropped++; continue; }
      data[col(i, 2)] = k + 1;
      // Mirrored into a free channel the street shader reads anyway.
      data[(i * W + 4) * 4 + 1] = k + 1;
      data.set([KIND[it.kind] + it.ink * 16 + (it.clear ? 64 : 0) + (G.dir < 0 ? 128 : 0) + it.g * 256, it.s0, it.s1, it.p ?? 0, it.u0, it.u1, it.w ?? 0.1, G.n], col(i, 3 + k * 2));
    }
  }
  return { data, width: W, dropped };
}
