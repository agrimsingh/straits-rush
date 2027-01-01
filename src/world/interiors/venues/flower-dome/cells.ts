/** Layout of the photographic foliage atlas in units of 1/16 of the atlas edge: [x, y, w, h].
 * `h*` single blooms, `l*` single leaves, `k*` round clusters of both. */
const L = {
  olive0: [0, 0, 2, 2], olive1: [2, 0, 2, 2], baobab: [4, 0, 2, 2], broad0: [6, 0, 2, 2],
  broad1: [8, 0, 2, 2], gum: [10, 0, 2, 2], cypress: [12, 0, 2, 2], conifer: [14, 0, 2, 2],
  frond: [0, 2, 2, 6], cycad: [2, 2, 1, 4], vine: [3, 2, 1, 4],
  shrub: [4, 2, 2, 2], silver: [6, 2, 2, 2], purple: [8, 2, 2, 2], ivy: [10, 2, 2, 2], blossom: [12, 2, 2, 2], bougain: [14, 2, 2, 2],
  kBeg: [4, 4, 2, 2], kPet: [6, 4, 2, 2], kFine: [8, 4, 2, 2], kBroad: [10, 4, 2, 2], kSmall: [12, 4, 2, 2], kDai: [14, 4, 2, 2],
  grass: [2, 6, 2, 2], lavender: [4, 6, 2, 2], protea: [6, 6, 2, 2], fern: [8, 6, 2, 2], hedge: [10, 6, 2, 2], topA: [12, 6, 2, 2], topB: [14, 6, 2, 2],
  massA: [0, 8, 4, 2],
  hBeg: [4, 8, 1, 1], hRose: [5, 8, 1, 1], hHyd: [6, 8, 1, 1], hGer: [7, 8, 1, 1], hDai: [4, 9, 1, 1], hPet: [5, 9, 1, 1], hChr: [6, 9, 1, 1], hTul: [7, 9, 1, 1],
  lOval: [12, 10, 1, 1], lHeart: [13, 10, 1, 1], lTooth: [12, 11, 1, 1], lGloss: [13, 11, 1, 1], lStrap: [4, 10, 1, 1], lIvy: [5, 10, 1, 1], lPurp: [4, 11, 1, 1], lSage: [5, 11, 1, 1],
  farOlive: [0, 10, 2, 2], farBroad: [2, 10, 2, 2], native: [6, 10, 2, 2], farBlossom: [8, 10, 2, 2], farCypress: [10, 10, 1, 4], farConifer: [11, 10, 1, 4],
  orchid: [0, 12, 2, 2], kRose: [2, 12, 2, 2], kGer: [4, 12, 2, 2], leafBig: [6, 12, 2, 2], fynbos: [8, 12, 2, 2], needles: [12, 12, 2, 2],
  chap: [6, 14, 2, 2], carpet: [8, 14, 2, 2],
  massG: [8, 8, 4, 2], fan: [12, 8, 2, 2], cover: [14, 8, 2, 2], topG: [14, 10, 2, 2], cloud: [10, 12, 2, 2], climber: [14, 12, 2, 2],
  strap: [0, 14, 2, 2], kLeaf: [2, 14, 2, 2], kChr: [4, 14, 2, 2], succ: [10, 14, 2, 2], hall: [12, 14, 4, 2],
} as const;
export type CellId = keyof typeof L;
export const CELLS = L as unknown as Record<CellId, [number, number, number, number]>;
export const CELL_IDS = Object.keys(L) as CellId[];
/** UV rect [u0, v0, u1, v1] inset by a small gutter. */
export function uvOf(id: CellId): [number, number, number, number] {
  const [x, y, w, h] = L[id], g = 0.03;
  return [(x + g) / 16, (y + g) / 16, (x + w - g) / 16, (y + h - g) / 16];
}
