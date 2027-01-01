// Shared plan of the Fullerton (pure data). Coordinates below are surveyed in world x/z and shifted into the local frame.
import type { Vec2, Vec3 } from '../_kit/meta';

export const ORIGIN: Vec3 = [6, 4, -357];
export const W = (x: number, z: number): Vec2 => [x - ORIGIN[0], z - ORIGIN[2]];
export const W3 = (x: number, y: number, z: number): Vec3 => [x - ORIGIN[0], y, z - ORIGIN[2]];

/** Heights above ground. */
export const H = {
  ground: -3, base: 8.0, colTop: 18.2, frieze: 20.2, cornice: 21.4, coping: 22.4, deck: 23.0, parapet: 24.2,
  eave: 28.4, ridge: 32.4, top: 39.2, turret: 30.6, cap: 35.2, crown: 47,
} as const;

export type V = Vec2;
export const add = (a: Vec2, b: Vec2, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k];
export const dirTo = (a: Vec2, b: Vec2): V => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
/** Outward normal of a CCW edge direction. */
export const outN = (d: Vec2): V => [-d[1], d[0]];
export const rotOf = (d: Vec2) => Math.atan2(-d[1], d[0]);
/** A facade frame: x runs along d, o points outward. */
export interface Fr { o: V; d: V; n: V; rot: number; at(s: number, o?: number): V }
export function frame(o: Vec2, d: Vec2): Fr {
  const n = outN(d);
  return { o: [o[0], o[1]], d: [d[0], d[1]], n, rot: rotOf(d), at: (s, k = 0) => [o[0] + d[0] * s + n[0] * k, o[1] + d[1] * s + n[1] * k] };
}

export type Kind = 'colon' | 'portico' | 'entry' | 'wing' | 'pier' | 'plain';
export interface Face { a: V; b: V; kind: Kind; bays?: number; cols?: number[]; depth?: number; tag?: string }

// Faces run counter-clockwise seen from above, starting at the west entrance and heading south.
const faces: Face[] = [];
let cur: V;
const to = (p: Vec2, kind: Kind, o: Partial<Face> = {}) => { const b: V = [p[0], p[1]]; faces.push({ a: cur, b, kind, ...o }); cur = b; };
const along = (f: Fr, p: Vec2) => (p[0] - f.o[0]) * f.d[0] + (p[1] - f.o[1]) * f.d[1];
const cols = (len: number, n: number, m = 1.1) => Array.from({ length: n + 1 }, (_, i) => m + ((len - 2 * m) * i) / n);

// West entrance.
export const westF = frame(W(-32, -362.6), [0, 1]); // x → south, outward → west
const WH = 6.8;
// South end, skewed 7° (OSM traces about 11°).
const sk = (7 * Math.PI) / 180, sD: V = [Math.cos(sk), -Math.sin(sk)];
export const southF = frame(W(10, -293.2), sD);
const SH = 10.4, SD = 5, SO = 13.2, SB = SD + 6;
// East front.
export const E_BAY = 5.7;
const eD = dirTo(W(27.3, -312), W(28.5, -400));
export const eastF = frame(W(27.9, -356), eD);
const EH = 7.5 * E_BAY + 1.1;
// North end.
export const northF = frame(W(8.8, -419.3), [-1, 0]); // x → west
const NH = 8, ND = 5.2;

// Flanks run from the entrance chamfer to the turret mass.
const flank = (p: Vec2, q: Vec2, wing: number, first: boolean, out = 1.8) => {
  const d = dirTo(p, q), L = Math.hypot(q[0] - p[0], q[1] - p[1]) - wing;
  const f = frame(add(first ? p : add(p, d, wing), outN(d), out), d);
  return { f, L };
};
const swP = westF.at(WH + 7, -6), swQ = southF.at(-SO, -SB);
const sw = flank(swP, swQ, 7, true, 3.6); // OSM projects this colonnade further west
// North-west turret on the river chamfer; the north-east one fills out to the OSM corner.
const nwA = Math.PI / 4;
const nwT = frame(northF.at(11.8, -ND - 2.6), [-Math.cos(nwA), Math.sin(nwA)]);
const neT = frame(northF.at(-12.2, -ND - 3.4), [-1, 0]);
const NE_O = -15.8, NE_B = 12.4;
const nwP = nwT.at(3.3, 3.5), nwQ = westF.at(-WH - 6.2, -5.4);
const nw = flank(nwP, nwQ, 7.4, false);
export const swF = sw.f, nwF = nw.f, SW_L = sw.L, NW_L = nw.L;

