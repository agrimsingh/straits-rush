/** Plan and profile of the Helix. Pure data and maths, shared by meta and geometry.
 * s: metres along the arc from mid-span, positive southward.
 * e: lateral offset, positive to the right of +s (west, the bay side).
 * h: height above the deck. */
import type { Vec2, Vec3 } from '../_kit/meta';

export type V2 = [number, number];
export type V3 = [number, number, number];

export const ORIGIN: V3 = [847.6, 4.0, -491.8];
export const ARC = { x: 556.95, z: -511.43, r: 291.36, a0: 0.06746 };
export const WATER = 1.0 - ORIGIN[1];
/** Seabed reach for piles (world y = -4.5). */
export const BED = -8.5;
/** Deck top in local y: 11.9 m above the water. The whole arc is level. */
export const DECK = 8.9;

const CX = ARC.x - ORIGIN[0], CZ = ARC.z - ORIGIN[2], R = ARC.r, A0 = ARC.a0;

export const PITCH = 65;
export const FRAME = PITCH / 24;
export const PIERS = [-97.5, -32.5, 32.5, 97.5];
/** The full 281 m structure: 43 + 3 x 65 + 43 m. */
export const S_N = -51 * FRAME, S_S = 51 * FRAME;
/** Half of the clear walkway. Real value 3.0; widened a little for karts. */
export const HALF = 3.6;
export const CHORD_E = 4.68, CHORD_H = -0.375;

export const POD_E = 10.2, POD_A = 6.3, POD_B = 3.7;
/** Half length of the pod entrance along s. */
export const POD_GATE = FRAME;

export const loc = (x: number, z: number): V2 => [x - ORIGIN[0], z - ORIGIN[2]];
export const smooth01 = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

export interface St { x: number; y: number; z: number; tx: number; tz: number }

export function station(s: number): St {
  const a = A0 + s / R, c = Math.cos(a), n = Math.sin(a);
  return { x: CX + R * c, y: DECK, z: CZ + R * n, tx: -n, tz: c };
}
export function off(p: St, e: number, h = 0): V3 { return [p.x - p.tz * e, p.y + h, p.z + p.tx * e]; }
export function at(s: number, e = 0, h = 0): V3 {
  const a = A0 + s / R, r = R - e;
  return [CX + r * Math.cos(a), DECK + h, CZ + r * Math.sin(a)];
}
export function plan(s: number, e = 0): V2 { const p = at(s, e); return [p[0], p[2]]; }
/** Inverse of plan(): [s, e]. */
export function toSE(x: number, z: number): V2 {
  const dx = x - CX, dz = z - CZ;
  return [(Math.atan2(dz, dx) - A0) * R, R - Math.hypot(dx, dz)];
}
/** Heading (0 = -Z, CCW) of travel along +s scaled by dir. */
export const face = (p: St, dir = 1) => Math.atan2(-p.tx * dir, -p.tz * dir);
export const heading = (s: number, dir = 1) => face(station(s), dir);

/** Pod outline in arc coordinates, angle 0 = outer (west) tip. */
export function podSE(i: number, a: number, k = 1): V2 {
  return [PIERS[i] + POD_A * k * Math.sin(a), POD_E + POD_B * k * Math.cos(a)];
}

/** Evenly spaced samples of [a, b] with at most `step` spacing. */
export function range(a: number, b: number, step: number): number[] {
  const n = Math.max(1, Math.ceil(Math.abs(b - a) / step - 1e-6));
  return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
}

// ---------- in-game Bayfront Bridge ----------
/** Surface height of the Bayfront Bridge deck in world coordinates, from the baked roads. */
const ROAD_PROFILE: V2[] = [[-280, 5.15], [-336, 6.0], [-391, 6.72], [-446, 7.28], [-502, 7.59], [-557, 7.4], [-613, 6.44], [-664, 5.05], [-684, 4.45], [-695, 4.05]];
export function roadY(z: number): number {
  const P = ROAD_PROFILE;
  if (z >= P[0][0]) return P[0][1];
  for (let i = 1; i < P.length; i++) if (z >= P[i][0]) return P[i - 1][1] + ((P[i][1] - P[i - 1][1]) * (z - P[i - 1][0])) / (P[i][0] - P[i - 1][0]);
  return P[P.length - 1][1];
}

