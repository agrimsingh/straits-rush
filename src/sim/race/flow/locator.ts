// Baked route geometry with continuity-preserving lookup. Independent of any one track runtime,
// so an at-grade crossing or a runtime that ignores hints cannot throw progress onto another leg.
import { forwardX, forwardZ, leftX, leftZ, wrapAngle, type Vec3 } from '../../../core/math';
import tuning from './tuning.json';

const C = tuning.course;

export interface LocatorSample {
  x: number; y: number; z: number;
  heading: number;
  halfWidth: number;
  /** Corridor half extent including runoff, per side. */
  extL: number; extR: number;
  /** Loose corridor (air, glide, scripted). */
  loose: boolean;
  /** Racers may be put back here. */
  safe: boolean;
  /** Scripted motion may jump here. */
  free: boolean;
}

export interface LocatorRoute {
  id: string;
  loop: boolean;
  /** Samples evenly spaced in main-route s over [s0, s1], both ends included. */
  s0: number; s1: number;
  samples: LocatorSample[];
  /** Main metres per route metre. */
  ratio: number;
}

/** Plain data, safe to keep in sim.data. */
export interface Fix { route: number; s: number; lateral: number; heading: number; out: number }

export const copyFix = (o: Fix, f: Fix): Fix => { o.route = f.route; o.s = f.s; o.lateral = f.lateral; o.heading = f.heading; o.out = f.out; return o; };
export const makeFix = (): Fix => ({ route: 0, s: 0, lateral: 0, heading: 0, out: 0 });

export class Locator {
  readonly length: number;
  readonly loop: boolean;
  readonly maxRatio: number;
  private tmp = makeFix();
  /** Temporarily treat every sample as loose (gliders past their zone). */
  relax = false;
  /** One height weight for a whole local search, so the end of an air stretch cannot hold the fix. */
  private flat = false;
  /** Per branch, how far the main route reads ahead of the branch at its split and merge. */
  private skew: [number, number][] = [[0, 0]];
  private probe = makeFix();

  constructor(readonly routes: LocatorRoute[], readonly checkpoints: number[]) {
    this.length = routes[0].s1;
    this.loop = routes[0].loop;
    this.maxRatio = Math.max(1, ...routes.map((r) => r.ratio));
    for (let ri = 1; ri < routes.length; ri++) {
      const r = routes[ri];
      this.skew.push([this.skewAt(r.s0, r.samples[0]), this.skewAt(r.s1, r.samples[r.samples.length - 1])]);
    }
  }

  private skewAt(s: number, q: LocatorSample): number {
    const m = this.routes[0], st = this.step(m), n = this.segs(m), c0 = Math.round((this.wrap(s) - m.s0) / st), k = Math.ceil(C.skew / st);
    let best = Infinity, bi = -1;
    for (let j = c0 - k; j <= c0 + k; j++) {
      const i = m.loop ? ((j % n) + n) % n : j;
      if (i < 0 || i >= n) continue;
      const c = this.cost(m, i, q);
      if (c < best) { best = c; bi = i; }
    }
    if (bi < 0 || best > m.samples[bi].halfWidth + q.halfWidth) return 0;
    const d = this.delta(this.wrap(s), this.fill(0, bi, q, this.probe).s);
    return Math.abs(d) < 6 ? 0 : d;
  }

  /** Expected lead of the main route's reading over branch `ri`'s near `s`. */
  private skewOf(ri: number, s: number): number {
    const r = this.routes[ri], [a, b] = this.skew[ri];
    if (a === 0 && b === 0) return 0;
    const u = Math.max(0, Math.min(1, (this.local(ri, s) - r.s0) / Math.max(1, r.s1 - r.s0)));
    return a + (b - a) * u;
  }

