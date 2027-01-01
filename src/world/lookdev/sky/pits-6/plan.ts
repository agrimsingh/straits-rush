// Proportions and colours read off photographs of the pit building and its paddock.
// Only measurements are kept; every surface is generated from them.

import type { P2, RGB } from './mesh';

export const BUILDINGS = ['w49890775', 'w452647613', 'w452647616'];

/** Main range, in the building frame. */
export const MAIN = {
  length: 259,
  /** Depth from the pit-lane face to the paddock face. */
  depth: 27,
  /** Floor levels: ground, first and second hospitality floors, eave. */
  floors: [0, 5.4, 10.3, 15.0],
  /** Roof height over the pit-lane fascia. */
  ridge: 18.4,
  bay: 6.6,
  /** Stair and plant cores that split the range into four blocks: [from, to]. */
  cores: [[0, 7], [61, 71], [125, 135], [189, 199], [251, 259]] as P2[],
};

/** Race-control end beyond the main range. */
export const END = { from: 259, to: 328, front: -3, back: 20, floor: 10.0, top: 20.6 };

/** The two surveyed sheds in the paddock: centre, length, width, turn. */
export const SHEDS = {
  hall: { u: 244.3, v: 69, len: 45.4, wid: 14.1, ang: -Math.atan2(44.8, 7.5) },
  lodge: { u0: 197.6, u1: 226.6, v0: 40.9, v1: 51.8 },
};

/** Paddock compound between the service roads. Trees inside it make way for the race-week structures. */
export const CLEAR: P2[] = [[12, 28], [262, 24], [262, 46], [250, 96], [200, 93], [120, 87], [14, 81]];
/** Open lot between the compound and the Flyer, used for the race-week club. */
export const LOT: P2[] = [[264, 50], [300, 50], [312, 72], [310, 122], [296, 132], [262, 112]];

/** Yard floodlight masts: [u, v, height]. */
export const MASTS: [number, number, number][] = [
  [40, 61, 18], [69, 41, 19], [103, 64, 18], [131, 41, 19], [146, 72, 19], [188, 70, 19], [230, 66, 18], [272, 48, 20],
];

export const COL = {
  white: [0.72, 0.73, 0.72] as RGB,
  pale: [0.56, 0.57, 0.57] as RGB,
  grey: [0.3, 0.31, 0.32] as RGB,
  core: [0.2, 0.2, 0.21] as RGB,
  dark: [0.045, 0.047, 0.052] as RGB,
  steel: [0.16, 0.17, 0.18] as RGB,
  roof: [0.3, 0.42, 0.33] as RGB,
  teal: [0.16, 0.42, 0.36] as RGB,
  fabric: [0.78, 0.78, 0.76] as RGB,
  asphalt: [0.11, 0.11, 0.112] as RGB,
  apron: [0.3, 0.295, 0.285] as RGB,
  leaf: [0.05, 0.1, 0.035] as RGB,
};

/** Invented team colours for hospitality units. */
export const TEAMS: RGB[] = [
  [0.5, 0.05, 0.04], [0.04, 0.28, 0.27], [0.6, 0.22, 0.04], [0.05, 0.09, 0.28], [0.04, 0.2, 0.11],
  [0.12, 0.28, 0.5], [0.55, 0.55, 0.55], [0.4, 0.1, 0.24], [0.55, 0.42, 0.06], [0.12, 0.12, 0.13],
];

/** Generic wording only. Each entry fills one row of the lettering layer. */
export const WORDS = ['PADDOCK CLUB', 'SINGAPORE', 'HOSPITALITY', 'RACE CONTROL', 'PIT LANE', 'LOUNGE', 'MEDIA CENTRE', 'GRAND PRIX'];
export const WORD = { club: 0, city: 1, hospitality: 2, control: 3, pit: 4, lounge: 5, media: 6, gp: 7 } as const;
/** Width over height of one lettering row. */
export const ROW = 8;

export interface Look {
  /** Gain on all night light. */
  gain: number;
  /** Garage interiors, suites, yard floods, marquee glow. */
  garage: number; suite: number; flood: number; tent: number;
  /** Faint sky and bounce light that keeps unlit surfaces readable. */
  fill: number;
  /** Share of garages standing open. */
  open: number;
  /** Soft limit that holds bright areas out of the bloom. */
  knee: number;
  /** Whether race-week hospitality units fill the compound. */
  units: number;
}

const BASE: Look = { gain: 1, garage: 1, suite: 1, flood: 1, tent: 1, fill: 1, open: 0.7, knee: 0.6, units: 1 };
export const LOOKS: Record<string, Look> = { '1': BASE, '2': { ...BASE, gain: 1.4, suite: 1.25, tent: 1.1, knee: 0.45 } };
export const DEFAULT_LOOK = '1';