// ---------- swept centrelines ----------
/** A sampled centreline running outward from the bridge; d is the distance along it. */
export interface Way<I extends string = string> {
  id: I; s0: number; dir: 1 | -1; len: number; pts: St[]; step: number;
  /** Half width at d. */
  half: (d: number) => number;
  /** Distance at which the descent begins. */
  fall: number;
}

/** Drop fraction with parabolic transitions and a constant middle grade. */
function ease(t: number, k = 0.16): number {
  t = Math.min(1, Math.max(0, t));
  const g = 1 / (1 - k);
  if (t < k) return (g * t * t) / (2 * k);
  if (t > 1 - k) return 1 - (g * (1 - t) ** 2) / (2 * k);
  return g * (t - k / 2);
}

const unit = (v: V2): V2 => { const l = Math.hypot(v[0], v[1]); return [v[0] / l, v[1] / l]; };

/** Chain of cubic segments given in world coordinates: [end, heading, handle out, handle in]. */
type Leg = [V2, V2, number, number];
function curve(start: V2, t0: V2, legs: Leg[]): V2[] {
  const raw: V2[] = [start];
  let c0 = start, h0 = unit(t0);
  for (const [end, hd, a, b] of legs) {
    const f = loc(end[0], end[1]), h1 = unit(hd);
    const c1 = [c0[0] + h0[0] * a, c0[1] + h0[1] * a], c2 = [f[0] - h1[0] * b, f[1] - h1[1] * b];
    const N = 240;
    for (let i = 1; i <= N; i++) {
      const t = i / N, u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      raw.push([0, 1].map((k) => w[0] * c0[k] + w[1] * c1[k] + w[2] * c2[k] + w[3] * f[k]) as V2);
    }
    c0 = f; h0 = h1;
  }
  return raw;
}

