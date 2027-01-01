// Declarative track generator. A course is a list of plan segments (straights and arcs) plus
// features addressed in segment-relative metres, so sections can be edited or added cheaply.
import { headingOf, wrapAngle, type CoinSpot, type Pose, type SurfaceKind, type Vec3 } from '../../../sim/kart/types';
import type { FeatureKind, GreyboxLayout, PadDesc, RailDesc, RampDesc, RoadRibbon, RoadSample, TrackFeature, WallDesc, WaterDesc } from './types';

const DEG = Math.PI / 180;

/** A position on the course: segment id and metres from its start (negative counts back from its end). */
export type At = [seg: string, m?: number] | [seg: string, m: 'half' | 'end'];

export interface SegmentSpec {
  id: string;
  /** Straight length in metres. */
  len?: number;
  /** Turn in degrees, + = left. */
  turn?: number;
  radius?: number;
  /** Let the generator stretch this straight to close the loop. Use two, roughly perpendicular. */
  close?: boolean;
  /** Road half width. Defaults to CourseSpec.halfWidth. */
  halfWidth?: number;
  shoulder?: number | [left: number, right: number];
  surface?: SurfaceKind;
  shoulderSurface?: SurfaceKind;
  /** Which sides carry a ribbon wall. Default 'both'. */
  walls?: 'both' | 'left' | 'right' | 'none';
  /** Bank angle in degrees; positive raises the outside of the turn. */
  bank?: number;
}

export interface ElevationKey {
  at: At;
  y: number;
  /** Reach this key linearly instead of with an eased slope. */
  linear?: boolean;
}

/** A vertical step down in the ribbon. The approach is marked as a ramp. */
export interface DropSpec {
  id: string;
  at: At;
  /** Metres lost at the step. */
  drop: number;
  /** Rise (m) and length (m) of a ballistic lip built into the approach. */
  lip?: [rise: number, length: number];
  /** 0 or absent = ballistic take-off from the lip slope. */
  launch?: number;
  /** Length of void after the lip. `drop` is then measured at the far side. */
  gap?: number;
  /** Extra shoulder width (m) on each side of the run-out. */
  flare?: number;
  /** Length of the flared run-out in metres. Default 45. */
  runout?: number;
  label?: string;
}

export interface WindowSpec {
  from: At;
  to: At;
}

export type Attachment =
  /** `quiet` omits the named feature. `yaw` turns the wedge left of the road direction, in degrees. */
  | ({ type: 'kicker'; quiet?: boolean; yaw?: number; id: string; at: At; offset?: number; width: number; length: number; height: number; launch: number; label?: string; approach?: number })
  | ({ type: 'pad'; id: string; at: At; kind?: PadDesc['kind']; offset?: number; width?: number; length?: number; label?: string })
  /**
   * `entry` / `exit` heights ease to and from `height` over the first / last `ease` metres (default 15).
   * `bow` shifts the middle of the rail that many metres to the left.
   */
  | ({ type: 'rail'; id?: string; offset: number; height?: number; entry?: number; exit?: number; ease?: number; bow?: number; bowLength?: number; label?: string; approach?: number } & WindowSpec)
  /** Freestanding wall. `offset` may be a list of [metres along the wall, offset] keys. */
  | ({ type: 'wall'; id: string; offset: number | [along: number, offset: number][]; height?: number; rideable?: boolean; label?: string; approach?: number; approachOffset?: number } & WindowSpec)
  /**
   * Width, shoulder and shoulder-surface override for a window, blended in by the usual smoothing.
   */
  | ({ type: 'widen'; halfWidth?: number; shoulderL?: number; shoulderR?: number; shoulderSurface?: SurfaceKind } & WindowSpec)
  /** Water across the full road width. With `depth`, the road dips into it over `slope` metres each side. */
  | ({ type: 'water'; id: string; depth?: number; slope?: number; label?: string } & WindowSpec)
  /** A long gap launched from a full-width glide pad. */
  | ({ type: 'glide'; gap: number } & DropSpec)
  | ({ type: 'gap' } & DropSpec)
  /** Removes ribbon walls; `shoulder` optionally resizes the shoulder on those sides. */
  | ({ type: 'open'; sides: 'left' | 'right' | 'both'; shoulder?: number } & WindowSpec)
  | ({ type: 'hump'; height: number } & WindowSpec)
  | ({ type: 'coins'; at: At; count: number; offset?: number | [number, number]; spacing?: number })
  /**
   * Fills the infield of a bend between `from` and `to` with `surface`, closed by an outer fence.
   * The fill becomes a side ribbon whose centre line is the suggested driving line.
   */
  | ({ type: 'shortcut'; id: string; halfWidth: number; surface: SurfaceKind; pull?: number; linePull?: number; paved?: number; label?: string; coins?: number } & WindowSpec)
  | ({ type: 'feature'; id: string; kind: FeatureKind; label: string; approach?: number; offset?: number; speed?: number } & WindowSpec);

export interface CourseSpec {
  name: string;
  /** World position and heading of the first plan point. */
  origin: { x: number; z: number; heading: number };
  /** Where s = 0 (the start line) sits. Must be on the first segment. */
  startLine: number;
  halfWidth: number;
  shoulder: number;
  wallHeight: number;
  baseY: number;
  /** Half width (m) of the curvature easing at segment joins. */
  ease?: number;
  segments: SegmentSpec[];
  elevation: ElevationKey[];
  attachments: Attachment[];
  sampleStep?: number;
}

