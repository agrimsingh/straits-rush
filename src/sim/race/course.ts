// Gameplay's view of a track. Adapters build a CourseDesc from the track runtime; this file turns
// that plain description into a queryable Course. Lateral offsets: + = LEFT.
import type { TrackRuntime } from '../trackTypes';
import { headingOf, type KartWorld, type Pose, type SurfaceKind, type Vec3 } from './kart';

export type EdgeKind = 'wall' | 'verge' | 'drop';
export type TraversalMode = 'road' | 'water' | 'air' | 'glide' | 'rail' | 'wall' | 'scripted';
export type RouteKind = 'main' | 'alternate' | 'shortcut' | 'rail' | 'wall' | 'glide' | 'hidden';

/** Authored control point. */
export interface CoursePoint {
  x: number;
  y?: number;
  z: number;
  halfWidth?: number;
  runoff?: number;
  runoffL?: number;
  runoffR?: number;
  edge?: EdgeKind;
  edgeL?: EdgeKind;
  edgeR?: EdgeKind;
  surface?: SurfaceKind;
  mode?: TraversalMode;
}

export interface CourseSample {
  /** Distance along this route, metres. */
  s: number;
  /** Canonical progress: distance along the main route that this sample stands for. */
  p: number;
  pos: Vec3;
  /** Unit 3D tangent. */
  tangent: Vec3;
  /** Unit horizontal vector to the left. */
  left: Vec3;
  heading: number;
  /** Signed curvature, 1/m, + = turning left. */
  curvature: number;
  halfWidth: number;
  /** Extra drivable width outside halfWidth. */
  runoffL: number;
  runoffR: number;
  edgeL: EdgeKind;
  edgeR: EdgeKind;
  surface: SurfaceKind;
  mode: TraversalMode;
}

export interface RouteInfo {
  /** Number of boosts needed to pay off (0 = none). */
  boosts?: number;
  /** Estimated seconds saved against the main route. */
  gain?: number;
  /** 0..1 chance of failure for an average driver. */
  risk?: number;
  /** Simultaneous AI allowed. */
  capacity?: number;
  /** Route distance s at which to fire a boost. */
  boostAt?: number;
  /** Minimum entry speed, m/s. */
  minSpeed?: number;
  /** Rail id in the KartWorld for rail routes. */
  railId?: number;
  /** Designer's 0..1 likelihood that AI attempts it. */
  aiWeight?: number;
}

export interface Route {
  index: number;
  id: string;
  kind: RouteKind;
  closed: boolean;
  length: number;
  /** Distance between samples. On open routes the last sample sits at s = length. */
  spacing: number;
  samples: CourseSample[];
  /** Main-route progress of the split and the merge. */
  p0: number;
  p1: number;
  /** Route this branch leaves and rejoins (always 0 for now). */
  parent: number;
  info: RouteInfo;
}

export interface CourseLoc {
  route: number;
  /** Distance along `route`. */
  s: number;
  /** Canonical main-route progress. */
  p: number;
  offset: number;
  halfWidth: number;
  heading: number;
  /** Index of the sample at or before s. */
  index: number;
}

export interface PickupSpot {
  id: number;
  /** Spots in one row share an id; a racer gets one grant per row crossing. */
  row: number;
  route: number;
  s: number;
  p: number;
  offset: number;
  /** Centre of the pickup, about 1 m above the road. */
  pos: Vec3;
  double: boolean;
}

export type CourseFeatureKind = 'boostPad' | 'ramp' | 'glidePad' | 'rail' | 'wallRide' | 'trapZone' | 'noOvertake' | 'gap' | 'hazard';
export interface CourseFeature {
  kind: CourseFeatureKind;
  route: number;
  s0: number;
  s1: number;
  offset: number;
  halfWidth: number;
  railId?: number;
  /** Engine id of the zone, rail or hazard. */
  ref?: string;
}

export interface CourseRail { id: number; ref: string; points: Vec3[]; length: number }

