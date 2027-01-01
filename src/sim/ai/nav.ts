// Baked navigation: safe corridor, racing lines, corners and route payoffs per course and class.
import type { Course, CourseSample, EdgeKind, Route, RouteKind } from '../race/course';
import { clamp, handlingKey, headingOf, isSlowSurface, surfaceFactor, wrapAngle, type Handling, type Level } from './handling';
import { trackInfo, type TrackPathInfo } from './trackdata';
import { modeSpec } from './traversal';
import { AI_TUNING } from './tuning';
import type { AiNav } from './types';

const N = AI_TUNING.nav;

export interface Corner {
  id: number;
  route: number;
  /** Route distances. `exit` may exceed the route length when a corner spans the start line. */
  entry: number;
  apex: number;
  exit: number;
  dir: 1 | -1;
  /** Total heading change, radians, unsigned. */
  turn: number;
  /** Tightest radius of the fast line. */
  radius: number;
  /** Mean radius over the corner. */
  meanRadius: number;
  level: Level;
  /** A gentle bend close to the widest drift arc. */
  flow?: boolean;
  /** The corner needs a drift to hold speed. */
  forced: boolean;
  allowed: boolean;
  /** Where the drift should begin (after the hop), on the same unwrapped scale as `entry`. */
  driftStart: number;
  /** Latest release point on the same scale. */
  driftEnd: number;
  exitHeading: number;
  speed: number;
  /** Metres of road from this exit to the next opposite corner. */
  gapToNext: number;
  apexInfo: { s: number; dir: 1 | -1; turn: number };
}

/** Start of a rail or wall ride. `optional` ones sit beside the road and are taken by choice. */
export interface NavEntry { mode: 'rail' | 'wall'; s0: number; s1: number; offset: number; rise: number; side: number; optional: boolean; /** Wall rides reached from a starter ramp. */ ramp?: boolean }

export interface NavRoute {
  route: Route;
  index: number;
  n: number;
  closed: boolean;
  spacing: number;
  length: number;
  cx: Float64Array; cz: Float64Array; cy: Float64Array;
  lx: Float64Array; lz: Float64Array;
  heading: Float64Array;
  /** Corridor bounds for the offset: lo (right, <= hi) and hi (left). */
  lo: Float64Array; hi: Float64Array;
  fast: Float64Array; safe: Float64Array;
  /** Signed curvature and heading of the fast line. */
  curv: Float64Array;
  lineHeading: Float64Array;
  /** Speed limits with and without drifting, including braking. */
  vDrift: Float64Array; vGrip: Float64Array;
  /** 0..1 how much personal spread is welcome here. */
  spread: Float64Array;
  straight: Float64Array;
  /** Distance to the end of the current mode run, and to the next special section. */
  modeLeft: Float64Array;
  modeNext: Float64Array;
  /** Cumulative time from s = 0 along the fast line. */
  time: Float64Array;
  total: number;
  timeSlow: number;
  corners: Corner[];
  /** Fractions and flags for branches. */
  usable: boolean;
  gain: number;
  risk: number;
  /** Main-route positions where a branch's ends actually lie. They can differ from its nominal `p0` and `p1`. */
  splitAt: number; mergeAt: number;
  /** Branch start line expressed as an offset on the main route. */
  entryFast: number; entrySafe: number;
  /** Corridor at the branch mouth in main-route offsets, and metres past the split over which the two roads stay joined. */
  entryLo: number; entryHi: number; joined: number;
  /** Corridor where the roads part, which a kart in the mouth should already be inside. */
  gateLo: number; gateHi: number;
  /** Shift of the aim toward the main road, so the kart reaches the split turned as the branch line expects. */
  entryCut: number;
  /** True when the bend at the mouth needs a drift to be taken from the main road's heading. */
  mouthDrift: boolean;
  entries: NavEntry[];
  danger: Uint8Array;
  ramps: number[];
  hasDrops: boolean;
  /** Distance of a drop edge left (+) and right (-) of centre, or 1e6. */
  dropL: Float64Array; dropR: Float64Array;
  /** Direction of the corner that has a drop on its outside, else 0. */
  exposed: Int8Array;
  /** Per sample: distance to the next ramp (up to 8 m after one) and the drift-scored corner under it, or -1. */
  rampAt: Float64Array;
  cornerAt: Int32Array;
  /** Speed multiplier expected from boost strips. */
  strip: Float64Array;
  /** Metres of each segment along the fast line. */
  seg: Float64Array;
  /** Seconds of boost started at each sample, and its excess speed. */
  kick: Float64Array;
  kickGain: Float64Array;
  /** Data from the track runtime kept for driving. */
  glides: TrackPathInfo['glides'];
  hasStrips: boolean;
  boosts: number;
  boostAt: number;
  /** Speed for the sample when a transfer fixes it, else 0. */
  fixed: Float64Array;
}

export interface NavData {
  routes: NavRoute[];
  handling: Handling;
  top: number;
  /** Calibration inputs for field pace on this course. */
  pace: PaceFit;
}

export interface PaceFit {
  /** Share of lap time saved by drift boosts at full skill, and by tricks. */
  drift: number;
  trick: number;
  /** Share lost by following the safe line. */
  line: number;
  /** Share of lap time during which a pace cap acts. */
  open: number;
}

export const idxOf = (r: NavRoute, s: number): number => {
  let i = Math.floor(s / r.spacing + 0.5);
  if (r.closed) { if (i >= 0 && i < r.n) return i; i %= r.n; return i < 0 ? i + r.n : i; }
  return i < 0 ? 0 : i >= r.n ? r.n - 1 : i;
};

export function sampleArr(r: NavRoute, a: Float64Array, s: number): number {
  const f = s / r.spacing;
  if (r.closed) {
    let i = Math.floor(f);
    const u = f - i;
    if (i < 0 || i >= r.n) { i %= r.n; if (i < 0) i += r.n; }
    const j = i + 1 === r.n ? 0 : i + 1;
    return a[i] + (a[j] - a[i]) * u;
  }
  if (f <= 0) return a[0];
  if (f >= r.n - 1) return a[r.n - 1];
  const i = Math.floor(f);
  return a[i] + (a[i + 1] - a[i]) * (f - i);
}

export function sampleAngle(r: NavRoute, a: Float64Array, s: number): number {
  const f = s / r.spacing;
  let i = Math.floor(f);
  const u = f - i;
  let j: number;
  if (r.closed) { if (i < 0 || i >= r.n) { i %= r.n; if (i < 0) i += r.n; } j = i + 1 === r.n ? 0 : i + 1; }
  else if (f <= 0) return a[0];
  else if (f >= r.n - 1) return a[r.n - 1];
  else { j = i + 1; }
  let d = a[j] - a[i];
  if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI;
  return a[i] + d * u;
}

/** Point on a route at (s, offset). Past the end of an open route the path is extended straight on. */
export function pointOn(r: NavRoute, s: number, off: number, out: { x: number; y: number; z: number }): void {
  const ext = r.closed ? 0 : s > r.length ? s - r.length : s < 0 ? s : 0;
  if (ext !== 0) {
    const i = ext > 0 ? r.n - 1 : 0;
    const h = r.heading[i];
    out.x = r.cx[i] + r.lx[i] * off - Math.sin(h) * ext;
    out.z = r.cz[i] + r.lz[i] * off - Math.cos(h) * ext;
    out.y = r.cy[i];
    return;
  }
  const f = s / r.spacing;
  let i = Math.floor(f);
  const u = f - i;
  let j: number;
  if (r.closed) { if (i < 0 || i >= r.n) { i %= r.n; if (i < 0) i += r.n; } j = i + 1 === r.n ? 0 : i + 1; }
  else { if (i >= r.n - 1) { i = r.n - 1; j = i; } else j = i + 1; }
  out.x = r.cx[i] + (r.cx[j] - r.cx[i]) * u + (r.lx[i] + (r.lx[j] - r.lx[i]) * u) * off;
  out.z = r.cz[i] + (r.cz[j] - r.cz[i]) * u + (r.lz[i] + (r.lz[j] - r.lz[i]) * u) * off;
  out.y = r.cy[i] + (r.cy[j] - r.cy[i]) * u;
}

export const wrapS = (r: NavRoute, s: number) => {
  if (!r.closed) return s;
  s %= r.length;
  return s < 0 ? s + r.length : s;
};

