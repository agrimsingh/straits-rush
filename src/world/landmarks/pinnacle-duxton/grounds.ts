// Pure layout of the west front, the garden deck and the park bank.
import { pointInRing, type Vec2, type Vec3 } from '../_kit/meta';
import { BASE, ground, mix2, PARK_PATH, PODIUM, TOWERS, tp, type P2, type Tower } from './layout';

/** Lower deck holding the court and the heritage garden, and the top of the canopy over it. */
export const SUNK = 6.4;
export const CANOPY = 9.2;

// ---------- frames ----------
export interface Axis { o: P2; u: P2; n: P2; rot: number }
function axis(a: Vec2, c: Vec2, side: number): Axis {
  const l = Math.hypot(c[0] - a[0], c[1] - a[1]), u: P2 = [(c[0] - a[0]) / l, (c[1] - a[1]) / l];
  return { o: [a[0], a[1]], u, n: [-u[1] * side, u[0] * side], rot: Math.atan2(-u[1], u[0]) };
}
export const ax = (F: Axis, s: number, d: number): P2 => [F.o[0] + F.u[0] * s + F.n[0] * d, F.o[1] + F.u[1] * s + F.n[1] * d];
export const axl = (F: Axis, p: Vec2): P2 => { const x = p[0] - F.o[0], z = p[1] - F.o[1]; return [x * F.u[0] + z * F.u[1], x * F.n[0] + z * F.n[1]]; };

/** West front: origin at the car park exit, s runs south, d runs into the deck. Builder frames use z = -d. */
export const WEST = axis(PODIUM[1], PODIUM[2], -1);
export const wa = (s: number, d: number): P2 => ax(WEST, s, d);
export const wl = (p: Vec2): P2 => axl(WEST, p);
export const w3 = (s: number, y: number, d: number): Vec3 => { const p = wa(s, d); return [p[0], y, p[1]]; };
export const wrect = (s0: number, s1: number, d0: number, d1: number): P2[] => [wa(s0, d0), wa(s1, d0), wa(s1, d1), wa(s0, d1)];
const W = (pts: P2[]): P2[] => pts.map(([s, d]) => wa(s, d));
/** Depth of the podium's west edge at s. */
const edgeD = (s: number) => { const [s0, d0] = wl(PODIUM[0]); return s < 0 ? (d0 * s) / s0 : 0; };
/** Point beside a tower's inner face: t metres from its first corner, o metres out. */
export const beside = (t: Tower, along: number, o: number): P2 => tp(t, along - t.L / 2, t.W / 2 + o);
const [TA, TB, TC, TD, TE] = TOWERS;

// ---------- west front ----------
/** Driveway out of the west exit. */
export const DRIVEWAY: P2[] = [[-53.6, -45.4], [-57.7, -43.7], [-60.2, -42.1], [-63.5, -39.6]];
/** Paired ramps either side of the exit. Distances are measured from the exit centre. */
export const RAMP = { lane: 2, depth: 4, landing: 3.5, mid: 6, foot: 42, head: 28, gate: 4, exit: 3.3, clear: 2.8 };
export const COURT_BOX = { s0: -35, s1: 27, d0: 8, d1: 26, split: -3 };
export const SHELTER = { s0: -42.5, s1: 20, d1: 30.5 };
export const BERM = { d0: 26, d1: 30.5, top: 9.0 };
const TRENCH = 34;

/** A straight flight between two plan points. */
export interface Flight { a: P2; b: P2; y0: number; y1: number; w: number }
export const flightRing = (f: Flight, grow = 0): P2[] => {
  const F = axis(f.a, f.b, 1), l = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]), h = f.w / 2 + grow;
  return [ax(F, 0, -h), ax(F, l, -h), ax(F, l, h), ax(F, 0, h)];
};

const cross = (p: Vec2, q: Vec2, a: Vec2, c: Vec2): P2 => {
  const ux = q[0] - p[0], uz = q[1] - p[1], vx = c[0] - a[0], vz = c[1] - a[1];
  const t = ((a[0] - p[0]) * vz - (a[1] - p[1]) * vx) / (ux * vz - uz * vx);
  return [p[0] + ux * t, p[1] + uz * t];
};
const E_IN = 5, E_OUT = 11;
/** Extent of the main stair along 1E. */
export const STAIR_AT = { head: 3, foot: 22 };
/** Foot of the south ramp's lower flight, which stops short of the forecourt. */
export const SOUTH_FOOT = 37;
export const rampFoot = (k: number) => (k > 0 ? SOUTH_FOOT : RAMP.foot);
/** Wide shallow stair from the street up to the heritage garden, parallel to 1E. */
export const SOUTH_STAIR: Flight = { a: beside(TE, STAIR_AT.foot, 8), b: beside(TE, STAIR_AT.head, 8), y0: 0.15, y1: SUNK, w: E_OUT - E_IN };
export const stairY = (along: number) => 0.15 + ((STAIR_AT.foot - along) / (STAIR_AT.foot - STAIR_AT.head)) * (SUNK - 0.15);
/** Estate lettering on the wall beside the main stair: centre, outward normal and height. */
export const MAIN_SIGN = { p: beside(TE, 17, E_IN + 0.3), n: [Math.sin(TE.rot), Math.cos(TE.rot)] as P2, y: 5.0, w: 5.4 };
/** Ramp in the trench behind the court, from the lower deck up to the garden. */
export const LINK_RAMP: Flight = { a: wa(12, 32.25), b: wa(-18, 32.25), y0: SUNK, y1: BASE, w: 3.5 };
export const LINK_LANDING = wrect(-22, -18, 30.5, TRENCH);
/** Stair from the heritage garden up to the walkway by 1E. */
export const LINK_STAIR: Flight = { a: wa(30, 24.5), b: wa(30, 34), y0: SUNK, y1: BASE, w: 3 };