export interface RouteDesc extends RouteInfo {
  id: string;
  kind: RouteKind;
  points: CoursePoint[];
  /** Optional explicit split/merge. Otherwise found from the first and last points. */
  p0?: number;
  p1?: number;
}

export interface CourseDesc {
  id: string;
  name: string;
  version?: string;
  closed: boolean;
  /** Laps for a loop. Ignored (1) for point-to-point. */
  laps?: number;
  /** Progress values that start each sector after the first, for point-to-point courses. */
  sectors?: number[];
  /** Main route. On a loop s = 0 is the start/finish line. */
  main: CoursePoint[];
  /** Force the main route's length so progress matches an engine runtime. */
  mainLength?: number;
  /** With `mainLength` and no smoothing: the main points are evenly spaced over that length, so keep each at its own distance. */
  evenMain?: boolean;
  branches?: RouteDesc[];
  /** Smooth the control points with a Catmull-Rom spline. Default true. */
  smooth?: boolean;
  /** Grid poses, best first. Generated behind the line when missing. */
  grid?: Pose[];
  /** Main-route distance of the start and finish lines on point-to-point courses. */
  startP?: number;
  finishP?: number;
  pickups?: { route?: number; s: number; offset: number; row: number; double?: boolean }[];
  features?: CourseFeature[];
}

export interface Course {
  id: string;
  name: string;
  version: string;
  closed: boolean;
  laps: number;
  /** Length of the main route. */
  length: number;
  startP: number;
  finishP: number;
  /** Distance driven in one lap (or the whole run). */
  lapLength: number;
  sectors: number[];
  routes: Route[];
  grid: Pose[];
  pickups: PickupSpot[];
  features: CourseFeature[];
  rails: CourseRail[];
  /** Main-route checkpoint distances, when the track defines them. */
  checkpoints?: number[];
  /** Engine runtime this course was built from. */
  track?: TrackRuntime;
  world: KartWorld;
  /** Nearest location. With a hint the search stays local and height-aware. */
  locate(x: number, y: number, z: number, hint?: CourseLoc | null, out?: CourseLoc): CourseLoc;
  /** Locate on one given route. */
  locateOn(route: number, x: number, y: number, z: number, near?: number, out?: CourseLoc): CourseLoc;
  /** Pose on a route. Wraps on loops, clamps on open routes. */
  poseAt(route: number, s: number, offset?: number, out?: Pose): Pose;
  sampleAt(route: number, s: number): CourseSample;
  /** Signed shortest or directed difference b - a in main progress. On loops result is in (-L/2, L/2]. */
  delta(a: number, b: number): number;
  /** Route distance on `route` for main progress p. */
  routeS(route: number, p: number): number;
  /** Main progress for route distance s. */
  progressOf(route: number, s: number): number;
}

const SPACING = 3;

function catmull(a: number, b: number, c: number, d: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
}

interface Dense {
  x: number;
  y: number;
  z: number;
  i: number;
  f: number;
}

