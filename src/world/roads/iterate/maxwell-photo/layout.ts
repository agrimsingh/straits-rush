// Where the streetscape stands. Side +1 is left; `at` is metres outside the corridor edge.
// Planting follows the corridor planting survey (cs-07, cs-08, cs-16); furniture follows the LTA survey and street photos.
// The race corridor is wider than the real carriageways, so each verge is laid just outside it.
import type { Tile } from './atlas';
import type { BedKind } from './plants';

export const SPANS: [number, number][] = [[900, 1200], [2175, 2300]];
type Side = 1 | -1;
type Run = [number, number, Side];

export type Ground = 'mulch' | 'grass' | 'sparse' | 'brick' | 'tiles' | 'concrete' | 'paving';

/** One layer of a verge: from `w0` to `w1` metres behind its front. */
export interface Layer {
  w0: number; w1: number; h: number;
  /** Kinds taken in turn along the layer. */
  kinds: BedKind[];
  /** Length of each block and the gap after it; omitted for a continuous row. */
  len?: [number, number]; gap?: [number, number];
}

export interface Verge {
  s0: number; s1: number; side: Side;
  at?: number; depth: number;
  ground: Ground;
  /** Height of the soil above the route. */
  rise?: number;
  layers: Layer[];
  /** Footway behind the verge: surface and width. */
  walk?: [Ground, number];
  /** May stand on ground the city marks as carriageway. */
  overRoad?: boolean;
  /** Concrete edging along the front, for verges set back from the edge. */
  edged?: boolean;
  /** Taper both ends into a rounded nose. */
  taper?: number;
  /** Keep the planting's full height in front of spectators. */
  full?: boolean;
}

const MAXWELL: Layer[] = [
  { w0: 0.1, w1: 1.0, h: 0.42, kinds: ['cover'], len: [6, 10], gap: [0.3, 0.8] },
  { w0: 1.0, w1: 2.4, h: 0.95, kinds: ['block', 'loose', 'red', 'block', 'ixora', 'block', 'cover', 'loose'], len: [2.4, 4.2], gap: [0.4, 0.9] },
  { w0: 2.5, w1: 3.7, h: 1.3, kinds: ['loose', 'mixed', 'clip', 'red', 'loose'], len: [3, 6], gap: [0.8, 2] },
];
const URA: Layer[] = [
  { w0: 0.1, w1: 0.8, h: 0.38, kinds: ['cover'] },
  { w0: 0.85, w1: 2.2, h: 0.9, kinds: ['block', 'red', 'block', 'ixora', 'loose', 'block'], len: [3, 5], gap: [0.4, 0.9] },
];

/** The grass island of Banda Street with its concrete path, laid outside the arcade branch. */
export const BANDA = { s0: 919, s1: 952, depth: 5.6 };
/** The bare concrete divider right of Maxwell Road, following the outer edge past the arcade merge. */
export const DIVIDER = { s0: 1096, s1: 1136, width: 1.5, hedge: 1129 };