/** Signed distance from a to b along a route. */
export const dS = (r: NavRoute, a: number, b: number) => {
  let d = b - a;
  if (r.closed) {
    const L = r.length;
    if (d >= L || d <= -L) d %= L;
    if (d > L / 2) d -= L; else if (d < -L / 2) d += L;
  }
  return d;
};

function wrapI(i: number, n: number, closed: boolean) {
  return closed ? ((i % n) + n) % n : i < 0 ? 0 : i >= n ? n - 1 : i;
}

function sideLimit(q: CourseSample, edge: EdgeKind, runoff: number, scale: number): number {
  const hw = q.halfWidth;
  const spec = modeSpec(q.mode);
  const m = spec.margin;
  let lim: number;
  switch (edge) {
    case 'verge': lim = hw - N.margin.verge * m; break;
    case 'wall': lim = hw - Math.max(N.margin.wall * m * (1 + N.wallPerScale * Math.max(0, scale - 1)) - runoff, N.roadMargin * m); break;
    case 'drop': lim = hw - Math.max(N.margin.drop * m * (1 + N.dropPerScale * Math.max(0, scale - 1)) - runoff, N.roadMargin * m); break;
    default: { const never: never = edge; return never; }
  }
  return Math.max(lim, hw * N.minCorridorFrac);
}

interface Strip {
  n: number; closed: boolean;
  cx: Float64Array; cz: Float64Array; lx: Float64Array; lz: Float64Array;
  lo: Float64Array; hi: Float64Array; d: Float64Array;
}

function at(st: Strip, i: number, d: number, axis: 0 | 1) {
  return axis === 0 ? st.cx[i] + st.lx[i] * d : st.cz[i] + st.lz[i] * d;
}

/** Coarse-to-fine projected relaxation of a path inside its corridor. */
function curv3(X: Float64Array, Z: Float64Array, a: number, b: number, c: number) {
  const ux = X[b] - X[a], uz = Z[b] - Z[a], vx = X[c] - X[b], vz = Z[c] - Z[b], wx = X[c] - X[a], wz = Z[c] - Z[a];
  const q = Math.sqrt((ux * ux + uz * uz) * (vx * vx + vz * vz) * (wx * wx + wz * wz));
  return q > 1e-9 ? (2 * (ux * vz - uz * vx)) / q : 0;
}

function relax(st: Strip, shortness: number) {
  const { n, closed, d, lo, hi } = st;
  const X = new Float64Array(n), Z = new Float64Array(n);
  const put = (i: number) => { X[i] = at(st, i, d[i], 0); Z[i] = at(st, i, d[i], 1); };
  for (let i = 0; i < n; i++) put(i);
  for (let k = 16; k >= 1; k >>= 1) {
    if (k * 8 > n) continue;
    let nodes: number[];
    if (closed) {
      const m = Math.round(n / k);
      nodes = Array.from({ length: m }, (_, j) => Math.floor((j * n) / m));
    } else {
      const m = Math.max(1, Math.round((n - 1) / k));
      nodes = Array.from({ length: m + 1 }, (_, j) => Math.round((j * (n - 1)) / m));
    }
    const m = nodes.length;
    const first = closed ? 0 : 1, last = closed ? m : m - 1;
    const iters = k >= 4 ? N.relaxIters * 3 : k === 2 ? N.relaxIters : Math.ceil(N.relaxIters / 2);
    for (let it = 0; it < iters; it++) {
      const back = it & 1;
      for (let jj = first; jj < last; jj++) {
        const j = back ? first + last - 1 - jj : jj;
        const i = nodes[j];
        if (hi[i] - lo[i] < 1e-6) continue;
        const b = nodes[wrapI(j - 1, m, closed)], c = nodes[wrapI(j + 1, m, closed)];
        let step: number;
        if (shortness >= 1 || (!closed && (j === 1 || j === m - 2))) {
          step = ((X[b] + X[c]) / 2 - X[i]) * st.lx[i] + ((Z[b] + Z[c]) / 2 - Z[i]) * st.lz[i];
        } else {
          // Equalise curvature with both neighbours (length-independent, so it does not hug apexes).
          const a = nodes[wrapI(j - 2, m, closed)], e = nodes[wrapI(j + 2, m, closed)];
          const l1 = Math.hypot(X[i] - X[b], Z[i] - Z[b]), l2 = Math.hypot(X[c] - X[i], Z[c] - Z[i]);
          const goal = (curv3(X, Z, a, b, i) * l2 + curv3(X, Z, i, c, e) * l1) / (l1 + l2 + 1e-9);
          const k0 = curv3(X, Z, b, i, c);
          X[i] += st.lx[i] * 0.1; Z[i] += st.lz[i] * 0.1;
          const g = (curv3(X, Z, b, i, c) - k0) / 0.1;
          X[i] -= st.lx[i] * 0.1; Z[i] -= st.lz[i] * 0.1;
          const lim = 0.15 * (l1 + l2);
          step = Math.abs(g) > 1e-7 ? clamp((goal - k0) / g, -lim, lim) : 0;
        }
        const v = clamp(d[i] + step * 0.9, lo[i], hi[i]);
        if (v !== d[i]) { d[i] = v; put(i); }
      }
    }
    if (k > 1) {
      for (let j = 0; j < (closed ? m : m - 1); j++) {
        const i0 = nodes[j];
        const i1 = j + 1 < m ? nodes[j + 1] : n;
        const d0 = d[i0], d1 = d[i1 % n];
        for (let i = i0 + 1; i < i1; i++) { d[i] = clamp(d0 + ((d1 - d0) * (i - i0)) / (i1 - i0), lo[i], hi[i]); put(i); }
      }
    }
  }
}

function smoothArr(a: Float64Array, w: number, closed: boolean, passes = 1): Float64Array {
  const n = a.length;
  let src = a;
  for (let p = 0; p < passes; p++) {
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = -w; k <= w; k++) s += src[wrapI(i + k, n, closed)];
      out[i] = s / (2 * w + 1);
    }
    src = out;
  }
  return src === a ? a.slice() : src;
}

function emptyRoute(r: Route): NavRoute {
  const n = r.samples.length;
  const A = () => new Float64Array(n);
  return {
    route: r, index: r.index, n, closed: r.closed, spacing: r.spacing, length: r.length,
    cx: A(), cz: A(), cy: A(), lx: A(), lz: A(), heading: A(), lo: A(), hi: A(), fast: A(), safe: A(),
    curv: A(), lineHeading: A(), vDrift: A(), vGrip: A(), spread: A(), straight: A(), modeLeft: A(), modeNext: A(), time: A(),
    total: 0, timeSlow: 0, corners: [], usable: true, gain: 0, risk: 0, splitAt: r.p0, mergeAt: r.p1, entryFast: 0, entrySafe: 0, entryLo: 0, entryHi: 0, joined: 0, gateLo: -1e6, gateHi: 1e6, entryCut: 0, mouthDrift: false, entries: [], danger: new Uint8Array(n), ramps: [],
    strip: A().fill(1), seg: A(), kick: A(), kickGain: A(), fixed: A(), hasDrops: false, dropL: A().fill(1e6), dropR: A().fill(1e6), exposed: new Int8Array(n), rampAt: A().fill(1e6), cornerAt: new Int32Array(n).fill(-1), glides: [], hasStrips: false, boosts: r.info.boosts ?? 0, boostAt: r.info.boostAt ?? 0,
  };
}

/** Relax a line for this route; branches get parent context so entry and exit flow. */
/** Minimum-curvature line pulled part of the way toward the shortest path. */
function relaxBlend(st: Strip, tightRef: number): Float64Array {
  const seed = st.d;
  st.d = seed.slice();
  relax(st, 0);
  if (N.shortness <= 0) return st.d;
  const smooth = st.d;
  st.d = seed.slice();
  relax(st, 1);
  const w = new Float64Array(st.n).fill(N.shortness);
  // Stay with the wide line through hairpins.
  for (let i = 0; i < st.n; i++) {
    const a = wrapI(i - 3, st.n, st.closed), b = wrapI(i + 3, st.n, st.closed);
    const turn = st.lx[a] * st.lz[b] - st.lz[a] * st.lx[b];
    const f = clamp(1 - (Math.abs(turn) / 18) * tightRef, 0, 1) * N.shortness;
    if (f < N.shortness) for (let k = -12; k <= 12; k++) { const j = wrapI(i + k, st.n, st.closed); w[j] = Math.min(w[j], f); }
  }
  const ws = smoothArr(w, 5, st.closed);
  for (let i = 0; i < st.n; i++) st.d[i] = smooth[i] + (st.d[i] - smooth[i]) * ws[i];
  return st.d;
}

