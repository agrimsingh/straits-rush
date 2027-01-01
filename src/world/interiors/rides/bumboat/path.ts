/** Smoothed, evenly sampled boat path. Pure. */
import { clamp, headingFrom, wrapAngle, type Vec3 } from '../../../../core/math';
import { BRIDGES, KEEP_OUT, ROUTE_POINTS, ROUTE_STOPS, SIGHTS } from './routeData';
import type { BoatRoute, BoatStop } from './types';

type P = [number, number];
export interface Pose { x: number; z: number; heading: number; curv: number }
export interface Call { stop: BoatStop; s: number; heading: number }
export interface Sight { name: string; s: number }
/** Legs longer than `leg` metres get skip points at sights, kept `gap` metres apart and clear of the stops. */
export const SIGHT_SPACING = { leg: 500, gap: 300, after: 150, before: 220 };
export const newPose = (): Pose => ({ x: 0, z: 0, heading: 0, curv: 0 });

export const RIDE = {
  river: 7.5, bay: 12, boost: 1.7, slow: 0.45,
  /** Rad/s of turn the ride aims to stay under. */
  yaw: 0.24, lateral: 2.2,
  accel: 0.9, brake: 0.8,
} as const;

export const cleanName = (n: string) => n.replace(/\s+jetty$/i, '').trim() || n;

export function builtinRoute(waterY: number, ground: (x: number, z: number) => number): BoatRoute {
  const points: Vec3[] = [];
  let x = 0, z = 0;
  for (let i = 0; i < ROUTE_POINTS.length; i += 2) { x += ROUTE_POINTS[i]; z += ROUTE_POINTS[i + 1]; points.push({ x: x / 10, y: waterY, z: z / 10 }); }
  return {
    id: 'bumboat-river-bay', name: 'Singapore River and Marina Bay', loop: true, points,
    stops: ROUTE_STOPS.map((s) => ({ id: s.id, name: s.name, pos: { x: s.at[0], y: waterY, z: s.at[1] }, heading: s.h, landing: { x: s.quay[0], y: ground(s.quay[0], s.quay[1]), z: s.quay[1] } })),
  };
}

const ok3 = (v: Vec3 | undefined) => !!v && Number.isFinite(v.x) && Number.isFinite(v.z);
export const usableRoute = (r: BoatRoute | undefined) => !!r && Array.isArray(r.points) && r.points.filter(ok3).length >= 3 && Array.isArray(r.stops) && r.stops.some((s) => ok3(s?.pos) && ok3(s?.landing));

/** Cruising speed over open water at x: the channel opens into the bay east of the Esplanade. */
export const cruiseAt = (x: number) => RIDE.river + (RIDE.bay - RIDE.river) * clamp((x - 170) / 80, 0, 1);

function centripetal(a: P, b: P, c: P, d: P, t: number): P {
  const k = (p: P, q: P) => Math.max(1e-3, Math.sqrt(Math.hypot(q[0] - p[0], q[1] - p[1])));
  const t1 = k(a, b), t2 = t1 + k(b, c), t3 = t2 + k(c, d), u = t1 + (t2 - t1) * t;
  const mix = (p: number, q: number, s0: number, s1: number) => p + ((q - p) * (u - s0)) / (s1 - s0);
  const f = (i: number) => {
    const A = mix(a[i], b[i], 0, t1), B = mix(b[i], c[i], t1, t2), C = mix(c[i], d[i], t2, t3);
    return mix(mix(A, B, 0, t2), mix(B, C, t1, t3), t1, t2);
  };
  return [f(0), f(1)];
}

function resample(pts: P[], loop: boolean, step: number): { x: Float64Array; z: Float64Array; length: number; ds: number } {
  const src = loop ? [...pts, pts[0]] : pts, cum = [0];
  for (let i = 1; i < src.length; i++) cum.push(cum[i - 1] + Math.hypot(src[i][0] - src[i - 1][0], src[i][1] - src[i - 1][1]));
  const length = cum[cum.length - 1], seg = Math.max(4, Math.round(length / step)), ds = length / seg, n = loop ? seg : seg + 1;
  const x = new Float64Array(n), z = new Float64Array(n);
  for (let i = 0, j = 0; i < n; i++) {
    const s = i * ds;
    while (j < src.length - 2 && cum[j + 1] < s) j++;
    const f = clamp((s - cum[j]) / (cum[j + 1] - cum[j] || 1), 0, 1);
    x[i] = src[j][0] + (src[j + 1][0] - src[j][0]) * f; z[i] = src[j][1] + (src[j + 1][1] - src[j][1]) * f;
  }
  return { x, z, length, ds };
}

