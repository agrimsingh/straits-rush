import type { Rect } from './geo';

/** Fixed layout of the painted ornament atlas, in pixels of a 2048 square. */
export const AW = 2048;
export const CELLS = {
  backdrop: [0, 0, 1280, 740],
  frieze: [0, 748, 1280, 192],
  coffer: [1288, 0, 384, 384],
  mandorla: [1680, 0, 368, 560],
  halo: [1288, 392, 384, 548],
  mural: [0, 948, 768, 256],
  canopy: [776, 948, 512, 512],
  fringe: [1296, 948, 512, 256],
  tassel: [1816, 948, 128, 512],
  plaque: [0, 1212, 768, 110],
  crest: [0, 1330, 768, 128],
  dais: [1296, 1212, 512, 256],
  tablet: [264, 1468, 128, 256],
  cushion: [400, 1468, 256, 256],
  lamp: [664, 1468, 256, 256],
  band: [0, 1732, 1024, 96],
  couplet: [1952, 948, 96, 768],
  scroll: [1192, 1476, 512, 248],
  glass: [1712, 1476, 232, 248],
  altar: [0, 1836, 1024, 200],
  book: [1032, 1732, 256, 180],
  lattice: [1296, 1732, 300, 300],
  cell: [0, 1468, 256, 256],
  aureole: [928, 1468, 256, 256],
  keman: [1604, 1732, 200, 300],
  door: [1812, 1732, 228, 300],
  sign: [1032, 1920, 256, 120],
} as const;
export type Cell = keyof typeof CELLS;

export function R(c: Cell, u0 = 0, v0 = 0, u1 = 1, v1 = 1): Rect {
  const [x, y, w, h] = CELLS[c], i = 2;
  const X = (u: number) => (x + i + (w - 2 * i) * u) / AW, Y = (v: number) => 1 - (y + h - i - (h - 2 * i) * v) / AW;
  return [X(u0), Y(v0), X(u1), Y(v1)];
}

/** Half width of a mandorla leaf at height t (0 base, 1 tip). */
export const leafW = (t: number) => Math.pow(Math.sin(Math.PI * Math.min(1, 0.18 + 0.82 * Math.pow(t, 0.9))), 0.75) * (t > 0.6 ? 1 - (t - 0.6) * 0.6 : 1);
