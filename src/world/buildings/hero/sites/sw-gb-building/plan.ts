// Plan and levels of GB Building. `s` runs south-west along Cecil Street from the McCallum end of the tower slab,
// `d` points out toward Cecil Street. Heights are metres above ground, measured from the panoramas.
import type { Vec2 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame } from '../../api';

export const F = frameOn([-539.8, 437], [-555.2, 461.2]);
export const on = (f: HeroFrame, s: number, d: number): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
export const ring = (s0: number, d0: number, s1: number, d1: number): Vec2[] => [on(F, s0, d1), on(F, s1, d1), on(F, s1, d0), on(F, s0, d0)];
/** Outward frame between two plan points. */
export const fr = (s0: number, d0: number, s1: number, d1: number) => frameOn(on(F, s0, d0), on(F, s1, d1));

// Tower slab and cores.
export const LEN = 28.7, DEP = 19.5, MID = -DEP / 2;
export const C0 = -4.3, C1 = 2.6, C2 = 27.2, C3 = 33, CD = 3.9;
// The front stops 1 m short of the mapped line to clear the raised cycleway in the world data.
export const END = 67.5, OUTD = 1.7;
/** Course height of the core cladding. */
export const COURSE = 1.9;

// Levels.
export const FL = 0.3;
export const L0 = 3.9, L1 = 4.95, SOF = 7.7, W0 = 8.75, W1 = 11.7, TOP = 15.4;
export const SLAB = 21.4, BASE = 27.4, LOUV = 25.9;
export const FH = 3.5, NF = 22, SP = 1.05;
export const ROOF = BASE + FH * NF, CROWN = ROOF + 4.2;
export const PW = LEN / 20, PH = 1.75;

/** Stepped bays of the podium: [s0, s1, setback from the podium front]. */
export const STEPS: [number, number, number][] = [
  [C1, 6.8, CD + OUTD], [6.8, 11.1, (CD + OUTD) * 0.75], [11.1, 15.4, (CD + OUTD) * 0.5], [15.4, 19.7, (CD + OUTD) * 0.25], [19.7, END, 0],
];
/** Where the lower glazed floor starts and stops. */
export const LOW0 = 23.6, LOW1 = 52.5, LOWD = 0.5;

/** One long side. `x` maps plan s into the side's frame; `q` maps a setback from the podium front into frame depth. */
export interface Side { f: HeroFrame; front: boolean; dir: 1 | -1; span(a: number, b: number): [number, number]; x(s: number): number }
const B = fr(LEN, -DEP, 0, -DEP);
export const FRONT: Side = { f: F, front: true, dir: 1, span: (a, b) => [a, b], x: (s) => s };
export const REAR: Side = { f: B, front: false, dir: -1, span: (a, b) => [LEN - b, LEN - a], x: (s) => LEN - s };