  /**
   * Metres of progress that come only from reading the same spot on another route at a split or
   * merge. 0 unless both readings are inside and the two roads overlap there.
   */
  handover(from: Fix, to: Fix, p: Vec3): number {
    if (from.route === to.route || (from.route && to.route) || from.out > 0 || to.out > 0) return 0;
    const b = from.route || to.route, r = this.routes[b], u = this.local(b, from.route ? from.s : to.s);
    const reach = Math.min(C.junction, (r.s1 - r.s0) / 2);
    if (u - r.s0 > reach && r.s1 - u > reach) return 0;
    const was = this.probe;
    this.window(from.route, p, from.s, C.back, C.ahead, was);
    if (was.out > 0) return 0;
    const A = this.at(from.route, was.s), B = this.at(to.route, to.s);
    // The spot must lie on both roads, allowing for the stretch just past a branch end.
    const gap = Math.hypot(A.x - B.x, A.z - B.z);
    if (gap > A.halfWidth + B.halfWidth + C.overlap + Math.min(C.slack, this.lonErr(A, p))) return 0;
    if (Math.abs(to.lateral) > B.halfWidth + C.overlap || Math.abs(was.lateral) > A.halfWidth + C.overlap) return 0;
    return Math.max(0, this.delta(was.s, to.s));
  }

  wrap(s: number): number {
    const L = this.length;
    return this.loop ? ((s % L) + L) % L : s < 0 ? 0 : s > L ? L : s;
  }
  delta(a: number, b: number): number {
    let d = b - a;
    if (this.loop) {
      d = this.wrap(d);
      if (d > this.length / 2) d -= this.length;
    }
    return d;
  }
  routeIndex(id: string): number {
    const i = this.routes.findIndex((r) => r.id === id);
    return i < 0 ? 0 : i;
  }
  private step(r: LocatorRoute) { return (r.s1 - r.s0) / (r.samples.length - 1); }
  private segs(r: LocatorRoute) { return r.samples.length - 1; }
  /** s in the route's own (possibly unwrapped) frame. */
  private local(ri: number, s: number): number {
    const r = this.routes[ri];
    if (ri === 0 || !this.loop) return s;
    const mid = (r.s0 + r.s1) / 2;
    return mid + this.delta(this.wrap(mid), s);
  }

  at(ri: number, s: number): LocatorSample {
    const r = this.routes[ri];
    const u = ri === 0 ? this.wrap(s) : this.local(ri, s);
    const i = Math.round((u - r.s0) / this.step(r));
    return r.samples[Math.max(0, Math.min(r.samples.length - 1, i))];
  }

  inSpan(ri: number, s: number, margin = 0): boolean {
    const r = this.routes[ri], u = this.local(ri, s);
    return u >= r.s0 - margin && u <= r.s1 + margin;
  }

