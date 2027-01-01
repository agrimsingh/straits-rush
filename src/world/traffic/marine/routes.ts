/** Baked bumboat lanes and the closed circuits built from them. Pure. */
import { headingFrom } from '../../../core/math';
import type { BoatRoute } from '../api';
import { EXTRA_LOOPS } from './extraData';
import { AMBIENT_LOOPS, BAKED_ROUTES, type BakedRoute, type BakedStop } from './routeData';

export type P2 = [number, number];

export function decode(s: string): P2[] {
  const v = s.split(',').map(Number), out: P2[] = [];
  let x = 0, z = 0;
  for (let i = 0; i < v.length; i += 2) { x += v[i]; z += v[i + 1]; out.push([x / 4, z / 4]); }
  return out;
}

/** Two paired lanes: `a` is travelled in rising index order, `b` in falling order. */
export interface Lanes { def: BakedRoute; a: P2[]; b: P2[]; n: number; turns: Uint8Array; ambient?: boolean }

let cache: Lanes[] | null = null, extra: Lanes[] | null = null;
export function lanes(): Lanes[] {
  return (cache ??= BAKED_ROUTES.map((def) => {
    const a = decode(def.a), b = decode(def.b);
    const turns = Uint8Array.from(def.t, (c) => +c);
    return { def, a, b, n: a.length, turns };
  }));
}
/** Circuits sailed by ambient boats only; `def.id` names the public route they belong to. */
export function ambientLanes(): Lanes[] {
  return (extra ??= [...AMBIENT_LOOPS, ...EXTRA_LOOPS].map((def) => {
    const a = decode(def.a), b = def.b ? decode(def.b) : a;
    return { def, a, b, n: a.length, turns: def.t ? Uint8Array.from(def.t, (c) => +c) : new Uint8Array(a.length), ambient: true };
  }));
}

const unit = (x: number, z: number): P2 => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
export const wrap = (i: number, n: number) => ((i % n) + n) % n;

function dir(L: Lanes, lane: P2[], i: number): P2 {
  const p = lane[L.def.ring ? wrap(i - 1, L.n) : Math.max(0, i - 1)], q = lane[L.def.ring ? wrap(i + 1, L.n) : Math.min(L.n - 1, i + 1)];
  return unit(q[0] - p[0], q[1] - p[1]);
}
function uturn(p: P2, tp: P2, q: P2, tq: P2): P2[] {
  const d = Math.hypot(q[0] - p[0], q[1] - p[1]), h = 0.72 * d, k = Math.max(3, Math.ceil(d / 5)), out: P2[] = [];
  for (let i = 1; i < k; i++) {
    const u = i / k, v = 1 - u, w0 = v * v * v, w1 = 3 * v * v * u, w2 = 3 * v * u * u, w3 = u * u * u;
    const c = (j: 0 | 1) => w0 * p[j] + w1 * (p[j] + tp[j] * h) + w2 * (q[j] - tq[j] * h) + w3 * q[j];
    out.push([c(0), c(1)]);
  }
  return out;
}

export interface Outline { pts: P2[]; stops: { def: BakedStop; at: number }[] }

/** Control polygon for lanes between stations `from` and `from + span`; span < 0 is the whole ring. */
export function outline(L: Lanes, from = 0, span = L.def.ring ? -1 : L.n - 1): Outline {
  const pts: P2[] = [], stops: Outline['stops'] = [];
  const push = (lane: number, i: number) => {
    for (const s of L.def.stops) if (s.lane === lane && s.i === i) stops.push({ def: s, at: pts.length });
    pts.push((lane ? L.b : L.a)[i]);
  };
  if (span < 0) { for (let i = 0; i < L.n; i++) push(0, i); return { pts, stops }; }
  const i0 = wrap(from, L.n), i1 = wrap(from + span, L.n);
  for (let k = 0; k <= span; k++) push(0, wrap(from + k, L.n));
  const t1 = dir(L, L.b, i1), t0 = dir(L, L.b, i0);
  pts.push(...uturn(L.a[i1], dir(L, L.a, i1), L.b[i1], [-t1[0], -t1[1]]));
  for (let k = span; k >= 0; k--) push(1, wrap(from + k, L.n));
  pts.push(...uturn(L.b[i0], [-t0[0], -t0[1]], L.a[i0], dir(L, L.a, i0)));
  return { pts, stops };
}