function solve(course: Course, r: NavRoute, lo: Float64Array, hi: Float64Array, seed: Float64Array, parent: NavRoute | null, parentLine: Float64Array | null, tightRef: number): Float64Array {
  if (!parent || !parentLine) return relaxBlend({ n: r.n, closed: r.closed, cx: r.cx, cz: r.cz, lx: r.lx, lz: r.lz, lo, hi, d: seed }, tightRef);
  const ext = Math.max(2, Math.round(N.branchContext / r.spacing));
  const m = r.n + 2 * ext;
  const A = () => new Float64Array(m);
  const st: Strip = { n: m, closed: false, cx: A(), cz: A(), lx: A(), lz: A(), lo: A(), hi: A(), d: A() };
  const pt = { x: 0, y: 0, z: 0 };
  const fillCtx = (j: number, s: number, free: number) => {
    const i = idxOf(parent, s);
    const hd = sampleAngle(parent, parent.heading, s);
    pointOn(parent, s, 0, pt);
    st.cx[j] = pt.x; st.cz[j] = pt.z; st.lx[j] = -Math.cos(hd); st.lz[j] = Math.sin(hd);
    const base = sampleArr(parent, parentLine, s);
    st.d[j] = base;
    st.lo[j] = base + (parent.lo[i] - base) * free;
    st.hi[j] = base + (parent.hi[i] - base) * free;
  };
  for (let j = 0; j < ext; j++) {
    fillCtx(j, r.splitAt - (ext - j) * r.spacing, (j / ext) ** 0.7);
    fillCtx(ext + r.n + j, r.mergeAt + (j + 1) * r.spacing, (1 - (j + 1) / ext) ** 0.7);
  }
  // Widen the branch ends to the union with the parent where the ribbons overlap.
  const tmp = course.locateOn(0, r.cx[0], r.cy[0], r.cz[0], r.splitAt);
  const blend = Math.min(12, Math.floor(r.n / 4));
  for (let i = 0; i < r.n; i++) {
    const j = ext + i;
    st.cx[j] = r.cx[i]; st.cz[j] = r.cz[i]; st.lx[j] = r.lx[i]; st.lz[j] = r.lz[i];
    st.lo[j] = lo[i]; st.hi[j] = hi[i]; st.d[j] = seed[i];
    const edgeDist = Math.min(i, r.n - 1 - i);
    if (edgeDist < blend && !modeSpec(r.route.samples[i].mode).pinned) {
      course.locateOn(0, r.cx[i], r.cy[i], r.cz[i], r.route.samples[i].p + (i < blend ? r.splitAt - r.route.p0 : r.mergeAt - r.route.p1), tmp);
      const pi = idxOf(parent, tmp.s);
      const cos = r.lx[i] * parent.lx[pi] + r.lz[i] * parent.lz[pi];
      if (cos > 0.7 && tmp.offset > parent.lo[pi] && tmp.offset < parent.hi[pi] && Math.abs(parent.cy[pi] - r.cy[i]) < 1.5) {
        const w = 1 - edgeDist / blend;
        const plo = (parent.lo[pi] - tmp.offset) / cos, phi = (parent.hi[pi] - tmp.offset) / cos;
        st.lo[j] = Math.min(lo[i], lo[i] + (plo - lo[i]) * w);
        st.hi[j] = Math.max(hi[i], hi[i] + (phi - hi[i]) * w);
      }
      const plo = (parentLine[pi] - tmp.offset);
      st.d[j] = clamp(plo, st.lo[j], st.hi[j]);
    }
  }
  relaxBlend(st, tightRef);
  const out = st.d.slice(ext, ext + r.n);
  return out;
}

function lineGeometry(r: NavRoute, line: Float64Array): { curv: Float64Array; head: Float64Array; seg: Float64Array } {
  const { n, closed } = r;
  const X = new Float64Array(n), Z = new Float64Array(n);
  for (let i = 0; i < n; i++) { X[i] = r.cx[i] + r.lx[i] * line[i]; Z[i] = r.cz[i] + r.lz[i] * line[i]; }
  const head = new Float64Array(n), raw = new Float64Array(n), seg = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = wrapI(i - 1, n, closed), b = wrapI(i + 1, n, closed);
    head[i] = headingOf(X[b] - X[a], Z[b] - Z[a]);
    const c = wrapI(i + 1, n, closed);
    seg[i] = i === c ? 0 : Math.hypot(X[c] - X[i], Z[c] - Z[i]);
  }
  const w = 3;
  for (let i = 0; i < n; i++) {
    const a = wrapI(i - w, n, closed), b = wrapI(i + w, n, closed);
    const steps = closed ? 2 * w : b - a;
    let span = 0;
    for (let k = 0; k < steps; k++) span += seg[wrapI(a + k, n, closed)];
    raw[i] = wrapAngle(head[b] - head[a]) / Math.max(1, span);
  }
  return { curv: smoothArr(raw, 1, closed), head, seg };
}

/** Highest speed at which grip steering holds curvature `c`. */
function gripSpeed(c: number, h: Handling) {
  const fast = h.gripYaw / c;
  if (fast >= h.top) return fast;
  let v = Math.min(h.top, h.slowGripYaw / c);
  while (v > fast && v > N.minPlanSpeed) {
    const u = clamp((v / h.top - 0.4) / 0.6, 0, 1);
    if (v * c <= h.slowGripYaw + (h.gripYaw - h.slowGripYaw) * u) break;
    v -= 1;
  }
  return Math.max(v, fast);
}

function speedProfile(r: NavRoute, curv: Float64Array, seg: Float64Array, drift: boolean, h: Handling, out: Float64Array) {
  const { n, closed } = r;
  const cap = h.top * 1.6;
  const S = r.route.samples;
  for (let i = 0; i < n; i++) {
    const spec = modeSpec(S[i].mode);
    if (spec.keepSpeed) { out[i] = cap; continue; }
    const c = Math.max(1e-5, Math.abs(curv[i]));
    const m = 1 + (r.strip[i] - 1) * 0.6, ex = r.exposed[i] !== 0 && r.strip[i] <= 1;
    const g = c / (N.gripUse * (ex ? N.dropGrip : 1) * spec.grip * m);
    const lim = drift ? Math.max((h.tightYaw * m * N.driftUse * (ex ? N.dropDrift : 1) * spec.driftGrip) / c, gripSpeed(g, h)) : gripSpeed(g, h);
    out[i] = clamp(lim, N.minPlanSpeed, r.strip[i] > 1 ? cap * r.strip[i] : cap);
  }
  brakePass(r, seg, h, out);
}

function brakePass(r: NavRoute, seg: Float64Array, h: Handling, out: Float64Array) {
  const { n, closed } = r, S = r.route.samples;
  const dec = h.brakeDecel * N.planBrake;
  const passes = closed ? 2 : 1;
  for (let p = 0; p < passes; p++)
    for (let i = n - 1; i >= 0; i--) {
      const j = wrapI(i + 1, n, closed);
      if (j === i || modeSpec(S[i].mode).keepSpeed) continue;
      const v = Math.sqrt(out[j] * out[j] + 2 * dec * seg[i]);
      if (v < out[i]) out[i] = v;
    }
}

function levelFor(charge: number, h: Handling): Level {
  let l = 0;
  while (l < 3 && charge >= h.thresholds[l]) l++;
  return l as Level;
}

