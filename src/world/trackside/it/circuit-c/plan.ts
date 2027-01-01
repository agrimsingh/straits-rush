// Edge layout of each stretch, read from the photographs matched to it.

export type Kind =
  | 'boards' // precast blocks faced with sponsor boards
  | 'plain' // bare precast blocks
  | 'impact' // energy-absorbing blocks in front of the wall
  | 'parapet' // pale bridge parapet with a two-bar rail
  | 'guard' // steel guard rail over a black-and-white kerb, solid wall behind
  | 'median'; // black-and-white kerb, planted strip, dark railing and a solid wall

export interface Run {
  s0: number; s1: number; side: 1 | -1 | 0; kind: Kind; fence?: boolean;
  /** Sponsor boards on the wall face. */
  boards?: number[];
  /** Banners on the fence; only where nobody stands behind. */
  hang?: number[];
  /** Framed hoarding behind the fence. */
  back?: boolean;
  /** Planting colour on medians. */
  leaf?: number;
  /** Alternate red and grey impact blocks. */
  banded?: boolean;
  /** Lower banners on the fence. */
  low?: boolean;
}
export interface Stretch {
  id: string; s0: number; s1: number;
  /** Whose geometry stands here now. */
  host: 'kit' | 'trace';
  /** Side carrying the lighting truss along the stretch: [from, side]. */
  truss: [number, number][];
  /** Level of light on a wall facing the floods. */
  gain: number;
  /** Photos the layout follows. */
  refs: string[];
  runs: Run[];
  /** Keep the host's own corner and braking boards, and its wall line. */
  hostCues?: boolean;
}

// Boards: 0 blue, 1 navy, 2 red, 3 green, 4 white/red, 5 black, 6 yellow, 7 white/blue, 8 teal, 9 charcoal, 10 burgundy, 11 steel blue.
const FULLERTON = { id: 'fullerton', s0: 1037, s1: 1293, host: 'trace', truss: [[0, 1]], gain: 1.45, refs: ['mapillary-1614799753742227', 'commons-7845535', 'mapillary-1110855958668626', 'commons-7845616'] } as const;
const PLAZA = { id: 'plaza', s0: 1990, s1: 2690, host: 'kit', truss: [[0, 1], [2085, -1], [2154, 1], [2404, -1], [2533, -1], [2600, 1]], gain: 1.1, refs: ['commons-6249574', 'commons-176602986', 'commons-136670757', 'kartaview-1881239673-f34', 'mapillary-1169565402274754'] } as const;
const BRIDGE = { id: 'bridge', s0: 3184, s1: 3540, host: 'kit', truss: [[0, -1]], gain: 1.1, refs: ['kartaview-1881596281', 'kartaview-1881572841-f358', 'kartaview-1881350153-f92', 'commons-137663639'] } as const;
const at = (b: { id: string; s0: number; s1: number; host: 'kit' | 'trace'; truss: readonly (readonly [number, number])[]; gain: number; refs: readonly string[] }, runs: Run[]): Stretch =>
  ({ ...b, truss: b.truss.map(([s, k]) => [s, k]), refs: [...b.refs], runs });

const LEAF = 0xffffff, RED_LEAF = 0xffa898;