export interface CircuitStop { id: string; def: BakedStop; s: number; heading: number }
/** A closed, evenly resampled path with a speed timetable. */
export interface Circuit {
  route: Lanes;
  n: number; ds: number; length: number;
  x: Float32Array; z: Float32Array;
  /** Heading and signed curvature (rad/m, positive turning left). */
  h: Float32Array; k: Float32Array;
  /** Speed at each sample and cumulative seconds from sample 0. `t[n]` is the period. */
  v: Float32Array; t: Float64Array;
  stops: CircuitStop[];
  /** Dwell windows: [start, end] seconds at index into samples. */
  dwell: { t0: number; t1: number; i: number; stop: number }[];
  period: number;
}

const SUB = 4;

function spline(pts: P2[]): number[] {
  const n = pts.length, out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[wrap(i - 1, n)], b = pts[i], c = pts[(i + 1) % n], d = pts[(i + 2) % n];
    for (let j = 0; j < SUB; j++) {
      const t = j / SUB;
      for (let q = 0; q < 2; q++) out.push(0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t));
    }
  }
  out.push(pts[0][0], pts[0][1]);
  return out;
}

export const DWELL = 16;
const ACCEL = 0.35, BRAKE = 0.3;

export function circuit(route: Lanes, o: Outline = outline(route)): Circuit {
  const sp = spline(o.pts), m = sp.length / 2, cum = new Float64Array(m);
  for (let i = 1; i < m; i++) cum[i] = cum[i - 1] + Math.hypot(sp[2 * i] - sp[2 * i - 2], sp[2 * i + 1] - sp[2 * i - 1]);
  const length = cum[m - 1], n = Math.max(16, Math.round(length / 2)), ds = length / n;
  const x = new Float32Array(n), z = new Float32Array(n), h = new Float32Array(n), k = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++) {
    const s = i * ds;
    while (cum[j + 1] < s) j++;
    const f = (s - cum[j]) / (cum[j + 1] - cum[j] || 1);
    x[i] = sp[2 * j] + (sp[2 * j + 2] - sp[2 * j]) * f; z[i] = sp[2 * j + 1] + (sp[2 * j + 3] - sp[2 * j + 1]) * f;
  }
  for (let i = 0; i < n; i++) {
    const a = wrap(i - 2, n), b = wrap(i + 2, n);
    h[i] = headingFrom(x[b] - x[a], z[b] - z[a]);
  }
  for (let i = 0; i < n; i++) {
    const d = h[wrap(i + 3, n)] - h[wrap(i - 3, n)];
    k[i] = Math.atan2(Math.sin(d), Math.cos(d)) / (6 * ds);
  }
  const stops: CircuitStop[] = [], hold = new Int16Array(n).fill(-1);
  for (const { def, at } of o.stops) {
    const i = wrap(Math.round(cum[at * SUB] / ds), n);
    hold[i] = stops.length;
    stops.push({ id: def.id, def, s: i * ds, heading: def.h });
  }
  stops.sort((p, q) => p.s - q.s);
  stops.forEach((s, j) => (hold[Math.round(s.s / ds) % n] = j));

  const v = new Float32Array(n), cruise = route.def.speed;
  for (let i = 0; i < n; i++) {
    const open = x[i] > 180 && !route.ambient ? 1.3 : 1;
    v[i] = hold[i] >= 0 ? 0 : Math.min(cruise * open, Math.max(1.3, Math.sqrt(0.35 / Math.max(1e-4, Math.abs(k[i])))));
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let q = 1; q <= n; q++) { const i = q % n, p = (q - 1) % n; v[i] = Math.min(v[i], Math.sqrt(v[p] * v[p] + 2 * ACCEL * ds)); }
    for (let q = n; q > 0; q--) { const i = q - 1, nx = q % n; v[i] = Math.min(v[i], Math.sqrt(v[nx] * v[nx] + 2 * BRAKE * ds)); }
  }
  const t = new Float64Array(n + 1), dwell: Circuit['dwell'] = [];
  let now = 0;
  for (let i = 0; i < n; i++) {
    t[i] = now;
    if (hold[i] >= 0) { dwell.push({ t0: now, t1: now + DWELL, i, stop: hold[i] }); now += DWELL; }
    now += (2 * ds) / Math.max(0.2, v[i] + v[(i + 1) % n]);
  }
  t[n] = now;
  return { route, n, ds, length, x, z, h, k, v, t, stops, dwell, period: now };
}