function findCorners(r: NavRoute, geoCurv: Float64Array, h: Handling, seg: Float64Array, noDrift: Uint8Array): Corner[] {
  const { n, closed } = r;
  const S = r.route.samples;
  const mix = new Float64Array(n);
  // On slower classes, notice flowing bends that a faster kart would drift.
  const flow = h.scale < 1 ? Math.pow(h.scale, -N.flowAssist) : 1;
  for (let i = 0; i < n; i++) mix[i] = (0.75 * geoCurv[i] + 0.25 * S[i].curvature) * h.top;
  const det = smoothArr(mix, 2, closed, 2);
  // Thresholds in required yaw rate, relative to what a drift can hold comfortably.
  const on = Math.max(h.wideYaw * 1.3, Math.min(h.neutralYaw * N.cornerOn, h.gripYaw * 0.45) / flow), off = Math.min(h.wideYaw * N.cornerOff, on * 0.8);
  let start = 0;
  if (closed) for (let i = 1; i < n; i++) if (Math.abs(det[i]) < Math.abs(det[start])) start = i;
  const val = (k: number) => det[(start + k) % n];
  type Run = { a: number; b: number; dir: 1 | -1 };
  const runs: Run[] = [];
  for (let k = 0; k < n; k++) {
    if (Math.abs(val(k)) < on) continue;
    const dir: 1 | -1 = val(k) > 0 ? 1 : -1;
    let a = k, b = k;
    const prevEnd = runs.length ? runs[runs.length - 1].b : -1;
    while (a > prevEnd + 1 && val(a - 1) * dir > off) a--;
    while (b < n - 1 && val(b + 1) * dir > off) b++;
    const prev = runs[runs.length - 1];
    if (prev && prev.dir === dir && (a - prev.b) * r.spacing < N.cornerMergeGap && (b - prev.a) * r.spacing < N.maxCornerLen * h.scale) prev.b = b;
    else runs.push({ a, b, dir });
    k = b;
  }
  // Split long compound corners at their slackest point.
  for (let q = 0; q < runs.length; q++) {
    const u = runs[q], len = u.b - u.a;
    if (len * r.spacing <= N.maxCornerLen * h.scale) continue;
    let cut = -1, low = Infinity;
    for (let k = u.a + Math.floor(len * 0.3); k <= u.a + Math.floor(len * 0.7); k++) if (val(k) * u.dir < low) { low = val(k) * u.dir; cut = k; }
    const g = Math.ceil(4 / r.spacing);
    runs.splice(q, 1, { a: u.a, b: cut - g, dir: u.dir }, { a: cut + g, b: u.b, dir: u.dir });
    q--;
  }
  const out: Corner[] = [];
  const widths = new Map<Corner, number>();
  for (const run of runs) {
    let turn = 0, peak = 0, len = 0, bad = 0, width = 0, vmin = Infinity, sumC = 0;
    const cum: number[] = [];
    for (let q = run.a; q <= run.b; q++) {
      const i = (start + q) % n;
      const j = wrapI(i + 1, n, closed);
      turn += wrapAngle(r.lineHeading[j] - r.lineHeading[i]) * run.dir;
      cum.push(turn);
      peak = Math.max(peak, geoCurv[i] * run.dir);
      sumC += geoCurv[i] * run.dir;
      len += seg[i] || r.spacing;
      if (!modeSpec(S[i].mode).drift || isSlowSurface(S[i].surface) || noDrift[i]) bad++;
      width += r.hi[i] - r.lo[i];
      vmin = Math.min(vmin, r.vDrift[i]);
    }
    if (turn < N.cornerMinTurn) continue;
    const cnt = run.b - run.a + 1;
    let mid = 0;
    while (mid < cnt - 1 && cum[mid] < turn / 2) mid++;
    const mean = Math.max(1e-3, Math.max(turn / Math.max(1, len), sumC / cnt));
    const st = r.strip[idxOf(r, ((start + run.a) % n) * r.spacing)];
    const speed = Math.min(h.top * (st > 1 ? 1 + (st - 1) * 0.8 : 1), vmin);
    const allowed = bad < cnt * 0.3 && speed > (h.entryFrac + N.driftMargin) * h.top;
    const entry = ((start + run.a) % n) * r.spacing;
    const apex = entry + mid * r.spacing;
    const spec = modeSpec(S[idxOf(r, apex)].mode);
    const c: Corner = {
      id: 0, route: r.index, entry, apex, exit: entry + (run.b - run.a) * r.spacing, dir: run.dir, turn,
      radius: 1 / Math.max(peak, mean), meanRadius: 1 / mean,
      level: 0, forced: allowed && peak * h.top > h.gripYaw * spec.grip * (r.exposed[idxOf(r, apex)] === run.dir ? N.dropGrip : 1.05), allowed,
      driftStart: entry, driftEnd: entry, exitHeading: r.lineHeading[(start + run.b) % n], speed,
      gapToNext: 0, apexInfo: { s: wrapS(r, apex), dir: run.dir, turn },
    };
    out.push(c); widths.set(c, width / cnt);
  }
  out.sort((p, q) => p.entry - q.entry);
  out.forEach((c, i) => {
    c.id = i;
    const next = out[(i + 1) % out.length], prev = out[(i - 1 + out.length) % out.length];
    const gap = (x: Corner, y: Corner) => Math.max(0, y.entry - x.exit + (closed && y.entry <= x.entry ? r.length : 0));
    const gapN = closed || i < out.length - 1 ? gap(c, next) : r.length - c.exit;
    const gapP = closed || i > 0 ? gap(prev, c) : c.entry;
    c.gapToNext = Math.max(0, gapN);
    // Grow the drift window over road that keeps bending the same way, spending a budget of
    // excess heading where the bend is slacker than the widest drift.
    const spec = modeSpec(S[idxOf(r, c.apex)].mode);
    const wf = clamp(widths.get(c)! / (2 * N.stretchWidthRef), 0.3, 1.2);
    const rateAt = (s: number) => h.chargeRate((Math.max(h.wideYaw * (c.flow ? 1.05 : 1.15), (sampleArr(r, geoCurv, s) * c.dir * c.speed) / spec.driftGrip))) * spec.charge;
    const grow = (from: number, sign: number, room: number) => {
      let spent = 0, d = 0;
      const budget = N.driftSlack * wf;
      for (let x = r.spacing; x <= Math.min(room, N.driftReach * c.speed); x += r.spacing) {
        const s = from + sign * x, j = idxOf(r, s);
        if (!modeSpec(S[j].mode).drift || isSlowSurface(S[j].surface) || noDrift[j]) break;
        const y = (geoCurv[j] * c.dir * c.speed) / spec.driftGrip;
        spent = Math.max(0, spent + ((h.wideYaw - y) * r.spacing) / c.speed);
        if (spent > budget) break;
        d = x;
      }
      return d;
    };
    c.flow = !c.forced && c.speed / c.meanRadius < h.wideYaw * N.flowBend;
    // On gentle bends, start at the bend itself and cut across the road.
    const lead = grow(c.entry, -1, c.flow ? c.speed * 0.3 : Math.min(c.forced ? c.speed * N.forcedLead : 1e9, gapP * (prev.dir === c.dir ? 0.4 : 0.6) - c.speed * h.hopTime));
    const trail = grow(c.exit, 1, gapN * (next.dir === c.dir ? 0.6 : 0.4));
    let cum = -N.driftOverhead;
    const at: number[] = [];
    for (let s = c.entry - lead; s <= c.exit + trail; s += r.spacing) {
      cum += (rateAt(s) * N.chargeEff * r.spacing) / c.speed;
      if (at.length < 3 && cum >= h.thresholds[at.length]) at.push(s);
    }
    // Not worth a drift when even its widest arc turns far harder than the road.
    const fits = c.speed / c.meanRadius > h.wideYaw * N.fitSlack || c.forced;
    c.level = c.allowed && fits ? ((c.flow ? Math.min(c.speed / c.meanRadius > h.wideYaw * 1.25 ? 2 : 1, at.length) : at.length) as Level) : 0;
    c.driftStart = c.level ? c.entry - lead : c.entry;
    c.driftEnd = c.level ? c.exit + trail : c.exit;
  });
  return out;
}