function makeWay<I extends string>(id: I, s0: number, dir: 1 | -1, legs: Leg[],
  half: (d: number, len: number) => number, fall: number, y: (d: number, len: number) => number): Way<I> {
  const p = station(s0);
  const raw = curve([p.x, p.z], [p.tx * dir, p.tz * dir], legs);
  const cum = [0];
  for (let i = 1; i < raw.length; i++) cum.push(cum[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  const len = cum[cum.length - 1], n = Math.round(len), step = len / n;
  const pts: St[] = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const d = i * step;
    while (j < raw.length - 2 && cum[j + 1] < d) j++;
    const q = (d - cum[j]) / (cum[j + 1] - cum[j]);
    pts.push({ x: raw[j][0] + (raw[j + 1][0] - raw[j][0]) * q, y: y(d, len), z: raw[j][1] + (raw[j + 1][1] - raw[j][1]) * q, tx: 0, tz: 0 });
  }
  pts.forEach((q, i) => {
    const A = pts[Math.max(0, i - 1)], B = pts[Math.min(n, i + 1)], l = Math.hypot(B.x - A.x, B.z - A.z);
    q.tx = (B.x - A.x) / l; q.tz = (B.z - A.z) / l;
  });
  pts[0].tx = p.tx * dir; pts[0].tz = p.tz * dir;
  return { id, s0, dir, len, pts, step, fall, half: (d) => half(d, len) };
}

/** Where the drive links meet the road, in world coordinates at the measured road surface beside them. */
export const JOIN = {
  /** Level with the Bayfront Bridge deck at the mouth of the gap beside The Shoppes. */
  south: [852.0, roadY(-334), -334] as V3,
  /** On the at-grade approach toward Raffles Avenue. */
  north: [864.5, 4.05, -692] as V3,
};

const descend = (fall: number, foot: number, k: number) => (d: number, len: number) =>
  DECK + (foot - ORIGIN[1] - DECK) * ease((d - fall) / (len - 3 - fall), k);

export type Ramp = Way<'south' | 'north'>;
/** South run-out past the race join: follows the raised pavement beside Bayfront Bridge onto it. */
export const RUNOUT = 26;
/** Height of that pavement in world y, measured in game. */
const pavementY = (d: number) => 6.03 - 0.016 * d;
const SOUTH_LEN = (() => {
  const p = station(88), raw = curve([p.x, p.z], [p.tx, p.tz], [[[JOIN.south[0], JOIN.south[2]], [0.12, 1], 34, 28]]);
  return raw.reduce((l, q, i) => (i ? l + Math.hypot(q[0] - raw[i - 1][0], q[1] - raw[i - 1][1]) : 0), 0);
})();
/** Drive links from the level arc down to the road beside Bayfront Bridge. */
export const RAMPS: Ramp[] = [
  makeWay<'south'>('south', 88, 1, [[[JOIN.south[0], JOIN.south[2]], [0.12, 1], 34, 28], [[JOIN.south[0] + 1.6, JOIN.south[2] + RUNOUT], [0.14, 1], 8, 8]],
    (d) => HALF - 0.3 * smooth01((d - SOUTH_LEN + 15) / 15), 16,
    (d) => {
      const j = JOIN.south[1] - ORIGIN[1];
      return d < SOUTH_LEN ? DECK + (j - DECK) * ease((d - 16) / (SOUTH_LEN - 16), 0.14) : pavementY(d - SOUTH_LEN) - 0.06 - ORIGIN[1];
    }),
  makeWay<'north'>('north', -112, -1, [[[JOIN.north[0], JOIN.north[2]], [0.12, -1], 40, 32]],
    (d, len) => HALF + 1.2 * smooth01((d / len - 0.4) / 0.6), 18, descend(18, JOIN.north[1], 0.16)),
];
/** Distance along each ramp at which the race path meets the road. */
export const joinD = (r: Ramp) => (r.id === 'south' ? SOUTH_LEN : r.len);

export function wayAt(r: Way, d: number): St {
  const f = Math.min(r.pts.length - 1, Math.max(0, d / r.step));
  const i = Math.min(r.pts.length - 2, Math.floor(f)), t = f - i, a = r.pts[i], b = r.pts[i + 1];
  const tx = a.tx + (b.tx - a.tx) * t, tz = a.tz + (b.tz - a.tz) * t, l = Math.hypot(tx, tz);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, tx: tx / l, tz: tz / l };
}
export const wayP = (r: Way, d: number, e = 0, h = 0): V3 => off(wayAt(r, d), e, h);
/** Sign of the offset on a ramp that points away from the arc (east). */
export const rampOut = (r: Ramp) => -r.dir;

/** Where each edge of a ramp leaves the walkway. */
function edges(r: Ramp) {
  const find = (sign: number) => {
    for (let d = 0; d < r.len; d += 0.25) {
      const p = wayP(r, d, sign * r.half(d));
      const [s, e] = toSE(p[0], p[2]);
      if (e < -HALF) return { d, s };
    }
    return { d: r.len, s: r.s0 };
  };
  return { out: find(rampOut(r)), inn: find(-rampOut(r)) };
}
export const FORKS = RAMPS.map(edges);

// ---------- promenade landings ----------
/** One sloped flight or level rest of a stair. `a` is the upper end. */
export interface Flight { a: V3; b: V3; w: number; ux: number; uz: number }

function stairs(from: V3, hd: V2, w: number, drops: number[], slope: number, rest: number): Flight[] {
  const [ux, uz] = unit(hd), out: Flight[] = [];
  let p = from;
  const push = (run: number, drop: number) => {
    const q: V3 = [p[0] + ux * run, p[1] - drop, p[2] + uz * run];
    out.push({ a: p, b: q, w, ux, uz });
    p = q;
  };
  drops.forEach((drop, i) => { push(drop / slope, drop); if (i < drops.length - 1) push(rest, 0); });
  return out;
}
/** Point on a flight: t 0..1 along, k across (positive to the right of travel downhill). */
export const flightP = (f: Flight, t: number, k = 0, h = 0): V3 =>
  [f.a[0] + (f.b[0] - f.a[0]) * t - f.uz * k, f.a[1] + (f.b[1] - f.a[1]) * t + h, f.a[2] + (f.b[2] - f.a[2]) * t + f.ux * k];