export interface BuiltCourse {
  layout: GreyboxLayout;
  /** Resolve segment-relative positions to main-line s. */
  sAt(at: At): number;
}

// ------------------------------------------------------------------ spline

/** Cdropped centripetal Catmull-Rom (Barry-Goldman) evaluated densely, then resampled by arc length. */
export class Spline {
  readonly xs: number[] = [];
  readonly zs: number[] = [];
  readonly ss: number[] = [];
  length = 0;

  constructor(pts: [number, number][], readonly closed: boolean, sub = 8) {
    const n = pts.length;
    const get = (i: number): [number, number] => {
      if (closed) return pts[((i % n) + n) % n];
      if (i < 0) return [2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]];
      if (i >= n) return [2 * pts[n - 1][0] - pts[n - 2][0], 2 * pts[n - 1][1] - pts[n - 2][1]];
      return pts[i];
    };
    const d = (a: [number, number], b: [number, number]) => Math.max(1e-4, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
    const count = closed ? n : n - 1;
    for (let i = 0; i < count; i++) {
      const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
      const t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
      for (let k = 0; k < sub; k++) {
        const t = t1 + ((t2 - t1) * k) / sub;
        const out = [0, 0];
        for (let c = 0; c < 2; c++) {
          const a1 = ((t1 - t) * p0[c] + t * p1[c]) / t1;
          const a2 = ((t2 - t) * p1[c] + (t - t1) * p2[c]) / (t2 - t1);
          const a3 = ((t3 - t) * p2[c] + (t - t2) * p3[c]) / (t3 - t2);
          const b1 = ((t2 - t) * a1 + t * a2) / t2;
          const b2 = ((t3 - t) * a2 + (t - t1) * a3) / (t3 - t1);
          out[c] = ((t2 - t) * b1 + (t - t1) * b2) / (t2 - t1);
        }
        this.push(out[0], out[1]);
      }
    }
    const last = closed ? pts[0] : pts[n - 1];
    this.push(last[0], last[1]);
  }

  private push(x: number, z: number) {
    const n = this.xs.length;
    if (n) this.length += Math.hypot(x - this.xs[n - 1], z - this.zs[n - 1]);
    this.xs.push(x);
    this.zs.push(z);
    this.ss.push(this.length);
  }

  at(s: number): [number, number] {
    if (this.closed) s = ((s % this.length) + this.length) % this.length;
    else s = Math.min(this.length, Math.max(0, s));
    let lo = 0, hi = this.ss.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (this.ss[m] <= s) lo = m;
      else hi = m;
    }
    const f = (s - this.ss[lo]) / Math.max(1e-9, this.ss[hi] - this.ss[lo]);
    return [this.xs[lo] + (this.xs[hi] - this.xs[lo]) * f, this.zs[lo] + (this.zs[hi] - this.zs[lo]) * f];
  }
}

const smooth = (u: number) => {
  const t = Math.min(1, Math.max(0, u));
  return t * t * (3 - 2 * t);
};
const norm = (x: number, y: number, z: number): Vec3 => {
  const l = Math.hypot(x, y, z) || 1;
  return { x: x / l, y: y / l, z: z / l };
};
const segLen = (g: SegmentSpec) => (g.turn ? Math.abs(g.turn) * DEG * (g.radius ?? 40) : g.len ?? 0);

/** Fill tangent/left/normal on a ribbon whose positions exist. `breaks[i]` marks a vertical step after i. */
function frameSamples(samples: RoadSample[], closed: boolean, bank: number[], breaks: Set<number>) {
  const n = samples.length;
  for (let i = 0; i < n; i++) {
    const hasPrev = (closed || i > 0) && !breaks.has((i - 1 + n) % n);
    const hasNext = (closed || i < n - 1) && !breaks.has(i);
    const a = samples[hasPrev || (!closed && i === n - 1) ? (i - 1 + n) % n : i].pos;
    const b = samples[hasNext || (!closed && i === 0) ? (i + 1) % n : i].pos;
    const c = samples[i];
    const t = norm(b.x - a.x, b.y - a.y, b.z - a.z);
    const h = norm(t.x, 0, t.z);
    // Horizontal left, then rolled about the tangent. Positive roll lifts the left side.
    const roll = bank[i] ?? 0;
    c.tangent = t;
    c.left = norm(h.z * Math.cos(roll), Math.sin(roll), -h.x * Math.cos(roll));
    const l = c.left;
    c.normal = norm(t.y * l.z - t.z * l.y, t.z * l.x - t.x * l.z, t.x * l.y - t.y * l.x);
  }
}

/** Interpolated pose on a ribbon. */
export function ribbonPoint(r: RoadRibbon, s: number, offset = 0): Pose {
  const { i, f } = locate(r, s);
  const a = r.samples[i], b = r.samples[(i + 1) % r.samples.length];
  const lx = a.left.x + (b.left.x - a.left.x) * f, ly = a.left.y + (b.left.y - a.left.y) * f, lz = a.left.z + (b.left.z - a.left.z) * f;
  return {
    x: a.pos.x + (b.pos.x - a.pos.x) * f + lx * offset,
    y: a.pos.y + (b.pos.y - a.pos.y) * f + ly * offset,
    z: a.pos.z + (b.pos.z - a.pos.z) * f + lz * offset,
    heading: headingOf(a.tangent.x + (b.tangent.x - a.tangent.x) * f, a.tangent.z + (b.tangent.z - a.tangent.z) * f),
  };
}