/** Boundary between the upper garden and the lower deck, north to south. */
const eEnd = cross(beside(TE, 0, E_IN), beside(TE, 10, E_IN), PODIUM[2], PODIUM[3]);
export const SPLIT: P2[] = [wa(-46, edgeD(-46)), wa(-46, 6), beside(TA, -1, 5.5), beside(TA, 20, 5.5), wa(-47, TRENCH), wa(32, TRENCH), beside(TE, -3, E_IN), eEnd];
/** Upper garden deck at BASE. */
export const UPPER: P2[] = [PODIUM[0], ...SPLIT, ...PODIUM.slice(3)];

/** South-west corner of the lower deck, behind the ramp head. */
const corner = wa(RAMP.head + RAMP.gate + 1.5, RAMP.depth);
const headOut = beside(TE, STAIR_AT.head, E_OUT), footOut = beside(TE, STAIR_AT.foot, E_OUT);
/** Lower deck floor at SUNK, clear of the ramp band and the south stair. */
export const LOWER: P2[] = [wa(-46, RAMP.depth), ...SPLIT.slice(1, -1), beside(TE, STAIR_AT.head, E_IN), headOut, corner];
/** Retaining wall of the lower deck facing the forecourt, outward on the right of travel. */
export const COURT_WALL: P2[] = [corner, headOut];
/** Ground-level forecourt before the south stair. */
export const STAIR_APRON: P2[] = [eEnd, PODIUM[2], wa(RAMP.head + RAMP.gate, 0), wa(RAMP.head + RAMP.gate, RAMP.depth), corner, headOut, beside(TE, STAIR_AT.head, E_IN)];
/** Planted slope beside the south stair: u runs from head to foot, v outward from the stair. */
export function stairSlope(u: number, v: number): Vec3 {
  const p = mix2(mix2(headOut, footOut, u), mix2(mix2(headOut, corner, 0.75), beside(TE, STAIR_AT.foot - 2, E_OUT + 2.5), u), v);
  const inner = stairY(STAIR_AT.head + u * (STAIR_AT.foot - STAIR_AT.head)) - 0.1 * (1 - u) + 0.2 * u, outer = 0.4 + 0.6 * (1 - u) * (1 - u);
  return [p[0], inner + (outer - inner) * Math.min(1, v * 1.15), p[1]];
}
/** Solid block closing the ramp band beyond its north foot. */
export const CHEEKS: P2[][] = [[SPLIT[0], wa(-RAMP.foot, edgeD(-RAMP.foot)), wa(-RAMP.foot, RAMP.depth), wa(-46, RAMP.depth)]];

// ---------- garden deck ----------
/** Open ground of the upper garden, inside the walkway along the towers. */
export const GARDEN: P2[] = [beside(TA, 22, 6), beside(TA, 36, 6), beside(TB, 4, 6), beside(TB, 38, 6), beside(TC, 2, 6), beside(TC, 40, 6), wa(14, 92), beside(TD, 2, 6), beside(TD, 39, 6), wa(32, TRENCH + 0.5), wa(-47, TRENCH + 0.5)];

export const JUNCTION: P2 = [3, 46];
/** Paved walks across the upper garden, in west-frame coordinates. */
const WALKS: P2[][] = [
  // Main walk from the junction north and round to the ramp landing.
  [JUNCTION, [-40, 46.5], [-47, 44], [-50, 38], [-46, 36.5], [-20, 36.5]],
  // South to the walkway between 1D and 1E.
  [JUNCTION, [14, 41], [24, 37.5], [30, 35.5], [35, 37]],
  // The two straight walks toward 1C.
  [[-4, 46], [-4, 60], [-7, 77]],
  [[6, 45], [10, 52], [10, 82]],
  // Round the lawn enclosure.
  [[-42, 47], [-27, 66], [-20, 69.5], [-4, 66]],
  [[-20, 69.5], [-21, 76.5]],
  [[-47, 44], [-55, 49]],
  [[10, 72], [19, 74]],
];
export const DECK_PATHS: P2[][] = WALKS.map(W);

/** Sunken-looking lawn enclosure with the outlines of former blocks. */
const TRACES_W: P2[] = [[-38, 50.5], [-26, 63.5], [-19, 66], [-9, 63], [-9, 50.5]];
export const TRACES = W(TRACES_W);

