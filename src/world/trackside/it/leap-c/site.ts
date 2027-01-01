// Placement helpers shared by the rooftop, air and landing sections.
import type { Track } from '../../../../sim/track';
import { makeFrame } from '../../../../sim/track/surface';
import type { Item } from '../street-b/kit';
import { Rng, type Shade } from '../street-b/layout';
import { Pen, Xf, type KitData, type V3 } from './geo';
import type { Variant } from './plan';

export interface Style {
  v: Variant;
  main: number; pale: number; grey: number; accent: number; dark: number; stone: number;
}
export const STYLES: Record<Variant, Style> = {
  open: { v: 'open', main: 0x8a8d8f, pale: 0xc6c4bd, grey: 0x9c9fa1, accent: 0xb8934a, dark: 0x3a3d41, stone: 0xb4afa5 },
  spar: { v: 'spar', main: 0x5d6a7c, pale: 0xc9c7c0, grey: 0xa4a6a6, accent: 0x55667f, dark: 0x34383e, stone: 0xa9a59c },
};

export interface Chunk { near: Pen; far: Pen; reach: number; limit: number; cast: boolean }

export interface World {
  /** Height of the ground, roof or water under a point. */
  ground(x: number, z: number): number;
  /** Whether a circle lies on open water. */
  afloat(x: number, z: number, r: number): boolean;
  /** Whether the launch infrastructure stands on the deck beside this kit. */
  shared: boolean;
  /** Whether gate fittings keep clear of the museum below. */
  clear?: boolean;
}

const F = makeFrame();

export class Site {
  chunks = new Map<string, Chunk>();
  shades: Shade[] = [];
  rng: Rng;
  st: Style;
  constructor(public t: Track, public kit: KitData, v: Variant, public w: World) { this.st = STYLES[v]; this.rng = new Rng(v === 'open' ? 2100 : 3050); }
  /** Whether this is the truss-built variant. */
  get open() { return this.st.v === 'open'; }

  P(s: number, o = 0, h = 0, path = 0): V3 { const p = this.t.pointAt(path, s, o, h); return [p.x, p.y, p.z]; }
  hw(s: number, path = 0) { return this.t.frameAt(path, s, F).hw; }
  /** Point `e` metres outside the edge. */
  O(s: number, side: number, e: number, h = 0, path = 0) { return this.P(s, side * (this.hw(s, path) + e), h, path); }
  dir(s: number, path = 0): V3 { const f = this.t.frameAt(path, s, F); return [f.fx, 0, f.fz]; }
  /** Frame on the centre line facing oncoming drivers. */
  across(s: number, o = 0, h = 0) { const d = this.dir(s); return Xf.facing(this.P(s, o, h), -d[0], -d[2]); }
  /** Frame beside the route; `turn` 0 faces the road, 1 faces drivers 30 m upstream. */
  beside(p: V3, s: number, turn = 0.5, path = 0) {
    const r = this.P(s, 0, 0, path), c = this.P(s - 30, 0, 0, path);
    const n = (q: V3) => { const x = q[0] - p[0], z = q[2] - p[2], l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
    const [bx, bz] = n(r), [ax, az] = n(c);
    return Xf.facing(p, bx! + (ax! - bx!) * turn, bz! + (az! - bz!) * turn);
  }

  chunk(key: string, reach = 70, limit = 420, cast = true) {
    let c = this.chunks.get(key);
    if (!c) this.chunks.set(key, (c = { near: new Pen(this.kit, true), far: new Pen(this.kit, false), reach, limit, cast }));
    return c;
  }
  /** Draw into both levels of a chunk. */
  draw(c: Chunk, f: Xf | null, fn: (g: Pen) => void, foot = f ? f.o[1] : -1e4) {
    for (const g of [c.near, c.far]) {
      g.foot = foot;
      if (f) g.in(f, () => fn(g)); else fn(g);
    }
  }
  put(c: Chunk, it: Item) {
    const q = { k: this.rng.r(0.94, 1.04), seed: this.rng.r(0.1, 9), ...it };
    c.near.items.push(q); c.far.items.push(q);
  }
  /** Kit module standing in a frame. */
  stand(c: Chunk, m: string, f: Xf, o: Partial<Item> = {}) { this.put(c, { m, x: f.o[0], y: f.o[1], z: f.o[2], fx: f.z[0], fz: f.z[2], ...o }); }
  /** Frame spanning a..b with its front toward `toward`. */
  span(a: V3, b: V3, toward: V3) {
    const dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz) || 1, o: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    let fx = -dz / L, fz = dx / L;
    if (fx * (toward[0] - o[0]) + fz * (toward[2] - o[2]) < 0) { fx = -fx; fz = -fz; }
    const f = Xf.facing(o, fx, fz), sg = f.x[0] * dx + f.x[2] * dz > 0 ? 1 : -1;
    return { f, L, tilt: (sg * (b[1] - a[1])) / L };
  }
  along(c: Chunk, m: string, a: V3, b: V3, toward: V3, o: Partial<Item> = {}) {
    const { f, L, tilt } = this.span(a, b, toward), len = this.kit.modules[m]?.len || L;
    if (L < 0.3) return;
    this.stand(c, m, f, { sx: L / len, tilt, ...o });
  }
  blob(p: V3, r: number, a = 0.4) { this.shades.push({ pts: [[p[0] - r, p[1], p[2]], [p[0], p[1], p[2]], [p[0] + r, p[1], p[2]]], nrm: [[0, 1], [0, 1], [0, 1]], hw: r, a, round: true }); }
  strip(pts: V3[], hw: number, a: number) {
    if (pts.length < 2) return;
    const nrm = pts.map((_, i): [number, number] => { const p = pts[Math.max(0, i - 1)]!, q = pts[Math.min(pts.length - 1, i + 1)]!, dx = q[0] - p[0], dz = q[2] - p[2], l = Math.hypot(dx, dz) || 1; return [-dz / l, dx / l]; });
    this.shades.push({ pts, nrm, hw, a });
  }
}