function resample(points: CoursePoint[], closed: boolean, smooth: boolean, fixed?: number, even = false): { pts: Dense[]; length: number; spacing: number; cum: number[] } {
  const n = points.length;
  const at = (i: number) => (closed ? points[((i % n) + n) % n] : points[Math.max(0, Math.min(n - 1, i))]);
  const dense: Dense[] = [];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    const len = Math.hypot(c.x - b.x, c.z - b.z);
    const k = smooth ? Math.max(2, Math.ceil(len / 1.5)) : 1;
    for (let j = 0; j < k; j++) {
      const t = j / k;
      if (smooth) dense.push({ x: catmull(a.x, b.x, c.x, d.x, t), y: catmull(a.y ?? 0, b.y ?? 0, c.y ?? 0, d.y ?? 0, t), z: catmull(a.z, b.z, c.z, d.z, t), i, f: t });
      else dense.push({ x: b.x, y: b.y ?? 0, z: b.z, i, f: 0 });
    }
  }
  const end = closed ? at(0) : at(n - 1);
  dense.push({ x: end.x, y: end.y ?? 0, z: end.z, i: closed ? segs - 1 : n - 1, f: closed ? 1 : 0 });
  const cum = [0];
  for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + Math.hypot(dense[i].x - dense[i - 1].x, dense[i].y - dense[i - 1].y, dense[i].z - dense[i - 1].z));
  const raw = cum[cum.length - 1];
  if (fixed && even && !smooth) for (let i = 0; i < cum.length; i++) cum[i] = (fixed * i) / (cum.length - 1);
  else if (fixed && raw > 0) for (let i = 0; i < cum.length; i++) cum[i] *= fixed / raw;
  const length = cum[cum.length - 1];
  const count = Math.max(2, Math.round(length / SPACING));
  const spacing = length / count;
  const pts: Dense[] = [];
  let j = 0;
  const total = closed ? count : count + 1;
  for (let i = 0; i < total; i++) {
    const s = i * spacing;
    while (j < cum.length - 2 && cum[j + 1] < s) j++;
    const a = dense[j], b = dense[j + 1];
    const u = Math.min(1, Math.max(0, (s - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j])));
    const bf = b.i === a.i ? b.f : 1;
    pts.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u, i: a.i, f: a.f + (bf - a.f) * u });
  }
  return { pts, length, spacing, cum };
}