/** The stretches dressed for race week. */
const RACE: Stretch[] = [
  at(FULLERTON, [
    { s0: 1037, s1: 1110, side: 1, kind: 'boards', fence: true, boards: [11] },
    { s0: 1110, s1: 1172, side: 1, kind: 'guard', fence: true },
    { s0: 1172, s1: 1293, side: 1, kind: 'boards', fence: true, boards: [3, 5] },
    { s0: 1037, s1: 1236, side: -1, kind: 'median', fence: true, boards: [1, 9], leaf: LEAF },
    { s0: 1236, s1: 1293, side: -1, kind: 'impact', fence: true, boards: [10] },
  ]),
  at(PLAZA, [
    { s0: 1990, s1: 2084, side: 0, kind: 'boards', fence: true, boards: [0, 5] },
    { s0: 2084, s1: 2156, side: 1, kind: 'impact', fence: true, boards: [1] },
    { s0: 2084, s1: 2160, side: -1, kind: 'boards', fence: true, boards: [10] },
    { s0: 2156, s1: 2268, side: 1, kind: 'boards', fence: true, boards: [0, 11] },
    { s0: 2160, s1: 2204, side: -1, kind: 'impact', fence: true, boards: [1], hang: [1], back: true },
    { s0: 2204, s1: 2268, side: -1, kind: 'impact', fence: true, boards: [3, 1], hang: [3, 1], back: true },
    { s0: 2268, s1: 2300, side: -1, kind: 'impact', fence: true, boards: [1], hang: [1], back: true },
    { s0: 2268, s1: 2365, side: 1, kind: 'boards', fence: true, boards: [9, 6] },
    { s0: 2300, s1: 2365, side: -1, kind: 'boards', fence: true, boards: [3], hang: [3], back: true },
    { s0: 2365, s1: 2410, side: 0, kind: 'boards', fence: true, boards: [10, 5] },
    { s0: 2410, s1: 2512, side: 1, kind: 'impact', fence: true, boards: [0] },
    { s0: 2410, s1: 2536, side: -1, kind: 'boards', fence: true, boards: [8], hang: [8] },
    { s0: 2512, s1: 2596, side: 1, kind: 'boards', fence: true, boards: [5] },
    { s0: 2536, s1: 2596, side: -1, kind: 'impact', fence: true, boards: [11] },
    { s0: 2596, s1: 2690, side: 0, kind: 'boards', fence: true, boards: [0, 9] },
  ]),
  at(BRIDGE, [{ s0: 3184, s1: 3540, side: 0, kind: 'parapet', fence: true, boards: [11, 9] }]),
];

/** The everyday road kept in front of the race wall. */
const STREET: Stretch[] = [
  { ...at(FULLERTON, [
    { s0: 1037, s1: 1072, side: 1, kind: 'plain', fence: true, boards: [11] },
    { s0: 1072, s1: 1172, side: 1, kind: 'guard', fence: true },
    { s0: 1172, s1: 1293, side: 1, kind: 'plain', fence: true, boards: [7, 11, 10] },
    { s0: 1037, s1: 1236, side: -1, kind: 'plain', fence: true, boards: [8, 7, 11] },
    { s0: 1236, s1: 1293, side: -1, kind: 'impact', fence: true, banded: true },
  ]), hostCues: true },
  at(PLAZA, [
    { s0: 1990, s1: 2084, side: 1, kind: 'boards', fence: true, boards: [11, 7] },
    { s0: 1990, s1: 2084, side: -1, kind: 'boards', fence: true, boards: [8, 9] },
    { s0: 2084, s1: 2156, side: 1, kind: 'impact', fence: true, boards: [1] },
    { s0: 2084, s1: 2160, side: -1, kind: 'boards', fence: true, boards: [5] },
    { s0: 2156, s1: 2268, side: 1, kind: 'boards', fence: true, boards: [11, 8] },
    { s0: 2160, s1: 2268, side: -1, kind: 'impact', fence: true, boards: [9], hang: [4, 7] },
    { s0: 2268, s1: 2365, side: 1, kind: 'boards', fence: true, boards: [10, 11] },
    { s0: 2268, s1: 2300, side: -1, kind: 'impact', fence: true, boards: [9], hang: [7, 4] },
    { s0: 2300, s1: 2365, side: -1, kind: 'plain', fence: true, boards: [3], hang: [4, 7], low: true },
    { s0: 2365, s1: 2410, side: 0, kind: 'boards', fence: true, boards: [10, 7] },
    { s0: 2410, s1: 2512, side: 1, kind: 'impact', fence: true, boards: [11], banded: true },
    { s0: 2410, s1: 2536, side: -1, kind: 'boards', fence: true, boards: [8, 11] },
    { s0: 2512, s1: 2596, side: 1, kind: 'boards', fence: true, boards: [7, 1] },
    { s0: 2536, s1: 2596, side: -1, kind: 'impact', fence: true, boards: [9], banded: true },
    { s0: 2596, s1: 2690, side: 0, kind: 'boards', fence: true, boards: [11, 7] },
  ]),
  at(BRIDGE, [{ s0: 3184, s1: 3540, side: 0, kind: 'parapet', fence: true, boards: [11, 8] }]),
];

export const VARIANTS: Record<string, Stretch[]> = { street: STREET, race: RACE };
export const DEFAULT = 'open';
/** Layouts that add the surveyed stretches. */
export const LAPS = ['lap', 'open'];
