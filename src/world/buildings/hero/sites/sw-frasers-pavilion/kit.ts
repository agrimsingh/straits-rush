// Modelling helpers for the restaurant pavilion in front of Frasers Tower. Heights passed here are metres above ground.
import { Rng } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn, SIDES } from '../../api';
import '../../sculpt/api';
import '../../reflections';
import type { HeroCtx, HeroFrame, HeroMesh, HeroPlaceOpts, HeroSurface, HeroWindow } from '../../api';

/** Facade frame between two world points, left to right seen from outside. */
export const F = (a: Vec2, b: Vec2): HeroFrame => frameOn(a, b);
/** World plan point at (s, d) of a frame. */
export const edges = (r: Vec2[]): HeroFrame[] => r.map((a, i) => frameOn(a, r[(i + 1) % r.length]));

export type Hole = [number, number, number, number]; // s0 h0 s1 h1
const OUT = SIDES.outer, OUTB = SIDES.outer | SIDES.bottom;

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const crs = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const nrm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Kit {
  m: HeroMesh; lod: 0 | 1 | 2; g: number; rng: Rng;
  constructor(c: Pick<HeroCtx, 'm' | 'lod'> & { b?: HeroCtx['b'] }, g?: number) { this.m = c.m; this.lod = c.lod; this.g = g ?? c.b?.[0]?.groundY ?? 5; this.rng = new Rng(182); }
  /** Place a reusable piece authored around the origin of LOCAL. */
  inst(key: string, f: HeroFrame, s: number, h: number, d: number, build: (k: Kit) => void, o?: HeroPlaceOpts) {
    const mod = this.m.module(key, (m) => build(new Kit({ m, lod: this.lod }, 0)));
    this.m.place(mod, f, s, this.g + h, d, o);
  }
  /** Quad in the facade plane cut from a 'uv' tile. */
  mrect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, map: Hole) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.mapped(f, [[s0, h0], [s1, h0], [s1, h1], [s0, h1]], d, map);
  }
  /** Quad showing the part [u0, v0, u1, v1] of a 'uv' tile, v upward. */
  cell(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, [u0, v0, u1, v1]: Hole) {
    const w = (s1 - s0) / (u1 - u0), h = (h1 - h0) / (v1 - v0), x = s0 - u0 * w, y = h0 - v0 * h;
    this.mrect(f, s0, h0, s1, h1, d, [x, y, x + w, y + h]);
  }
  /** Any quad (bottom-left, bottom-right, top-right, top-left) with its own UVs. */
  uvq(a: Vec3, b: Vec3, c: Vec3, d: Vec3, [u0, v0, u1, v1]: Hole) {
    const n = nrm(crs(sub(b, a), sub(d, a)));
    this.m.raw([a, b, c, d], [n, n, n, n], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], [1, 2, 0, 0, 2, 3]);
  }
  /** Horizontal face in a frame. */
  flat(f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number, down = false) {
    this.quadT(this.p(f, s0, h, d1), this.p(f, s1, h, d1), this.p(f, s1, h, d0), this.p(f, s0, h, d0), [0, down ? -1 : 1, 0]);
  }
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }

  use(s: HeroSurface) { this.m.use(s); return this; }
  p(f: HeroFrame, s: number, h: number, d = 0): Vec3 { return at(f, s, this.g + h, d); }
  rect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) { if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.rect(f, s0, this.g + h0, s1, this.g + h1, d); }
  box(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides: number = OUT) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3 && d1 - d0 > 1e-3) this.m.box(f, s0, this.g + h0, d0, s1, this.g + h1, d1, sides);
  }
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3) { this.m.quad(a, b, c, d); }
  /** Flat triangle facing `toward`. */
  tri(a: Vec3, b: Vec3, c: Vec3, toward: Vec3) { this.polyT([a, b, c], toward); }
  /** Quad facing `toward`. */
  quadT(a: Vec3, b: Vec3, c: Vec3, d: Vec3, toward: Vec3) {
    const n = crs(sub(b, a), sub(d, a));
    if (n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0) this.m.quad(b, a, d, c); else this.m.quad(a, b, c, d);
  }
  polyT(pts: Vec3[], toward: Vec3) {
    let n: Vec3 = [0, 0, 0];
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; n = [n[0] + (a[1] - b[1]) * (a[2] + b[2]), n[1] + (a[2] - b[2]) * (a[0] + b[0]), n[2] + (a[0] - b[0]) * (a[1] + b[1])]; }
    this.m.poly(n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0 ? pts.slice().reverse() : pts);
  }
  /** Convex facade-plane polygon cut from a 'uv' tile stretched over [s0, h0, s1, h1]. */
  mapped(f: HeroFrame, pts: [number, number][], d: number, [s0, h0, s1, h1]: Hole) {
    const q = pts.slice(); let a = 0;
    for (let i = 0; i < q.length; i++) { const A = q[i], B = q[(i + 1) % q.length]; a += A[0] * B[1] - B[0] * A[1]; }
    if (Math.abs(a) < 1e-5) return;
    if (a < 0) q.reverse();
    const idx: number[] = []; for (let i = 1; i + 1 < q.length; i++) idx.push(0, i, i + 1);
    // a lone quad would be stretched over the whole tile
    if (idx.length === 6) idx.push(idx.shift()!);
    const n: Vec3 = [f.n[0], 0, f.n[1]];
    this.m.raw(q.map(([s, h]) => this.p(f, s, h, d)), q.map(() => n), q.map(([s, h]) => [(s - s0) / (s1 - s0), (h - h0) / (h1 - h0)] as Vec2), idx);
  }
  /** Box with a chamfered top and bottom front edge. */
  ledge(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, b = 0.03) {
    if (!this.near) { this.box(f, s0, h0, d0, s1, h1, d1, OUTB); return; }
    const P = (s: number, h: number, d: number) => this.p(f, s, h, d), q: [number, number][] = [[d0, h0], [d1 - b, h0], [d1, h0 + b], [d1, h1 - b], [d1 - b, h1], [d0, h1]];
    for (let i = 0; i + 1 < q.length; i++) this.quad(P(s0, q[i][1], q[i][0]), P(s1, q[i][1], q[i][0]), P(s1, q[i + 1][1], q[i + 1][0]), P(s0, q[i + 1][1], q[i + 1][0]));
    this.polyT(q.map(([d, h]) => P(s0, h, d)), [-f.t[0], 0, -f.t[1]]); this.polyT(q.map(([d, h]) => P(s1, h, d)), [f.t[0], 0, f.t[1]]);
  }
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) { this.m.pane(f, s0, this.g + h0, s1, this.g + h1, d, w); }
  cap(r: Vec2[], h: number, down = false, holes: Vec2[][] = []) { this.m.cap(r, this.g + h, down, holes); }
  prism(r: Vec2[], h0: number, h1: number, top = true, bottom = false) { this.m.prism(r, this.g + h0, this.g + h1, top, bottom); }
  cyl(x: number, z: number, r: number, h0: number, h1: number, seg = 12, r1 = r, top = true) { this.m.cyl(x, z, r, this.g + h0, this.g + h1, seg, r1, top); }
  wp(q: Vec2, h: number): Vec3 { return [q[0], this.g + h, q[1]]; }
  /** Round rod between two points. */
  rod(a: Vec3, b: Vec3, r: number, seg = 6) {
    const t = nrm(sub(b, a)), u = nrm(crs(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = crs(t, u);
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], len = Math.hypot(...sub(b, a));
    for (let k = 0; k <= seg; k++) {
      const an = (k / seg) * Math.PI * 2, c = Math.cos(an), s = Math.sin(an), n: Vec3 = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
      pos.push([a[0] + n[0] * r, a[1] + n[1] * r, a[2] + n[2] * r], [b[0] + n[0] * r, b[1] + n[1] * r, b[2] + n[2] * r]); nn.push(n, n); uv.push([an * r, 0], [an * r, len]);
      if (k < seg) { const i = k * 2; idx.push(i, i + 2, i + 3, i, i + 3, i + 1); }
    }
    this.m.raw(pos, nn, uv, idx);
  }
  light(pos: Vec3, color: Hex, intensity: number, range: number, dir?: Vec3, cone?: number, live = false) {
    if (this.far) return;
    this.m.light({ pos, color, intensity, range, ...(dir ? { dir: nrm(dir), cone } : {}), ...(live && this.near ? { live } : { spill: false }) });
  }
}