/** Minimum-curvature relaxation that stays within `tol` metres of the given samples except where pinned. */
function fair(x: Float64Array, z: Float64Array, loop: boolean, pin: Uint8Array, tol: (i: number) => number, iters: number) {
  const n = x.length, x0 = x.slice(), z0 = z.slice();
  const at = (i: number) => (loop ? (i + n) % n : clamp(i, 0, n - 1));
  const lo = loop ? 0 : 2, hi = loop ? n : n - 2;
  for (let it = 0; it < iters; it++) for (let q = lo; q < hi; q++) {
    const i = it & 1 ? hi - 1 - (q - lo) : q;
    if (pin[i]) continue;
    const a = at(i - 2), b = at(i - 1), c = at(i + 1), d = at(i + 2);
    let nx = x[i] + 0.7 * ((4 * (x[b] + x[c]) - x[a] - x[d]) / 6 - x[i]), nz = z[i] + 0.7 * ((4 * (z[b] + z[c]) - z[a] - z[d]) / 6 - z[i]);
    const dx = nx - x0[i], dz = nz - z0[i], l = Math.hypot(dx, dz), m = tol(i);
    if (l > m) { nx = x0[i] + (dx / l) * m; nz = z0[i] + (dz / l) * m; }
    x[i] = nx; z[i] = nz;
  }
}

function nearest(x: Float64Array, z: Float64Array, px: number, pz: number, score?: (i: number) => number) {
  let best = 0, bs = Infinity;
  for (let i = 0; i < x.length; i++) {
    const d = Math.hypot(x[i] - px, z[i] - pz) + (score ? score(i) : 0);
    if (d < bs) { bs = d; best = i; }
  }
  return best;
}

export class BoatPath {
  readonly loop: boolean;
  readonly n: number; readonly ds: number; readonly length: number;
  readonly x: Float64Array; readonly z: Float64Array;
  readonly h: Float64Array; readonly k: Float64Array;
  /** Speed ceiling from curvature and openness, before stop braking. */
  readonly limit: Float64Array;
  readonly calls: Call[];
  readonly crossings: { name: string; s: number }[] = [];
  readonly sights: Sight[] = [];
  readonly id: string; readonly name: string; readonly waterY: number;

  constructor(route: BoatRoute, keepOut: readonly (readonly [number, number, number])[] = KEEP_OUT) {
    this.id = route.id; this.name = route.name ?? 'River cruise';
    let pts: P[] = [];
    for (const p of route.points) if (ok3(p) && (!pts.length || Math.hypot(p.x - pts[pts.length - 1][0], p.z - pts[pts.length - 1][1]) > 0.5)) pts.push([p.x, p.z]);
    this.waterY = Number.isFinite(route.points[0]?.y) ? route.points[0].y : 1;
    const gap = pts.length > 2 ? Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) : Infinity;
    const loop = (this.loop = route.loop ?? gap < 30);
    if (loop && gap < 0.5) pts.pop();