export const TURRETS: Fr[] = [
  frame(southF.at(-9.9, -(SD + 3.1)), sD), frame(southF.at(9.9, -(SD + 3.1)), sD),
  neT, nwT,
];

cur = westF.at(-WH);
to(westF.at(WH), 'entry', { cols: [3.9, 9.7], depth: 3.0, tag: 'west' });
to(swP, 'wing');
to(swF.at(0), 'plain');
to(swF.at(SW_L), 'colon', { bays: 7, cols: cols(SW_L, 7), depth: 3.4, tag: 'sw' });
to(swF.at(SW_L, -3.6), 'plain');
to(swQ, 'wing');
to(southF.at(-SO, -SD), 'pier');
to(southF.at(-SH, -SD), 'plain');
to(southF.at(-SH), 'plain');
to(southF.at(SH), 'portico', { cols: cols(2 * SH, 3), bays: 3, depth: SD, tag: 'south' });
to(southF.at(SH, -SD), 'plain');
to(southF.at(SO, -SD), 'plain');
to(southF.at(SO, -SB), 'pier');
to(eastF.at(along(eastF, southF.at(SO, -SB)), -2.4), 'plain');
to(eastF.at(-EH, -2.4), 'wing');
to(eastF.at(-EH), 'plain');
to(eastF.at(EH), 'colon', { bays: 15, cols: cols(2 * EH, 15), depth: 3.8, tag: 'east' });
to(eastF.at(EH, -2.4), 'plain');
to(eastF.at(along(eastF, northF.at(NE_O, -NE_B)), -2.4), 'wing');
to(northF.at(NE_O, -NE_B), 'plain');
to(northF.at(NE_O, -ND - 1.4), 'pier');
to(northF.at(NE_O + 1.4, -ND), 'plain');
to(northF.at(-NH, -ND), 'pier');
to(northF.at(-NH), 'plain');
to(northF.at(NH), 'portico', { cols: [1.1, 3.1, 2 * NH - 3.1, 2 * NH - 1.1], bays: 1, depth: ND, tag: 'north' });
to(northF.at(NH, -ND), 'plain');
to(nwT.at(-3.3, 3.5), 'pier');
to(nwP, 'pier');
to(nwF.at(0, -1.8), 'wing');
to(nwF.at(0), 'plain');
to(nwF.at(NW_L), 'colon', { bays: 7, cols: cols(NW_L, 7), depth: 3.4, tag: 'nw' });
to(nwQ, 'plain');
to(westF.at(-WH), 'wing');

export const FACES: readonly Face[] = faces;
export const OUTLINE: V[] = faces.map((f) => f.a);
export const faceLen = (f: Face) => Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
export const faceF = (f: Face): Fr => frame(f.a, dirTo(f.a, f.b));

/** Rectangle in a frame. */
export const rect = (f: Fr, s0: number, s1: number, o0: number, o1: number): V[] => [f.at(s0, o1), f.at(s1, o1), f.at(s1, o0), f.at(s0, o0)];

/** Position of a point in a frame: [s, o]. */
export const inFrame = (f: Fr, p: Vec2): [number, number] => [along(f, p), (p[0] - f.o[0]) * f.n[0] + (p[1] - f.o[1]) * f.n[1]];

// White upper storey (CCW). Each edge knows what stands on it.
const UE = 37, UD = -10.5, UF = -11.5;
const E = eastF.at, S = southF.at, N = northF.at;
export type UpperKind = 'bays' | 'end' | 'return' | 'cheek' | 'sign';
const upper: [V, UpperKind][] = [
  [westF.at(-5, -10), 'cheek'], [westF.at(5, -10), 'cheek'], [swF.at(2, UF), 'bays'],
  [swF.at(SW_L - 8, UF), 'end'], [swF.at(SW_L - 8, UF - 4), 'return'], [S(-7, -25.5), 'sign'], [S(4, -25.5), 'return'], [E(-UE + 4.5, -21), 'end'], [E(-UE + 4.5, -15.5), 'return'], [E(-UE, -15.5), 'end'],
  [E(-UE, UD), 'bays'], [E(UE, UD), 'end'],
  [E(UE, -15.5), 'return'], [E(UE - 4, -15.5), 'end'], [E(UE - 4, -21), 'return'], [E(UE - 9, -21), 'cheek'],
  [nwF.at(4, -14.5), 'return'], [nwF.at(4, -10.4), 'bays'], [nwF.at(NW_L, -10.4), 'cheek'],
];
export const UPPER: V[] = upper.map((u) => u[0]);
export const UPPER_KIND = upper.map((u) => u[1]);
/** Outline of the deck under the upper storey, without the steps. */
export const UPPER_HULL: V[] = [westF.at(-6, -8), westF.at(6, -8), swF.at(1, -9.5), swF.at(SW_L - 6, -9.5), S(-8, -23.5), E(-UE - 2, -16.5), E(-UE - 2, -8.5), E(UE + 2, -8.5), E(UE + 2, -16.5), E(UE - 2, -23), nwF.at(2, -8.6), nwF.at(NW_L + 1, -8.6)];
export const COURT: V[] = [W(-13.5, -363), E(-23, -21), E(-9, -21), E(-9, -25.5), E(9, -25.5), E(9, -21), E(23, -21)];
export const LIGHTHOUSE = frame(eastF.at(0, -21.5), eD);
/** Half width, half depth. */
export const LH = { w: 8.6, d: 5.2 };