/** Entrances to rails and wall rides that lie on the route being driven. */
function findEntries(course: Course, r: NavRoute, h: Handling, info: TrackPathInfo | null) {
  const S = r.route.samples;
  for (let i = 0; i < r.n; i++) {
    const m = S[i].mode;
    if ((m === 'rail' || m === 'wall') && S[wrapI(i - 1, r.n, r.closed)].mode !== m) {
      let j = i;
      while (j < r.n - 1 && S[j + 1].mode === m) j++;
      const top = r.cy[Math.min(j, i + 4)];
      const ground = r.cy[wrapI(i - 2, r.n, r.closed)];
      const side = r.index ? Math.sign(course.locateOn(0, S[j].pos.x, S[j].pos.y, S[j].pos.z, S[j].p).offset) || 1 : 1;
      r.entries.push({ mode: m, s0: S[i].s, s1: S[j].s, offset: r.fast[i], rise: top - ground, side, optional: false });
    }
  }
  for (const f of course.features) {
    if (f.route !== r.index || (f.kind !== 'rail' && f.kind !== 'wallRide')) continue;
    const i = idxOf(r, f.s0);
    if (modeSpec(S[i].mode).pinned || r.entries.some((e) => Math.abs(dS(r, e.s0, f.s0)) < 20)) continue;
    if (f.kind === 'wallRide') {
      const side = f.offset >= 0 ? 1 : -1;
      const edge = side > 0 ? r.hi[i] : r.lo[i];
      // A starter ramp before the wall is the best way up.
      const ramps = info ? info.ramps.filter((q) => !q.glide) : course.features.filter((q) => q.kind === 'ramp' && q.route === r.index).map((q) => ({ s: q.s1, offset: q.offset, half: q.halfWidth }));
      // The nearest fitting ramp, so an ordinary jump further back is not mistaken for it.
      let ramp: (typeof ramps)[number] | undefined, gapTo = Infinity;
      for (const q of ramps) {
        const d = dS(r, q.s, f.s0);
        if (d > -25 && d < h.top * 1.2 && Math.abs(f.offset - (q.offset + side * q.half)) < 8 + q.half && Math.abs(d) < gapTo) { ramp = q; gapTo = Math.abs(d); }
      }
      if (ramp) {
        const o = ramp.offset + side * Math.max(0, ramp.half - 1.8);
        r.entries.push({ mode: 'wall', s0: ramp.s, s1: f.s1, offset: o, rise: 0, side, optional: true, ramp: true });
      } else r.entries.push({ mode: 'wall', s0: f.s0, s1: f.s1, offset: edge, rise: 0, side, optional: true });
    } else {
      const pts = course.rails?.[f.railId ?? -1]?.points;
      if (!pts || pts.length < 2) continue;
      let a = pts[0], s0 = f.s0, s1 = f.s1, off = f.offset;
      const z = pts[pts.length - 1];
      const la = course.locateOn(r.index, a.x, a.y, a.z), lz = course.locateOn(r.index, z.x, z.y, z.z);
      if (dS(r, la.s, lz.s) < 0) { a = z; s0 = lz.s; s1 = lz.s + dS(r, lz.s, la.s); off = lz.offset; }
      const j = idxOf(r, s0);
      if (r.danger[idxOf(r, s1 + 10)] && S[idxOf(r, s1 + 10)].mode !== 'road') continue;
      r.entries.push({ mode: 'rail', s0, s1, offset: off, rise: a.y - S[j].pos.y, side: 0, optional: true });
    }
  }
}

/** Where a slow branch ribbon crosses the main road, steer the main line around it. */
function avoidSlowOverlaps(course: Course, r: NavRoute) {
  const lc = { ...course.locateOn(0, r.cx[0], r.cy[0], r.cz[0], 0) };
  const squeezeLo = new Float64Array(r.n), squeezeHi = new Float64Array(r.n);
  for (const b of course.routes.slice(1)) {
    for (const q of b.samples) {
      if (!isSlowSurface(q.surface)) continue;
      course.locateOn(0, q.pos.x, q.pos.y, q.pos.z, q.p, lc);
      const i = idxOf(r, lc.s), m = r.route.samples[i];
      if (isSlowSurface(m.surface) || Math.abs(q.pos.y - m.pos.y) > 2) continue;
      const reach = q.halfWidth / (1 + q.halfWidth / m.halfWidth) + 1.2;
      for (let k = -4; k <= 4; k++) {
        const j = wrapI(i + k, r.n, r.closed);
        if (lc.offset >= 0) squeezeHi[j] = Math.max(squeezeHi[j], r.hi[j] - (lc.offset - reach));
        else squeezeLo[j] = Math.max(squeezeLo[j], lc.offset + reach - r.lo[j]);
      }
    }
  }
  const a = smoothArr(squeezeLo, 3, r.closed), b = smoothArr(squeezeHi, 3, r.closed);
  for (let i = 0; i < r.n; i++) {
    const w = (r.hi[i] - r.lo[i]) * (a[i] > 0 && b[i] > 0 ? 0.35 : 0.55);
    r.lo[i] += Math.min(w, a[i]); r.hi[i] -= Math.min(w, b[i]);
  }
}

