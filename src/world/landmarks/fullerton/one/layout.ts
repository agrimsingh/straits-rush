// Plan of One Fullerton in the shared `oneF` frame: s runs north along the building, o toward the bay.
// Pure data, safe to import from meta and planting.
import type { Vec3 } from '../../_kit/meta';
import { ONE, oneF, type V } from '../plan';

export const P3 = (s: number, y: number, o: number): Vec3 => { const p = oneF.at(s, o); return [p[0], y, p[1]]; };
export const D3 = (s: number, y: number, o: number): Vec3 => [oneF.d[0] * s + oneF.n[0] * o, y, oneF.d[1] * s + oneF.n[1] * o];

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export const L = {
  /** Roof eaves. */
  roofW: ONE.west - 0.3, roofE: ONE.east + 0.7,
  /** Face of the road-side cladding. */
  clad: ONE.west + 2.0,
  /** Upper curtain wall. */
  glassW: ONE.west + 2.5, glassE: ONE.east - 1.1,
  /** Ground-floor shopfront on the bay side. */
  shopE: ONE.east - 3.1,
  /** Passage walls. */
  pass: ONE.pass + 0.5,
  /** Passage paving level. */
  floor: 0.05,
  ceil: 3.5, slab: 4.1,
  /** Cladding course height. */
  course: 1.2,
  /** Outer edge of the bay terraces. */
  terrace: ONE.east + 4.3,
} as const;
export const MID = (L.roofW + L.roofE) / 2, HALF = (L.roofE - L.roofW) / 2;

/** Elliptical drum over the passage. */
export const DRUM = { s: 3, o: 1.6, rs: 32, ro: 10.4, deck: 11.2, ring: 14.4, base: 8.2 };
const EX = 0.86;
const sq = (t: number) => Math.sign(t) * Math.abs(t) ** EX;
/** Point on the drum outline; a = 0 at the north tip, growing toward the bay. inset > 0 moves inward. */
export function drumAt(a: number, inset = 0): V {
  return [DRUM.s + sq(Math.cos(a)) * (DRUM.rs - inset), DRUM.o + sq(Math.sin(a)) * (DRUM.ro - inset)];
}
/** o of the drum outline at s on the given side (-1 road, +1 bay). */
export function drumO(s: number, side: number): number {
  const c = clamp(Math.abs(s - DRUM.s) / DRUM.rs) ** (1 / EX);
  return DRUM.o + side * DRUM.ro * Math.sqrt(Math.max(0, 1 - c * c)) ** EX;
}

// ---------- shells ----------
export interface Shell {
  /** Leading (high) edge and tail positions at the west eave. */
  lead: number; tail: number;
  /** +1 falls northward. */
  dir: 1 | -1;
  hi: number; lo: number;
  /** How far the leading edge bows outward at the ridge, and its skew toward the bay. */
  bow: number; skew: number;
  end?: -1 | 1;
  /** Where the tail's cladding or glazing stops. */
  stop: number;
}
export const SHELLS: Shell[] = [
  { lead: ONE.south, tail: -63, dir: 1, hi: 12.0, lo: 8.2, bow: 0, skew: 0, end: -1, stop: -82 },
  { lead: -70, tail: -39, dir: 1, hi: 12.0, lo: 8.2, bow: 6.5, skew: 3.5, stop: 0 },
  { lead: -46, tail: -15, dir: 1, hi: 11.9, lo: 7.6, bow: 6.5, skew: 4.5, stop: -19 },
  { lead: ONE.north + 1, tail: 17, dir: -1, hi: 12.2, lo: 7.6, bow: 0, skew: 0, end: 1, stop: 21 },
];

/** Faceted ends, from the road side to the bay side, at the foot of the upper glazing. */
export const ENDS: Record<-1 | 1, V[]> = {
  [-1]: [[-82, L.glassW], [-91, L.glassW + 3.4], [-98.2, -0.2], [-100.8, 5.6], [-99.0, 11.4], [-94.5, L.glassE]],
  [1]: [[55.5, L.glassW], [62.6, L.glassW + 3.6], [65.4, 1.8], [62.4, 11.6], [55.0, L.glassE]],
};
/** Outward lean of the end glazing, metres per metre of height. */
export const LEAN = 0.16;

const across = (o: number) => (o - MID) / HALF; // -1 road .. +1 bay