/** Raised lawns: outline and heights at the first and the far side. */
export interface Terrace { ring: P2[]; from: P2; to: P2; h0: number; h1: number }
const terr = (pts: P2[], from: P2, to: P2, h0: number, h1: number): Terrace => ({ ring: W(pts), from: wa(...from), to: wa(...to), h0, h1 });
export const TERRACES: Terrace[] = [
  // Tree-lined strip behind the trench.
  terr([[-36, 39], [-24, 39], [-24, 44], [-36, 44]], [0, 39], [0, 44], 0.9, 0.3),
  terr([[-16, 37], [8, 37], [-2, 43.5], [-16, 44]], [0, 37], [0, 44], 1.1, 0.3),
  // Between the two straight walks.
  terr([[-1.5, 50], [5.5, 50], [7.5, 53], [7.5, 80], [-3.8, 76], [-1.5, 60]], [0, 50], [0, 79], 0.3, 1.3),
  // Toward 1B.
  terr([[-50, 51], [-44, 51], [-29, 68], [-31, 70]], [-47, 51], [-30, 69], 0.4, 1.0),
];

export const terraceH = (t: Terrace, p: Vec2) => {
  const dx = t.to[0] - t.from[0], dz = t.to[1] - t.from[1];
  const k = Math.max(0, Math.min(1, ((p[0] - t.from[0]) * dx + (p[1] - t.from[1]) * dz) / (dx * dx + dz * dz)));
  return BASE + t.h0 + (t.h1 - t.h0) * k;
};

export interface Pad { c: P2; rot: number; l: number; w: number }
const pad = (s: number, d: number, l: number, w: number, turn = 0): Pad => ({ c: wa(s, d), rot: WEST.rot + turn, l, w });
const padAt = (t: Tower, along: number, o: number, l: number, w: number): Pad => ({ c: beside(t, along, o), rot: t.rot, l, w });
export const padAt2 = (p: Pad, x: number, z: number): P2 => { const c = Math.cos(p.rot), s = Math.sin(p.rot); return [p.c[0] + x * c + z * s, p.c[1] - x * s + z * c]; };
export const padRing = (p: Pad, g = 0): P2[] => { const a = p.l / 2 + g, c = p.w / 2 + g; return [padAt2(p, -a, -c), padAt2(p, a, -c), padAt2(p, a, c), padAt2(p, -a, c)]; };

export const PLAYGROUNDS: Pad[] = [padAt(TD, 27, 9.5, 11, 6), pad(42.5, 42, 10, 7, 0.9), pad(15.5, 90, 9, 6, -0.3)];
export const PAVILIONS: Pad[] = [pad(-40, 41.5, 4, 4), pad(-13, 72, 4, 4), pad(21, 44, 4, 4)];
/** Community garden beds. */
export const ALLOTMENT = pad(15, 66.5, 5, 5);

export const onUpper = (p: Vec2) => pointInRing(p[0], p[1], UPPER);

// ---------- park bank ----------
/** Along the promenade: s runs south-east, d runs toward the towers. Builder frames use z = d. */
export const PROM = axis(PARK_PATH[1], PARK_PATH[2], 1);
export const pa = (s: number, d: number): P2 => ax(PROM, s, d);
export const p3 = (s: number, y: number, d: number): Vec3 => { const p = pa(s, d); return [p[0], y, p[1]]; };

const lerpKeys = (k: P2[], x: number) => {
  if (x <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (x <= k[i][0]) return k[i - 1][1] + ((k[i][1] - k[i - 1][1]) * (x - k[i - 1][0])) / (k[i][0] - k[i - 1][0]);
  return k[k.length - 1][1];
};
export const BANK = { s0: 6, s1: 114, toe: 5, rise: 3 };
/** Back of the bank, tucked into the podium. */
export const bankBack = (s: number) => lerpKeys([[6, 29.5], [39.2, 17.5], [53, 16], [94.7, 17.8], [114, 27]], s);
/** Crest of the grassy slope. */
export const bankCrest = (s: number) => lerpKeys([[6, 16], [40, 11.5], [62, 11], [114, 11]], s);
const promG = (s: number) => { const p = pa(s, 0); return ground(p[0], p[1]); };
/** Height of the terrace above the bank. */
export const terraceY = (s: number) => promG(s) + BANK.rise * lerpKeys([[6, 0], [22, 0.8], [50, 1], [98, 1], [114, 0]], s);
/** Height of the bank surface. */
export function bankY(s: number, d: number): number {
  const p = pa(s, d), g = ground(p[0], p[1]), top = Math.max(g, terraceY(s)), c = bankCrest(s);
  if (d >= c) return top;
  const t = Math.max(0, (d - BANK.toe) / (c - BANK.toe)), e = t * t * (3 - 2 * t) * 0.6 + t * 0.4;
  return g + (top - g) * e;
}
export const FITNESS = { s0: 90, s1: 106 };
export const onBank = (p: Vec2) => { const [s, d] = axl(PROM, p); return s > BANK.s0 - 4 && s < BANK.s1 + 4 && d > -2 && d < bankBack(s) + 4; };