// Riverside pool podium, fitted to OSM r4039936.
const qa = inFrame(nwF, W(-14.0, -417.5)), qb = inFrame(nwF, W(-41.1, -385.1));
// The OSM trace is turned about 13° to the front; photos show it square to the colonnade, so keep its span and mean depth.
const pod = { s0: qa[0] + 2.5, s1: qb[0] + 1, o: (qa[1] + qb[1]) / 2 + 0.4, top: H.base - 0.8 };
export const PODIUM = { ...pod, ring: rect(nwF, pod.s0, pod.s1, -5, pod.o) };
export const POD_PIER = 8.2;
export const POOL: V[] = rect(nwF, pod.s0 + POD_PIER + 0.5, pod.s1 - POD_PIER - 0.5, 2.4, 7.4);
// East garden terrace.
export const TERRACE: V[] = ([[-21.4, 0], [-21.4, 6], [-16, 6], [-16, 14.5], [-5, 18.5], [6, 19], [15, 18], [23, 14.6], [23, 6.4], [28.5, 6.4], [28.5, 0]] as V[]).map(([s, o]) => eastF.at(s, o));

// One Fullerton: x runs north-north-east along the building, outward (+o) faces the bay.
export const oneF = frame(W(112.1, -326.1), [0.33455 / Math.hypot(0.33455, 0.94238), -0.94238 / Math.hypot(0.33455, 0.94238)]);
export const ONE = { west: -11.3, east: 16.5, pass: 8.6, clear: 6.2, south: -104, north: 67, glassIn: 2.2 };
/** Glazed footprint of one half of One Fullerton. side -1 south, +1 north. */
export function oneHalf(side: -1 | 1): V[] {
  const w = ONE.west + 1.6, e = ONE.east - ONE.glassIn, c = (w + e) / 2, r = (e - w) / 2;
  const end = side < 0 ? ONE.south + 2 + r * 0.8 : ONE.north - 2 - r * 0.8, p = side * ONE.pass, pts: V[] = [oneF.at(p, w), oneF.at(p, e)];
  for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI; pts.push(oneF.at(end + side * r * 0.8 * Math.sin(a), c + r * Math.cos(a))); }
  return pts;
}
export const PASSAGE: V[] = rect(oneF, -ONE.pass, ONE.pass, ONE.west, ONE.east);

/** Row of uplights in front of one facade: fixtures at s0 + i * step, seen by both geometry and the shader. */
export interface Run { f: Face; F: Fr; L: number; s0: number; step: number; n: number; depth: number }
export const RUNS: Run[] = [];
for (const f of faces) {
  const L = faceLen(f), F = faceF(f);
  if (f.cols) {
    const c = f.cols, even = f.tag !== 'north';
    RUNS.push(even ? { f, F, L, s0: c[0], step: c[1] - c[0], n: c.length, depth: f.depth! } : { f, F, L, s0: 2.1, step: L - 4.2, n: 2, depth: f.depth! });
  } else if (L > 3.5 && f.kind !== 'plain') {
    const w = f.kind === 'wing' ? Math.min(L, 9) : L;
    RUNS.push({ f, F, L, s0: (L - w) / 2 + 0.8, step: w - 1.6, n: 2, depth: 0 });
  }
}
export const runOf = (f: Face) => RUNS.find((r) => r.f === f);
/** Upper storey levels. */
export const UP = { foot: H.ridge - 0.3, band: H.top - 2.9, bay: 5.7 };
/** Planting beds on the east terrace, [s, o]. */
export const BEDS: V[] = [[-13, 4], [-13, 11.5], [14, 4], [14, 13], [19.5, 9], [0.5, 3.5]];