    // Coarse fairing pass on a 3 m lattice.
    const coarse = resample(dense(pts, loop), loop, 3);
    pts = [];
    const cn = coarse.x.length, idx = (i: number) => (loop ? ((i % cn) + cn) % cn : clamp(i, 0, cn - 1));
    const dirAt = (i: number) => { const a = idx(i - 1), b = idx(i + 1); return headingFrom(coarse.x[b] - coarse.x[a], coarse.z[b] - coarse.z[a]); };
    const stops = route.stops.filter((s) => ok3(s?.pos) && ok3(s?.landing));
    const pins: { s: BoatStop; i: number }[] = [], pin = new Uint8Array(cn), tol = new Float64Array(cn).fill(1.2);
    for (const s of stops) {
      const i = nearest(coarse.x, coarse.z, s.pos.x, s.pos.z, Number.isFinite(s.heading) ? (j) => Math.abs(wrapAngle(dirAt(j) - s.heading)) * 4 : undefined);
      if (pins.some((q) => Math.abs(q.i - i) < 8)) continue;
      const ox = s.pos.x - coarse.x[i], oz = s.pos.z - coarse.z[i], off = Math.hypot(ox, oz);
      pins.push({ s, i });
      // Berths modestly off the centreline pull the path across to them.
      if (off > 0.05 && off < 40) {
        const R = Math.ceil((12 + off * 5) / 3);
        for (let d = -R; d <= R; d++) {
          const j = idx(i + d); if (!loop && (i + d < 0 || i + d >= cn)) continue;
          const w = 0.5 + 0.5 * Math.cos((Math.PI * d) / R);
          coarse.x[j] += ox * w; coarse.z[j] += oz * w; tol[j] = Math.max(tol[j], 1.2 + Math.min(4, off * 0.5));
        }
      }
      pin[i] = 1;
    }
    for (const [kx, kz, kr] of keepOut) {
      const i = nearest(coarse.x, coarse.z, kx, kz), ox = coarse.x[i] - kx, oz = coarse.z[i] - kz, d = Math.hypot(ox, oz) || 1, push = kr + 4.5 - d;
      if (push <= 0) continue;
      for (let e = -18; e <= 18; e++) {
        if (!loop && (i + e < 0 || i + e >= cn)) continue;
        const j = idx(i + e), w = (push * (0.5 + 0.5 * Math.cos((Math.PI * e) / 18))) / d;
        if (!pin[j]) { coarse.x[j] += ox * w; coarse.z[j] += oz * w; }
      }
    }
    fair(coarse.x, coarse.z, loop, pin, (i) => tol[i], 160);
    for (let i = 0; i < cn; i++) pts.push([coarse.x[i], coarse.z[i]]);

    const fine = resample(dense(pts, loop), loop, 1);
    const n = (this.n = fine.x.length);
    this.ds = fine.ds; this.length = fine.length; this.x = fine.x; this.z = fine.z;
    this.h = new Float64Array(n); this.k = new Float64Array(n); this.limit = new Float64Array(n);
    const chord = 5;
    for (let i = 0; i < n; i++) { const a = this.wrapI(i - chord), b = this.wrapI(i + chord); this.h[i] = headingFrom(this.x[b] - this.x[a], this.z[b] - this.z[a]); }
    for (let i = 0; i < n; i++) {
      const a = this.wrapI(i - 4), b = this.wrapI(i + 4), span = (loop ? 8 : b - a) * this.ds;
      this.k[i] = span > 0 ? wrapAngle(this.h[b] - this.h[a]) / span : 0;
    }
    this.calls = pins.map(({ s }) => {
      const i = nearest(this.x, this.z, s.pos.x, s.pos.z, (j) => (Number.isFinite(s.heading) ? Math.abs(wrapAngle(this.h[j] - s.heading)) * 4 : 0));
      // Adopt the authored berth heading only when it roughly agrees with the direction of travel.
      const agree = Number.isFinite(s.heading) && Math.abs(wrapAngle(s.heading - this.h[i])) < 0.5;
      const stop: BoatStop = { ...s, name: cleanName(s.name || s.id), pos: { x: this.x[i], y: this.waterY, z: this.z[i] }, heading: agree ? s.heading : this.h[i] };
      return { stop, s: i * this.ds, heading: stop.heading };
    }).sort((a, b) => a.s - b.s);

