import type { CrowdSpot } from '../../../crowds/api';
import type { PlantSpec } from '../../../vegetation/core/api';

// Upper Hokien Street on river-run, read from street photographs of the place.
export const SYSTEM = 'lookdev-stretch-hokien';
export const ASSETS = 'lookdev/hokien/';
export const TRACK = 'river-run';
/** Metres along the main route. The crest deck ends at 244. */
export const S0 = 246, S1 = 540;

/** Frames of the real streets: origin and unit direction of travel. */
export interface Axis { x: number; z: number; fx: number; fz: number }
const axis = (x0: number, z0: number, x1: number, z1: number): Axis => { const l = Math.hypot(x1 - x0, z1 - z0); return { x: x0, z: z0, fx: (x1 - x0) / l, fz: (z1 - z0) / l }; };
/** South Bridge Road, from the Pickering junction toward the mouth of Upper Hokien Street. */
export const SOUTH_BRIDGE = axis(-648.8, -271.2, -677.4, -224.3);
/** Upper Hokien Street along the straight of the route; `along` + AXIS_S is the route distance. */
export const HOKIEN = axis(-705.88, -238.48, -845.91, -316.03);
/** New Bridge Road, in the direction traffic runs. */
export const NEW_BRIDGE = axis(-848.8, -381.5, -883.4, -337.2);
export const along = (a: Axis, x: number, z: number) => (x - a.x) * a.fx + (z - a.z) * a.fz;
export const leftOf = (a: Axis, x: number, z: number) => (x - a.x) * a.fz - (z - a.z) * a.fx;
export const onAxis = (a: Axis, t: number, l: number): [number, number] => [a.x + a.fx * t + a.fz * l, a.z + a.fz * t - a.fx * l];

/** Route distance minus distance along the Hokien axis, on the straight. */
export const AXIS_S = 310;

/** Cross-section in metres left of the route centre. The real carriageway is about 11 m with its bays;
 * here it fills the race corridor, so the kerb can stand at the collision edge. */
export const MID = 0.3, LANE = 4.2;
/** Half width of the lanes once the bays end. */
export const LANE_END = 5.0;

/** Stations along the route. From the hump on they follow the LTA survey and the tracks team's reading of the photographs. */
export const AT = {
  entryZebra: 299, park0: 310, park1: 428,
  humpWord: 424, hump: 447.5, xing: 455, ahead: 462, zig: 464, zebra: 480.7, zebraLen: 3.5, arrow: 490, stop: 501, link: 482,
  sideL: [354, 365] as const, laneL: [434, 442] as const, loadR: [375, 384] as const,
};

/** Where a raised kerb and footway stand beside the corridor. */
export const footway = (s: number, side: number) => (side > 0 ? (s >= 248 && s < 270) || (s >= 296 && s < 494) : (s >= 248 && s < 512));

/** Set by a fitted streetscape that takes over the linkway, its beacons and the globe lamps. */
export interface FitHook {
  plant(specs: PlantSpec[]): void;
  settle(people: CrowdSpot[], clear: (x: number, z: number) => boolean): void;
}
/** `bare`: the fitted linkway carries no brackets for a race banner. */
export const fitHook = { on: null as FitHook | null, bare: false };