export const VERGES: Verge[] = [
  // The hedged end of the island, in the wedge between the route and the arcade.
  { s0: 958, s1: 1000, side: 1, depth: 4.6, ground: 'grass', taper: 5, walk: ['concrete', 1.6], layers: [
    { w0: 0.3, w1: 2.1, h: 0.9, kinds: ['ixora', 'clip', 'ixora'], len: [9, 14], gap: [2.5, 4] },
    { w0: 2.8, w1: 4.2, h: 0.85, kinds: ['clip', 'loose'], len: [6, 10], gap: [4, 7] },
  ] },
  // The long clipped hedge beyond the service road, on the outside of the sweep.
  { s0: 1031, s1: 1044, side: -1, depth: 1.6, ground: 'mulch', overRoad: true, taper: 2, walk: ['brick', 3], layers: [{ w0: 0.1, w1: 1.5, h: 0.8, kinds: ['clip'] }] },
  { s0: 1004, s1: 1044, side: 1, depth: 2.4, ground: 'mulch', taper: 3, layers: [
    { w0: 0.1, w1: 0.8, h: 0.4, kinds: ['cover'] },
    { w0: 0.85, w1: 2.2, h: 0.85, kinds: ['clip', 'ixora'], len: [5, 9], gap: [1, 2] },
  ] },
  // Planted island on the left of the junction.
  { s0: 1063, s1: 1076, side: 1, depth: 5.4, ground: 'mulch', overRoad: true, taper: 2, rise: 0.3, full: true, layers: [
    { w0: 0.1, w1: 1.1, h: 0.7, kinds: ['ixora'] },
    { w0: 1.1, w1: 3.0, h: 1.05, kinds: ['bloom', 'ixora'], len: [4, 6], gap: [0.3, 0.5] },
    { w0: 3.0, w1: 5.2, h: 1.1, kinds: ['loose', 'red'], len: [3, 5], gap: [0.4, 0.8] },
  ] },
  // Curved flowering bed on red paving at the right-hand corner.
  { s0: 1058, s1: 1071, side: -1, at: 0.5, depth: 1.6, ground: 'mulch', overRoad: true, taper: 3.5, rise: 0.4, edged: true, full: true, layers: [{ w0: 0.12, w1: 1.5, h: 0.74, kinds: ['bloom'] }] },
  // Maxwell Road, in front of the food centre.
  { s0: 1084, s1: 1157, side: 1, depth: 3.9, ground: 'mulch', layers: MAXWELL, walk: ['brick', 2.0] },
  { s0: 1086, s1: 1154, side: 1, at: 6.3, depth: 3.4, ground: 'mulch', rise: 0.3, edged: true, layers: [
    { w0: 0.2, w1: 1.5, h: 1.0, kinds: ['mixed', 'loose', 'ixora', 'red'], len: [4, 7], gap: [1, 2.5] },
    { w0: 1.6, w1: 3.2, h: 1.5, kinds: ['loose', 'broad', 'clip'], len: [5, 9], gap: [1.5, 3] },
  ] },
  // Past Kadayanallur Street.
  { s0: 1179, s1: 1200, side: 1, depth: 2.4, ground: 'mulch', layers: URA, walk: ['concrete', 1.6] },
  { s0: 1182, s1: 1200, side: -1, at: 4.6, depth: 1.4, ground: 'mulch', overRoad: true, edged: true, rise: 0.25, layers: [{ w0: 0.15, w1: 1.25, h: 0.65, kinds: ['loose'] }] },

  // Cross Street: wide low planting before City House.
  { s0: 2231, s1: 2294, side: 1, depth: 3.4, ground: 'sparse', walk: ['concrete', 1.6], layers: [
    { w0: 0.1, w1: 1.2, h: 0.5, kinds: ['cover'], len: [7, 12], gap: [0.5, 1.2] },
    { w0: 1.25, w1: 3.2, h: 0.8, kinds: ['clip', 'cover', 'clip', 'loose'], len: [5, 9], gap: [0.6, 1.4] },
  ] },
  { s0: 2234, s1: 2262, side: 1, at: 5.6, depth: 2.6, ground: 'mulch', rise: 0.3, edged: true, layers: [
    { w0: 0.2, w1: 2.4, h: 0.9, kinds: ['clip', 'loose'], len: [6, 10], gap: [1, 2] },
  ] },
  // Broad-leaved shrubs with orange flowers before CapitaGreen.
  { s0: 2234, s1: 2293, side: -1, depth: 2.8, ground: 'mulch', layers: [
    { w0: 0.1, w1: 0.8, h: 0.45, kinds: ['cover'], len: [5, 9], gap: [0.8, 2] },
    { w0: 0.85, w1: 2.7, h: 1.3, kinds: ['broad', 'broad', 'mixed'], len: [5, 9], gap: [0.6, 1.2] },
  ] },
];

