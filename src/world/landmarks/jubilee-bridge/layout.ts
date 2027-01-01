// Jubilee Bridge layout. Local axes follow the world; `s` runs from Merlion Park (south) to the Esplanade,
// `o` is the lateral offset, positive toward Marina Bay (east).
import type { Vec3 } from '../_kit/meta';

export const ORIGIN: Vec3 = [150.79, 4, -550.36];
export const WATER = -3, BED = -8;

/** One circular arc fits the mapped axis to within 0.5 m. */
const CX = 369.96 - ORIGIN[0], CZ = -511.29 - ORIGIN[2], R = 222.63, A0 = 2.82186;
export const LEN = 220.8;
export const MID = LEN / 2;
/** Published spans 59-95-59 m. */
export const PIERS = [MID - 47.5, MID + 47.5];
/** Capsule plan of each pier: nose radius and half length of the straight sides. */
export const PIER_R = 1.25, PIER_HALF = 1.6;
/** Station of the link to the Esplanade Bridge footway. */
export const LINK = 108.5, LINK_HALF = 3;

/** Half widths: clear walkway, post line and outer edge of the deck. */
export const CLEAR = 3.0, RAIL = 3.18, EDGE = 3.4;
export const RAIL_H = 1.2;

export const CREST = 3.05;
const CLIMB = 100;
/** Deck height: a straight climb that eases into a flat crest. */
export function deckY(s: number) {
  const d = Math.max(0, Math.min(s, LEN - s));
  const y0 = s < MID ? 0.1 : 0.02, h = CREST - y0;
  if (d >= CLIMB) return CREST;
  // Constant grade g for the first `a` metres, then a parabolic crest curve.
  const a = 40, g = h / (a + (CLIMB - a) / 2);
  if (d <= a) return y0 + g * d;
  const u = CLIMB - d;
  return CREST - (g * u * u) / (2 * (CLIMB - a));
}

/** Structural depth of the box girder: 1.5 m at mid-span, 3.5 m at the piers. */
export function depth(s: number) {
  const d = Math.min(Math.abs(s - PIERS[0]), Math.abs(s - PIERS[1]));
  const t = Math.max(0, 1 - Math.max(0, d - 1.6) / 42);
  const end = Math.min(1, Math.max(0, Math.min(s, LEN - s) / 12));
  return 1.5 - 0.4 * (1 - end) + 2.0 * t ** 2.8;
}

const ang = (s: number) => A0 + s / R;
export function at(s: number, o = 0, dy = 0): [number, number, number] {
  const a = ang(s), r = R - o;
  return [CX + r * Math.cos(a), deckY(s) + dy, CZ + r * Math.sin(a)];
}
/** Heading (0 = -Z, CCW) of travel toward +s. */
export const heading = (s: number) => { const a = ang(s); return Math.atan2(Math.sin(a), -Math.cos(a)); };
export const stationOf = (x: number, z: number) => { let a = Math.atan2(z - CZ, x - CX); if (a < 1) a += 2 * Math.PI; return (a - A0) * R; };
export const offsetOf = (x: number, z: number) => R - Math.hypot(x - CX, z - CZ);

/** Outer edge of the Esplanade Bridge footway as the roads layer builds it. */
const E0 = [139.87 - ORIGIN[0], -527.89 - ORIGIN[2]], E1 = [153.54 - ORIGIN[0], -598.46 - ORIGIN[2]];
export const LINK_Y = 3.16;
/** Lateral offset at which station `s` reaches the Esplanade footway edge. */
export function linkReach(s: number) {
  const dx = E1[0] - E0[0], dz = E1[1] - E0[1], l = Math.hypot(dx, dz);
  const a = ang(s), [x, , z] = at(s);
  const nx = -dz / l, nz = dx / l;
  const gap = (x - E0[0]) * nx + (z - E0[1]) * nz;
  return -gap / -(Math.cos(a) * nx + Math.sin(a) * nz);
}
export const linkY = (s: number, o: number) => {
  const t = Math.min(1, Math.max(0, (-o - EDGE) / (-linkReach(s) - EDGE)));
  return deckY(s) + (LINK_Y - deckY(s)) * t;
};
