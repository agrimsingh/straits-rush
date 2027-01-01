// Refitted plan of the upper storey (pure data). The three long fronts stay on the planes of UPPER in plan.ts
// and keep its heights; they are lengthened so that every bay sits over a bay of the colonnade, and the ends are squared off.
import { E_BAY, FACES, H, NW_L, SW_L, UP, dirTo, eastF, frame, inFrame, northF, nwF, swF, westF, type Fr, type V } from '../plan';

/** Levels of the upper storey, measured from the near-orthographic east elevation. */
export const Y = {
  base: UP.foot,        // tucked under the mansard deck
  floor: H.ridge,       // terrace
  sill: 32.78,
  head: 34.38,
  t0: 34.52, t1: 34.98, // louvred transom
  f0: 35.08, f1: 35.82, // panelled frieze
  c0: 35.86, c1: 36.42, // cornice
  v0: 37.08, v1: 37.3, // vents
  b0: 37.6,            // sign band
  top: H.top,
  roof: H.top - 0.25,   // roof deck behind the parapet
} as const;

/** Setbacks of the fronts, as in UPPER. */
export const SET = { east: -10.5, sw: -11.5, nw: -10.4 };

export type RunKind = 'bays' | 'end' | 'pavilion' | 'blank' | 'jog';
export interface Run {
  i: number; a: V; b: V; F: Fr; L: number; kind: RunKind; tag: string;
  /** First pilaster, spacing and number of bays. */
  s0: number; step: number; n: number;
  /** Width of the lettering, 0 for none. */
  sign: number;
  /** Whether the corners at the start and end are convex. */
  cvx0: boolean; cvx1: boolean;
}

const cols = (tag: string) => FACES.find((f) => f.tag === tag)!.cols!;
const E = eastF.at, N = northF.at, W = westF.at;

// South front: one straight face joining the ends of the two flanks, just behind the portico roof.
const swEnd = swF.at(SW_L - 0.45, SET.sw), eStart = E(-43.45, SET.east);
const eNorth = E(43.45, SET.east);
// The acute corner between the north and north-west fronts is cut off by a short chamfer.
const nwStart = nwF.at(1.0, SET.nw), nwS = inFrame(northF, nwF.at(0.45, SET.nw))[0] - 0.9;
const nwEnd = nwF.at(NW_L - 0.45, SET.nw), swStart = swF.at(0.45, SET.sw);

/** North terrace recess. */
export const NT = { x0: 1.6, x1: 8.2, back: -24.6, front: -19.2 };

type Def = [V, RunKind, string, Partial<Run>?];
const fit = (tag: string, a: V, f: Fr, sign: number): Partial<Run> => {
  const c = cols(tag), off = tag === 'east' ? -(7.5 * E_BAY + 1.1) : 0;
  return { s0: c[0] + off - inFrame(f, a)[0], step: c[1] - c[0], n: c.length - 1, sign };
};

const defs: Def[] = [
  [W(-4.6, -10.2), 'blank', 'west'],
  [W(5.4, -10.2), 'blank', 'west-s'],
  [swStart, 'bays', 'sw', fit('sw', swStart, swF, 22)],
  [swEnd, 'bays', 'south', { n: 3, sign: 14.5 }],
  [eStart, 'bays', 'east', fit('east', eStart, eastF, 25)],
  [eNorth, 'end', 'n1'],
  [N(-4.0, -19.75), 'jog', 'n2'],
  [N(-4.0, -19.1), 'pavilion', 'n3'],
  [N(NT.x0, -19.1), 'jog', 'n4'],
  [N(NT.x0, NT.back), 'end', 'n5'],
  [N(NT.x1, NT.back), 'jog', 'n6'],
  [N(NT.x1, -19.6), 'end', 'n7'],
  [N(nwS, -19.6), 'jog', 'n8'],
  [nwStart, 'bays', 'nw', fit('nw', nwStart, nwF, 22)],
  [nwEnd, 'blank', 'west-n'],
];

const turn = (p: V, q: V, r: V) => (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]) < 0;

export const RUNS: Run[] = defs.map(([a, kind, tag, o], i) => {
  const n = defs.length, b = defs[(i + 1) % n][0], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const k = o?.n ?? (kind === 'end' || kind === 'pavilion' ? 1 : 0), m = kind === 'bays' ? 0.7 : kind === 'pavilion' ? 0.75 : 0.65;
  return {
    i, a, b, F: frame(a, dirTo(a, b)), L, kind, tag, sign: 0,
    n: k, s0: m, step: k ? (L - 2 * m) / k : L,
    cvx0: turn(defs[(i + n - 1) % n][0], a, b), cvx1: turn(a, b, defs[(i + 2) % n][0]),
    ...o,
  };
});
export const RING: V[] = RUNS.map((r) => r.a);
export const run = (tag: string) => RUNS.find((r) => r.tag === tag)!;