function bakeRoute(course: Course, route: Route, h: Handling, parent: NavRoute | null): NavRoute {
  const r = emptyRoute(route);
  const { n, closed } = r;
  const S = route.samples;
  const info = trackInfo(course, route);
  for (let i = 0; i < n; i++) {
    const q = S[i];
    r.cx[i] = q.pos.x; r.cy[i] = q.pos.y; r.cz[i] = q.pos.z;
    r.lx[i] = q.left.x; r.lz[i] = q.left.z; r.heading[i] = q.heading;
    const spec = modeSpec(q.mode);
    if (spec.pinned) { r.hi[i] = Math.min(spec.pinWidth, q.halfWidth); r.lo[i] = -r.hi[i]; }
    else {
      r.hi[i] = sideLimit(q, q.edgeL, q.runoffL, h.scale);
      r.lo[i] = -sideLimit(q, q.edgeR, q.runoffR, h.scale);
      // The inside of a very tight bend folds over itself.
      const c = q.curvature;
      if (c > 0) r.hi[i] = Math.min(r.hi[i], Math.max(1, 0.6 / c));
      else if (c < 0) r.lo[i] = -Math.min(-r.lo[i], Math.max(1, -0.6 / c));
    }
    if (info) {
      const q2 = info.at(q.s);
      if (q2.solid && !q2.overlap && !spec.pinned && q2.safeL - q2.safeR > 1) { r.hi[i] = Math.min(r.hi[i], q2.safeL); r.lo[i] = Math.max(r.lo[i], q2.safeR); }
    }
    if ((q.edgeL === 'drop' && q.runoffL < 4) || (q.edgeR === 'drop' && q.runoffR < 4)) r.danger[i] = 1;
  }

  // Drops beside the road: remember them and keep further away on the outside of corners.
  for (let i = 0; i < n; i++) {
    const q = S[i];
    if (modeSpec(q.mode).busy) continue;
    if (q.edgeL === 'drop' && q.runoffL < 6) { r.dropL[i] = q.halfWidth + q.runoffL; r.hasDrops = true; }
    if (q.edgeR === 'drop' && q.runoffR < 6) { r.dropR[i] = q.halfWidth + q.runoffR; r.hasDrops = true; }
  }
  if (r.hasDrops) {
    const reach = Math.ceil((h.top * 1.5) / r.spacing), back = Math.ceil(40 / r.spacing);
    const push = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const c = S[i].curvature, sg = c > 0 ? 1 : -1, sev = clamp((Math.abs(c) * h.top) / (h.gripYaw * 0.7), 0, 1);
      if (sev < 0.3 || (sg > 0 ? r.dropR[i] : r.dropL[i]) > 1e5) continue;
      for (let k = -reach; k <= back; k++) {
        const j = wrapI(i + k, n, closed), f = k < 0 ? 1 + (k / reach) * 0.7 : 1 - k / back;
        if ((sg > 0 ? r.dropR[j] : r.dropL[j]) > 1e5) continue;
        r.exposed[j] = sg;
        const x = sg * sev * f;
        if (Math.abs(x) > Math.abs(push[j])) push[j] = x;
      }
    }
    const ps = smoothArr(push, 4, closed);
    for (let i = 0; i < n; i++) {
      const e = Math.min(Math.abs(ps[i]) * N.dropOutside, (r.hi[i] - r.lo[i]) * 0.2);
      if (ps[i] > 0) r.lo[i] += e; else r.hi[i] -= e;
    }
  }

  if (!parent) avoidSlowOverlaps(course, r);
  // Begin moving in before the road narrows.
  if (!parent) {
    const sl = N.taper * r.spacing;
    for (let p = 0; p < (closed ? 2 : 1); p++)
      for (let i = n - 1; i >= 0; i--) {
        const j = wrapI(i + 1, n, closed);
        if (j === i || modeSpec(S[j].mode).busy || modeSpec(S[i].mode).busy) continue;
        r.hi[i] = Math.min(r.hi[i], Math.max(r.hi[j] + sl, 0.5));
        r.lo[i] = Math.max(r.lo[i], Math.min(r.lo[j] - sl, -0.5));
      }
  }
  const lo = r.lo.slice(), hi = r.hi.slice();
  // Keep reserve between the line and the corridor edge for tracking error and drift entry.
  for (let i = 0; i < n; i++) {
    const w = r.hi[i] - r.lo[i], res = Math.min(N.lineReserve * Math.max(1, h.scale), w * 0.15);
    let cm = 0;
    // Reach further back so the outside of a corner exit keeps its reserve.
    for (let k = -14; k <= 8; k += 2) cm += S[wrapI(i + k, n, closed)].curvature;
    const extra = Math.min(N.outsideReserve * Math.max(1, h.scale), w * 0.2) * clamp((Math.abs(cm / 12) * h.top) / h.neutralYaw, 0, 1);
    lo[i] += res + (cm > 0 ? extra : 0);
    hi[i] -= res + (cm < 0 ? extra : 0);
  }
  const noDrift = new Uint8Array(n);
  const win = (s0: number, s1: number, a: number, b: number) => {
    for (let s = s0; s <= s1 + 1e-6; s += r.spacing * 0.5) {
      const i = idxOf(r, s);
      const l = Math.max(r.lo[i], Math.min(a, r.hi[i])), u = Math.min(r.hi[i], Math.max(b, r.lo[i]));
      lo[i] = l; hi[i] = Math.max(l, u);
    }
  };
  for (const f of course.features) {
    if (f.route !== r.index) continue;
    switch (f.kind) {
      case 'ramp':
      case 'glidePad': {
        const i = idxOf(r, f.s0);
        // Leave small ramps on the edge of wide roads optional.
        const starter = !!info && !!f.ref?.endsWith('-starter');
        const edgeRamp = starter || !!info && f.kind === 'ramp' && Math.abs(f.offset) > S[i].halfWidth * 0.35 && !info.gaps.some((g) => Math.abs(dS(r, f.s1, g)) < 15);
        if (!starter) r.ramps.push(f.s0);
        // A window that misses the corridor would pinch it to a point.
        if (!edgeRamp && f.halfWidth < S[i].halfWidth - 1 && f.s1 - f.s0 < 60 && Math.min(r.hi[i], f.offset + f.halfWidth - 1.5) - Math.max(r.lo[i], f.offset - f.halfWidth + 1.5) > 1.5) win(f.s0 - 6, f.s1, f.offset - Math.max(0.5, f.halfWidth - 1.5), f.offset + Math.max(0.5, f.halfWidth - 1.5));
        for (let d = -15; d <= f.s1 - f.s0 + 20; d += r.spacing) noDrift[idxOf(r, f.s0 + d)] = 1;
        break;
      }
      case 'hazard':
      case 'gap': {
        // Leave the wider side open. Hazards spanning the road stay for tactics.
        const i = idxOf(r, (f.s0 + f.s1) / 2);
        const a = f.offset - f.halfWidth - N.hazardMargin, b = f.offset + f.halfWidth + N.hazardMargin;
        const right = a - r.lo[i], left = r.hi[i] - b;
        if (Math.max(left, right) < 1.5) {
          if (f.kind === 'gap') r.ramps.push(f.s0);
          break;
        }
        for (let s = f.s0 - 6; s <= f.s1 + 3; s += r.spacing / 2) {
          const j = idxOf(r, s);
          if (left > right) { r.lo[j] = Math.min(r.hi[j] - 1, Math.max(r.lo[j], b)); lo[j] = Math.min(hi[j], Math.max(lo[j], r.lo[j] + 0.3)); }
          else { r.hi[j] = Math.max(r.lo[j] + 1, Math.min(r.hi[j], a)); hi[j] = Math.max(lo[j], Math.min(hi[j], r.hi[j] - 0.3)); }
          r.danger[j] = 1; noDrift[j] = 1;
        }
        break;
      }
      case 'boostPad': case 'rail': case 'wallRide': case 'trapZone': case 'noOvertake':
        break;
      default: { const never: never = f.kind; void never; }
    }
  }
  const each = (s0: number, s1: number, fn: (i: number) => void) => { const m = Math.max(0, Math.ceil((s1 - s0) / r.spacing)); for (let q = 0; q <= m; q++) fn(idxOf(r, s0 + q * r.spacing)); };
  if (info) {
    r.glides = info.glides;
    if (info.boostAt !== null) r.boostAt = info.boostAt;
    for (const z of info.strips) {
      each(z.s0, z.s1, (i) => { r.strip[i] = Math.max(r.strip[i], z.mult); });
      r.hasStrips = true;
      if (!z.full) win(z.s0, z.s1, z.offset - z.half + 1, z.offset + z.half - 1);
    }
    for (const z of info.noDrift) each(z.s0, z.s1, (i) => { noDrift[i] = 1; });
    for (const z of info.transfers) each(z.s0, z.s1, (i) => { r.fixed[i] = (z.s1 - z.s0) / Math.max(0.3, z.duration); });
    for (const z of info.sweeps) {
      // Steer around the whole sweep of a moving hazard when there is room.
      const i = idxOf(r, (z.s0 + z.s1) / 2), a = z.lo - N.hazardMargin, b = z.hi + N.hazardMargin;
      const right = a - r.lo[i], left = r.hi[i] - b;
      if (Math.max(left, right) > 2) each(z.s0 - 8, z.s1 + 4, (j) => {
        if (left > right) { r.lo[j] = clamp(b, r.lo[j], r.hi[j] - 1); lo[j] = clamp(r.lo[j] + 0.3, lo[j], hi[j]); hi[j] = Math.max(hi[j], lo[j]); }
        else { r.hi[j] = clamp(a, r.lo[j] + 1, r.hi[j]); hi[j] = clamp(r.hi[j] - 0.3, lo[j], hi[j]); }
        r.danger[j] = 1;
      });
    }
  }
  const seed = new Float64Array(n);
  for (let i = 0; i < n; i++) seed[i] = info?.fast ? clamp(info.fast(S[i].s), lo[i], hi[i]) : 0.5 * (lo[i] + hi[i]);

  if (parent && route.kind !== 'rail' && route.kind !== 'wall') {
    const end = (i: number, p: number) => {
      const l = course.locateOn(0, r.cx[i], r.cy[i], r.cz[i], p), d = course.delta(p, l.p);
      return Math.abs(d) > N.endSlack && Math.abs(d) < 60 && Math.abs(l.offset) < l.halfWidth + S[i].halfWidth ? p + d : p;
    };
    r.splitAt = end(0, route.p0); r.mergeAt = end(n - 1, route.p1);
  }
  const fast = solve(course, r, lo, hi, seed, parent, parent?.fast ?? null, (h.top * 1.3) / h.tightYaw);
  r.fast = fast;
  if (info?.fast && N.trackLine > 0) for (let i = 0; i < n; i++) if (!parent || (i > 12 && i < n - 12)) fast[i] += (seed[i] - fast[i]) * N.trackLine;
  if (!parent) for (let i = 0; i < n; i++) fast[i] = clamp(fast[i], r.lo[i], r.hi[i]);
  // Branch ends may sit in the overlap with the parent.
  if (parent) for (let i = 0; i < n; i++) { r.lo[i] = Math.min(r.lo[i], fast[i]); r.hi[i] = Math.max(r.hi[i], fast[i]); }

  const raw = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const mid = 0.5 * (r.lo[i] + r.hi[i]);
    const ex = Math.min(N.safeExtra, 0.4 * (r.hi[i] - r.lo[i]));
    raw[i] = clamp(fast[i] + (mid - fast[i]) * N.safeCentre, r.lo[i] + ex, r.hi[i] - ex);
  }
  r.safe = smoothArr(raw, 3, closed, 2);
  for (let i = 0; i < n; i++) r.safe[i] = clamp(r.safe[i], r.lo[i], r.hi[i]);

  const g = lineGeometry(r, fast);
  r.curv = g.curv; r.lineHeading = g.head; r.seg = g.seg;
  speedProfile(r, g.curv, g.seg, true, h, r.vDrift);
  speedProfile(r, g.curv, g.seg, false, h, r.vGrip);

  // Spread: wide on straights, narrow in corners and near hard edges.
  const sp = new Float64Array(n);
  for (let i = 0; i < n; i++) sp[i] = modeSpec(S[i].mode).busy ? 0 : clamp(1.15 - Math.abs(g.curv[i]) * 60, 0, 1);
  const spMin = new Float64Array(n);
  for (let i = 0; i < n; i++) { let m = 1; for (let k = -5; k <= 5; k++) m = Math.min(m, sp[wrapI(i + k, n, closed)]); spMin[i] = m; }
  r.spread = smoothArr(spMin, 4, closed, 2);

  // Distance of straight road ahead and mode runs.
  const isStraight = (i: number) => Math.abs(S[i].curvature) < N.straightCurv;
  for (let p = 0; p < (closed ? 2 : 1); p++)
    for (let i = n - 1; i >= 0; i--) {
      const j = wrapI(i + 1, n, closed);
      r.straight[i] = !isStraight(i) ? 0 : j === i ? 0 : Math.min(N.straightMax, r.straight[j] + r.spacing);
      if (j === i) { r.modeLeft[i] = 0; r.modeNext[i] = 1e6; continue; }
      const same = S[i].mode === S[j].mode;
      r.modeLeft[i] = same ? Math.min(1e4, r.modeLeft[j] + r.spacing) : r.spacing;
      r.modeNext[i] = !same && modeSpec(S[j].mode).busy ? r.spacing : Math.min(1e6, r.modeNext[j] + r.spacing);
    }
  const dz = r.danger.slice();
  const dw = Math.ceil((h.top * 1.2) / r.spacing);
  for (let i = 0; i < n; i++) if (dz[i] || modeSpec(S[i].mode).busy) for (let k = -dw; k <= 3; k++) r.danger[wrapI(i + k, n, closed)] = 1;
  for (const s of r.ramps) for (let d = -30; d <= 20; d += r.spacing) r.danger[idxOf(r, s + d)] = 1;

  findEntries(course, r, h, info);
  r.corners = findCorners(r, g.curv, h, g.seg, noDrift);
  if (!h.canDriftBrake) {
    // Without braking inside a drift, slow down before the hop.
    let changed = false;
    for (const c of r.corners) {
      if (!c.allowed || c.speed >= h.top) continue;
      c.driftStart = Math.max(c.driftStart, c.entry - c.speed * 0.15);
      const from = c.driftStart - c.speed * (h.hopTime + 0.25);
      const i0 = Math.floor(from / r.spacing), i1 = Math.floor(c.exit / r.spacing);
      for (let q = i0; q <= i1; q++) {
        const i = wrapI(q, n, closed);
        r.vDrift[i] = Math.min(r.vDrift[i], c.speed);
      }
      changed = true;
    }
    if (changed) brakePass(r, g.seg, h, r.vDrift);
  }

  // Travel time with boosts earned in corners.
  let bonus = 0;
  const kick = (s: number, dur: number, gain: number) => { const i = idxOf(r, s); if (dur * gain > r.kick[i] * r.kickGain[i]) { r.kick[i] = dur; r.kickGain[i] = gain; } };
  if (r.boosts) {
    // Centre the boost on the slow ground, as tactics does, never before an authored trigger.
    let a = -1, b = -1;
    for (const q of S) if (q.mode === 'road' && isSlowSurface(q.surface)) { if (a < 0) a = q.s; b = q.s; }
    const cover = h.top * 1.2 * h.itemBoostTime * r.boosts;
    if (a >= 0) r.boostAt = Math.max(route.info.boostAt ?? 0, Math.min(a + Math.max(0, (b - a - cover) / 2), r.length - cover));
  }
  for (const c of r.corners) if (c.level > 0) {
    kick(c.exit, h.boostDurations[c.level - 1] * N.kickShare, h.driftGain);
    bonus += h.boostDurations[c.level - 1] * (h.driftGain / (1 + h.driftGain)) * 0.85;
  }
  for (const f of course.features) {
    if (f.route !== r.index) continue;
    if (f.kind === 'boostPad' && f.s1 - f.s0 < 40) {
      const i = idxOf(r, f.s0);
      if (Math.abs(fast[i] - f.offset) < f.halfWidth + 1) kick(f.s0, h.padTime, h.padGain);
    } else if (f.kind === 'ramp' && Math.abs(fast[idxOf(r, f.s1)] - f.offset) < f.halfWidth) kick(f.s1 + h.top * 0.8, N.trickTime, h.driftGain);
  }
  let tt = 0, slow = 0;
  for (let i = 0; i < n; i++) {
    r.time[i] = tt;
    const spec = modeSpec(S[i].mode);
    const v = r.fixed[i] || Math.min(h.top * r.strip[i], r.vDrift[i]) * spec.speed;
    tt += g.seg[i] / v;
    slow += g.seg[i] / (v * surfaceFactor(S[i].surface, h.t));
  }
  for (let i = 0; i < n; i++) {
    const s = i * r.spacing;
    for (const q of r.ramps) { const d = dS(r, s, q); if (d > -8 && d < r.rampAt[i]) r.rampAt[i] = d; }
    for (let q = 0; q < r.corners.length; q++) {
      const c = r.corners[q], d = dS(r, c.entry, s);
      if (c.level > 0 && d >= 0 && d < c.exit - c.entry) { r.cornerAt[i] = r.index * 1000 + q; break; }
    }
  }
  r.total = tt - Math.min(bonus, tt * 0.1);
  r.timeSlow = slow - Math.min(bonus, tt * 0.1);
  for (let i = 0; i < n && tt > 0; i++) r.time[i] *= r.total / tt;
  return r;
}

