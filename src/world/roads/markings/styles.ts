// Shared paint vocabulary for the generator (worker) and the material (main thread). Pure data.
// Vertex layout on channel `markings:flat`:
//   uv       strips: (across, along) in metres. decals: atlas uv.
//   color    strips: (wear / 2, age, 1, 1); decals: (wear / 2, age, across, along). The runtime packs colour into bytes.
//   surf     (style index, angle of the +across axis in the xz plane).
// Dimensions follow LTA SDRE chapter 8 road marking drawings.

export type Paint = 'white' | 'yellow' | 'red';
export const PAINTS: Paint[] = ['white', 'yellow', 'red'];
/** Linear albedo of thermoplastic paint in service. */
export const PAINT_RGB: Record<Paint, [number, number, number]> = {
  white: [0.52, 0.515, 0.495],
  // saturation matched to street photographs
  yellow: [0.62, 0.36, 0.055],
  red: [0.36, 0.05, 0.04],
};

export interface Style {
  name: string;
  paint: Paint;
  /** half width of each stroke */
  hw: number;
  /** offset of each stroke from the centre when doubled (0 = single) */
  off?: number;
  /** bicolour: a red stroke of this half width lies on the +across side */
  red?: number;
  /** dash [mark, gap] */
  dash?: [number, number];
  /** zigzag [amplitude, segment length] */
  zig?: [number, number];
  /** share of the paint's opacity lost to age */
  fade?: number;
  /** wear multiplier */
  wear?: number;
  /** lies across the wheel paths, so tyres scrub it every lane */
  cross?: boolean;
  decal?: boolean;
}

const LIST: Style[] = [
  { name: 'decalW', paint: 'white', hw: 0, decal: true, wear: 1.15 },
  { name: 'decalY', paint: 'yellow', hw: 0, decal: true, wear: 1.15 },
  { name: 'decalR', paint: 'red', hw: 0, decal: true, wear: 1.1 },
  { name: 'a', paint: 'white', hw: 0.055, dash: [1, 1] },
  { name: 'a2', paint: 'white', hw: 0.1, dash: [1, 1] },
  { name: 'a4', paint: 'white', hw: 0.1, dash: [0.2, 0.3], wear: 1.3 },
  { name: 'a5', paint: 'white', hw: 0.055, dash: [1, 3], wear: 1.3 },
  { name: 'a8', cross: true, paint: 'white', hw: 0.2, dash: [0.4, 0.4], wear: 1.3 },
  { name: 'a9', cross: true, paint: 'white', hw: 0.08, dash: [0.16, 1.84], wear: 1.3 },
  { name: 'b', paint: 'white', hw: 0.055, dash: [2, 4] },
  { name: 'b1', paint: 'white', hw: 0.055, dash: [2, 10] },
  { name: 'b2', paint: 'white', hw: 0.125, dash: [2, 4] },
  { name: 'c', paint: 'white', hw: 0.055, dash: [4, 2] },
  { name: 'd', cross: true, paint: 'white', hw: 0.1, off: 0.25, dash: [1, 1], wear: 1.3 },
  { name: 'd1', paint: 'white', hw: 0.055, off: 0.15, dash: [0.5, 0.5], wear: 1.3 },
  { name: 'e', paint: 'white', hw: 0.075, dash: [2.75, 2.75] },
  { name: 'f', paint: 'white', hw: 0.075 },
  { name: 'g', paint: 'yellow', hw: 0.075, wear: 0.8 },
  { name: 'h', paint: 'white', hw: 0.055, off: 0.1 },
  { name: 'i', paint: 'yellow', hw: 0.055, off: 0.1, wear: 0.75 },
  { name: 'j', paint: 'white', hw: 0.15 },
  { name: 'stop', cross: true, paint: 'white', hw: 0.15, wear: 1.35 },
  { name: 'thin', cross: true, paint: 'white', hw: 0.075, wear: 1.3 },
  { name: 'k', paint: 'white', hw: 0.075, zig: [0.25, 4] },
  { name: 'l', paint: 'yellow', hw: 0.15 },
  { name: 'yTick', paint: 'yellow', hw: 0.1, wear: 1.3 },
  { name: 'yLine', paint: 'yellow', hw: 0.1 },
  { name: 'yDash', paint: 'yellow', hw: 0.07, dash: [1, 1] },
  { name: 'yGuide', paint: 'yellow', hw: 0.15, dash: [1, 1], wear: 1.2 },
  { name: 'm', paint: 'white', hw: 0.1 },
  { name: 'boxSide', paint: 'yellow', hw: 0.225, wear: 1.2 },
  { name: 'boxSmall', paint: 'yellow', hw: 0.12, wear: 1.2 },
  { name: 'boxDiag', cross: true, paint: 'yellow', hw: 0.1, wear: 1.4 },
  { name: 'o', paint: 'yellow', hw: 0.055, zig: [0.15, 1.5], wear: 0.8 },
  { name: 'p', paint: 'yellow', hw: 0.055, off: 0.15, zig: [0.15, 1.5], wear: 0.8 },
  { name: 'q', paint: 'yellow', hw: 0.15, red: 0.075 },
  { name: 'q6', paint: 'yellow', hw: 0.06, red: 0.075, dash: [1, 1] },
  { name: 'q7', paint: 'yellow', hw: 0.15, red: 0.075, dash: [1, 1], wear: 1.2 },
  { name: 'rLine', paint: 'red', hw: 0.15 },
  { name: 'rDash', paint: 'red', hw: 0.1, dash: [1, 1] },
  { name: 'rTick', paint: 'red', hw: 0.1, wear: 1.3 },
  { name: 'zebra', cross: true, paint: 'white', hw: 0.3, wear: 1.25 },
  { name: 'chev', paint: 'white', hw: 0.1 },
  { name: 'chevX', paint: 'white', hw: 0.3 },
  { name: 'hatch', paint: 'white', hw: 0.1, wear: 1.1 },
  { name: 'zz', paint: 'yellow', hw: 0.055, wear: 0.6 },
  { name: 'zz2', paint: 'yellow', hw: 0.055, off: 0.13, wear: 0.6 },
  { name: 'zzW', paint: 'white', hw: 0.075, wear: 0.7 },
  // the red and yellow dashes photographed on Fullerton Road
  { name: 'q6w', paint: 'yellow', hw: 0.05, red: 0.06, dash: [1.5, 1], wear: 0.8 },
  // kerbside parking bays; the yellow arm along the road is broader and carries the lot number
  { name: 'bayY', paint: 'yellow', hw: 0.05, wear: 1 },
  { name: 'bayArm', paint: 'yellow', hw: 0.085, wear: 0.9 },
  { name: 'bayW', paint: 'white', hw: 0.06, wear: 1 },
  // faint hatching and lettering worn by buses
  { name: 'hatchFaint', paint: 'white', hw: 0.05, wear: 1.3, fade: 0.55 },
  { name: 'decalWorn', paint: 'yellow', hw: 0, decal: true, wear: 1.6, fade: 0.3 },
];

