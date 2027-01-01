// What each stretch of the opening kilometre of skyline-glide carries, read from photographs of the street.

export const SYSTEM = 'it-edgeday';
export const ASSET = 'tracks/it-edgeday/kit2.webp';
export const S0 = 0, S1 = 1020;
/** Corners where the corner set pieces stand behind the barrier line. */
export const SETS = [568, 758];
export const VARIANTS = ['railed', 'low'] as const;
export type Variant = (typeof VARIANTS)[number];
export const DEFAULT: Variant = 'railed';

export type Kind = 'wall' | 'tyres' | 'bars' | 'tube' | 'crowd' | 'sill';

/** Treatment of one side of a stretch. */
export interface Side {
  kind: Kind;
  /** Colour of the steel; white is bare galvanised. */
  col: number;
  /** Height of the top rail. */
  top: number;
  /** Atlas cells of the plinth. */
  skins: number[];
}
export interface Stretch { id: string; s0: number; s1: number; L: Side; R: Side }

export interface Look {
  plan: Stretch[];
  /** Spectators, in fours per 10 m, from which crowd barriers replace the stretch's edge. */
  crowd: number;
  /** Metres of precast wall before and after the outside of each corner. */
  lead: number; tail: number;
  /** Share of corner wall units that carry a board. */
  cover: number;
  /** Tyre walls where cars strike hardest; otherwise precast throughout. */
  tyres: boolean;
  /** Catch fence height round the corners. */
  fence: number;
  /** One small chevron every few metres, or fewer three-arrow boards. */
  single: boolean;
}

const PALE = [8, 10, 12, 13], GREY = [10, 13, 14, 11];
const GALV = 0xffffff, GREEN = 0x2c4a36, CHAR = 0x4a4e52;
const side = (kind: Kind, col: number, top: number, skins = PALE): Side => ({ kind, col, top, skins });
export const BOARDS = [0, 1, 2, 3, 4, 5, 6, 7];
export const WALLS: [number, number][] = [[8, 0xbcbab4], [12, 0xb8b6b0], [9, 0xbab8b2], [10, 0xb4b2ac]];

export const PLANS: Record<Variant, Look> = {
  // Open railings the length of each street, in the steel each street uses, and pale precast at the corners.
  railed: {
    crowd: 6, lead: 24, tail: 6, cover: 0.25, tyres: false, fence: 3.0, single: false,
    plan: [
      // Shenton Way: slim steel rails before the planted kerbs.
      { id: 'shenton', s0: 0, s1: 295, L: side('tube', GALV, 1.0), R: side('tube', GALV, 1.0) },
      // Park Street: the dark green railing of its median on the right.
      { id: 'park', s0: 295, s1: 570, L: side('tube', GALV, 1.0, GREY), R: side('bars', GREEN, 1.1, GREY) },
      // Straits View and Commerce Street: lower rails along hedges and lawn.
      { id: 'straits', s0: 570, s1: 760, L: side('bars', GREEN, 0.95), R: side('tube', CHAR, 0.85) },
      { id: 'commerce', s0: 760, s1: 1020, L: side('bars', GREEN, 1.0), R: side('tube', GALV, 0.95) },
    ],
  },
  // Low edges that leave the planting open, crowd barriers before spectators and tyre walls at the corners.
  low: {
    crowd: 4, lead: 14, tail: 2, cover: 0.3, tyres: true, fence: 2.8, single: true,
    plan: [
      { id: 'shenton', s0: 0, s1: 295, L: side('sill', GALV, 0.65), R: side('sill', GALV, 0.65) },
      { id: 'park', s0: 295, s1: 570, L: side('sill', GALV, 0.65, GREY), R: side('bars', GREEN, 1.0, GREY) },
      { id: 'straits', s0: 570, s1: 760, L: side('sill', GREEN, 0.65), R: side('sill', CHAR, 0.62) },
      { id: 'commerce', s0: 760, s1: 1020, L: side('sill', GREEN, 0.68), R: side('sill', GALV, 0.65) },
    ],
  },
};

/** Spectators counted beside each 10 m of edge, in fours, capped at 9. */
const CROWD = [
  '01795446666774412040122000668612106710024102010200121210630121100102025420359400221001101256394914562526',
  '03994246446990131001102101496405999210102010101101142313794000000000000000078201432020221148379861232792',
];
export const crowdAt = (s: number, sd: number) => Number(CROWD[sd > 0 ? 0 : 1]![Math.max(0, Math.floor(s / 10))] ?? 0);