function timeBetween(r: NavRoute, a: number, b: number) {
  return sampleArr(r, r.time, b) - sampleArr(r, r.time, a);
}

/**
 * Drive a simple speed model along one or more stretches. `items` boosts fire on the second
 * stretch after `at` metres. Returns seconds taken.
 */
function driveTime(legs: [NavRoute, number, number][], h: Handling, items: number, at: number): number {
  const T = h.top, acc = h.t.boost.accel;
  let v = T * legs[0][0].strip[idxOf(legs[0][0], legs[0][1])], t = 0, left = 0, gain = 0, item = 0, fired = 0;
  const before = legs[0][2] - legs[0][1];
  let gone = -before;
  for (const [r, a, b] of legs) {
    const S = r.route.samples;
    for (let s = a; s < b - 1e-6; s += r.spacing) {
      const i = idxOf(r, s), len = (Math.min(r.spacing, b - s) * (r.seg[i] || r.spacing)) / r.spacing;
      const dt = len / Math.max(4, v);
  if (fired < items && gone >= at && item <= 0.1) { fired++; item = h.itemBoostTime; }
      if (r.kick[i] > 0 && (left <= 0 || r.kickGain[i] >= gain)) { left = Math.max(left, r.kick[i]); gain = r.kickGain[i]; }
      const spec = modeSpec(S[i].mode);
      const strong = item > 0 || (left > 0 && gain >= h.padGain * 0.99) || r.strip[i] > 1;
      const g = Math.max(r.strip[i] - 1, item > 0 ? h.itemGain : 0, left > 0 ? gain : 0);
      const surf = strong ? 1 : surfaceFactor(S[i].surface, h.t);
      const lim = Math.min(T * (1 + g) * surf * spec.speed, r.vDrift[i] * (g > 0 ? 1 + N.boostStretch : 1));
      if (r.fixed[i] > 0) v = r.fixed[i];
      else if (v < lim) v = Math.min(lim, v + (g > 0 ? acc : Math.max(2, N.recoverAccel * T * (1.05 - v / T))) * dt);
      else v = Math.max(lim, v - N.decay * dt);
      t += len / v;
      left -= dt; item -= dt;
      if (left <= 0) gain = 0;
      gone += Math.min(r.spacing, b - s);
    }
  }
  return t;
}

function paceFit(r: NavRoute, h: Handling): PaceFit {
  let drift = 0, trick = 0, boosted = 0;
  const save = h.driftGain / (1 + h.driftGain);
  for (const c of r.corners) if (c.level > 0) { const d = h.boostDurations[c.level - 1]; drift += d * save; boosted += d; }
  trick = r.ramps.length * 0.7 * N.trickTime * save;
  const safe = lineGeometry(r, r.safe);
  let a = 0, b = 0, capped = r.total;
  const S = r.route.samples;
  for (let i = 0; i < r.n; i++) {
    const lim = Math.min(h.top, r.vDrift[i]);
    a += r.seg[i] / lim; b += safe.seg[i] / Math.min(h.top, Math.max(N.minPlanSpeed, (h.tightYaw * N.driftUse) / Math.max(1e-5, Math.abs(safe.curv[i]))));
    if (r.strip[i] > 1 || r.fixed[i] > 0 || modeSpec(S[i].mode).keepSpeed) capped -= r.seg[i] / (r.fixed[i] || h.top * r.strip[i]);
  }
  const T = Math.max(1, r.total);
  return { drift: drift / T, trick: trick / T, line: Math.max(0, b / a - 1), open: clamp((capped - boosted * 0.5) / T, N.minOpen, 1) };
}