/** Half width of a paired pilaster and of the opening in one bay. */
export const pierHalf = (r: Run) => (r.kind === 'pavilion' ? 0.6 : Math.min(0.72, r.step * 0.13));
export const openHalf = (r: Run) => r.step / 2 - pierHalf(r) - 0.12;
/** Number of tall lights in a bay. */
export const lightsIn = (r: Run) => (openHalf(r) * 2 > 3.6 ? 5 : openHalf(r) * 2 > 2.4 ? 4 : 3);
export const bayX = (r: Run, k: number) => r.s0 + (k + 0.5) * r.step;
/** Vents under the sign band: an even row, `ventCount` per bay. */
export const VENT_W = 0.36;
export const ventCount = (r: Run) => Math.max(1, Math.round(r.step / 1.9));

export const hash = (i: number) => { const x = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return x - Math.floor(x); };
/** Brightness of one room at night; shared by the windows and the baked spill. */
export function roomLevel(r: Run, k: number): number {
  return litLevel(hash(r.i * 37.1 + k * 3.7), hash(r.i * 11.3 + k * 5.9));
}
/** About a fifth of the rooms are dark; the rest range from one dim lamp to fully lit. */
export const litLevel = (h: number, g: number) => (h < 0.2 ? 0 : 0.35 + 1.1 * g * g);

// Lighthouse: centred on the east front, its hall front about 4.5 m behind the parapet.
export const HOUSE = frame(E(0, -19.6), eastF.d);
export const HS = { w: 7.4, d: 4.6, bay: 1.5, bayW: 2.7, floor: H.top + 0.35, head: H.top + 3.35, deck: H.top + 3.95, eave: H.top + 6.2, peak: H.crown };

// Courtyard: the triangle of COURT, squared to the flanks so that each wing keeps an even depth.
function meet(f: Fr, o: number, g: Fr, p: number): V {
  const a = inFrame(g, f.at(0, o))[1], c = inFrame(g, f.at(10, o))[1];
  return f.at(((p - a) / (c - a)) * 10, o);
}
export const CT = { east: -22, half: 24, sw: SET.sw - 12.5, nw: SET.nw - 11, y: H.top - 1.0 };
/** Point on flank f at offset o where it reaches station s of the east front. */
function cut(f: Fr, o: number, s: number): V {
  const a = inFrame(eastF, f.at(0, o))[0], c = inFrame(eastF, f.at(10, o))[0];
  return f.at(((s - a) / (c - a)) * 10, o);
}
/** Counter-clockwise from the south-west corner. */
export const WELL: V[] = [meet(swF, CT.sw, westF, -25), meet(swF, CT.sw, eastF, CT.east), eastF.at(-8.2, CT.east), eastF.at(-8.2, -25.4), eastF.at(8.2, -25.4), eastF.at(8.2, CT.east), eastF.at(CT.half, CT.east), cut(nwF, CT.nw, CT.half), meet(nwF, CT.nw, westF, -25)];

// Stone attic over the west entrance.
export const AT = { y0: 28.4, y1: 33.5, front: -4.6 };
/** The chamfers run back to the ends of the two mansards. */
export const ATTIC: V[] = [W(-5.4, AT.front), W(6.2, AT.front), swF.at(-0.2, -5.8), swF.at(1.5, -11.6), nwF.at(NW_L - 1.5, -10.6), nwF.at(NW_L + 0.2, -5.8)];
export const ATTIC_LOW: V[] = [W(-5.6, -3.2), W(6.4, -3.2), ...ATTIC.slice(2)];
export const LOW_WIN = { y0: 24.9, y1: 27.1, w: 1.6, xs: [-3.6, 0, 3.6] };

/** Terraces behind the portico roofs, in northF and southF. `front` and `meet` are where the body's roof arrives. */
export const JOIN = {
  north: { x0: -10, x1: 13, front: -13.5, back: -26, meet: 31.9 },
  south: { x0: -9.6, x1: 10, front: -13.4, back: -21.5, meet: 32.3 },
};
export const POTS: V[] = [[0.8, -16.6], [10.2, -16.6]];
