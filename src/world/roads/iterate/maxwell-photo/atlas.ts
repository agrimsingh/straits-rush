// Tiles of the photographic atlas `roads/iterate/maxwell-photo.webp`, all generated imagery.
export const ATLAS = 'roads/iterate/maxwell-photo.webp';
export const ATLAS_W = 2048, ATLAS_H = 3072;

/** x, y, w, h in pixels; wrap mode (0 clamp, 1 both, 2 across); metres per repeat. */
export const TILES = {
  clip: [8, 8, 1008, 368, 2, 2.8, 1.03],
  ixora: [1032, 8, 1008, 368, 2, 2.8, 1.03],
  loose: [8, 392, 1008, 368, 2, 2.8, 1.03],
  mixed: [1032, 392, 1008, 368, 2, 2.8, 1.03],
  broad: [8, 776, 1008, 368, 2, 2.8, 1.03],
  red: [1032, 776, 1008, 368, 2, 2.8, 1.03],
  cover: [8, 1160, 1008, 368, 2, 2.8, 1.03],
  top: [8, 1544, 368, 368, 1, 1.6, 1.6],
  topd: [392, 1544, 368, 368, 1, 1.8, 1.8],
  topl: [776, 1544, 368, 368, 1, 2, 2],
  fern: [1160, 1544, 368, 368, 1, 2, 2],
  mulch: [1544, 1544, 368, 368, 1, 1.5, 1.5],
  grass: [8, 1928, 368, 368, 1, 3, 3],
  topr: [392, 1928, 368, 368, 1, 1.6, 1.6],
  topb: [776, 1928, 368, 368, 1, 2.2, 2.2],
  topc: [1160, 1928, 368, 368, 1, 2, 2],
  sparse: [1544, 1928, 368, 368, 1, 3, 3],
  brick: [8, 2312, 368, 368, 1, 1.8, 1.8],
  tiles: [392, 2312, 368, 368, 1, 1.3, 1.3],
  concrete: [776, 2312, 368, 368, 1, 1.5, 2.4],
  granite: [1160, 2312, 368, 368, 1, 1.8, 1.15],
  paving: [1544, 2312, 368, 368, 1, 1.2, 1.2],
  cab1: [8, 2696, 176, 176, 0, 1, 1],
  cab2: [200, 2696, 176, 176, 0, 1, 1],
  steel: [392, 2696, 176, 176, 1, 1, 1],
  dark: [584, 2696, 176, 176, 1, 1, 1],
  wood: [776, 2696, 176, 176, 1, 1, 1],
  grate: [968, 2696, 176, 176, 0, 1, 1],
  louvre: [1160, 2696, 176, 176, 1, 1, 1],
  clay: [1352, 2696, 176, 176, 1, 1.5, 1.5],
  render: [1544, 2696, 176, 176, 1, 2, 2],
  plain: [1736, 2696, 176, 176, 1, 1, 1],
  chev: [8, 2888, 176, 176, 1, 0.7, 0.3],
  nowalk: [200, 2888, 176, 176, 0, 1, 1],
  tactile: [392, 2888, 176, 176, 1, 0.4, 0.4],
  keepleft: [584, 2888, 176, 176, 0, 1, 1],
  turnleft: [776, 2888, 176, 176, 0, 1, 1],
  noentry: [968, 2888, 176, 176, 0, 1, 1],
  park: [1160, 2888, 176, 176, 0, 1, 1],
  weight: [1352, 2888, 176, 176, 0, 1, 1],
  stop: [1544, 2888, 176, 176, 0, 1, 1],
  giveway: [1736, 2888, 176, 176, 0, 1, 1],
  n_maxwell: [1032, 1160, 480, 100, 0, 1, 1],
  n_kada: [1532, 1160, 480, 100, 0, 1, 1],
  n_cross: [1032, 1280, 480, 100, 0, 1, 1],
  n_robin: [1532, 1280, 480, 100, 0, 1, 1],
  dir: [1032, 1398, 480, 130, 0, 1, 1],
  n_banda: [1532, 1398, 480, 100, 0, 1, 1],
} as const satisfies Record<string, readonly number[]>;

export type Tile = keyof typeof TILES;
export const TILE_IDS = Object.keys(TILES) as Tile[];
export const tileIndex = Object.fromEntries(TILE_IDS.map((t, i) => [t, i])) as Record<Tile, number>;