function buildRoute(index: number, id: string, kind: RouteKind, points: CoursePoint[], closed: boolean, smooth: boolean, fixed?: number, even = false): Route {
  const { pts, length, spacing } = resample(points, closed, smooth, fixed, even);
  const n = pts.length;
  const get = (i: number) => (closed ? pts[((i % n) + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  const samples: CourseSample[] = pts.map((q, i) => {
    const a = get(i - 1), b = get(i + 1);
    let tx = b.x - a.x, ty = b.y - a.y, tz = b.z - a.z;
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl; ty /= tl; tz /= tl;
    const heading = headingOf(tx, tz);
    const c0 = points[q.i];
    const c1 = points[closed ? (q.i + 1) % points.length : Math.min(points.length - 1, q.i + 1)];
    const num = (f: (c: CoursePoint) => number) => f(c0) + (f(c1) - f(c0)) * q.f;
    const surface = c0.surface ?? 'road';
    const edgeL = c0.edgeL ?? c0.edge ?? 'verge';
    const edgeR = c0.edgeR ?? c0.edge ?? 'verge';
    const s = i * spacing;
    return {
      s,
      p: s,
      pos: { x: q.x, y: q.y, z: q.z },
      tangent: { x: tx, y: ty, z: tz },
      left: { x: -Math.cos(heading), y: 0, z: Math.sin(heading) },
      heading,
      curvature: 0,
      halfWidth: num((c) => c.halfWidth ?? 9),
      runoffL: num((c) => c.runoffL ?? c.runoff ?? (edgeL === 'verge' ? 6 : 0)),
      runoffR: num((c) => c.runoffR ?? c.runoff ?? (edgeR === 'verge' ? 6 : 0)),
      edgeL,
      edgeR,
      surface,
      mode: c0.mode ?? (surface === 'water' ? 'water' : 'road'),
    };
  });
  const sm = (i: number) => samples[closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < n; i++) {
    let dh = sm(i + 2).heading - sm(i - 2).heading;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    const span = closed ? 4 * spacing : sm(i + 2).s - sm(i - 2).s;
    samples[i].curvature = dh / Math.max(1e-6, span);
  }
  return { index, id, kind, closed, length, spacing, samples, p0: 0, p1: length, parent: 0, info: {} };
}

export const makeLoc = (): CourseLoc => ({ route: 0, s: 0, p: 0, offset: 0, halfWidth: 0, heading: 0, index: 0 });

export function buildCourse(desc: CourseDesc, world?: KartWorld | ((c: Course) => KartWorld)): Course {
  const smooth = desc.smooth ?? true;
  const main = buildRoute(0, 'main', 'main', desc.main, desc.closed, smooth, desc.mainLength, desc.evenMain);
  const L = main.length;
  const routes: Route[] = [main];

  const clampS = (r: Route, s: number) => (r.closed ? ((s % L) + L) % L : s < 0 ? 0 : s > r.length ? r.length : s);
  const segAt = (r: Route, s: number) => {
    const i = Math.min(r.samples.length - (r.closed ? 1 : 2), Math.floor(s / r.spacing + 1e-9));
    return i;
  };
  const next = (r: Route, i: number) => r.samples[(i + 1) % r.samples.length];

  const progressOf = (ri: number, s: number) => {
    const r = routes[ri];
    return ri === 0 ? clampS(r, s) : r.p0 + ((r.p1 - r.p0) * clampS(r, s)) / r.length;
  };
  const routeS = (ri: number, p: number) => {
    const r = routes[ri];
    return ri === 0 ? clampS(r, p) : clampS(r, ((p - r.p0) / (r.p1 - r.p0 || 1)) * r.length);
  };

  const fill = (r: Route, i: number, x: number, z: number, out: CourseLoc): CourseLoc => {
    const a = r.samples[i], b = next(r, i);
    const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
    const l2 = dx * dx + dz * dz || 1;
    const u = Math.min(1, Math.max(0, ((x - a.pos.x) * dx + (z - a.pos.z) * dz) / l2));
    const cx = a.pos.x + dx * u, cz = a.pos.z + dz * u;
    let dh = b.heading - a.heading;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    const h = a.heading + dh * u;
    out.route = r.index;
    out.index = i;
    out.s = a.s + u * r.spacing;
    if (r.closed && out.s >= L) out.s -= L;
    out.p = progressOf(r.index, out.s);
    out.offset = (x - cx) * -Math.cos(h) + (z - cz) * Math.sin(h);
    out.halfWidth = a.halfWidth + (b.halfWidth - a.halfWidth) * u;
    out.heading = h;
    return out;
  };

  // Spatial hash over every sample.
  const CELL = 24;
  const grid = new Map<number, number[]>();
  const key = (cx: number, cz: number) => (cx + 4096) * 8192 + (cz + 4096);

  const index = (r: Route) => {
    r.samples.forEach((q, i) => {
      const k = key(Math.floor(q.pos.x / CELL), Math.floor(q.pos.z / CELL));
      const arr = grid.get(k);
      const v = r.index * 100000 + i;
      if (arr) arr.push(v);
      else grid.set(k, [v]);
    });
  };

  const cost = (r: Route, i: number, x: number, y: number, z: number) => {
    const q = r.samples[i].pos;
    const dy = y - q.y;
    return (x - q.x) ** 2 + (z - q.z) ** 2 + 9 * dy * dy;
  };

  /** Choose the segment (previous or this) that contains the point. */
  const segFor = (r: Route, i: number, x: number, z: number) => {
    const n = r.samples.length;
    const q = r.samples[i];
    const ahead = (x - q.pos.x) * q.tangent.x + (z - q.pos.z) * q.tangent.z;
    if (r.closed) return ahead < 0 ? (i - 1 + n) % n : i;
    return Math.max(0, Math.min(n - 2, ahead < 0 ? i - 1 : i));
  };

  const searchRoute = (r: Route, x: number, y: number, z: number, near?: number) => {
    const n = r.samples.length;
    let best = 0, bc = Infinity;
    if (near === undefined) {
      for (let i = 0; i < n; i++) {
        const c = cost(r, i, x, y, z);
        if (c < bc) { bc = c; best = i; }
      }
    } else {
      const c0 = Math.floor(near / r.spacing);
      let bk = 0;
      for (let k = -3; k <= 3; k++) {
        let i = c0 + k;
        if (r.closed) { if (i < 0) i = ((i % n) + n) % n; else if (i >= n) i %= n; }
        else if (i < 0 || i >= n) continue;
        const c = cost(r, i, x, y, z);
        if (c < bc) { bc = c; best = i; bk = k; }
      }
      // Widen only when the local minimum could lie further out.
      const q = r.samples[best], reach = q.halfWidth * q.halfWidth;
      if (bk === -3 || bk === 3 || bc > reach) {
        for (let k = -10; k <= 16; k++) {
          if (k >= -3 && k <= 3) continue;
          let i = c0 + k;
          if (r.closed) i = ((i % n) + n) % n;
          else if (i < 0 || i >= n) continue;
          const c = cost(r, i, x, y, z) + Math.max(0, Math.abs(k) - 5) * 4;
          if (c < bc) { bc = c; best = i; }
        }
      }
      if (bc === Infinity) return searchRoute(r, x, y, z);
    }
    return best;
  };

  const locateOn = (ri: number, x: number, y: number, z: number, near?: number, out = makeLoc()) => {
    const r = routes[ri];
    return fill(r, segFor(r, searchRoute(r, x, y, z, near), x, z), x, z, out);
  };

  index(main);
  (desc.branches ?? []).forEach((b, bi) => {
    const r = buildRoute(bi + 1, b.id, b.kind, b.points, false, smooth);
    routes.push(r);
    const a = r.samples[0].pos, e = r.samples[r.samples.length - 1].pos;
    r.p0 = b.p0 ?? locateOn(0, a.x, a.y, a.z).p;
    r.p1 = b.p1 ?? locateOn(0, e.x, e.y, e.z).p;
    const { id: _i, kind: _k, points: _p, p0: _0, p1: _1, ...info } = b;
    r.info = info;
    for (const q of r.samples) q.p = progressOf(r.index, q.s);
    index(r);
  });

  const delta = (a: number, b: number) => {
    let d = b - a;
    if (main.closed) {
      d = ((d % L) + L) % L;
      if (d > L / 2) d -= L;
    }
    return d;
  };

  const tmp = makeLoc();
  // Prefer the route whose centre is relatively closest; small hysteresis for the current one.
  const scoreOf = (q: CourseSample, l: CourseLoc, x: number, y: number, z: number, hp: number, hr: number) => {
    const lon = Math.max(0, Math.abs((x - q.pos.x) * q.tangent.x + (z - q.pos.z) * q.tangent.z) - 4);
    const air = q.mode === 'air' || q.mode === 'glide' || q.mode === 'scripted';
    return (Math.abs(l.offset) + lon) / Math.max(2, l.halfWidth) + Math.abs(y - q.pos.y) * (air ? 0.05 : 0.5) - (l.route === hr ? 0.15 : 0) + (Math.abs(delta(hp, l.p)) > 60 ? 100 : 0);
  };
  const locate = (x: number, y: number, z: number, hint?: CourseLoc | null, out = makeLoc()): CourseLoc => {
    if (hint) {
      const hp = hint.p, hr = hint.route, hs = hint.s;
      let bestScore = Infinity, found = false, first = -1, fr = hr;
      for (let ri = 0; ri < routes.length; ri++) {
        const r = routes[ri];
        let near: number;
        if (r.index === hr) near = hs;
        else if (r.index === 0) near = hp;
        else if (hp > r.p0 - 20 && hp < r.p1 + 20) near = routeS(r.index, hp);
        else continue;
        const j = searchRoute(r, x, y, z, near);
        if (first < 0) { first = j; fr = ri; continue; }
        if (!found) {
          found = true;
          const r0 = routes[fr], q0 = r0.samples[first];
          fill(r0, segFor(r0, first, x, z), x, z, out);
          bestScore = scoreOf(q0, out, x, y, z, hp, hr);
        }
        const q = r.samples[j];
        fill(r, segFor(r, j, x, z), x, z, tmp);
        const score = scoreOf(q, tmp, x, y, z, hp, hr);
        if (score < bestScore) {
          bestScore = score;
          Object.assign(out, tmp);
        }
      }
      if (!found && first >= 0) fill(routes[fr], segFor(routes[fr], first, x, z), x, z, out);
      // A stale hint (teleport) gives way to a road the point actually sits on.
      const q = routes[out.route].samples[out.index].pos;
      const reach2 = out.halfWidth + 50;
      if ((x - q.x) * (x - q.x) + (z - q.z) * (z - q.z) > reach2 * reach2 || Math.abs(y - q.y) > 80) {
        locate(x, y, z, null, tmp);
        const g = routes[tmp.route].samples[tmp.index].pos;
        if (Math.hypot(x - g.x, z - g.z) <= tmp.halfWidth && Math.abs(y - g.y) < 10) Object.assign(out, tmp);
      }
      return out;
    }
    let best = -1, bc = Infinity;
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const arr = grid.get(key(cx + i, cz + j));
        if (!arr) continue;
        for (const v of arr) {
          const c = cost(routes[Math.floor(v / 100000)], v % 100000, x, y, z);
          if (c < bc) { bc = c; best = v; }
        }
      }
    if (best < 0) {
      for (const r of routes) {
        const i = searchRoute(r, x, y, z);
        const c = cost(r, i, x, y, z);
        if (c < bc) { bc = c; best = r.index * 100000 + i; }
      }
    }
    const r = routes[Math.floor(best / 100000)];
    return fill(r, segFor(r, best % 100000, x, z), x, z, out);
  };

  const poseAt = (ri: number, s: number, offset = 0, out: Pose = { x: 0, y: 0, z: 0, heading: 0 }): Pose => {
    const r = routes[ri];
    const c = clampS(r, s);
    const i = segAt(r, c);
    const a = r.samples[i], b = next(r, i);
    const u = (c - a.s) / r.spacing;
    let dh = b.heading - a.heading;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    const h = a.heading + dh * u;
    out.x = a.pos.x + (b.pos.x - a.pos.x) * u - Math.cos(h) * offset;
    out.y = a.pos.y + (b.pos.y - a.pos.y) * u;
    out.z = a.pos.z + (b.pos.z - a.pos.z) * u + Math.sin(h) * offset;
    out.heading = h;
    return out;
  };

  const sampleAt = (ri: number, s: number) => {
    const r = routes[ri];
    const i = Math.round(clampS(r, s) / r.spacing);
    return r.samples[r.closed ? i % r.samples.length : Math.min(r.samples.length - 1, i)];
  };

  const startP = desc.startP ?? (desc.closed ? 0 : 50);
  const finishP = desc.closed ? L : (desc.finishP ?? L - 120);
  const lapLength = desc.closed ? L : finishP - startP;
  const gridPoses = desc.grid ?? Array.from({ length: 12 }, (_, i) => poseAt(0, startP - 6 - Math.floor(i / 2) * 5.5 - (i % 2) * 2, i % 2 ? -3.5 : 3.5));

  const spot = (id: number, q: { route?: number; s: number; offset: number; row: number; double?: boolean }): PickupSpot => {
    const route = q.route ?? 0;
    const pose = poseAt(route, q.s, q.offset);
    return { id, row: q.row, route, s: q.s, p: progressOf(route, q.s), offset: q.offset, pos: { x: pose.x, y: pose.y + 1, z: pose.z }, double: !!q.double };
  };
  let rawPickups = desc.pickups;
  if (!rawPickups) {
    rawPickups = [];
    // About one row every 17 s at 27 m/s.
    const rows = Math.max(1, Math.round(lapLength / 450));
    const gap = lapLength / rows;
    for (let r = 0; r < rows; r++) {
      const s = startP + Math.min(220, gap * 0.45) + r * gap;
      const hw = sampleAt(0, s).halfWidth;
      const n = Math.max(3, Math.floor((hw * 2 - 2) / 3) + 1);
      for (let i = 0; i < n; i++) rawPickups.push({ s, offset: (i - (n - 1) / 2) * 3, row: r, double: r > 0 && i === 1 });
      routes.forEach((rt, ri) => {
        if (ri && rt.kind !== 'rail' && s > rt.p0 + 30 && s < rt.p1 - 30) {
          const rs = routeS(ri, s), w = Math.max(2, Math.floor((sampleAt(ri, rs).halfWidth * 2) / 3));
          for (let i = 0; i < w; i++) rawPickups!.push({ route: ri, s: rs, offset: (i - (w - 1) / 2) * 3, row: r });
        }
      });
    }
  }

  const course: Course = {
    id: desc.id,
    name: desc.name,
    version: desc.version ?? `${Math.round(L)}-${routes.length}`,
    closed: desc.closed,
    laps: desc.closed ? (desc.laps ?? 3) : 1,
    length: L,
    startP,
    finishP,
    lapLength,
    sectors: desc.closed ? [] : (desc.sectors ?? [startP + lapLength / 3, startP + (2 * lapLength) / 3]),
    routes,
    grid: gridPoses,
    pickups: rawPickups.map((q, i) => spot(i, q)),
    features: desc.features ?? [],
    rails: [],
    world: undefined as unknown as KartWorld,
    locate,
    locateOn,
    poseAt,
    sampleAt,
    delta,
    routeS,
    progressOf,
  };
  course.world = typeof world === 'function' ? world(course) : (world ?? createCourseWorld(course));
  return course;
}

/** Simple KartWorld generated from the course ribbons. Used by fixtures and tests. */
export function createCourseWorld(course: Course): KartWorld {
  const CELL = 16;
  const cells = new Map<number, number[]>();
  const key = (cx: number, cz: number) => (cx + 8192) * 16384 + (cz + 8192);
  let minY = Infinity;
  for (const r of course.routes) {
    const n = r.samples.length;
    for (let i = 0; i < (r.closed ? n : n - 1); i++) {
      const a = r.samples[i], b = r.samples[(i + 1) % n];
      minY = Math.min(minY, a.pos.y);
      const reach = a.halfWidth + Math.max(a.runoffL, a.runoffR) + 3;
      for (let cx = Math.floor((Math.min(a.pos.x, b.pos.x) - reach) / CELL); cx <= Math.floor((Math.max(a.pos.x, b.pos.x) + reach) / CELL); cx++)
        for (let cz = Math.floor((Math.min(a.pos.z, b.pos.z) - reach) / CELL); cz <= Math.floor((Math.max(a.pos.z, b.pos.z) + reach) / CELL); cz++) {
          const k = key(cx, cz);
          const arr = cells.get(k);
          if (arr) arr.push(r.index * 100000 + i);
          else cells.set(k, [r.index * 100000 + i]);
        }
    }
  }
  const pads = course.features.filter((f) => f.kind === 'boostPad' || f.kind === 'glidePad');

  return {
    killY: minY - 30,
    ground(x, y, z, maxUp, out) {
      const arr = cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
      if (!arr) return null;
      let found: CourseSample | null = null, fy = 0, fscore = Infinity, fs = 0, fo = 0, fr = 0;
      for (const v of arr) {
        const r = course.routes[Math.floor(v / 100000)];
        const i = v % 100000;
        const a = r.samples[i], b = r.samples[(i + 1) % r.samples.length];
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
        const l2 = dx * dx + dz * dz;
        let u = ((x - a.pos.x) * dx + (z - a.pos.z) * dz) / l2;
        if (u < -0.25 || u > 1.25) continue;
        if (!r.closed && ((i === 0 && u < 0) || (i === r.samples.length - 2 && u > 1))) continue;
        const il = 1 / Math.sqrt(l2);
        const off = ((x - a.pos.x) * dz - (z - a.pos.z) * dx) * il;
        const gy = a.pos.y + (b.pos.y - a.pos.y) * (u < 0 ? 0 : u > 1 ? 1 : u);
        if (gy > y + maxUp) continue;
        if (a.mode === 'air' || a.mode === 'glide' || a.mode === 'rail') continue;
        const edge = off > 0 ? a.edgeL : a.edgeR;
        const lim = a.halfWidth + (off > 0 ? a.runoffL : a.runoffR) + (edge === 'wall' ? 3 : 0);
        const ao = Math.abs(off);
        if (ao > lim) continue;
        const score = ao <= a.halfWidth ? ao / a.halfWidth : 2 + ao - a.halfWidth;
        if (score < fscore) {
          fscore = score; found = a; fy = gy; fo = off; fr = r.index;
          u = u < 0 ? 0 : u > 1 ? 1 : u;
          fs = a.s + u * r.spacing;
        }
      }
      if (!found) return null;
      out.y = fy;
      out.normal.x = -found.tangent.x * found.tangent.y;
      out.normal.z = -found.tangent.z * found.tangent.y;
      out.normal.y = Math.sqrt(1 - found.tangent.y * found.tangent.y);
      out.surface = fscore < 2 ? found.surface : 'grass';
      out.ramp = false;
      out.launch = 0;
      for (const f of pads) if (f.route === fr && fs >= f.s0 && fs <= f.s1 && Math.abs(fo - f.offset) <= f.halfWidth) out.surface = f.kind as SurfaceKind;
      return out;
    },
    walls(x, y, z, radius, out) {
      const arr = cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
      if (!arr) return 0;
      let best: [CourseSample, number, number, number] | null = null;
      for (const v of arr) {
        const r = course.routes[Math.floor(v / 100000)];
        const i = v % 100000;
        const a = r.samples[i], b = r.samples[(i + 1) % r.samples.length];
        if (Math.abs(a.pos.y - y) > 4) continue;
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
        const l2 = dx * dx + dz * dz;
        const u = ((x - a.pos.x) * dx + (z - a.pos.z) * dz) / l2;
        if (u < -0.1 || u > 1.1) continue;
        const il = 1 / Math.sqrt(l2);
        const lx = dz * il, lz = -dx * il;
        const off = (x - a.pos.x) * lx + (z - a.pos.z) * lz;
        const lim = a.halfWidth + (off > 0 ? a.runoffL : a.runoffR);
        if ((off > 0 ? a.edgeL : a.edgeR) !== 'wall' || Math.abs(off) < lim + 1) {
          if (Math.abs(off) < lim - radius) return 0;
        }
        if (Math.abs(off) > lim + 6) continue;
        if (!best || Math.abs(off) - lim < Math.abs(best[1]) - (best[0].halfWidth + (best[1] > 0 ? best[0].runoffL : best[0].runoffR))) best = [a, off, lx, lz];
      }
      if (!best) return 0;
      const [a, off, lx, lz] = best;
      if ((off > 0 ? a.edgeL : a.edgeR) !== 'wall') return 0;
      const lim = a.halfWidth + (off > 0 ? a.runoffL : a.runoffR);
      const depth = Math.abs(off) + radius - lim;
      if (depth <= 0) return 0;
      const sg = off > 0 ? -1 : 1;
      out[0].nx = lx * sg;
      out[0].nz = lz * sg;
      out[0].depth = depth;
      out[0].rideable = false;
      return 1;
    },
    respawn(x, y, z) {
      return course.poseAt(0, course.locate(x, y, z).p, 0);
    },
    probe(x, y, z) {
      const l = course.locateOn(0, x, y, z);
      const c = course.poseAt(0, l.s);
      return { s: l.s, length: course.length, offset: l.offset, halfWidth: l.halfWidth, heading: l.heading, centre: { x: c.x, y: c.y, z: c.z } };
    },
    poseAt: (s, off) => course.poseAt(0, s, off),
  };
}
