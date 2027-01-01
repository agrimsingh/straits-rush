// Modelled relief for facades drawn with the dress kit. Everything faces +z in the pen's current frame.
import { scaleHex, type G } from './geo';

const jit = (i: number) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

/** A cladding panel standing `d` proud of the wall at `z`, with its own slight shift in depth, tone and roughness. */
export function raised(g: G, x0: number, y0: number, x1: number, y1: number, z: number, d: number, mat: number, hex: number, seed = 0, rough = 0) {
  const k = jit(seed), t = jit(seed + 57), gap = 0.035;
  g.m(mat, scaleHex(hex, 0.93 + 0.12 * t), 0, rough ? rough + (k - 0.5) * 0.16 : 0);
  g.bx(x0 + gap, y0 + gap, z, x1 - gap, y1 - gap, z + d * (0.6 + 0.8 * k), 32, 0.85);
}

/**
 * Surround that turns a flat opening at `z` into a recessed one: shaded reveals, a projecting head and,
 * when `sill` is set, a sill. `bars` adds mullions across the glazing.
 */
export function surround(g: G, x0: number, y0: number, x1: number, y1: number, z: number, d: number, mat: number, hex: number, o: { w?: number; sill?: boolean; bars?: number; frame?: number } = {}) {
  const w = o.w ?? 0.25, f = z + d;
  g.m(mat, scaleHex(hex, 0.92));
  g.quad([x0, y0, f], [x0, y0, z], [x0, y1, z], [x0, y1, f], 0.7, 0.7);
  g.quad([x1, y0, z], [x1, y0, f], [x1, y1, f], [x1, y1, z], 0.7, 0.7);
  g.under(x0, z, x1, f, y1, 0.5);
  g.m(mat, hex);
  g.bx(x0 - w, y0, z, x0, y1, f, 32 | 1 | 4 | 8, 0.75); g.bx(x1, y0, z, x1 + w, y1, f, 32 | 2 | 4 | 8, 0.75);
  g.bx(x0 - w, y1, z, x1 + w, y1 + w, f + 0.06, 32);
  if (o.sill) g.bx(x0 - w - 0.05, y0 - 0.12, z, x1 + w + 0.05, y0, f + 0.1, 32);
  const n = o.bars ?? 0;
  if (n) {
    g.metal(o.frame ?? 0x3a3c3e, 0.45);
    for (let i = 1; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / (n + 1); g.bx(x - 0.035, y0, z, x + 0.035, y1, z + 0.07, 32 | 4 | 8); }
    const ty = y0 + (y1 - y0) * 0.8; g.bx(x0, ty - 0.035, z, x1, ty + 0.035, z + 0.07, 32 | 3);
  }
}

/** Projecting ledge or coping along a wall, with a shaded underside. */
export function ledge(g: G, x0: number, x1: number, y: number, z: number, d: number, h: number, mat: number, hex: number) {
  g.m(mat, hex).bx(x0, y, z, x1, y + h, z + d, 32);
}
