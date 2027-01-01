// Marking layouts read from photographs of particular stretches, where the survey is older or silent.
// Keyed by the first geo id of an edge; stations are metres along it.
import { BAY_SITES } from './sites-bay';
import type { ArrowKind } from './styles';
import { ROUTE_SITES } from './sites-routes';

/** Paint along one kerb. */
export type KerbLine = 'none' | 'doubleYellow' | 'yellow' | 'white' | 'wideWhite';

export interface PaintSite {
  /** lane paint starts here, ahead of the usual trim */
  from?: number;
  /** before `until` the kerb lane is a bus stop zone edged by a worn yellow line; the bus lane begins after it */
  stopZone?: { until: number; legend?: number; hatch?: [number, number, number, number] };
  /** lanes run straight between two world points [x0, z0, x1, z1] on the centreline, easing back over `ease` metres after the second */
  straight?: { axis: [number, number, number, number]; ease?: number; shift?: number };
  /** yellow box across the lanes right of the kerb lane */
  box?: [number, number];
  /** lanes covered by `box`, [first, end) counted from the left */
  boxLanes?: [number, number];
  /** stretches with a continuous bus line */
  solid?: [number, number];
  /** station of the BUS legend */
  busText?: number;
  /** bus lane type of the forward lanes */
  bus?: 'none' | 'full' | 'part';
  /** stretches with a broken bus line; with `solid` they replace the whole surveyed pattern */
  broken?: [number, number][];
  /** transverse ticks inside the continuous bus lane */
  ticks?: boolean;
  /** lane count of a one-way edge, spread over the same width */
  lanes?: number;
  /** kerb paint on the left and right of the edge */
  left?: KerbLine;
  right?: KerbLine;
  /** yellow zigzags [s0, s1, side, double], replacing the surveyed ones */
  zigs?: [number, number, 1 | -1, boolean][];
  /** zigzags with one-metre legs, held off the kerb */
  crispZig?: boolean;
  /** stations of mapped crossings that lie on another street */
  noXing?: number[];
  /** continuous centre line */
  solidCentre?: boolean;
  /** continuous lane dividers [s0, s1, boundary counted from the left, double] */
  dividers?: [number, number, number, boolean][];
  /** rows of symbols across the forward lanes, leftmost first; null leaves a lane bare */
  rows?: [number, (ArrowKind | 'SLOW' | null)[]][];
}

/** One straight line through the bend where Shenton Way leaves Prince Edward Road. */
const SHENTON_AXIS: [number, number, number, number] = [-615.2, 885.5, -628.6, 907];

const ALL: [number, number] = [0, 1e3];

export const PAINT_SITES: Record<string, PaintSite> = {
  ...BAY_SITES,
  // Shenton Way leaving Prince Edward Road: bus stop zone, box and tapering kerb hatching
  'w173791999:0': { from: 9, straight: { axis: SHENTON_AXIS, shift: 0.5 }, stopZone: { until: 1e3, legend: 14, hatch: [9, 1e3, 0.7, 0.5] }, box: [9, 24] },
  'w633270302:0': { straight: { axis: SHENTON_AXIS, ease: 30, shift: -1.1 }, stopZone: { until: 36, hatch: [0, 11, 0.5, 0.1] } },
  // Esplanade Drive southbound onto Esplanade Bridge
  'w21998987:0': { solid: [72, 1e3] },
  'w635390734:0': { solid: ALL, busText: 21, ticks: true },
  'w1313321640:0': { solid: ALL, ticks: true, left: 'doubleYellow' },
  'w35037537:0': { solid: [0, 6], broken: [[6, 1e3]], left: 'doubleYellow' },
  // South Bridge Road from Cross Street to Smith Street
  'w21998983:0': { solid: [20, 1e3], broken: [[0, 20]], left: 'doubleYellow', right: 'doubleYellow' },
  'w747280760:0': { solid: ALL, broken: [], left: 'doubleYellow', right: 'doubleYellow', zigs: [] },
  // the mapped zebra crosses the side street
  'w829515509:0': { solid: [32, 1e3], broken: [[0, 32]], busText: 24, noXing: [22.9], left: 'doubleYellow', right: 'doubleYellow', zigs: [] },
  'w477930090:1': { bus: 'part', solid: ALL, broken: [], left: 'doubleYellow', right: 'doubleYellow' },
  // Robinson Road past Boon Tat Street
  'w479529432:0': { bus: 'full', solid: ALL, broken: [], ticks: true },
  // Shenton Way past Maxwell Road
  'w747041623:0': { solid: ALL, broken: [], ticks: true },
  // Merchant Road before the slip road
  'w651173807:0': { rows: [[50, ['through', 'through', 'through']]] },
  // Raffles Avenue
  'w764062389:0': { right: 'doubleYellow', zigs: [] },
  'w633311062:0': { right: 'doubleYellow', zigs: [] },
  'w479565612:0': { box: [37, 48] },
  // Raffles Boulevard
  'w383365019:0': { lanes: 4 },
  // Bayfront Avenue
  'w687958770:1': { right: 'white', zigs: [[0, 100, 1, true]], dividers: [[115, 135, 1, true]] },
  'w627708719:0': { left: 'yellow' },
  'w160588639:0': { left: 'doubleYellow', right: 'white', rows: [[315, ['SLOW', 'SLOW', 'SLOW']]] },
  // South Canal Road
  'w633295965:0': { left: 'white', right: 'white', rows: [[28, ['left+through', 'through', 'through', 'through']]] },
  'w477933139:0': { left: 'doubleYellow', right: 'white', dividers: [[22, 1e3, 2, false]] },
  // Commerce Street
  'w515113758:0': { solidCentre: true, left: 'none', right: 'none' },
};
for (const [geo, q] of Object.entries(ROUTE_SITES)) PAINT_SITES[geo] = { ...PAINT_SITES[geo], ...q };

/** Fork on Merchant Road where a narrow hatched divider parts the slip lane from the through lanes. */
export const DIVIDED_FORK = { main: 'w174552500:0', slip: 'w45070962:0' };

/** Corridor u on southbound Fullerton Road of the continuous bus line and its legend. */
export const EAST_SOLID: [number, number] = [98, 121];
export const EAST_TEXT = 115;