export interface PathSample { x: number; z: number; h: number; k: number; v: number; s: number; next: number; dw: number }

/** Position on a circuit after `time` seconds. */
export function sampleAt(c: Circuit, time: number, out: PathSample): PathSample {
  const tt = ((time % c.period) + c.period) % c.period;
  let lo = 0, hi = c.n - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (c.t[mid] <= tt) lo = mid; else hi = mid - 1; }
  const i = lo, j = (i + 1) % c.n;
  let t0 = c.t[i];
  out.dw = -1;
  for (let d = 0; d < c.dwell.length; d++) {
    const w = c.dwell[d];
    if (w.i === i) { if (tt < w.t1) out.dw = w.stop; else t0 = w.t1; break; }
  }
  if (out.dw >= 0) { out.s = i * c.ds; out.v = 0; }
  else {
    // Constant acceleration across the cell.
    const T = c.t[i + 1] - t0, e = tt - t0, v0 = c.v[i], v1 = c.v[j], a = (v1 - v0) / T;
    out.v = v0 + a * e;
    out.s = i * c.ds + Math.min(c.ds, v0 * e + 0.5 * a * e * e);
  }
  poseAt(c, out.s, out);
  let nx = -1;
  if (c.stops.length) { nx = 0; for (let q = 0; q < c.stops.length; q++) if (c.stops[q].s >= out.s - 0.5) { nx = q; break; } }
  out.next = nx;
  return out;
}

export function poseAt(c: Circuit, s: number, out: PathSample): PathSample {
  const f = ((s / c.ds) % c.n + c.n) % c.n, i = Math.floor(f) % c.n, j = (i + 1) % c.n, w = f - Math.floor(f);
  out.x = c.x[i] + (c.x[j] - c.x[i]) * w; out.z = c.z[i] + (c.z[j] - c.z[i]) * w;
  let d = c.h[j] - c.h[i];
  if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI;
  out.h = c.h[i] + d * w; out.k = c.k[i] + (c.k[j] - c.k[i]) * w;
  // Lie exactly alongside at berths.
  for (let q = 0; q < c.stops.length; q++) {
    const st = c.stops[q];
    let g = Math.abs(f * c.ds - st.s); if (g > c.length / 2) g = c.length - g;
    if (g < 8) {
      let e = st.heading - out.h; e = Math.atan2(Math.sin(e), Math.cos(e));
      const u = Math.min(1, (8 - g) / 6);
      out.h += e * u * u * (3 - 2 * u);
    }
  }
  return out;
}

export const newSample = (): PathSample => ({ x: 0, z: 0, h: 0, k: 0, v: 0, s: 0, next: -1, dw: -1 });

const full = new Map<Lanes, Circuit>();
export function fullCircuit(L: Lanes): Circuit {
  let c = full.get(L);
  if (!c) full.set(L, (c = circuit(L)));
  return c;
}

