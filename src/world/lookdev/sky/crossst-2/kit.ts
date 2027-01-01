// Modelling helpers for the Cross Street cluster. Heights passed to Kit are metres above ground.
import { HeroMesh, SIDES, at, frameOn } from '../../../buildings/hero/api';
import type { HeroFrame, HeroMat, HeroSign, HeroSurface, HeroWindow } from '../../../buildings/hero/api';
import { orient, triangulate } from '../../../buildings/core/geom';
import type { Hex, Vec2, Vec3 } from '../../../buildings/core/types';

export type { HeroFrame, Hex, Vec2, Vec3 };
export { SIDES };

/** Night irradiance falling on a surface point. `h` is metres above ground. */
export type Wash = (x: number, h: number, z: number, nx: number, ny: number, nz: number) => Vec3;
export interface Surf extends HeroSurface {
  flood?: Wash;
  /** Longest edge before a face is split to carry the wash. */
  split?: number;
}
export interface Win extends HeroWindow {
  /** Night light colour, in place of `kelvin`. */
  light?: Hex;
}

export const S = (mat: HeroMat, tint: Hex, o: Partial<Surf> = {}): Surf => ({ mat, tint, wear: 0.12, ...o });
export const hash = (a: number, b = 0, c = 0) => {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35) ^ Math.imul((c | 0) + 0x27d4eb2f, 0x165667b1);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};
export const lin = (h: Hex): Vec3 => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2) as Vec3;
export const mix3 = (a: Vec3, ka: number, b: Vec3 = [0, 0, 0], kb = 0): Vec3 => [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb];

/** Plan point at (s, d) of a frame. */
export const on = (f: HeroFrame, s: number, d = 0): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
/** (s, d) of a world point in a frame. */
export const loc = (f: HeroFrame, x: number, z: number): Vec2 => { const dx = x - f.o[0], dz = z - f.o[1]; return [dx * f.t[0] + dz * f.t[1], dx * f.n[0] + dz * f.n[1]]; };
/** A frame inside another, from (s0, d0) to (s1, d1). */
export const sub = (f: HeroFrame, s0: number, d0: number, s1: number, d1: number) => frameOn(on(f, s0, d0), on(f, s1, d1));
export const edges = (r: Vec2[]): HeroFrame[] => { const o = orient(r); return o.map((a, i) => frameOn(a, o[(i + 1) % o.length])); };