export function locate(r: RoadRibbon, s: number): { i: number; f: number } {
  const L = r.length;
  s = r.closed ? ((s % L) + L) % L : Math.min(L, Math.max(0, s));
  let lo = 0, hi = r.samples.length;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (r.samples[m].s <= s) lo = m;
    else hi = m;
  }
  if (!r.closed && lo === r.samples.length - 1) return { i: lo - 1, f: 1 };
  const s1 = lo + 1 < r.samples.length ? r.samples[lo + 1].s : L;
  return { i: lo, f: Math.min(1, Math.max(0, (s - r.samples[lo].s) / Math.max(1e-9, s1 - r.samples[lo].s))) };
}

// ------------------------------------------------------------------ plan

const STEP = 0.5;
const BREAK = 0.03;

function planPath(spec: CourseSpec, lens: number[]) {
  const total = lens.reduce((a, b) => a + b, 0);
  const N = Math.round(total / STEP);
  const ds = total / N;
  const starts: number[] = [];
  let acc = 0;
  for (const l of lens) {
    starts.push(acc);
    acc += l;
  }
  const raw = new Float64Array(N);
  const seg = new Int32Array(N);
  let g = 0;
  for (let i = 0; i < N; i++) {
    const s = (i + 0.5) * ds;
    while (g < lens.length - 1 && s > starts[g] + lens[g]) g++;
    seg[i] = g;
  }
  const sumTurn = spec.segments.reduce((a, s) => a + (s.turn ?? 0), 0) * DEG;
  const want = (Math.round(sumTurn / (2 * Math.PI)) || 1) * 2 * Math.PI;
  spec.segments.forEach((sp, j) => {
    if (!sp.turn || lens[j] <= 0) return;
    const k = (sp.turn * DEG * (want / sumTurn)) / lens[j];
    const a = starts[j], b = a + lens[j];
    for (let i = Math.floor(a / ds); i < N && i * ds < b; i++) raw[i] += (k * (Math.min(b, (i + 1) * ds) - Math.max(a, i * ds))) / ds;
  });
  // Two box passes give C1-continuous curvature that preserves total turn.
  let k = raw;
  const w = Math.max(1, Math.round((spec.ease ?? 8) / ds / 1.5));
  for (let pass = 0; pass < 2; pass++) {
    const out = new Float64Array(N);
    let sum = 0;
    for (let j = -w; j <= w; j++) sum += k[(j + N) % N];
    for (let i = 0; i < N; i++) {
      out[i] = sum / (2 * w + 1);
      sum += k[(i + w + 1) % N] - k[(i - w + N) % N];
    }
    k = out;
  }
  const x = new Float64Array(N + 1), z = new Float64Array(N + 1), h = new Float64Array(N + 1);
  h[0] = spec.origin.heading;
  for (let i = 0; i < N; i++) {
    const mid = h[i] + (k[i] * ds) / 2;
    x[i + 1] = x[i] - Math.sin(mid) * ds;
    z[i + 1] = z[i] - Math.cos(mid) * ds;
    h[i + 1] = h[i] + k[i] * ds;
  }
  return { N, ds, total, starts, x, z, h, k, seg };
}

// ------------------------------------------------------------------ build