function endS(side: -1 | 1, o: number): number {
  const e = ENDS[side];
  if (o <= e[0][1]) return e[0][0];
  for (let i = 0; i < e.length - 1; i++) if (o <= e[i + 1][1]) return lerp(e[i][0], e[i + 1][0], (o - e[i][1]) / (e[i + 1][1] - e[i][1]));
  return e[e.length - 1][0];
}
/** s of the leading edge at o. */
export function leadS(sh: Shell, o: number): number {
  if (sh.end) {
    // Softened offset of the facets, with a generous overhang.
    const k = 1.6;
    const f = (endS(sh.end, o - k) + 2 * endS(sh.end, o) + endS(sh.end, o + k)) / 4;
    return f + sh.end * 4.2;
  }
  const c = across(o);
  return sh.lead + sh.dir * (sh.skew * (c + 1) * 0.5 - sh.bow * (1 - c * c));
}
export function tailS(sh: Shell, o: number): number {
  const c = across(o);
  return sh.tail - sh.dir * (2.5 * c * c + (sh.end ? 0 : -sh.skew * (c + 1) * 0.5));
}
/** Cross-section: a soft gable with a ridge slightly toward the road. */
const RIDGE = -0.08;
export const RIDGE_O = MID + RIDGE * HALF;
function section(o: number): number {
  const c = across(o) - RIDGE, t = Math.abs(c) / (c < 0 ? 1 + RIDGE : 1 - RIDGE);
  return 2.3 * (1 - t) - 0.9 * t * t + 0.2 * Math.sin(Math.PI * Math.min(t, 1));
}
/** Height of the roof's top surface. */
export function roofY(sh: Shell, s: number, o: number): number {
  const a = sh.end ? sh.lead : leadS(sh, o), b = tailS(sh, o);
  const u = clamp((s - a) / (b - a), -0.2, 1.1);
  const t = clamp(u);
  // Nearly level over the outer half, then sweeping down into the tail.
  const f = sh.end ? 0.3 * t + 0.7 * t ** 2.2 : 0.25 * t + 0.75 * t ** 1.8;
  const lip = sh.end ? 0 : 0.35 * Math.exp(-t * 9);
  return lerp(sh.hi, sh.lo, f) + lip + section(o) * lerp(1, 0.6, t);
}
export const ROOF_T = 0.42;
export const underY = (sh: Shell, s: number, o: number) => roofY(sh, s, o) - ROOF_T;

/** The shell whose glazing occupies (s, o): the highest one covering it. */
export function shellAt(s: number, o: number): Shell | undefined {
  let best: Shell | undefined, y = -1;
  for (const sh of SHELLS) {
    const a = leadS(sh, o), b = tailS(sh, o);
    if ((s - a) * sh.dir < 0 || (b - s) * sh.dir < 0) continue;
    const h = roofY(sh, s, o);
    if (h > y) { y = h; best = sh; }
  }
  return best;
}

// ---------- road side ----------
/** Clad runs on the road side: [s0, s1, top]. */
export const CLAD: [number, number, number][] = [[-77.5, -19, 6.0], [21, 45, 4.8]];
/** Louvred bay just past the south end of the cladding, with glazing above: [s0, s1, top]. */
export const VENT_BAY: [number, number, number] = [-82, -77.5, 3.6];
/** Cladding module measured from street photos: block pitch, horizontal reveal and vertical gap. */
export const MODULE = { pitch: 3.5, reveal: 0.12, gap: 0.25 } as const;
/** Columns that carry a stack of vents. The distant shader repeats this rule. */
export const ventColumn = (k: number) => k % 5 === 1 || k % 5 === 3;
/** Runs where cladding rises to the roof. */
export const CLAD_FULL: [number, number][] = [[-27.5, -19], [21, 31]];
/** Drop-off portals. */
export const PORTALS: [number, number][] = [[-60.5, -52], [-42.5, -34]];
export const PORTAL_H = 4.8;
/** The wall between the portals holds the hose cabinets and has no vents. */
export const HOSE_WALL: [number, number] = [PORTALS[0][1], PORTALS[1][0]];
export const DROP = { s0: -62, s1: -32.5, back: -1.5 };

// ---------- bay side ----------
export interface Tenancy { s0: number; s1: number; kind: number; cover: 'awning' | 'festoon' | 'parasol' | 'pergola'; tint: number }
export const TENANCIES: Tenancy[] = [
  { s0: -93, s1: -79, kind: 0, cover: 'festoon', tint: 0 },
  { s0: -77.6, s1: -62, kind: 1, cover: 'awning', tint: 1 },
  { s0: -60.6, s1: -47, kind: 2, cover: 'pergola', tint: 2 },
  { s0: -45.6, s1: -36.5, kind: 3, cover: 'awning', tint: 3 },
  { s0: -32, s1: -17, kind: 1, cover: 'awning', tint: 4 },
  { s0: 18, s1: 34, kind: 0, cover: 'festoon', tint: 5 },
  { s0: 35.4, s1: 52, kind: 2, cover: 'parasol', tint: 2 },
];

// ---------- shared curves ----------
/** Offset a polyline sideways; positive moves to the right of travel (the outward side of a facade). */
export function offsetLine(pts: readonly V[], d: number): V[] {
  const nrm = (a: V, b: V): V => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
  return pts.map((p, i) => {
    const a = nrm(pts[Math.max(0, i - 1)], pts[Math.max(1, i)]), b = nrm(pts[Math.min(pts.length - 2, i)], pts[Math.min(pts.length - 1, i + 1)]);
    const k = d / Math.max(0.4, 1 + a[0] * b[0] + a[1] * b[1]);
    return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k];
  });
}
/** End facets ordered so that the outside is on the right of travel. */
export const endLine = (side: -1 | 1): V[] => (side < 0 ? ENDS[-1] : [...ENDS[1]].reverse());