export const STYLES: readonly Style[] = LIST;
export const STYLE: Record<string, number> = Object.fromEntries(LIST.map((s, i) => [s.name, i]));
export const RED_GAP = 0.08;

/** Half extent of the painted band around the strip centre. */
export function extent(id: number): number {
  const s = LIST[id];
  return (s.off ?? 0) + s.hw + (s.red ? RED_GAP + s.red * 2 : 0) + (s.zig ? s.zig[0] : 0);
}
export const decalStyle = (p: Paint) => (p === 'white' ? 0 : p === 'yellow' ? 1 : 2);

// ---- atlas layout (pixels, origin top-left)
export const ATLAS = 1024;
export const ARROWS = ['through', 'left', 'right', 'left+through', 'through+right', 'left+right', 'left+through+right', 'mergeLeft', 'mergeRight', 'uturn', 'slightLeft', 'slightRight'] as const;
export type ArrowKind = (typeof ARROWS)[number];
export type Glyph = ArrowKind | 'giveWay' | 'tooth' | 'solid';
export const SYMBOLS: Glyph[] = [...ARROWS, 'giveWay', 'tooth', 'solid'];
/** Symbol cells are 128x256 px and map to SYMBOL_W x SYMBOL_L metres, with padding inside. */
export const SYM_CW = 128, SYM_CH = 256, SYM_PAD = 10;
export const SYMBOL_W = 1.8, SYMBOL_L = 6.0;
export const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:-';
export const CH_CW = 64, CH_CH = 128, CH_PAD = 8, CH_Y = 512;

export interface Cell { x: number; y: number; w: number; h: number; pad: number }
export function cellOf(g: string): Cell | null {
  const i = SYMBOLS.indexOf(g as Glyph);
  if (i >= 0) return { x: (i % 8) * SYM_CW, y: Math.floor(i / 8) * SYM_CH, w: SYM_CW, h: SYM_CH, pad: SYM_PAD };
  const k = CHARS.indexOf(g);
  if (g.length !== 1 || k < 0) return null;
  return { x: (k % 16) * CH_CW, y: CH_Y + Math.floor(k / 16) * CH_CH, w: CH_CW, h: CH_CH, pad: CH_PAD };
}
