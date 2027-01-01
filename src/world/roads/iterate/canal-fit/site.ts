import type { Track } from '../../../../sim/track';
import { G, Xf, norm, sub, type Rect, type V } from '../../../lookdev/stretch/dress/geo';
import { Route, Site } from '../../../lookdev/stretch/dress/site';
import { edgeAt } from '../../../trackside/it/street-b/layout';
import type { Row, VergeBed } from '../../../vegetation/dense/verges/lay';
import type { Variant } from './plan';

export type Ring = [number, number][];
export type Side = 1 | -1;
export type Num = number | ((s: number) => number);
export const val = (v: Num, s: number) => (typeof v === 'number' ? v : v(s));

/** The route measured from the edge the race barriers stand on. */
export class Edge extends Route {
  constructor(t: Track, s0: number, s1: number) { super(t, s0, s1); }
  override edge(s: number, side: number) { return edgeAt(this.t, s, side); }
}

export interface World {
  /** Height of the visible ground. */
  ground(x: number, z: number, s: number, side: number): number;
  solid(x: number, z: number): boolean;
  /** True where a fixture of the race kit stands. */
  taken(x: number, z: number, r: number): boolean;
  trunk(x: number, z: number, r: number): boolean;
}

/** A strip beside the route. */
export interface Zone { s0: number; s1: number; side: Side; e0: number; e1: number }
/** A place one onlooker may take. */
export interface Spot { x: number; y: number; z: number; h: number; s: number; side: Side; own?: boolean; by?: string }
export type Look = Pick<VergeBed, 'even' | 'vary' | 'floor' | 'accent' | 'lead' | 'keep'>;
export interface Mask { ring: Ring; what: string[] }

/** Everything the fitted streetscape produces. */
export class Fit extends Site {
  beds: VergeBed[] = [];
  masks: Mask[] = [];
  /** Ground whose low planting gives way. */
  clear: Zone[] = [];
  /** Ground onlookers step off. */
  busyGround: Zone[] = [];
  spots: Spot[] = [];
  fixed: [number, number, number][] = [];
  placed: Record<string, number> = {};
  readonly pen = new G();

  constructor(route: Route, rects: Record<string, Rect[]>, hi: boolean, readonly w: World, readonly v: Variant, readonly tag: string) {
    super(route, rects, hi);
    this.pen.q = hi ? 1 : 0.75;
  }

  in(f: Xf = new Xf()): G { const g = this.pen; g.f = f; g.ao = 1; g.enc = 0; return g; }
  tally(k: string, n = 1) { this.placed[k] = (this.placed[k] ?? 0) + n; }

  /** Height of the road surface. */
  road(s: number) { return this.route.p(s, 0)[1]; }
  /** Height of the ground beside the route. */
  gy(s: number, side: number, e: number) { const p = this.route.out(s, side, e); return this.w.ground(p[0], p[2], s, side); }
  /** Point beside the route at absolute height y. */
  P(s: number, side: number, e: number, y: number): V { const p = this.route.out(s, side, e); p[1] = y; return p; }
  /** Point beside the route, `h` above the ground. */
  seat(s: number, side: number, e: number, h = 0): V { const p = this.route.out(s, side, e); p[1] = this.w.ground(p[0], p[2], s, side) + h; return p; }
  fwd(s: number): V { const d = sub(this.route.p(s + 1, 0), this.route.p(s - 1, 0)); return norm([d[0], 0, d[2]]); }
  /** Unit vector away from the road. */
  away(s: number, side: number): V { const d = sub(this.route.out(s, side, 1), this.route.out(s, side, 0)); return norm([d[0], 0, d[2]]); }

  /** Frame whose +z faces the road, at absolute height y or on the ground. */
  face(s: number, side: number, e: number, y?: number, yaw = 0): Xf {
    const a = this.away(s, side), f = Xf.facing(this.P(s, side, e, y ?? this.gy(s, side, e)), -a[0], -a[2]);
    return yaw ? f.at(0, 0, 0, yaw) : f;
  }
  /** Frame facing approaching drivers `back` metres up the road. */
  oncoming(s: number, side: number, e: number, back = 30, y?: number): Xf {
    const p = this.P(s, side, e, y ?? this.gy(s, side, e)), c = this.route.p(s - back, 0);
    return Xf.facing(p, c[0] - p[0], c[2] - p[2]);
  }
  /** Frame square to the road facing up it. Local x * side points over the road. */
  square(s: number, side: number, e: number, y?: number): Xf {
    const a = this.away(s, side), p = this.P(s, side, e, y ?? this.gy(s, side, e));
    // Local +x = (nz, -nx) should equal -side * away.
    return Xf.facing(p, side * a[2], -side * a[0]);
  }