/** Catmull-Rom smoothing of a polyline. */
export function curve(pts: readonly V[], n = 6): V[] {
  const out: V[] = [], g = (i: number) => pts[clamp(i, 0, pts.length - 1)];
  for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < n; j++) {
    const t = j / n, f = (k: 0 | 1) => {
      const a = g(i - 1)[k], b = g(i)[k], c = g(i + 1)[k], d = g(i + 2)[k];
      return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    };
    out.push([f(0), f(1)]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** Low curved planter wall wrapping the south end, travelling from the road side toward the bay. */
export const SOUTH_WALL: V[] = curve([[-77.5, -10.25], [-81.5, -10.15], [-85.5, -9.2], [-92.3, -7.2], [-98.8, -3.8], [-102.4, 0.8], [-103.8, 5.8], [-103.2, 10.6], [-101.2, 13.8]], 5);
export const SOUTH_WALL_H = 1.0;
/** Low kerb wall along the foot of the road-side cladding. */
export const KERB: [number, number][] = [[-77.5, -62.5], [-50.5, -44]];
export const KERB_O = -10.25;

// ---------- rooms ----------
export type Side = 'w' | 'e' | 's' | 'n';
export interface Room {
  s0: number; s1: number; o0: number; o1: number;
  /** Glazed sides; the first is the main front. */
  open: Side[];
  kind: number;
  /** Night light level. */
  lit: number;
  /** Floor level for upper rooms. */
  y?: number; h?: number;
  sign?: number;
}
export const SHOPS = ['BAYSIDE GRILL', 'HARBOUR & CO', 'THE QUAY CAFE', 'STRAITS KITCHEN', 'MARINA BREWHOUSE', 'FULLERTON GIFTS', 'TIDE BAR', 'LANTERN BISTRO'];
const G = L.glassW, E = L.shopE, PS = L.pass;
export const ROOMS: Room[] = [
  { s0: -17.5, s1: -PS, o0: G, o1: -2.6, open: ['w', 'n'], kind: 3, lit: 1, sign: 2 },
  { s0: -17.5, s1: -PS, o0: -2.6, o1: 5.2, open: ['n'], kind: 1, lit: 0.9, sign: 5 },
  { s0: -17, s1: -PS, o0: 5.2, o1: E, open: ['e', 'n'], kind: 0, lit: 1, sign: 0 },
  { s0: PS, s1: 19.5, o0: G, o1: -2.6, open: ['w', 's'], kind: 0, lit: 0.9, sign: 6 },
  { s0: PS, s1: 18, o0: -2.6, o1: 5.2, open: ['s'], kind: 2, lit: 0.7, sign: 3 },
  { s0: PS, s1: 18, o0: 5.2, o1: E, open: ['e', 's'], kind: 3, lit: 1, sign: 1 },
  { s0: 45.6, s1: 55.5, o0: G, o1: -2.4, open: ['w'], kind: 2, lit: 0.85, sign: 7 },
  ...TENANCIES.map((t, i): Room => ({ s0: t.s0, s1: t.s1, o0: E - 7.5, o1: E, open: ['e'], kind: t.kind, lit: [0.8, 1, 0.55, 0.9, 0.75, 1, 0.6][i], sign: [4, 1, 7, 6, 3, 4, 0][i] })),
  // A few modelled upper rooms.
  { s0: -77.3, s1: -70.2, o0: G, o1: -3.2, open: ['w'], kind: 1, lit: 1, y: 6.0, h: 2.4 },
  { s0: -68, s1: -60, o0: G, o1: -3.2, open: ['w'], kind: 2, lit: 0.9, y: 6.0, h: 3.6 },
  { s0: -44, s1: -36, o0: G, o1: -3.2, open: ['w'], kind: 0, lit: 1, y: 6.0, h: 3.6 },
  { s0: 44, s1: 54.5, o0: G, o1: -3.2, open: ['w'], kind: 1, lit: 1, y: 4.8, h: 3.6 },
  { s0: -64.5, s1: -44, o0: 9.5, o1: L.glassE, open: ['e'], kind: 0, lit: 1, y: L.slab, h: 3.1 },
  { s0: 34, s1: 52, o0: 9.5, o1: L.glassE, open: ['e'], kind: 2, lit: 1, y: L.slab, h: 3.1 },
  { s0: -84, s1: -70, o0: 9.5, o1: L.glassE, open: ['e'], kind: 3, lit: 1, y: L.slab, h: 3.1 },
];
export const SOUTH_BASE_LINE = offsetLine(endLine(-1), -1.6);
export const TERRACE_O = 19.6;
/** Raised beds beside the passage mouths: [s0, s1, o]. */
export const BEDS: [number, number, number][] = [[-16.5, -12.5, 16.2], [12.5, 16.5, 16.2]];