export function bakeNav(course: Course, h: Handling): NavData {
  const main = bakeRoute(course, course.routes[0], h, null);
  const routes = [main];
  for (let i = 1; i < course.routes.length; i++) {
    const route = course.routes[i];
    const r = bakeRoute(course, route, h, main);
    routes.push(r);
    const info = route.info;
    for (const [ln, key] of [[r.fast, 'entryFast'], [r.safe, 'entrySafe']] as const) {
      const e = { x: 0, y: 0, z: 0 };
      pointOn(r, Math.min(6, r.length / 4), sampleArr(r, ln, Math.min(6, r.length / 4)), e);
      r[key] = course.locateOn(0, e.x, e.y, e.z, r.splitAt).offset;
    }
    {
      const e = { x: 0, y: 0, z: 0 }, on = (s: number, o: number) => { pointOn(r, s, o, e); return course.locateOn(0, e.x, e.y, e.z, r.splitAt + s); };
      const at = Math.min(6, r.length / 4), a = on(at, sampleArr(r, r.lo, at)).offset, b = on(at, sampleArr(r, r.hi, at)).offset;
      r.entryLo = Math.min(a, b, r.entryFast, r.entrySafe); r.entryHi = Math.max(a, b, r.entryFast, r.entrySafe);
      const left = r.entryFast > 0;
      if (route.kind !== 'rail' && route.kind !== 'wall') for (let s = 0; s <= Math.min(N.joinMax, r.length / 3); s += 2) {
        const q = route.samples[idxOf(r, s)], c = on(s, 0), m = main.route.samples[idxOf(main, c.s)];
        if ((left ? q.edgeR : q.edgeL) !== 'verge' || (left ? m.edgeL : m.edgeR) === 'drop' || Math.abs(c.offset) > c.halfWidth + q.halfWidth || Math.abs(q.pos.y - m.pos.y) > 1.5 || modeSpec(q.mode).busy) break;
        r.joined = s;
      }
      if (r.joined > 0) {
        const g = Math.min(r.length, r.joined + 4);
        r.gateLo = sampleArr(r, r.lo, g); r.gateHi = sampleArr(r, r.hi, g);
        // The baked line expects to cross the split already turned toward the branch.
        const sg = left ? 1 : -1, turn = Math.max(0, wrapAngle(sampleAngle(r, r.lineHeading, 0) - sampleAngle(main, main.heading, r.splitAt)) * sg);
        const room = left ? r.entryFast - r.entryLo : r.entryHi - r.entryFast;
        const build = (h.top * (1 - Math.cos(Math.min(turn, 0.8))) * N.entryCut) / h.gripYaw;
        r.entryCut = -sg * Math.min(Math.max(0, room + N.entryCutSpare), build);
        const c = r.corners[0];
        if (c && c.allowed && c.entry < 8 && c.dir === sg && c.exit > 10) r.mouthDrift = (wrapAngle(c.exitHeading - sampleAngle(main, main.heading, r.splitAt)) * sg * h.top) / c.exit > h.gripYaw * N.mouthDrift;
      }
    }
    const span = route.p1 - route.p0;
    const ti = trackInfo(course, route), need = r.boosts;
    const ctx = 60, pre: [NavRoute, number, number] = [main, route.p0 - ctx, route.p0], post: [NavRoute, number, number] = [main, route.p1, route.p1 + ctx];
    const unusable = span <= 0 || info.aiWeight === 0 || !!ti?.branch?.aiExclude || (ti?.branch?.parent ?? 0) !== 0
      || (!!ti && ti.classes.length > 0 && !ti.classes.some((c) => Math.abs(c - h.scale) < 0.04))
      || (Math.max(info.minSpeed ?? 0, ti?.branch?.minSpeed ?? 0)) > h.top * (need ? 1.25 : 1.05);
    r.usable = !unusable;
    // Compare the same stretch driven both ways, spending the same boosts on each.
    const onMain = driveTime([pre, [main, route.p0, route.p1], post], h, need, r.boostAt);
    const onBranch = driveTime([pre, [r, 0, r.length], post], h, need, r.boostAt);
    const est = onMain - onBranch - N.branchPenalty;
    // Authored gains guide the estimate on fixtures. On real tracks the model stands alone, and
    // impossible values (such as metres given as seconds) are ignored.
    const sane = info.gain !== undefined && Math.abs(info.gain) < timeBetween(main, route.p0, route.p1) * 0.6;
    const w = !sane ? 0 : ti ? N.authoredTrack : N.authored;
    r.gain = est + (sane ? (info.gain! / (course.track ? h.scale : 1) - est) * w : 0);
    let tight = 0, narrow = 0, drop = 0;
    for (let k = 0; k < r.n; k++) {
      tight = Math.max(tight, (Math.abs(r.curv[k]) * h.top) / h.tightYaw);
      narrow = Math.max(narrow, clamp(1 - (r.hi[k] - r.lo[k]) / 8, 0, 1));
      if (r.danger[k]) drop++;
    }
    const auto = clamp(0.02 + Math.max(0, tight - 0.6) * 0.3 + narrow * 0.08 + (drop / r.n) * 0.05, 0, 0.6);
    r.risk = clamp(info.risk ?? (need > 0 ? auto * N.boostRisk : auto), 0, 1);
    if (r.risk > 0.15 && h.scale > 1.1 && route.kind !== 'alternate') r.risk = Math.min(1, r.risk * 1.2);
  }
  return { routes, handling: h, top: h.top, pace: paceFit(main, h) };
}

function fingerprint(c: Course, h: Handling) {
  let acc = c.length + c.features.length * 7 + (c.rails?.length ?? 0);
  for (const r of c.routes) {
    acc += r.length * 3 + r.p0;
    for (let i = 0; i < r.samples.length; i += 17) { const q = r.samples[i]; acc += q.pos.x * 0.37 + q.pos.z * 0.71 + q.halfWidth + q.runoffL * 1.3 + q.edgeR.length; }
  }
  return `${c.id}|${c.version}|${acc.toFixed(3)}|${handlingKey(h)}`;
}

const cache = new Map<string, NavData>();

/** Shared immutable nav data. `course` on the AiNav wrapper is always the caller's. */
export function navDataFor(course: Course, h: Handling, fresh = false): NavData {
  const key = fingerprint(course, h);
  let d = fresh ? undefined : cache.get(key);
  if (d && d.routes[0].route !== course.routes[0]) {
    // Same content from another build: cheap rebinding of the route references.
    const src = d;
    d = { ...src, handling: h, routes: src.routes.map((r, i) => ({ ...r, route: course.routes[i] })) };
  }
  if (!d) {
    d = bakeNav(course, h);
    if (cache.size >= N.cacheSize) cache.delete(cache.keys().next().value!);
    cache.set(key, d);
  }
  return d;
}

export interface BakedNav extends AiNav {
  data: NavData;
  corners(route: number): Corner[];
  safeOffset(route: number, s: number): number;
  corridor(route: number, s: number): { lo: number; hi: number };
  speedAt(route: number, s: number): number;
  usable(route: number): boolean;
  boostAt(route: number): number;
}

export function makeNav(course: Course, data: NavData, moves?: Record<RouteKind, boolean>): BakedNav {
  const R = data.routes;
  const ok = (i: number) => !!R[i]?.usable && (moves?.[R[i].route.kind] ?? true);
  const get = (i: number) => R[i] ?? R[0];
  return {
    course, data, usable: ok,
    lineOffset: (route, s) => sampleArr(get(route), get(route).fast, s),
    safeOffset: (route, s) => sampleArr(get(route), get(route).safe, s),
    speedAt: (route, s) => Math.min(data.top, sampleArr(get(route), get(route).vDrift, s)),
    corridor: (route, s) => ({ lo: sampleArr(get(route), get(route).lo, s), hi: sampleArr(get(route), get(route).hi, s) }),
    corners: (route) => get(route).corners,
    straightAhead: (route, s) => { const r = get(route); return r.straight[idxOf(r, s)]; },
    routeGain(route, boosts) {
      if (route === 0) return 0;
      const r = R[route];
      if (!ok(route)) return -Infinity;
      if (boosts < r.boosts) return -Infinity;
      return r.gain;
    },
    boostAt: (route) => get(route).boostAt,
    routeSuccess(route, skill) {
      if (route === 0) return 1;
      const r = R[route];
      if (!ok(route)) return 0;
      const f = N.riskLow + (N.riskHigh - N.riskLow) * (clamp(skill, 0, 100) / 100);
      return clamp(1 - r.risk * f, 0, 1);
    },
    nextApex(route, s, range) {
      const r = get(route), C = r.corners;
      let best: Corner | null = null, bd = range;
      for (let i = 0; i < C.length; i++) {
        let d = C[i].apexInfo.s - s;
        if (r.closed) { d %= r.length; if (d < 0) d += r.length; }
        if (d >= 0 && d <= bd) { bd = d; best = C[i]; }
      }
      return best ? best.apexInfo : null;
    },
  };
}
