// Geometry kit for the Raffles City bake. Writes straight into the hero pipeline's vertex layout,
// so every face can carry smooth normals and hand-painted night light.
import { frameOn } from '../../../buildings/hero/api';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../../buildings/hero/api';
import { Geo, Table, kelvin, lin } from '../../../buildings/hero/tools/mesh';
import { orient, triangulate } from '../../../buildings/core/geom';
import type { Hex, Vec2, Vec3 } from '../../../buildings/core/types';

export type { HeroFrame, HeroSurface, HeroWindow, Hex, Vec2, Vec3 };
export { orient, kelvin };

export const hash = (a: number, b = 0, c = 0) => {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35) ^ Math.imul((c | 0) + 0x27d4eb2f, 0x165667b1);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};

export interface Surf extends HeroSurface {
  /** Hand-painted night irradiance [colour, strength at the bottom edge, strength at the top edge]. */
  painted?: [Hex, number, number?];
  /** Fixed occlusion; skips ray-traced occlusion when set. */
  occ?: number;
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: Vec3): Vec3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Kit {
  g = new Geo();
  table = new Table();
  /** Per vertex: painted r, g, b and fixed occlusion (-1 = trace). */
  paint: number[] = [];
  /** Coarse occluders for the light bake. */
  occ: number[] = [];
  private slot = 0; private s: Surf = { mat: 'concrete' };
  private slots = new Map<Surf, number>();
  private col: Vec3 = [0, 0, 0]; private w0 = 0; private w1 = 0;
  /** Centre and radius of a drum whose outward faces take smooth normals. */
  round: [number, number, number] | null = null;
  /** Light colour of the pane being added. */
  private light: Vec3 | null = null;
  constructor(readonly lod: 0 | 1 | 2, readonly ground: number) {
    this.table.finishExtra = (_s, v) => { if (this.light) v.splice(8, 3, ...this.light); return undefined; };
  }
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }
  get tris() { return this.g.idx.length / 3; }

  use(s: Surf) {
    let i = this.slots.get(s);
    if (i === undefined) { i = this.table.surf(s); this.slots.set(s, i); }
    this.slot = i; this.s = s;
    if (s.painted) { this.col = lin(s.painted[0]); this.w0 = s.painted[1]; this.w1 = s.painted[2] ?? s.painted[1]; } else { this.w0 = this.w1 = 0; }
    return this;
  }
  p(f: HeroFrame, s: number, h: number, d = 0): Vec3 { return [f.o[0] + f.t[0] * s + f.n[0] * d, h + this.ground, f.o[1] + f.t[1] * s + f.n[1] * d]; }

  private v(p: Vec3, n: Vec3, u: number, w: number, c: Vec3, t: number, slot = this.slot, win = false) {
    if (this.round && Math.abs(n[1]) < 0.01) {
      const dx = p[0] - this.round[0], dz = p[2] - this.round[1], l = Math.hypot(dx, dz);
      if (Math.abs(l - this.round[2]) < 0.3 && (dx * n[0] + dz * n[2]) / l > 0.95) n = [dx / l, 0, dz / l];
    }
    const b = sub(c, p), l = len(b) || 1, k = Math.min(0.15, l * 0.3) / l;
    const i = this.g.vert(p, n, u, w, slot, [b[0] * k, b[1] * k, b[2] * k]);
    const q = win ? 0 : this.w0 + (this.w1 - this.w0) * t;
    this.paint.push(this.col[0] * q, this.col[1] * q, this.col[2] * q, win ? -1 : this.s.occ ?? -1);
    return i;
  }

  /** Quad from bottom-left, bottom-right, top-right, top-left in world space. */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, n?: Vec3[], uv?: Vec2) {
    const e = sub(b, a), f = sub(d, a), w = len(e), h = len(f);
    if (w < 1e-4 || h < 1e-4) return;
    const N = norm(cross(e, f)), m: Vec3 = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2];
    const [u0, v0] = uv ?? [0, 0];
    const i0 = this.g.idx.length;
    const i = this.v(a, n?.[0] ?? N, u0, v0, m, 0);
    this.v(b, n?.[1] ?? N, u0 + w, v0, m, 0); this.v(c, n?.[2] ?? N, u0 + w, v0 + h, m, 1); this.v(d, n?.[3] ?? N, u0, v0 + h, m, 1);
    this.g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    this.g.faces.push({ v0: i, v1: i + 4, i0, i1: i0 + 6, clear: false });
  }
  rect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) {
    this.quad(this.p(f, s0, h0, d), this.p(f, s1, h0, d), this.p(f, s1, h1, d), this.p(f, s0, h1, d), undefined, [s0, h0]);
  }
  /** Tall rect split every `step` metres so baked light can vary. */
  wall(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0, step = 40) {
    const n = Math.max(1, Math.round((h1 - h0) / step));
    for (let i = 0; i < n; i++) this.rect(f, s0, h0 + ((h1 - h0) * i) / n, s1, h0 + ((h1 - h0) * (i + 1)) / n, d);
  }
  /** Vertical face across the frame at s, facing +t (dir 1) or -t. */
  side(f: HeroFrame, s: number, d0: number, d1: number, h0: number, h1: number, dir: 1 | -1) {
    const [a, b] = dir > 0 ? [d1, d0] : [d0, d1];
    this.quad(this.p(f, s, h0, a), this.p(f, s, h0, b), this.p(f, s, h1, b), this.p(f, s, h1, a));
  }
  floor(f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number) {
    this.quad(this.p(f, s0, h, d1), this.p(f, s1, h, d1), this.p(f, s1, h, d0), this.p(f, s0, h, d0));
  }
  ceil(f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number) {
    this.quad(this.p(f, s0, h, d0), this.p(f, s1, h, d0), this.p(f, s1, h, d1), this.p(f, s0, h, d1));
  }
  /** Box; bits: 1 front, 2 back, 4 left, 8 right, 16 top, 32 bottom. */
  box(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, bits = 61) {
    if (bits & 1) this.rect(f, s0, h0, s1, h1, d1);
    if (bits & 2) this.quad(this.p(f, s1, h0, d0), this.p(f, s0, h0, d0), this.p(f, s0, h1, d0), this.p(f, s1, h1, d0));
    if (bits & 4) this.side(f, s0, d0, d1, h0, h1, -1);
    if (bits & 8) this.side(f, s1, d0, d1, h0, h1, 1);
    if (bits & 16) this.floor(f, s0, d0, s1, d1, h1);
    if (bits & 32) this.ceil(f, s0, d0, s1, d1, h0);
  }
  /** Flat polygon in a frame, points [s, h] counter-clockwise seen from outside. */
  poly(f: HeroFrame, pts: Vec2[], d = 0) {
    const t = triangulate(pts), N: Vec3 = [f.n[0], 0, f.n[1]];
    let cs = 0, ch = 0, lo = Infinity, hi = -Infinity;
    for (const [s, h] of pts) { cs += s / pts.length; ch += h / pts.length; lo = Math.min(lo, h); hi = Math.max(hi, h); }
    const c = this.p(f, cs, ch, d), i0 = this.g.slot.length, k0 = this.g.idx.length;
    for (const [s, h] of t.pts) this.v(this.p(f, s, h, d), N, s, h, c, (h - lo) / (hi - lo || 1));
    for (let k = 0; k < t.idx.length; k += 3) {
      const [A, B, C] = [t.idx[k], t.idx[k + 1], t.idx[k + 2]], a = t.pts[A], b = t.pts[B], e = t.pts[C];
      const ccw = (b[0] - a[0]) * (e[1] - a[1]) - (b[1] - a[1]) * (e[0] - a[0]) > 0;
      this.g.idx.push(i0 + A, i0 + (ccw ? B : C), i0 + (ccw ? C : B));
    }
    this.g.faces.push({ v0: i0, v1: this.g.slot.length, i0: k0, i1: this.g.idx.length, clear: false });
  }
  cap(ring: Vec2[], h: number, down = false, holes: Vec2[][] = []) {
    const t = triangulate(ring, holes), y = h + this.ground, N: Vec3 = [0, down ? -1 : 1, 0], i0 = this.g.slot.length;
    for (const q of t.pts) { const p: Vec3 = [q[0], y, q[1]]; this.v(p, N, q[0], q[1], p, 0); }
    for (let k = 0; k < t.idx.length; k += 3) this.g.idx.push(i0 + t.idx[k], i0 + t.idx[k + (down ? 2 : 1)], i0 + t.idx[k + (down ? 1 : 2)]);
  }
  prism(ring: Vec2[], h0: number, h1: number, top = true, bottom = false) {
    const r = orient(ring);
    for (const f of edges(r)) this.rect(f, 0, h0, f.len, h1);
    if (top) this.cap(r, h1); if (bottom) this.cap(r, h0, true);
  }
  /** Horizontal ring between an outer and inner outline. */
  ledge(outer: Vec2[], inner: Vec2[], h: number, down = false) {
    const y = h + this.ground;
    for (let i = 0; i < outer.length; i++) {
      const j = (i + 1) % outer.length, P = (q: Vec2): Vec3 => [q[0], y, q[1]];
      if (down) this.quad(P(inner[i]), P(inner[j]), P(outer[j]), P(outer[i])); else this.quad(P(outer[i]), P(outer[j]), P(inner[j]), P(inner[i]));
    }
  }
  window(a: Vec3, b: Vec3, c: Vec3, d: Vec3, w: HeroWindow) {
    const e = sub(b, a), f = sub(d, a), W = len(e), H = len(f);
    if (W < 1e-3 || H < 1e-3) return;
    const [u0, v0, u1, v1] = w.crop ?? [0, 0, 1, 1];
    const slot = this.table.win({ w, size: [Math.round((W / (u1 - u0)) * 50) / 50, Math.round((H / (v1 - v0)) * 50) / 50], seed: w.seed ?? 1 });
    const N = norm(cross(e, f)), m: Vec3 = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2], i0 = this.g.idx.length;
    const i = this.v(a, N, u0, v0, m, 0, slot, true);
    this.v(b, N, u1, v0, m, 0, slot, true); this.v(c, N, u1, v1, m, 0, slot, true); this.v(d, N, u0, v1, m, 0, slot, true);
    this.g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    this.g.faces.push({ v0: i, v1: i + 4, i0, i1: i0 + 6, clear: false });
  }
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) {
    this.window(this.p(f, s0, h0, d), this.p(f, s1, h0, d), this.p(f, s1, h1, d), this.p(f, s0, h1, d), w);
  }
  /** Pane whose night light has the linear colour `light`. */
  litPane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, w: HeroWindow, light: Vec3) {
    this.light = light; this.pane(f, s0, h0, s1, h1, 0, w); this.light = null;
  }
  /** Adds a prism to the occluders used for sky visibility. */
  block(ring: Vec2[], h0: number, h1: number) {
    const r = orient(ring), a = h0 + this.ground, b = h1 + this.ground;
    for (let i = 0; i < r.length; i++) {
      const p = r[i], q = r[(i + 1) % r.length];
      this.occ.push(p[0], a, p[1], q[0], a, q[1], q[0], b, q[1], p[0], a, p[1], q[0], b, q[1], p[0], b, p[1]);
    }
    const t = triangulate(r);
    for (const i of t.idx) this.occ.push(t.pts[i][0], b, t.pts[i][1]);
  }
}

export const edges = (r: Vec2[]) => r.map((a, i) => frameOn(a, r[(i + 1) % r.length]));