  busy(x: number, z: number, r = 0.3) { return this.w.taken(x, z, r) || this.fixed.some(([a, b, q]) => (a - x) ** 2 + (b - z) ** 2 < (q + r) ** 2); }
  put(f: Xf, r = 0.4): G { this.fixed.push([f.o[0], f.o[2], r]); return this.in(f); }
  hold(p: V, r = 0.3) { this.fixed.push([p[0], p[2], r]); }
  free(s: number, side: number, e: number, r = 0.4) {
    const p = this.route.out(s, side, e);
    return !this.busy(p[0], p[2], r) && !this.w.trunk(p[0], p[2], r) && !this.w.solid(p[0], p[2]);
  }
  /** First station near `s` where a fixture of radius `r` fits. */
  near(s: number, side: Side, e: number, r = 0.4, reach = 4) {
    for (let d = 0; d <= reach; d += 0.5) for (const q of d ? [s + d, s - d] : [s]) if (this.free(q, side, e, r)) return q;
    this.tally('forced');
    return s;
  }

  strip(s0: number, s1: number, side: number, e0: Num, e1: Num, step = 4): Ring {
    const A: Ring = [], B: Ring = [], n = Math.max(1, Math.ceil((s1 - s0) / step));
    for (let i = 0; i <= n; i++) {
      const s = s0 + ((s1 - s0) * i) / n, a = this.route.out(s, side, val(e0, s)), b = this.route.out(s, side, val(e1, s));
      A.push([a[0], a[2]]); B.push([b[0], b[2]]);
    }
    return [...A, ...B.reverse()];
  }
  mask(s0: number, s1: number, side: Side, e0: number, e1: number, what = ['furniture', 'signs']) { this.masks.push({ ring: this.strip(s0, s1, side, e0, e1), what }); }
  /** Take a strip: its furniture and low planting go and onlookers step aside. */
  claim(s0: number, s1: number, side: Side, e0: number, e1: number) {
    this.mask(s0, s1, side, e0, e1);
    this.clear.push({ s0, s1, side, e0, e1 });
    this.busyGround.push({ s0, s1, side, e0: e0 - 0.25, e1: e1 + 0.25 });
  }

  /** A bed of roadside clumps between offsets `a` and `b`, its soil at absolute height `y` and rising `rise` metres inward. */
  bed(s0: number, s1: number, side: Side, a: Num, b: Num, y: Num, rows: Row[], look: Look = {}, rise = 0) {
    if (s1 - s0 < 1.2) return;
    const n = Math.max(1, Math.ceil((s1 - s0) / 2)), inner: V[] = [], outer: V[] = [];
    for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n, h = val(y, s); inner.push(this.P(s, side, val(a, s), h)); outer.push(this.P(s, side, val(b, s), h + rise)); }
    const k = this.beds.length;
    this.beds.push({ id: `canal-fit-${this.tag}${k}`, form: 'mixed-bed', height: Math.max(...rows.map((r) => r.h)), inner, outer, seed: 11 + k * 7 + this.tag.length, s: s0, rows, ...look });
    this.tally('bedM', Math.round(s1 - s0));
  }

  /** A place for an onlooker. `own` places are filled here when nobody moves into them. */
  spot(s: number, side: Side, e: number, own = false, y?: number) {
    const fr = this.face(s, side, e, y), [x, h, z] = fr.o;
    if (this.busy(x, z, 0.15) || this.w.trunk(x, z, 0.4) || this.w.solid(x, z)) return false;
    this.spots.push({ x, y: h, z, h: fr.heading(-side * 0.4 + this.rng.r(-0.35, 0.35)), s, side, own });
    return true;
  }
  /** Rows of places along a strip. `fill` is the share filled here. */
  crowd(s0: number, s1: number, side: Side, e0: Num, rows: number, fill: number, y?: Num, gap = 0.75) {
    const ph = this.rng.r(0, 6);
    for (let k = 0; k < rows; k++) for (let s = s0 + 0.4 + k * 0.35; s < s1 - 0.3; s += this.rng.r(0.65, 0.95)) {
      const wave = 0.8 + 0.45 * Math.sin(s * 0.45 + ph + k * 0.7);
      this.spot(s, side, val(e0, s) + k * gap + this.rng.r(-0.08, 0.12), this.rng.p(fill * wave * (1 - k * 0.2)), y === undefined ? undefined : val(y, s));
    }
  }
}