export class Kit {
  readonly m = new HeroMesh();
  private ids = new Map<Wash, number>();
  private cur: Surf = S('concrete', '#888888');
  constructor(readonly lod: 0 | 1 | 2, readonly g = 4) {}
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }
  use(s: Surf) {
    this.cur = s;
    const { flood, split: _split, ...plain } = s;
    if (flood) {
      let id = this.ids.get(flood); if (id === undefined) this.ids.set(flood, (id = this.ids.size));
      this.m.use({ ...plain, flood, floodId: id } as Surf);
    } else this.m.use(plain);
    return this;
  }
  P(f: HeroFrame, s: number, h: number, d = 0): Vec3 { return at(f, s, this.g + h, d); }
  rect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) {
    if (s1 - s0 < 0.01 || h1 - h0 < 0.01) return;
    const st = this.cur.split;
    if (st) {
      const k = this.lod === 2 ? st * 3 : this.lod === 1 ? st * 1.6 : st;
      const nu = Math.max(1, Math.round((s1 - s0) / k)), nv = Math.max(1, Math.round((h1 - h0) / k));
      if (nu * nv > 1) { this.grid(f, s0, h0, s1, h1, d, nu, nv); return; }
    }
    this.m.rect(f, s0, this.g + h0, s1, this.g + h1, d);
  }
  private grid(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, nu: number, nv: number) {
    const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const s = s0 + ((s1 - s0) * i) / nu, h = h0 + ((h1 - h0) * j) / nv;
      pos.push(this.P(f, s, h, d)); nrm.push([f.n[0], 0, f.n[1]]); uv.push([s, h]);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; idx.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1); }
    this.m.raw(pos, nrm, uv, idx);
  }
  box(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides: number = SIDES.outer) {
    this.m.box(f, s0, this.g + h0, d0, s1, this.g + h1, d1, sides);
  }
  reveal(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number) { this.m.reveal(f, s0, this.g + h0, s1, this.g + h1, d0, d1); }
  /** Vertical face across the frame at s, facing +s (dir 1) or -s. */
  side(f: HeroFrame, s: number, d0: number, d1: number, h0: number, h1: number, dir: 1 | -1) {
    const [a, b] = dir > 0 ? [d1, d0] : [d0, d1];
    this.m.quad(this.P(f, s, h0, a), this.P(f, s, h0, b), this.P(f, s, h1, b), this.P(f, s, h1, a));
  }
  floor(f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number) {
    this.m.quad(this.P(f, s0, h, d1), this.P(f, s1, h, d1), this.P(f, s1, h, d0), this.P(f, s0, h, d0));
  }
  ceil(f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number) {
    this.m.quad(this.P(f, s0, h, d0), this.P(f, s1, h, d0), this.P(f, s1, h, d1), this.P(f, s0, h, d1));
  }
  /** Quad from [s, h, d] corners, counter-clockwise seen from outside. */
  q(f: HeroFrame, a: Vec3, b: Vec3, c: Vec3, d: Vec3) {
    const P = (v: Vec3) => this.P(f, v[0], v[1], v[2]);
    this.m.quad(P(a), P(b), P(c), P(d));
  }
  /** Flat polygon in a frame, points [s, h]. */
  poly(f: HeroFrame, pts: Vec2[], d = 0) {
    const t = triangulate(pts), N: Vec3 = [f.n[0], 0, f.n[1]], idx: number[] = [];
    for (let k = 0; k < t.idx.length; k += 3) {
      const [A, B, C] = [t.idx[k], t.idx[k + 1], t.idx[k + 2]], a = t.pts[A], b = t.pts[B], e = t.pts[C];
      const ccw = (b[0] - a[0]) * (e[1] - a[1]) - (b[1] - a[1]) * (e[0] - a[0]) > 0;
      idx.push(A, ccw ? B : C, ccw ? C : B);
    }
    this.m.raw(t.pts.map(([s, h]) => this.P(f, s, h, d)), t.pts.map(() => N), t.pts.map(([s, h]) => [s, h] as Vec2), idx);
  }
  /** Ring between two half circles, for arches. */
  arch(f: HeroFrame, c: number, h: number, r0: number, r1: number, d: number, seg = 10) {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI, b = ((i + 1) / seg) * Math.PI;
      const P = (r: number, t: number): Vec3 => [c + r * Math.cos(t), h + r * Math.sin(t), d];
      this.q(f, P(r0, a), P(r1, a), P(r1, b), P(r0, b));
    }
  }
  cap(r: Vec2[], h: number, down = false) { this.m.cap(orient(r), this.g + h, down); }
  prism(r: Vec2[], h0: number, h1: number, top = true, bottom = false) {
    for (const f of edges(r)) this.rect(f, 0, h0, f.len, h1);
    if (top) this.cap(r, h1); if (bottom) this.cap(r, h0, true);
  }
  /** Box in a frame's plan. */
  slab(f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h0: number, h1: number, top = true, bottom = false) {
    this.prism([on(f, s0, d1), on(f, s1, d1), on(f, s1, d0), on(f, s0, d0)], h0, h1, top, bottom);
  }
  cyl(c: Vec2, r: number, h0: number, h1: number, seg = 12) { this.m.cyl(c[0], c[1], r, this.g + h0, this.g + h1, seg, r, true); }
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: Win) {
    if (s1 - s0 < 0.01 || h1 - h0 < 0.01) return;
    this.m.pane(f, s0, this.g + h0, s1, this.g + h1, d, w);
  }
  /** Lettering centred on s, sized to its text. */
  label(f: HeroFrame, s: number, h: number, maxW: number, maxH: number, d: number, o: Omit<HeroSign, 'quad'>) {
    const per = o.font === 'serif' ? 1.0 : 0.85, n = [...o.text].reduce((t, ch) => t + (ch === ' ' || /[I1.,]/.test(ch) ? 0.45 : per), 0);
    const cap = Math.min(maxH, maxW / n), w = cap * n;
    this.m.sign(f, s - w / 2, this.g + h, s + w / 2, this.g + h + cap, d + [0, 0.3, 1][this.lod], o);
  }
  light(f: HeroFrame, s: number, h: number, d: number, color: Hex, intensity: number, range: number, live = false) {
    this.m.light({ pos: this.P(f, s, h, d), color, intensity, range, live });
  }
}