export const LINKED_ROUTE = 'river-and-bay';
/** Stations where the linked route leaves the river's return lane, joins and leaves the bay loop, and rejoins the river. */
const LINK = { off: 312, on: 58, out: 10, back: 236 };

function link(p: P2, tp: P2, q: P2, tq: P2, k: number): P2[] {
  const d = Math.hypot(q[0] - p[0], q[1] - p[1]), h = k * d, n = Math.max(3, Math.ceil(d / 8)), out: P2[] = [];
  for (let i = 1; i < n; i++) {
    const u = i / n, v = 1 - u;
    const c = (j: 0 | 1) => v * v * v * p[j] + 3 * v * v * u * (p[j] + tp[j] * h) + 3 * v * u * u * (q[j] - tq[j] * h) + u * u * u * q[j];
    out.push([c(0), c(1)]);
  }
  return out;
}

let linked: Circuit | null = null;
/** One circuit for riders: the river run with the bay loop spliced into its return leg. Ambient boats keep their own. */
export function linkedCircuit(): Circuit {
  if (linked) return linked;
  const [R, B] = lanes(), o = outline(R), { off, on, out, back } = LINK;
  // Index in the river outline of return-lane station i.
  const at = (i: number) => o.pts.lastIndexOf(R.b[i]);
  const i0 = at(off), i1 = at(back), rev = (i: number): P2 => { const d = dir(R, R.b, i); return [-d[0], -d[1]]; };
  const mid = link(R.b[off], rev(off), B.a[on], dir(B, B.a, on), 0.4), stops = o.stops.filter((s) => s.at <= i0);
  for (let i = on; ; i = wrap(i + 1, B.n)) {
    for (const s of B.def.stops) if (s.i === i) stops.push({ def: s, at: i0 + 1 + mid.length });
    mid.push(B.a[i]);
    if (i === out) break;
  }
  mid.push(...link(B.a[out], dir(B, B.a, out), R.b[back], rev(back), 0.5));
  for (const s of o.stops) if (s.at >= i1) stops.push({ def: s.def, at: s.at - i1 + i0 + 1 + mid.length });
  const route: Lanes = { ...R, def: { ...R.def, id: LINKED_ROUTE, name: 'Singapore River and Marina Bay' } };
  return (linked = circuit(route, { pts: [...o.pts.slice(0, i0 + 1), ...mid, ...o.pts.slice(i1)], stops }));
}

/** The linked route comes first, so a rider boarding at any jetty can reach every other. */
export function boatRoutes(waterY: number, ground: (x: number, z: number) => number): BoatRoute[] {
  const own = lanes().map((L) => publish(fullCircuit(L), waterY, ground));
  const all = publish(linkedCircuit(), waterY, ground), known = new Map(own.flatMap((r) => r.stops).map((s) => [s.id, s]));
  // Berths stay exactly where the separate routes have them.
  all.stops = all.stops.map((s) => known.get(s.id) ?? s);
  return [all, ...own];
}

function publish(c: Circuit, waterY: number, ground: (x: number, z: number) => number): BoatRoute {
  const L = c.route, points = [];
  for (let i = 0; i < c.n; i += 2) points.push({ x: c.x[i], y: waterY, z: c.z[i] });
  const stops = c.stops.map((s) => {
    const i = Math.round(s.s / c.ds) % c.n, [lx, lz] = s.def.l;
    const gy = ground(lx, lz);
    // Floating pontoons sit a little above the water.
    const y = s.def.y ? waterY + s.def.y : Number.isFinite(gy) ? gy : waterY + 3;
    return { id: s.id, name: s.def.name, pos: { x: c.x[i], y: waterY, z: c.z[i] }, heading: s.heading, landing: { x: lx, y, z: lz } };
  });
  return { id: L.def.id, name: L.def.name, loop: true, speed: L.def.speed, points, stops };
}