export function buildCourse(spec: CourseSpec): BuiltCourse {
  const lens = spec.segments.map(segLen);
  let plan = planPath(spec, lens);
  const closers = spec.segments.map((s, i) => (s.close ? i : -1)).filter((i) => i >= 0);
  for (let it = 0; it < 3 && closers.length === 2; it++) {
    const dir = (g: number) => {
      const hh = plan.h[Math.round((plan.starts[g] + lens[g] / 2) / plan.ds)];
      return [-Math.sin(hh), -Math.cos(hh)];
    };
    const a = dir(closers[0]), b = dir(closers[1]);
    const ex = -plan.x[plan.N], ez = -plan.z[plan.N];
    const det = a[0] * b[1] - a[1] * b[0];
    if (Math.abs(det) < 0.3) break;
    lens[closers[0]] += (ex * b[1] - ez * b[0]) / det;
    lens[closers[1]] += (a[0] * ez - a[1] * ex) / det;
    plan = planPath(spec, lens);
  }
  {
    const ex = plan.x[plan.N], ez = plan.z[plan.N];
    for (let i = 0; i <= plan.N; i++) {
      plan.x[i] += spec.origin.x - (ex * i) / plan.N;
      plan.z[i] += spec.origin.z - (ez * i) / plan.N;
    }
  }
  // Knots every ~6 m, shifted so that s = 0 lands on the start line.
  const { N, ds } = plan;
  const shift = Math.round(spec.startLine / ds);
  const every = 12;
  const knots: [number, number][] = [];
  const K = Math.round(N / every);
  for (let j = 0; j < K; j++) {
    const i = (shift + Math.round((j * N) / K)) % N;
    knots.push([plan.x[i], plan.z[i]]);
  }
  const spline = new Spline(knots, true, 8);
  const L = spline.length;
  const scale = L / plan.total;
  const idx = new Map(spec.segments.map((s, i) => [s.id, i]));
  const rawS = (at: At): number => {
    const g = idx.get(at[0]);
    if (g === undefined) throw new Error(`unknown segment ${at[0]}`);
    const m = at[1] ?? 0;
    const off = m === 'half' ? lens[g] / 2 : m === 'end' ? lens[g] : m < 0 ? lens[g] + m : m;
    return (plan.starts[g] + off - shift * ds) * scale;
  };
  const wrap = (s: number) => ((s % L) + L) % L;
  const sAt = (at: At) => {
    const r = rawS(at);
    return r >= 0 && r <= L ? r : wrap(r);
  };
  /** Unwrapped range. */
  const range = (w: WindowSpec): [number, number] => {
    const a = rawS(w.from);
    let b = rawS(w.to);
    while (b < a) b += L;
    return a < 0 && a > -0.5 ? [0, b] : [a, b];
  };
  const inside = (s: number, [a, b]: [number, number]) => wrap(s - a) < b - a;
  const planIndex = (s: number) => (Math.floor(wrap(s) / scale / ds) + shift) % N;
  const segAt = (s: number) => spec.segments[plan.seg[planIndex(s)]];

  // ---- sample stations, with exact stations at every structural boundary
  type Drop = DropSpec & { s: number; glide?: boolean };
  const drops: Drop[] = spec.attachments.flatMap((a): Drop[] =>
    a.type === 'gap' ? [{ ...a, s: wrap(sAt(a.at)) }]
      : a.type === 'glide' ? [{ lip: [1.2, 14], launch: 6, flare: 6, ...a, glide: true, s: wrap(sAt(a.at)) }] : []);
  const pools = spec.attachments.flatMap((a) => (a.type === 'water' ? [{ r: range(a), depth: a.depth ?? 0, slope: a.slope ?? 25, level: NaN }] : []));
  drops.sort((a, b) => a.s - b.s);
  const stationList: number[] = [];
  const forced: number[] = [];
  for (const d of drops) {
    forced.push(d.s, d.s + BREAK);
    if (d.gap) forced.push(d.s + d.gap);
  }
  const count = Math.round(L / (spec.sampleStep ?? 2));
  for (let i = 0; i < count; i++) {
    const s = (i * L) / count;
    if (i > 0 && forced.some((f) => Math.abs(f - s) < 0.9)) continue;
    stationList.push(s);
  }
  stationList.push(...forced);
  stationList.sort((a, b) => a - b);

  // ---- elevation
  const keys = spec.elevation.map((k) => ({ s: rawS(k.at), y: k.y, linear: !!k.linear })).sort((a, b) => a.s - b.s);
  const humps = spec.attachments.flatMap((a) => (a.type === 'hump' ? [{ r: range(a), h: a.height }] : []));
  const dropped = (s: number) => drops.reduce((acc, d) => acc + (s > d.s ? d.drop : 0), 0);
  // Keys give absolute heights; the datum between them is interpolated with drops taken out.
  const datum = keys.map((k) => k.y + dropped(k.s));
  const totalDrop = drops.reduce((a, d) => a + d.drop, 0);
  const elevation = (s: number): number => {
    let y = 0;
    if (keys.length) {
      let k = -1;
      for (let i = 0; i < keys.length; i++) if (keys[i].s <= s) k = i;
      let s0: number, s1: number, y0: number, y1: number, lin: boolean;
      const n = keys.length;
      if (k < 0) {
        s0 = keys[n - 1].s - L; y0 = datum[n - 1] - totalDrop; s1 = keys[0].s; y1 = datum[0]; lin = keys[0].linear;
      } else if (k === n - 1) {
        s0 = keys[k].s; y0 = datum[k]; s1 = keys[0].s + L; y1 = datum[0] + totalDrop; lin = keys[0].linear;
      } else {
        s0 = keys[k].s; y0 = datum[k]; s1 = keys[k + 1].s; y1 = datum[k + 1]; lin = keys[k + 1].linear;
      }
      const u = s1 > s0 ? (s - s0) / (s1 - s0) : 0;
      y = y0 + (y1 - y0) * (lin ? u : smooth(u)) - dropped(s);
      // Void samples over a long gap follow the descent so probes and targets stay near the flight line.
      for (const d of drops) if (d.gap && d.gap > 20 && s > d.s && s < d.s + d.gap) y += d.drop * (1 - (s - d.s) / d.gap);
    }
    for (const h of humps) {
      if (inside(s, h.r)) {
        const u = wrap(s - h.r[0]) / (h.r[1] - h.r[0]);
        y += (h.h * (1 - Math.cos(2 * Math.PI * u))) / 2;
      }
    }
    for (const w of pools) {
      if (!Number.isNaN(w.level) && inside(s, [w.r[0] - w.slope, w.r[1] + w.slope])) {
        const u = wrap(s - w.r[0] + w.slope), span = w.r[1] - w.r[0];
        y += (w.level - y) * smooth(Math.min(u, span + 2 * w.slope - u) / w.slope);
      }
    }
    for (const d of drops) {
      if (d.lip && s <= d.s && s > d.s - d.lip[1]) {
        const u = 1 - (d.s - s) / d.lip[1];
        y += d.lip[0] * u * u;
      }
    }
    return y;
  };

  for (const w of pools) {
    if (!w.depth) continue;
    w.level = Math.min(elevation(wrap(w.r[0])), elevation(wrap(w.r[1]))) - w.depth;
  }
  const widens = spec.attachments.flatMap((a) => (a.type === 'widen' ? [{ ...a, r: range(a) }] : []));
  const opens = spec.attachments.flatMap((a) => (a.type === 'open' ? [{ r: range(a), sides: a.sides, shoulder: a.shoulder }] : []));

  // ---- smoothed cross-section channels
  const M = stationList.length;
  const samples: RoadSample[] = [];
  const chan: number[][] = [[], [], [], []];
  for (const s of stationList) {
    const g = segAt(s);
    const sh = g.shoulder ?? spec.shoulder;
    chan[0].push(g.halfWidth ?? spec.halfWidth);
    chan[1].push(Array.isArray(sh) ? sh[0] : sh);
    chan[2].push(Array.isArray(sh) ? sh[1] : sh);
    const n = chan[1].length - 1;
    for (const w of widens) {
      if (!inside(s, w.r)) continue;
      chan[0][n] = w.halfWidth ?? chan[0][n];
      chan[1][n] = w.shoulderL ?? chan[1][n];
      chan[2][n] = w.shoulderR ?? chan[2][n];
    }
    for (const o of opens) {
      if (o.shoulder === undefined || !inside(s, [o.r[0] - 8, o.r[1] + 8])) continue;
      if (o.sides !== 'right') chan[1][n] = o.shoulder;
      if (o.sides !== 'left') chan[2][n] = o.shoulder;
    }
    // Roll lifts the left side; in a left turn the outside (right) must rise.
    chan[3].push(g.bank ? -Math.sign(g.turn ?? 1) * g.bank * DEG : 0);
    // Flare the run-out after every drop.
    for (const d of drops) {
      if (d.flare && s > d.s && s < d.s + (d.gap ?? 0) + (d.runout ?? (d.glide ? 80 : 45))) {
        chan[1][n] += d.flare;
        chan[2][n] += d.flare;
      }
    }
  }
  const blur = (c: number[], w: number, passes: number) => {
    for (let p = 0; p < passes; p++) {
      const o = c.slice();
      for (let i = 0; i < M; i++) {
        let sum = 0;
        for (let j = -w; j <= w; j++) sum += o[(i + j + M) % M];
        c[i] = sum / (2 * w + 1);
      }
    }
  };
  for (let c = 0; c < 3; c++) blur(chan[c], 5, 2);
  blur(chan[3], 7, 3);

  const breaks = new Set<number>();
  stationList.forEach((s, i) => {
    const mid = s + 0.5 * ((i + 1 < M ? stationList[i + 1] : L) - s);
    const g = segAt(mid);
    const [x, z] = spline.at(s);
    const w = g.walls ?? 'both';
    let wallL = w === 'both' || w === 'left';
    let wallR = w === 'both' || w === 'right';
    for (const o of opens) {
      if (!inside(mid, o.r)) continue;
      if (o.sides !== 'right') wallL = false;
      if (o.sides !== 'left') wallR = false;
    }
    const smp: RoadSample = {
      s, pos: { x, y: elevation(s), z }, tangent: { x: 0, y: 0, z: -1 }, left: { x: -1, y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 },
      halfWidth: chan[0][i], surface: g.surface ?? 'road', shoulderL: chan[1][i], shoulderR: chan[2][i],
      shoulderSurface: g.shoulderSurface ?? 'grass', wallL, wallR, solid: true,
    };
    for (const w of widens) if (w.shoulderSurface && inside(mid, w.r)) smp.shoulderSurface = w.shoulderSurface;
    for (const d of drops) {
      if (s === d.s) {
        breaks.add(i);
        chan[3][i + 1] = chan[3][i];
        // A gapless ledge keeps a near-vertical face so meshes close the cliff.
        if (d.gap) smp.solid = smp.wallL = smp.wallR = false;
      } else if (d.gap && mid > d.s && mid < d.s + d.gap) {
        smp.solid = smp.wallL = smp.wallR = false;
      } else if (s < d.s && d.s - s <= Math.max(8, d.lip?.[1] ?? 0)) {
        smp.ramp = true;
        smp.launch = d.launch ?? 0;
      }
    }
    samples.push(smp);
  });
  for (const i of breaks) {
    const a = samples[i], b = samples[i + 1];
    b.halfWidth = a.halfWidth;
    b.shoulderL = a.shoulderL;
    b.shoulderR = a.shoulderR;
    a.surface = b.surface;
  }
  frameSamples(samples, true, chan[3], breaks);
  const main: RoadRibbon = { id: 'main', closed: true, length: L, samples };

  // ---- attachments
  const ribbons = [main];
  const ramps: RampDesc[] = [];
  const pads: PadDesc[] = [];
  const rails: RailDesc[] = [];
  const walls: WallDesc[] = [];
  const water: WaterDesc[] = [];
  const coins: CoinSpot[] = [];
  const features: TrackFeature[] = [];
  const P = (s: number, off = 0) => ribbonPoint(main, s, off);
  const V = (s: number, off: number, up = 0): Vec3 => {
    const p = P(s, off);
    return { x: p.x, y: p.y + up, z: p.z };
  };
  const feature = (id: string, kind: FeatureKind, label: string, s0: number, s1: number, back = 45, off = 0, speed = 24) => {
    const w = wrap(s0), a = L - w < 0.5 ? 0 : w;
    features.push({ id, kind, label, s0: a, s1: a + (s1 - s0) > L + 1e-6 ? wrap(s1) : a + (s1 - s0), approach: P(s0 - back, off), approachSpeed: speed });
  };
  const along = ([a, b]: [number, number], step: number, fn: (s: number) => void) => {
    const n = Math.max(1, Math.ceil((b - a) / step));
    for (let i = 0; i <= n; i++) fn(a + ((b - a) * i) / n);
  };
  const addCoin = (v: Vec3) => coins.push({ id: coins.length, x: v.x, y: v.y + 0.8, z: v.z });
  /** Samples of the main ribbon whose segment midpoint lies in r. */
  const each = (r: [number, number], fn: (c: RoadSample, i: number) => void) =>
    samples.forEach((c, i) => {
      if (inside((c.s + (i + 1 < M ? samples[i + 1].s : L)) / 2, r)) fn(c, i);
    });

  for (const d of drops) {
    const lipLen = d.lip?.[1] ?? 10;
    if (d.glide) {
      // Cover the whole lip, shoulders included, so nobody drives off unarmed.
      const c = samples[locate(main, d.s - 1).i];
      const len = Math.max(8, lipLen - 2);
      pads.push({ id: `${d.id}-pad`, kind: 'glidePad', ...P(d.s - len / 2 - 0.2), width: 2 * (c.halfWidth + Math.max(c.shoulderL, c.shoulderR)), length: len });
      feature(d.id, 'glide', d.label ?? d.id, d.s - lipLen, d.s + Math.max((d.gap ?? 0) + 60, 150), 50);
      continue;
    }
    feature(d.id, d.gap ? 'gap' : 'ramp', d.label ?? d.id, d.s - lipLen, d.s + (d.gap ?? 0) + 30, 40);
  }

  for (const a of spec.attachments) {
    switch (a.type) {
      case 'kicker': {
        const s = sAt(a.at), off = a.offset ?? 0;
        const p = P(s, off);
        ramps.push({ id: a.id, ...p, heading: wrapAngle(p.heading + (a.yaw ?? 0) * DEG), width: a.width, length: a.length, height: a.height, launch: a.launch });
        if (!a.quiet) feature(a.id, 'ramp', a.label ?? a.id, s, s + a.length + 25, a.approach ?? 40, off);
        break;
      }
      case 'pad': {
        const s = sAt(a.at), off = a.offset ?? 0, kind = a.kind ?? 'boostPad';
        pads.push({ id: a.id, kind, ...P(s, off), width: a.width ?? 4, length: a.length ?? 6 });
        if (a.label) feature(a.id, kind === 'glidePad' ? 'glide' : 'boostPad', a.label, s, s + 10, 45, off);
        break;
      }
      case 'rail': {
        const r = range(a), points: Vec3[] = [];
        const h = a.height ?? 0.5, h0 = a.entry ?? h, h1 = a.exit ?? h, e = a.ease ?? 15;
        along(r, 3, (s) => {
          const up = h + (h0 - h) * (1 - smooth((s - r[0] - 4) / e)) + (h1 - h) * (1 - smooth((r[1] - s) / e));
          const bow = (a.bow ?? 0) * smooth((Math.min(s - r[0], r[1] - s) - 4) / (a.bowLength ?? 35));
          points.push(V(s, a.offset + bow, up));
        });
        const id = rails.length;
        rails.push({ id, points, closed: false });
        if (a.label) feature(a.id ?? `rail-${id}`, 'rail', a.label, r[0], r[1], a.approach ?? 40, a.offset);
        break;
      }
      case 'wall': {
        const r = range(a), points: Vec3[] = [];
        const keys: [number, number][] = Array.isArray(a.offset) ? a.offset : [[0, a.offset], [r[1] - r[0], a.offset]];
        for (let n = 0; n + 1 < keys.length; n++) {
          const [m0, o0] = keys[n], [m1, o1] = keys[n + 1];
          const span: [number, number] = [r[0] + m0, r[0] + m1];
          along(span, 4, (s) => {
            if (n > 0 && s === span[0]) return;
            points.push(V(s, o0 + ((o1 - o0) * (s - span[0])) / (m1 - m0)));
          });
        }
        walls.push({ id: a.id, points, height: a.height ?? (a.rideable ? 7 : spec.wallHeight), rideable: !!a.rideable });
        if (a.label) feature(a.id, a.rideable ? 'wallRide' : 'walls', a.label, r[0], r[1], a.approach ?? 45, a.approachOffset ?? 0);
        break;
      }
      case 'widen':
        break;
      case 'water': {
        const r = range(a), l: [number, number][] = [], rr: [number, number][] = [];
        let y = P((r[0] + r[1]) / 2).y;
        each(r, (c) => {
          c.surface = c.shoulderSurface = 'water';
          y = Math.min(y, c.pos.y);
        });
        along(r, 4, (s) => {
          const c = samples[locate(main, s).i];
          const p = V(s, c.halfWidth + c.shoulderL - 0.5), q = V(s, -(c.halfWidth + c.shoulderR) + 0.5);
          l.push([p.x, p.z]);
          rr.unshift([q.x, q.z]);
        });
        water.push({ id: a.id, y, outline: [...l, ...rr] });
        if (a.label) feature(a.id, 'water', a.label, r[0], r[1], (a.depth ? a.slope ?? 25 : 0) + 25);
        break;
      }
      case 'glide':
        break;
      case 'coins': {
        const s = sAt(a.at);
        const [o0, o1] = Array.isArray(a.offset) ? a.offset : [a.offset ?? 0, a.offset ?? 0];
        for (let i = 0; i < a.count; i++) addCoin(V(s + i * (a.spacing ?? 3.5), o0 + ((o1 - o0) * i) / Math.max(1, a.count - 1)));
        break;
      }
      case 'feature': {
        const r = range(a);
        feature(a.id, a.kind, a.label, r[0], r[1], a.approach ?? 45, a.offset ?? 0, a.speed ?? 24);
        break;
      }
      case 'shortcut': {
        const r = range(a);
        // Side facing the infield = direction of the net turn.
        let turn = 0;
        along(r, 10, (s) => (turn += wrapAngle(P(s + 5).heading - P(s - 5).heading)));
        const side = turn >= 0 ? 1 : -1;
        const edgeAt = (c: RoadSample): Vec3 => {
          const d = side * (c.halfWidth + (side > 0 ? c.shoulderL : c.shoulderR));
          return { x: c.pos.x + c.left.x * d, y: c.pos.y + c.left.y * d, z: c.pos.z + c.left.z * d };
        };
        const span: number[] = [];
        each(r, (_, i) => span.push(i));
        const first = samples[span[0]], last = samples[(span[span.length - 1] + 1) % M];
        const s0 = first.s, s1 = s0 + wrap(last.s - first.s);
        for (const i of span) if (side > 0) samples[i].wallL = false; else samples[i].wallR = false;
        const bez = (p: Pose, q: Pose, k0: number, k1: number, yaw0: number, yaw1: number) => {
          const len = Math.hypot(q.x - p.x, q.z - p.z);
          const h0 = p.heading + yaw0 * side, h1 = q.heading - yaw1 * side;
          const b = [p.x - Math.sin(h0) * len * k0, p.z - Math.cos(h0) * len * k0];
          const c = [q.x + Math.sin(h1) * len * k1, q.z + Math.cos(h1) * len * k1];
          return (u: number): [number, number] => {
            const v = 1 - u, w0 = v * v * v, w1 = 3 * v * v * u, w2 = 3 * v * u * u, w3 = u * u * u;
            return [w0 * p.x + w1 * b[0] + w2 * c[0] + w3 * q.x, w0 * p.z + w1 * b[1] + w2 * c[1] + w3 * q.z];
          };
        };
        const e0 = { ...edgeAt(first), heading: P(s0).heading }, e1 = { ...edgeAt(last), heading: P(s1).heading };
        const pull = a.pull ?? 0.35;
        const fence = bez(e0, e1, pull, pull, 0.15, 0.15);
        const y0 = e0.y, y1 = e1.y;
        const fenceLen = Math.hypot(e1.x - e0.x, e1.z - e0.z);
        const nf = Math.max(4, Math.ceil(fenceLen / 4));
        const fencePts: Vec3[] = Array.from({ length: nf + 1 }, (_, i) => {
          const [x, z] = fence(i / nf);
          return { x, y: y0 + ((y1 - y0) * i) / nf, z };
        });
        fencePts[0] = edgeAt(first);
        fencePts[nf] = edgeAt(last);
        walls.push({ id: `${a.id}-fence`, points: fencePts, height: spec.wallHeight, rideable: false });

        // Fill polygon: the fence, closed by a line tucked under the main deck.
        const tuck = (c: RoadSample): [number, number] => [c.pos.x - c.left.x * side * 2, c.pos.z - c.left.z * side * 2];
        const poly: [number, number][] = [...fencePts.map((q): [number, number] => [q.x, q.z]), tuck(last)];
        for (let k = span.length - 1; k >= 0; k -= 1) poly.push(tuck(samples[span[k]]));

        // Cross-sections perpendicular to the chord between the two mouths.
        const m0 = P(s0, side * first.halfWidth * 0.5), m1 = P(s1, side * last.halfWidth * 0.5);
        const chord = Math.hypot(m1.x - m0.x, m1.z - m0.z);
        const fx = (m1.x - m0.x) / chord, fz = (m1.z - m0.z) / chord;
        const lx = fz, lz = -fx; // left of the chord
        let lo = Infinity, hi = -Infinity;
        for (const [x, z] of poly) {
          const u = (x - m0.x) * fx + (z - m0.z) * fz;
          lo = Math.min(lo, u);
          hi = Math.max(hi, u);
        }
        const slice = (u: number): [number, number] | null => {
          let mn = Infinity, mx = -Infinity;
          for (let k = 0; k < poly.length; k++) {
            const A = poly[k], B = poly[(k + 1) % poly.length];
            const ua = (A[0] - m0.x) * fx + (A[1] - m0.z) * fz, ub = (B[0] - m0.x) * fx + (B[1] - m0.z) * fz;
            if (ua <= u === ub <= u) continue;
            const f = (u - ua) / (ub - ua);
            const d = (A[0] + (B[0] - A[0]) * f - m0.x) * lx + (A[1] + (B[1] - A[1]) * f - m0.z) * lz;
            mn = Math.min(mn, d);
            mx = Math.max(mx, d);
          }
          return mx - mn > 0.5 ? [mn, mx] : null;
        };
        // Centre the ribbon on the natural driving line through the infield.
        const line = bez(P(s0 - 12, side * 2), P(s1 + 12, side * 2), a.linePull ?? pull * 0.8, a.linePull ?? pull * 0.8, 0, 0);
        const linePts: [number, number][] = [];
        for (let k = 0; k <= 200; k++) {
          const [x, z] = line(k / 200);
          linePts.push([(x - m0.x) * fx + (z - m0.z) * fz, (x - m0.x) * lx + (z - m0.z) * lz]);
        }
        const lineAt = (u: number) => {
          let k = 1;
          while (k < linePts.length - 1 && linePts[k][0] < u) k++;
          const A = linePts[k - 1], B = linePts[k];
          return A[1] + (B[1] - A[1]) * Math.min(1, Math.max(0, (u - A[0]) / Math.max(1e-6, B[0] - A[0])));
        };
        const ns = Math.max(4, Math.round((hi - lo) / 2));
        const rows: { u: number; mn: number; mx: number; c: number }[] = [];
        for (let k = 0; k <= ns; k++) {
          const u = lo + 0.4 + ((hi - lo - 0.8) * k) / ns;
          const sl = slice(u);
          if (!sl) continue;
          // Slight overshoot tucks the fill under the fence.
          rows.push({ u, mn: sl[0] - 0.3, mx: sl[1] + 0.3, c: lineAt(u) });
        }
        const pave = a.paved ?? 0;
        // Soften the centre line where the fill narrows at its ends.
        for (const row of rows) {
          const inset = Math.min((row.mx - row.mn) / 2, a.halfWidth);
          row.c = Math.min(row.mx - inset, Math.max(row.mn + inset, row.c));
        }
        for (let pass = 0; pass < 4; pass++) {
          const o = rows.map((q) => q.c);
          for (let q = 1; q < rows.length - 1; q++) rows[q].c = (o[q - 1] + 2 * o[q] + o[q + 1]) / 4;
        }
        const route: RoadSample[] = [];
        let len = 0;
        for (const row of rows) {
          const w = row.mx - row.mn;
          const half = Math.min(a.halfWidth, w / 2);
          const inset = Math.min(w / 2, half + 2);
          const c = Math.min(row.mx - inset, Math.max(row.mn + inset, row.c));
          const f = (row.u) / chord;
          const y = y0 + (y1 - y0) * Math.min(1, Math.max(0, f));
          const pos = { x: m0.x + fx * row.u + lx * c, y: y - 0.02, z: m0.z + fz * row.u + lz * c };
          const prev = route[route.length - 1];
          if (prev) len += Math.hypot(pos.x - prev.pos.x, pos.z - prev.pos.z);
          const surf = (row.u - lo < pave || hi - row.u < pave) ? 'road' as SurfaceKind : a.surface;
          route.push({
            s: len, pos, tangent: { x: 0, y: 0, z: 0 }, left: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 },
            halfWidth: half, surface: surf, shoulderL: Math.max(0, row.mx - c - half), shoulderR: Math.max(0, c - half - row.mn), shoulderSurface: surf,
            wallL: false, wallR: false, solid: true,
          });
        }
        const grade = (y1 - y0) / chord;
        for (const c of route) {
          c.left = { x: lx, y: 0, z: lz };
          c.tangent = norm(fx, grade, fz);
          c.normal = norm(-fx * grade, 1, -fz * grade);
        }
        const rib: RoadRibbon = { id: a.id, closed: false, length: len, samples: route, fromS: wrap(s0), toS: wrap(s1) };
        ribbons.push(rib);
        const nc = a.coins ?? 0;
        for (let i = 0; i < nc; i++) {
          const q = ribbonPoint(rib, len / 2 + (i - (nc - 1) / 2) * 4);
          addCoin({ x: q.x, y: q.y + 0.02, z: q.z });
        }
        feature(a.id, 'shortcut', a.label ?? a.id, s0, s1, 40, side * 4);
        break;
      }
      case 'gap':
      case 'open':
      case 'hump':
        break;
      default: {
        const never: never = a;
        throw new Error(String(never));
      }
    }
  }
  features.sort((a, b) => a.s0 - b.s0);

  const spawns: Pose[] = [];
  for (let i = 0; i < 12; i++) spawns.push(P(-6 - i * 3.5, i % 2 ? -4 : 4));

  const b = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  for (const r of ribbons)
    for (const c of r.samples)
      for (const d of [c.halfWidth + c.shoulderL, -(c.halfWidth + c.shoulderR)]) {
        const x = c.pos.x + c.left.x * d, z = c.pos.z + c.left.z * d;
        b.minX = Math.min(b.minX, x); b.maxX = Math.max(b.maxX, x);
        b.minZ = Math.min(b.minZ, z); b.maxZ = Math.max(b.maxZ, z);
      }
  const margin = 40;
  return {
    sAt,
    layout: {
      id: 'greybox', name: spec.name, ribbons, ramps, pads, rails, walls, water, coins, features, spawns,
      bounds: { minX: b.minX - margin, minZ: b.minZ - margin, maxX: b.maxX + margin, maxZ: b.maxZ + margin },
      baseY: spec.baseY, wallHeight: spec.wallHeight,
    },
  };
}