const W3 = (x: number, z: number, y = DECK): V3 => [x - ORIGIN[0], y, z - ORIGIN[2]];
const DROPS = [3, 3, DECK - 6];

/** Length of the level landing past the north end, spanning the promenade path beneath. */
export const NORTH_LANDING = 8, NORTH_HW = 3.2;
/** North stair, following w395120469 down into Youth Olympic Park. */
export const STAIR_N = stairs(at(S_N - NORTH_LANDING), unit([-0.37, -0.93]), 2 * NORTH_HW, DROPS, 0.45, 2.6);

/** Outline of the north landing: west and east edges at the arc end, then at the stair head. */
export const NORTH_PAD: V3[] = [at(S_N, HALF), flightP(STAIR_N[0], 0, -NORTH_HW), flightP(STAIR_N[0], 0, NORTH_HW), at(S_N, -HALF)];

/** South terrace in front of The Shoppes. The stair leaves its west side near the line of w149965111. */
const TW = 4;
export const STAIR_S = stairs(W3(798.5, -362.6), [-1, -0.08], TW, DROPS, 0.5, 2.2);
/** Terrace outline from the east deck edge round to the west deck edge. */
export const TERRACE: V3[] = [at(S_S, -HALF), W3(807.6, -355.2), W3(798.5, -356.1), flightP(STAIR_S[0], 0, -TW / 2), flightP(STAIR_S[0], 0, TW / 2), at(S_S, HALF)];

// ---------- grind rail ----------
/** Beside the east balustrade. */
export const RAIL_S0 = 60, RAIL_S1 = -84, RAIL_E = -3.15;
/** Height of the rail top above the deck. Both ends dip for drive-on. */
export const railH = (s: number) => 0.3 + 0.4 * smooth01(Math.min(RAIL_S0 - s, s - RAIL_S1) / 10);

// ---------- route ----------
/** Race route from the south join to the north join. */
export function route(step: number): St[] {
  const [S, N] = RAMPS;
  return [
    ...range(joinD(S), 0, step).map((d) => wayAt(S, d)),
    ...range(S.s0, N.s0, step).slice(1).map(station),
    ...range(0, N.len, step).slice(1).map((d) => wayAt(N, d)),
  ];
}

export const r2 = (v: number) => Math.round(v * 100) / 100;
export const v3r = (p: Vec3): V3 => [r2(p[0]), r2(p[1]), r2(p[2])];
export const v2r = (p: Vec2 | Vec3): V2 => [r2(p[0]), r2(p[p.length - 1])];

/** Runs of balustrade along one side of the arc (side +1 west, -1 east), as [s0, s1]. */
export function arcRuns(side: 1 | -1): V2[] {
  const gaps: V2[] = side > 0
    ? PIERS.map((p) => [p - POD_GATE, p + POD_GATE] as V2)
    : [[FORKS[1].inn.s, FORKS[1].out.s], [FORKS[0].out.s, FORKS[0].inn.s]];
  const runs: V2[] = [];
  let s = S_N;
  for (const [a, b] of gaps) { if (a > s) runs.push([s, a]); s = b; }
  runs.push([s, S_S]);
  return runs;
}

/** Angular half opening of the pod rim where the neck joins. */
export const NECK_A = Math.asin(POD_GATE / POD_A);

/** Loop around pod i: neck, rim and back, at floor level. */
export function podLoop(i: number, n: number): V3[] {
  const c = PIERS[i], lim = Math.PI - NECK_A;
  return [at(c + POD_GATE, HALF), ...range(lim, -lim, (2 * lim) / n).map((a) => at(...podSE(i, a))), at(c - POD_GATE, HALF)];
}