/** Paved footways: [s0, s1, side, at, width, surface, tactile strip]. */
export const WALKS: [number, number, Side, number, number, Ground, boolean?][] = [
  [1052, 1073, -1, 0.3, 7, 'tiles', true],
  [1157, 1167, 1, 0.3, 6, 'brick', true],
  [1177, 1179.5, 1, 0.3, 4, 'brick', true],
  [2225, 2231, 1, 0.3, 5, 'paving', true],
  [2228, 2235, -1, 0.3, 5, 'paving', true],
];

/** Stretches whose kit railing this streetscape takes over. */
export const EDGES: Run[] = [[1063, 1200, 1], [1050, 1074, -1], [1115, 1200, -1], [2225, 2296, 1], [2227, 2296, -1]];
/** Where `walled` keeps a railing regardless of spectators: corners, crossings and the divider. */
export const GUARDED: Run[] = [[1063, 1098, 1], [1156, 1180, 1], [1050, 1074, -1], [1115, 1200, -1], [2225, 2231, 1], [2227, 2235, -1]];
/** Where derived onlookers gather: [s0, s1, side, metres out]. */
export const WATCHED: [number, number, Side, number][] = [[1055, 1077, -1, 2.4], [1062, 1077, 1, 6.2], [1084, 1093, 1, 2.6], [1188, 1205, 1, 3.1], [1198, 1208, -1, 3.2], [2210, 2224, 1, 3.3]];

/** Rows of bollards: [s0, s1, side, at]. */
export const BOLLARDS: [number, number, Side, number][] = [
  [1158, 1166, 1, 0.9], [2227.5, 2231, 1, 1.3],
];
/** Short green railings set back from the edge: [s0, s1, side, at]. */
export const RAILS: [number, number, Side, number][] = [[1158, 1162, 1, 4.5]];

export type PropKind = 'cab' | 'dir' | 'name' | 'disc' | 'park';
export interface Prop { kind: PropKind; s: number; side: Side; at: number; tile?: Tile; above?: Tile; turn?: number }
export const PROPS: Prop[] = [
  { kind: 'park', s: 964, side: 1, at: 1.2, turn: 1 },
  { kind: 'name', s: 968, side: 1, at: 1.4, tile: 'n_banda', turn: 1 },
  { kind: 'disc', s: 1040, side: 1, at: 1.2, tile: 'keepleft', turn: 1 },
  { kind: 'name', s: 1072, side: 1, at: 1.2, tile: 'n_maxwell', turn: 1 },
  { kind: 'name', s: 1088, side: 1, at: 1.6, tile: 'n_maxwell', turn: 1 },
  { kind: 'disc', s: 1131, side: 1, at: 1.2, tile: 'nowalk', above: 'weight', turn: 1 },
  { kind: 'disc', s: 1155, side: 1, at: 1.4, tile: 'noentry', turn: 1 },
  { kind: 'dir', s: 1160, side: 1, at: 2.6, turn: 1 },
  { kind: 'name', s: 1164, side: 1, at: 1.8, tile: 'n_kada', turn: 1 },
  { kind: 'disc', s: 1172, side: -1, at: 1.0, tile: 'turnleft', turn: 1 },
  { kind: 'name', s: 2239, side: -1, at: 1.2, tile: 'n_robin', turn: 1 },
  { kind: 'cab', s: 2233.5, side: -1, at: 3.0, tile: 'cab1', turn: 0.7 },
  { kind: 'name', s: 2236, side: 1, at: 1.4, tile: 'n_cross', turn: 1 },
];

/** Young trees: [s0, s1, side, at, spacing, species, height, staked]. */
export const TREES: [number, number, Side, number, number, string, number, boolean][] = [
  [976, 998, 1, 2.6, 10, 'young-street-tree', 6, false],
  [1108, 1152, 1, 2.6, 11, 'young-street-tree', 5.5, true],
  [1040, 1040, 1, 1.6, 10, 'young-street-tree', 6, false],
];