  private cost(r: LocatorRoute, i: number, p: Vec3): number {
    const a = r.samples[i], b = r.samples[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z;
    let t = ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = p.x - a.x - dx * t, ez = p.z - a.z - dz * t, dy = p.y - a.y - (b.y - a.y) * t;
    const w = a.loose || this.flat ? 0.2 * dy * dy : dy < 0 ? 9 * dy * dy : dy < 3 ? dy * dy : 9 + 6 * (dy - 3) * (dy - 3);
    return Math.sqrt(ex * ex + ez * ez + w);
  }

  private fill(ri: number, i: number, p: Vec3, out: Fix): Fix {
    const r = this.routes[ri], a = r.samples[i], b = r.samples[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z;
    let t = ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = p.x - a.x - dx * t, ez = p.z - a.z - dz * t, dy = p.y - a.y - (b.y - a.y) * t;
    const h = a.heading + wrapAngle(b.heading - a.heading) * t;
    const lat = ex * leftX(h) + ez * leftZ(h);
    const lon = Math.abs(ex * forwardX(h) + ez * forwardZ(h));
    const loose = a.loose || b.loose || this.relax;
    const slack = loose ? C.airSlack : C.slack;
    const lim = (lat > 0 ? a.extL : a.extR) + slack;
    const up = loose ? C.airCeiling : C.ceiling, down = loose ? C.airCeiling : C.floor;
    const s = r.s0 + (i + t) * this.step(r);
    out.route = ri;
    out.s = this.loop && s >= this.length ? s - this.length : s;
    out.lateral = lat;
    out.heading = h;
    out.out = Math.max(0, Math.abs(lat) - lim, lon - slack, dy - up, -dy - down);
    return out;
  }

  private nearest(ri: number, p: Vec3, out: Fix): number {
    const r = this.routes[ri];
    let best = Infinity, bi = 0;
    for (let i = 0; i < this.segs(r); i++) {
      const c = this.cost(r, i, p);
      if (c < best) { best = c; bi = i; }
    }
    this.fill(ri, bi, p, out);
    return best;
  }

  /** Forward-only projection onto [s0, s1] of one route, for scripted carries. */
  along(ri: number, p: Vec3, s: number, end: number, out: Fix): Fix {
    const r = this.routes[ri], st = this.step(r), n = this.segs(r);
    const a = ri === 0 ? s : this.local(ri, s), span = this.delta(s, end);
    let best = Infinity, bi = -1;
    const c0 = Math.floor((a - r.s0) / st) - 1, c1 = Math.ceil((a + Math.max(0, span) - r.s0) / st) + 2;
    for (let j = c0; j <= c1; j++) {
      const i = r.loop ? ((j % n) + n) % n : j;
      if (i < 0 || i >= n) continue;
      const c = this.cost(r, i, p);
      if (c < best) { best = c; bi = i; }
    }
    if (bi < 0) return this.onRoute(ri, p, s, out);
    return this.fill(ri, bi, p, out);
  }

  /** Search one route in a window around s. */
  private window(ri: number, p: Vec3, s: number, back: number, ahead: number, out: Fix): void {
    const r = this.routes[ri], st = this.step(r), n = this.segs(r);
    const c0 = Math.floor(((ri === 0 ? s : this.local(ri, s)) - r.s0) / st);
    let best: number, bi: number;
    const k0 = Math.max(1, Math.ceil(back / st)), k1 = Math.max(1, Math.ceil(ahead / st));
    const c1 = r.loop ? ((c0 % n) + n) % n : Math.max(0, Math.min(n - 1, c0));
    this.flat = this.relax;
    for (let m = -k0; m <= k1 && !this.flat; m++) {
      const i = r.loop ? (((c1 + m) % n) + n) % n : Math.max(0, Math.min(n, c0 + m));
      this.flat = r.samples[i].loose;
    }
    const seed = (best = this.cost(r, c1, p)); bi = c1;
    for (let dir = -1; dir <= 1; dir += 2) {
      const lim = dir < 0 ? k0 : k1;
      let rise = 0, prev = seed;
      for (let m = 1; m <= lim; m++) {
        let i = r.loop ? c1 + dir * m : c0 + dir * m;
        if (r.loop) { if (i < 0) i += n; else if (i >= n) i -= n; if (i < 0 || i >= n) break; }
        else if (i < 0 || i >= n) continue;
        const raw = this.cost(r, i, p);
        // Local refinement is unbiased; only distant candidates pay for discontinuity.
        const c = raw + Math.max(0, m * st - 12) * C.continuity;
        if (c < best) { best = c; bi = i; }
        rise = raw > prev ? rise + 1 : 0;
        prev = raw;
        // Walk away from a settled local minimum for a few steps only.
        if (rise >= 3 && raw > best + 4) break;
        if (rise >= 3 && best < 6) break;
      }
    }
    this.flat = false;
    this.fill(ri, bi, p, out);
  }

  onRoute(ri: number, p: Vec3, s: number, out = makeFix()): Fix {
    this.window(ri, p, s, 9, 9, out);
    return out;
  }

  /** Nearest point anywhere. With `prefer`, near-ties go to the leg closest to that s. */
  global(p: Vec3, prefer?: number, out = makeFix()): Fix {
    let best = Infinity;
    const f = this.tmp;
    for (let ri = 0; ri < this.routes.length; ri++) {
      const r = this.routes[ri];
      let bi = 0, bc = Infinity;
      for (let i = 0; i < this.segs(r); i++) {
        let c = this.cost(r, i, p);
        if (c > best + 1) continue;
        if (prefer !== undefined) c += Math.min(2, Math.abs(this.delta(prefer, this.wrap(r.s0 + i * this.step(r)))) * 0.01);
        if (ri > 0) c += 0.5;
        if (c < bc) { bc = c; bi = i; }
      }
      if (bc < best) { best = bc; Object.assign(out, this.fill(ri, bi, p, f)); }
    }
    return out;
  }

  /** Follow motion from `hint`. `grow` widens the window for fast motion. */
  near(p: Vec3, hint: Fix, grow = 0, out = makeFix()): Fix {
    const hs = hint.s, hr = hint.route;
    let best = Infinity;
    for (let ri = 0; ri < this.routes.length; ri++) {
      const r = this.routes[ri];
      const shift = ri === hr || (ri > 0 && hr > 0) ? 0 : hr > 0 ? this.skewOf(hr, hs) : -this.skewOf(ri, hs);
      if (ri > 0 && ri !== hr && !this.inSpan(ri, hs + shift, 15 + grow)) continue;
      if (this.routes.length === 1) {
        this.window(0, p, hs, C.back + grow, C.ahead + grow, out);
        return out;
      }
      const k = Math.min(4, Math.max(1, r.ratio));
      this.window(ri, p, hs + shift, (C.back + grow) * k, (C.ahead + grow) * k, this.tmp);
      const f = this.tmp, q = this.at(ri, f.s);
      const dy = Math.abs(p.y - q.y);
      const lon = Math.max(0, this.lonErr(q, p) - 4);
      const score = (Math.abs(f.lateral) + lon) / Math.max(3, q.halfWidth) + dy * (q.loose || this.relax ? 0.05 : 0.4) - (ri === hr ? C.hysteresis : 0);
      if (score < best) { best = score; copyFix(out, f); }
    }
    return out;
  }

  private lonErr(q: LocatorSample, p: Vec3) {
    return Math.abs((p.x - q.x) * forwardX(q.heading) + (p.z - q.z) * forwardZ(q.heading));
  }

  /** General lookup: local while plausible, global once the local answer is clearly lost. */
  locate(p: Vec3, hint?: Fix | null, out = makeFix()): Fix {
    if (!hint) return this.global(p, undefined, out);
    const hs = hint.s;
    this.near(p, hint, 0, out);
    if (out.out > C.lose) {
      const g = this.global(p, hs);
      if (g.out === 0 && Math.abs(g.lateral) <= this.at(g.route, g.s).halfWidth) Object.assign(out, g);
    }
    return out;
  }
}

/** Evenly spaced checkpoints, nudged off branch spans and airborne stretches. */
export function autoCheckpoints(loc: Pick<Locator, 'routes' | 'at' | 'inSpan'>, from: number, to: number, count?: number): number[] {
  const n = Math.max(C.minCheckpoints, count ?? Math.round((to - from) / C.checkpointSpacing));
  const gap = (to - from) / n, res: number[] = [];
  const ok = (s: number) => {
    for (const d of [-3, 0, 3]) if (loc.at(0, s + d).loose) return false;
    for (let ri = 1; ri < loc.routes.length; ri++) if (loc.inSpan(ri, s, 8)) return false;
    return true;
  };
  for (let i = 1; i < n; i++) {
    const base = from + i * gap;
    for (let k = 0; k <= 8; k++) {
      const s = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * gap * 0.1;
      if (ok(s)) { res.push(s); break; }
    }
  }
  return res;
}

/** Bake one route by sampling a provider. `lengthAlong` is the route's own length. */
export function bakeRoute(id: string, loop: boolean, s0: number, s1: number, lengthAlong: number, sample: (s: number, u: number) => LocatorSample): LocatorRoute {
  const n = Math.max(2, Math.ceil(lengthAlong / C.spacing));
  const samples: LocatorSample[] = [];
  for (let i = 0; i <= n; i++) samples.push(sample(s0 + ((s1 - s0) * i) / n, i / n));
  return { id, loop, s0, s1, samples, ratio: (s1 - s0) / Math.max(1, lengthAlong) };
}
