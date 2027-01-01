/** Layout of the shared track textures, baked by tools/phone/track/bake-atlas.ts. */

export const ATLAS_PATH = 'phone/track/track-atlas.ktx2';
/** Repeating wear map: 8 lanes across, WEAR_M metres along. R tone, G rubber, B grime. */
export const WEAR_PATH = 'phone/track/road-wear-atlas_data.ktx2';
export const WEAR_M = 128, WEAR_LANES = 8;
/** Repeating grain: R asphalt grit, G paint integrity, B broad mottle. */
export const GRAIN_PATH = 'phone/track/road-grain_data.ktx2';
export const LEAF_PATH = 'phone/track/leaves-atlas.ktx2';

export const ATLAS_W = 2048, ATLAS_H = 2048;
/** Small tiling cells: 256 px squares with wrapped padding. */
export const CELL = 256, PAD = 16, COLS = 8;
/** Large cells for driving surfaces fill the lower half. */
export const BIG = 512, BIG_PAD = 24, BIG_Y = 1024, BIG_FIRST = 32;

export const T = {
  asphalt: 0, concrete: 1, paving: 2, brick: 3, timber: 4, steel: 5, grass: 6, dirt: 7,
  stone: 8, leaves: 9, foam: 10, tyres: 11, crowd: 12, truss: 13, macro: 14, shop: 15,
  facade: 16, roof: 17, hull: 18, tile: 19, water: 20, slats: 21, ashlar: 22, plain: 23,
  // Large cells.
  slab: 32, flags: 33, setts: 34, deck: 35, plate: 36, lawn: 37, gravel: 38, herring: 39,
} as const;
export type TileName = keyof typeof T;

/** Metres covered by one repeat of each tiling cell. */
export const TILE_M: number[] = [3.2, 4, 3, 2, 3, 2.4, 4, 4, 2.4, 2.5, 2.4, 2, 6, 2, 48, 5, 5, 3, 4, 2, 12, 2, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4,
  4, 3.6, 2.6, 3, 2.4, 4, 3.5, 2.6];

/** Fixed sign rectangles in pixels: x, y, w, h. */
const SY = 768;
export type Rect = readonly [number, number, number, number];
const board = (i: number): Rect => [(i % 4) * 512 + 4, SY + 128 + Math.floor(i / 4) * 64 + 2, 504, 60];

export const SIGN = {
  title: [4, SY + 4, 1016, 120] as Rect,
  finish: [1028, SY + 4, 504, 120] as Rect,
  chevron: [1540, SY + 4, 248, 120] as Rect,
  plaque: [1796, SY + 4, 120, 120] as Rect,
  screen: [1924, SY + 4, 120, 120] as Rect,
  // Extra signs sit in cells 6 and 7, which the shader reads from the large cells.
  skyway: [1540, 4, 376, 64] as Rect,
  leap: [1540, 76, 376, 64] as Rect,
  grove: [1540, 148, 376, 48] as Rect,
  grove2: [1540, 204, 376, 48] as Rect,
  totem: [1924, 4, 120, 248] as Rect,
};
/** Small cells given over to signs, and the large cell drawn in their place. */
export const ALIAS: Record<number, number> = { 6: 37, 7: 38 };
export const BOARDS: Rect[] = Array.from({ length: 8 }, (_, i) => board(i));
export const BOARD_TEXT: [string, string, string][] = [
  ['STRAITS RUSH', '#1b1c1f', '#f1ece2'], ['KOPI CORNER', '#6b2f1c', '#f6e7c8'], ['SQUALL TYRES', '#17191d', '#e0b84a'], ['TIDEWELL', '#2f4670', '#f4f4f0'],
  ['BANDEKO', '#e6e1d6', '#a8352c'], ['LUMIRAH', '#2b2150', '#f0d9ff'], ['OLLA FUEL', '#d8b04a', '#1a1a1a'], ['PALMWRIGHT', '#24543a', '#f1ead2'],
];

/** Foliage cut-outs in a 4 x 4 grid. */
export const LEAF = {
  crown0: 0, crown1: 1, crown2: 2, crown3: 3,
  bush0: 4, bush1: 5, bloom0: 6, bloom1: 7,
  grass: 8, fern: 9, fan: 10, broad: 11,
  hedge: 12, vine: 13, frond: 14, frond2: 15,
} as const;
