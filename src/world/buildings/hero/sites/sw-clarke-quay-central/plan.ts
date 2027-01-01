// Massing in site plan coordinates (see kit.ts), simplified from the source parts to match the photographs.
import type { Vec2 } from '../../../core/types';
import { arc, curve, E, T1 } from './kit';

export type Style = 'band' | 'end' | 'street' | 'lane' | 'frit' | 'clad' | 'bay' | 'nose' | 'atrium' | 'court' | 'plain';
export interface Run { pts: Vec2[]; style: Style; name: string }

const earc = (c: Vec2, r: number, a0: number, a1: number, n: number) => arc(c, r, a0, a1, n).map(([a, b]) => E(a, b));

/** Rounded east corner of the river front. */
export const DRUM: Vec2 = [98, 6], DRUM_R = 6;
export const COURT: Vec2 = [61, -7]; // in the street frame

// Office 2, the riverside slab.
export const O2 = { u0: 7.5, u1: 73, v0: 14, v1: 27, step: 20.5 };
// Office 1, the rear wing, in its own frame.
export const O1: Vec2[] = [T1(0, -18), T1(0, 0), T1(55, 0), T1(65, -3), T1(65, -11.5), T1(70, -11.5), T1(70, -18), T1(41, -18), T1(40, -27), T1(10.5, -27), T1(7, -18)];

const sohoCurve = curve([E(134.5, -2), [160.1, 34.8], [144.4, 22], [134.8, 16.5]], 3);
export const SOHO: Vec2[] = [T1(55.6, 11.6), T1(55.6, 25), T1(60, 25), T1(60, 30.4), E(72.7, 0), E(118.3, 0), E(118.3, -5), E(121, -5), E(121, -0.4), ...sohoCurve, T1(105.6, 19.9), T1(105.6, 18.6), T1(113, 18.6), T1(113, 11.6)];
/** Index of the edge in SOHO that carries the exposed stair, on the end of the stair tower. */
export const SOHO_STAIR = sohoCurve.length + 11;

const wingEnd = earc([22.5, -7.5], 7.5, 180, 90, 5);
const court = earc(COURT, 9.5, 140, 400, 12);
const nose = earc([138, -12], 12, 90, -8, 7);
const north = curve([E(144, -27.5), [160, 13.6], [149.5, 7.7], [135.8, 2.5], [128, 0.9]], 3);
const drum = arc(DRUM, DRUM_R, 0, -90, 6);

/** Outline of the podium body, left to right seen from outside. */
export const BODY: Run[] = [
  { name: 'west', style: 'end', pts: [[0, 0], [0, 7], [2.25, 13]] },
  { name: 'west1', style: 'lane', pts: [[2.25, 13], [7.5, 27]] },
  { name: 'west2', style: 'lane', pts: [[7.5, 27], [17.8, 27]] },
  { name: 'tewchew', style: 'lane', pts: [[17.8, 27], T1(10.5, -27)] },
  { name: 'tewchew2', style: 'lane', pts: [T1(10.5, -27), T1(7, -18), T1(0, -18)] },
  { name: 'core', style: 'frit', pts: [T1(0, -18), T1(0, 0)] },
  { name: 'undercroft', style: 'street', pts: [T1(0, 0), T1(26, 0), T1(30, 6), T1(26, 11.5)] },
  { name: 'wingback', style: 'street', pts: [T1(26, 11.5), wingEnd[0]] },
  { name: 'wing', style: 'street', pts: [...wingEnd, court[0]] },
  { name: 'court', style: 'court', pts: court },
  { name: 'street', style: 'street', pts: [court[court.length - 1], nose[0]] },
  { name: 'nose', style: 'nose', pts: nose },
  { name: 'bay', style: 'bay', pts: [nose[nose.length - 1], E(148.3, -28), E(144, -27.5)] },
  { name: 'north', style: 'clad', pts: north },
  { name: 'atrium', style: 'atrium', pts: [[128, 0.9], [124, 14], [104, 20]] },
  { name: 'recess', style: 'band', pts: [[104, 20], drum[0]] },
  { name: 'drum', style: 'band', pts: drum },
  { name: 'river', style: 'band', pts: [drum[drum.length - 1], [0, 0]] },
];
export const bodyRing = (): Vec2[] => BODY.flatMap((r) => r.pts.slice(0, -1));
export const run = (name: string) => BODY.find((r) => r.name === name)!.pts;

/** Roof deck that spans the undercroft at the south corner. */
export const DECK: Vec2[] = [T1(0, -8), E(0, -27.4), E(0, 0), E(22.5, 0), E(22.5, -7), T1(30, 11.5), T1(30, 0)];
/** Canopy roof over the riverside atrium. */
export const ATRIUM_ROOF: Vec2[] = [[102, 6], [102, 21], [125, 15], [128, 0.9], [114.3, 0], [100, 0.3]];