    const raw = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const k = Math.max(1e-3, Math.abs(this.k[i]));
      raw[i] = clamp(Math.min(cruiseAt(this.x[i]) * RIDE.boost, RIDE.yaw / k, Math.sqrt(RIDE.lateral / k)), 2.6, 40);
    }
    // Ease in and out of turns.
    const L = this.limit; L.set(raw);
    const A = 2 * RIDE.accel * 1.6 * this.ds, B = 2 * RIDE.brake * this.ds;
    for (let pass = 0; pass < (loop ? 2 : 1); pass++) {
      for (let q = 1; q < n + (loop ? 1 : 0); q++) { const i = q % n, p = q - 1; L[i] = Math.min(L[i], Math.sqrt(L[p] * L[p] + A)); }
      for (let q = n - (loop ? 1 : 2); q >= 0; q--) { const nx = (q + 1) % n; L[q] = Math.min(L[q], Math.sqrt(L[nx] * L[nx] + B)); }
    }
    this.findCrossings();
    this.findSights();
  }

  private findSights() {
    const found: Sight[] = [], N = this.calls.length, S = SIGHT_SPACING;
    for (const [name, x, z, r] of SIGHTS) {
      let best = -1, bd = r;
      const flush = () => { if (best >= 0) found.push({ name, s: best * this.ds }); best = -1; bd = r; };
      for (let i = 0; i < this.n; i += 2) {
        const d = Math.hypot(this.x[i] - x, this.z[i] - z);
        if (d < r) { if (d < bd) { bd = d; best = i; } } else flush();
      }
      flush();
    }
    found.sort((a, b) => a.s - b.s);
    for (let c = 0; c < N - (this.loop ? 0 : 1); c++) {
      const a = this.calls[c].s, len = this.ahead(a, this.calls[(c + 1) % N].s) || this.length;
      if (len < S.leg) continue;
      let last = -Infinity;
      const on = found.map((f) => ({ f, d: this.ahead(a, f.s) })).filter((q) => q.d >= S.after && q.d <= len - S.before).sort((p, q) => p.d - q.d);
      for (const { f, d } of on) if (d - last >= S.gap) { this.sights.push(f); last = d; }
    }
    this.sights.sort((a, b) => a.s - b.s);
  }

  private findCrossings() {
    for (const [name, ax, az, bx, bz] of BRIDGES) {
      const side = (i: number) => (bx - ax) * (this.z[i] - az) - (bz - az) * (this.x[i] - ax);
      const ll = (bx - ax) ** 2 + (bz - az) ** 2;
      let last = -1e9;
      for (let i = 0; i < (this.loop ? this.n : this.n - 1); i++) {
        const j = (i + 1) % this.n, s0 = side(i), s1 = side(j);
        if (s0 > 0 === s1 > 0) continue;
        const t = ((this.x[i] - ax) * (bx - ax) + (this.z[i] - az) * (bz - az)) / ll;
        if (t < 0 || t > 1 || i - last < 40) continue;
        last = i; this.crossings.push({ name, s: (i + s0 / (s0 - s1)) * this.ds });
      }
    }
    this.crossings.sort((a, b) => a.s - b.s);
  }

  wrapI(i: number) { return this.loop ? ((i % this.n) + this.n) % this.n : clamp(i, 0, this.n - 1); }
  wrap(s: number) { return this.loop ? ((s % this.length) + this.length) % this.length : clamp(s, 0, this.length); }
  /** Distance travelled forward from a to b. */
  ahead(a: number, b: number) { const d = b - a; return this.loop ? ((d % this.length) + this.length) % this.length : d; }
  /** Shortest signed offset from a to b. */
  delta(a: number, b: number) { let d = b - a; if (this.loop) { d = this.wrap(d); if (d > this.length / 2) d -= this.length; } return d; }

  limitAt(s: number) { const i = this.wrapI(Math.round(this.wrap(s) / this.ds)); return this.limit[i]; }

  pose(s: number, out: Pose = newPose()): Pose {
    const f = this.wrap(s) / this.ds, i0 = Math.floor(f), w = f - i0, i = this.wrapI(i0), j = this.wrapI(i0 + 1);
    out.x = this.x[i] + (this.x[j] - this.x[i]) * w; out.z = this.z[i] + (this.z[j] - this.z[i]) * w;
    let h = this.h[i] + wrapAngle(this.h[j] - this.h[i]) * w;
    out.curv = this.k[i] + (this.k[j] - this.k[i]) * w;
    for (let c = 0; c < this.calls.length; c++) {
      const g = Math.abs(this.delta(s, this.calls[c].s));
      if (g < 14) { const u = 1 - g / 14; h += wrapAngle(this.calls[c].heading - h) * u * u * (3 - 2 * u); }
    }
    out.heading = wrapAngle(h);
    return out;
  }

  /** Index of the first call at least `eps` metres ahead, or -1 past the end of an open path. */
  nextCall(s: number, eps = 0.01): number {
    for (let i = 0; i < this.calls.length; i++) if (this.calls[i].s > s + eps) return i;
    return this.loop && this.calls.length ? 0 : -1;
  }

  nearestS(x: number, z: number) { return nearest(this.x, this.z, x, z) * this.ds; }
}

function dense(pts: P[], loop: boolean): P[] {
  const n = pts.length, out: P[] = [];
  const at = (i: number): P => {
    if (loop) return pts[((i % n) + n) % n];
    if (i < 0) return [2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]];
    if (i >= n) return [2 * pts[n - 1][0] - pts[n - 2][0], 2 * pts[n - 1][1] - pts[n - 2][1]];
    return pts[i];
  };
  const m = loop ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2), l = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const k = Math.max(1, Math.ceil(l / 2));
    for (let j = 0; j < k; j++) out.push(centripetal(a, b, c, d, j / k));
  }
  if (!loop) out.push(pts[n - 1]);
  return out;
}
