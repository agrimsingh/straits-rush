import { offerDuskLamps } from '../../../../render/lighting/step/dusk-live/api';
import type { CrowdSpot } from '../../../crowds/api';
import type { Track } from '../../../../sim/track';
import { Buf, G, Rng, STRIDE, Xf, rgb, type Rect, type V } from './geo';

export type Layer = 'facade' | 'props' | 'detail' | 'barrier' | 'overhead' | 'signs' | 'ground' | 'glass';

export interface Lamp { p: V; c: V; k: number; r: number; /** Optional facing for one-sided spill. */ dir?: V }

/** A stretch of the main route with fast lookups. */
export class Route {
  constructor(readonly t: Track, readonly s0: number, readonly s1: number) {}
  hw(s: number) { const q = this.t.sampleAt(0, s); return q.halfWidth; }
  edge(s: number, side: number) { const q = this.t.sampleAt(0, s); return q.halfWidth + (side > 0 ? q.shoulderL : q.shoulderR); }
  p(s: number, d: number, h = 0): V { const q = this.t.pointAt(0, s, d, h); return [q.x, q.y, q.z]; }
  /** Point `e` metres outside the barrier line. */
  out(s: number, side: number, e: number, h = 0): V { return this.p(s, side * (this.edge(s, side) + e), h); }
  /** Frame beside the road whose +z faces the road. */
  face(s: number, side: number, e: number, h = 0): Xf {
    const a = this.out(s, side, e, h), b = this.out(s, side, e - 1, h);
    return Xf.facing(a, b[0] - a[0], b[2] - a[2]);
  }
  /** Frame across the road whose +z faces oncoming drivers. */
  across(s: number, d = 0, h = 0): Xf { const a = this.p(s, d, h), b = this.p(s - 1, d, h); return Xf.facing(a, b[0] - a[0], b[2] - a[2]); }
  loc(x: number, z: number, near?: number) { return near === undefined && this.t.locateOnFast ? this.t.locateOnFast(0, x, 5, z) : this.t.locateOn(0, x, 5, z, near); }
}

export interface Plant { species: string; position: V; height?: number; crown?: number }

export class Site {
  rng = new Rng(20261229);
  lamps: Lamp[] = [];
  people: CrowdSpot[] = [];
  indoor: CrowdSpot[] = [];
  /** Spectators behind the barriers. */
  fans: CrowdSpot[] = [];
  /** Diners and shoppers shown in full on every tier. */
  guests: CrowdSpot[] = [];
  plants: Plant[] = [];
  chunks = new Map<string, { layer: Layer; g: G }>();
  shade = new G();
  private cur = 0;
  /** 2 = ultra/high, 1 = medium. */
  constructor(readonly route: Route, readonly rects: Record<string, Rect[]>, readonly hi: boolean) {}

  /** Independent stream per object. */
  seed(n: number) { this.rng = new Rng(n); }
  img(group: string, i: number): Rect { const r = this.rects[group]; return r ? r[((i % r.length) + r.length) % r.length] : [0, 0, 1, 1]; }
  count(group: string) { return this.rects[group]?.length ?? 1; }
  at(s: number) { this.cur = Math.floor((s - this.route.s0) / (this.hi ? 60 : 400)); }
  g(layer: Layer): G {
    const key = `${layer}:${this.cur}`;
    let c = this.chunks.get(key);
    if (!c) { const g = new G(); g.q = this.hi ? 1 : 0.55; c = { layer, g }; this.chunks.set(key, c); }
    c.g.enc = 0; c.g.fill = [0, 0, 0]; c.g.recv = 1; c.g.ao = 1; c.g.f = new Xf();
    return c.g;
  }
  lamp(p: V, hex: number, k: number, r: number, dir?: V) { this.lamps.push({ p, c: rgb(hex), k, r, dir }); }
  person(f: Xf, x: number, z: number, yaw: number, pose: string, o: { seat?: number; style?: string; inside?: boolean } = {}) {
    const p = f.p(x, 0, z);
    (o.inside ? this.indoor : this.people).push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: f.heading(yaw), pose, seatHeight: o.seat, style: o.style });
  }
  /** Contact shadow under a footprint in frame f. */
  blob(f: Xf, x: number, z: number, w: number, d: number, a = 0.45) {
    const g = this.shade, y = 0.02, W = w / 2 + 0.25, D = d / 2 + 0.25; g.ao = a;
    g.quadW(f.p(x - W, y, z + D), f.p(x + W, y, z + D), f.p(x + W, y, z - D), f.p(x - W, y, z - D), 1, 1, [-1, -1, 1, -1, 1, 1, -1, 1]);
  }
}

/** Sum of lamp irradiance at a point. */
export class LightField {
  private cells = new Map<number, Lamp[]>();
  private key(i: number, j: number) { return (i + 4096) * 8192 + j + 4096; }
  constructor(lamps: Lamp[], readonly amb: V) {
    offerDuskLamps(lamps);
    for (const l of lamps) for (let i = Math.floor((l.p[0] - l.r) / 8); i <= Math.floor((l.p[0] + l.r) / 8); i++) for (let j = Math.floor((l.p[2] - l.r) / 8); j <= Math.floor((l.p[2] + l.r) / 8); j++) {
      const k = this.key(i, j); let a = this.cells.get(k); if (!a) this.cells.set(k, (a = [])); a.push(l);
    }
  }
  eval(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: V) {
    let r = this.amb[0], g = this.amb[1], b = this.amb[2];
    const a = this.cells.get(this.key(Math.floor(x / 8), Math.floor(z / 8)));
    if (a) for (const l of a) {
      const dx = l.p[0] - x, dy = l.p[1] - y, dz = l.p[2] - z, d2 = dx * dx + dy * dy + dz * dz, r2 = l.r * l.r;
      if (d2 >= r2) continue;
      const d = Math.sqrt(d2) + 1e-3, q = d2 / r2, w = (1 - q) * (1 - q);
      let e = (l.k * w) / (d2 + 1.0);
      e *= Math.max(0, ((dx * nx + dy * ny + dz * nz) / d) * 0.8 + 0.2);
      if (l.dir) e *= Math.max(0.08, Math.min(1, 0.35 - ((dx * l.dir[0] + dy * l.dir[1] + dz * l.dir[2]) / d) * 1.3));
      r += l.c[0] * e; g += l.c[1] * e; b += l.c[2] * e;
    }
    // Gentle shoulder so clusters of lamps never clip.
    const m = Math.max(r, g, b), s = m > 4 ? (4 + (m - 4) / (1 + (m - 4) / 6)) / m : 1;
    out[0] = r * s; out[1] = g * s; out[2] = b * s;
  }
  bake(b: Buf) {
    const a = b.a, o: V = [0, 0, 0];
    for (let i = 0; i < b.n * STRIDE; i += STRIDE) {
      const k = a[i + 19]; if (k <= 0) continue;
      this.eval(a[i], a[i + 1], a[i + 2], a[i + 3], a[i + 4], a[i + 5], o);
      a[i + 16] += o[0] * k; a[i + 17] += o[1] * k; a[i + 18] += o[2] * k;
    }
  }
}
