import type { CrowdSpot } from '../../../crowds/api';
import { G, Xf, type Rect, type V } from '../../../lookdev/stretch/dress/geo';
import { Route, Site } from '../../../lookdev/stretch/dress/site';
import type { BedSpec } from '../../../lookdev/stretches/straitsview/foliage';
import type { Tone } from './trim';
import type { PlantSpec } from '../../../vegetation/core/api';

export type Ring = [number, number][];
export type Side = 1 | -1;
export type Bed = BedSpec & { tone?: Tone };

export interface World {
  /** Height of the visible ground. */
  ground(x: number, z: number): number;
  /** True inside a standing building. */
  solid(x: number, z: number, r?: number): boolean;
  /** True where a kit lamp, sign or set-piece footing stands. */
  taken(x: number, z: number, r: number): boolean;
  /** True where a city tree stands, once trees are known. */
  trunk(x: number, z: number, r: number): boolean;
}

/** Everything the fitted streetscape produces. */
export class Fit extends Site {
  beds: Bed[] = [];
  veg: PlantSpec[] = [];
  /** Footprints cleared of city furniture. */
  masks: Ring[] = [];
  /** Footprints cleared of city planting. */
  clear: { ring: Ring; trees: boolean }[] = [];
  /** Footprints the derived onlookers leave. */
  hush: Ring[] = [];
  /** Commuters waiting at the stops, who join the derived onlookers. */
  waiting: CrowdSpot[] = [];
  /** Fixtures placed here, which onlookers keep clear of. */
  fixed: [number, number, number][] = [];
  placed: Record<string, number> = {};
  readonly pen = new G();

  constructor(route: Route, rects: Record<string, Rect[]>, hi: boolean, readonly w: World, readonly bays: boolean) {
    super(route, rects, hi);
    this.pen.q = hi ? 1 : 0.75;
  }

  /** Pen in frame `f`. */
  in(f: Xf = new Xf()): G { const g = this.pen; g.f = f; g.ao = 1; g.enc = 0; return g; }
  tally(k: string, n = 1) { this.placed[k] = (this.placed[k] ?? 0) + n; }

  /** Point beside the route, seated on the ground. */
  seat(s: number, side: number, e: number, h = 0): V { const p = this.route.out(s, side, e); p[1] = this.w.ground(p[0], p[2]) + h; return p; }
  /** Frame beside the route whose +z faces the road. On the left, +x runs with the route. */
  face(s: number, side: number, e: number, yaw = 0): Xf {
    const f = this.route.face(s, side, e); f.o = [f.o[0], this.w.ground(f.o[0], f.o[2]), f.o[2]];
    return yaw ? f.at(0, 0, 0, yaw) : f;
  }
  /** Frame beside the route facing approaching drivers, turned a little toward the road. */
  oncoming(s: number, side: number, e: number, back = 30): Xf {
    const p = this.seat(s, side, e), c = this.route.p(s - back, 0);
    return Xf.facing(p, c[0] - p[0], c[2] - p[2]);
  }
  busy(x: number, z: number, r = 0.3) { return this.w.taken(x, z, r) || this.fixed.some(([a, b, q]) => (a - x) ** 2 + (b - z) ** 2 < (q + r) ** 2); }
  /** Pen in frame `f` for a fixture of radius `r`. */
  put(f: Xf, r = 0.4): G { this.fixed.push([f.o[0], f.o[2], r]); return this.in(f); }

  ring(f: Xf, x0: number, z0: number, x1: number, z1: number): Ring {
    return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => { const p = f.p(x!, 0, z!); return [p[0], p[2]] as [number, number]; });
  }
  /** Strip beside the route between `e0` and `e1` metres outside the edge. */
  strip(s0: number, s1: number, side: number, e0: number | ((s: number) => number), e1: number | ((s: number) => number), step = 4): Ring {
    const A: Ring = [], B: Ring = [], n = Math.max(1, Math.ceil((s1 - s0) / step)), at = (e: number | ((s: number) => number), s: number) => (typeof e === 'number' ? e : e(s));
    for (let i = 0; i <= n; i++) {
      const s = s0 + ((s1 - s0) * i) / n, a = this.route.out(s, side, at(e0, s)), b = this.route.out(s, side, at(e1, s));
      A.push([a[0], a[2]]); B.push([b[0], b[2]]);
    }
    return [...A, ...B.reverse()];
  }
  /** Clear city furniture and low planting from a footprint, and derived onlookers too when `hush`. */
  claim(ring: Ring, hush = false, trees = false) { this.masks.push(ring); this.clear.push({ ring, trees }); if (hush) this.hush.push(ring); }

  /** Planted bed in frame `f`, running along local x with its front at z1. */
  bed(f: Xf, x0: number, x1: number, z0: number, z1: number, y: number, height: number, tone: Tone = 'green', at = 200) {
    const n = Math.max(1, Math.ceil((x1 - x0) / 2)), inner: V[] = [], outer: V[] = [];
    for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n; inner.push(f.p(x, y, z1)); outer.push(f.p(x, y, z0)); }
    this.beds.push({ kind: 'hedge', height, inner, outer, at, tone });
  }
  who(f: Xf, x: number, z: number, yaw: number, pose: string, o: { y?: number; seat?: number; wait?: boolean } = {}) {
    const p = f.p(x, o.y ?? 0, z);
    (o.wait ? this.waiting : this.fans).push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: f.heading(yaw), pose, ...(o.seat ? { seatHeight: o.seat } : {}) });
  }
}
