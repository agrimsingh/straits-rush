// Modelling helpers shared by the cluster. Heights passed to Kit are metres above ground.
import { orient } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn, SIDES } from '../../api';
import type { HeroCtx, HeroFrame, HeroMesh, HeroRect, HeroSurface, HeroWindow } from '../../api';

export function hash(a: number, b = 0, c = 0) {
  let h = Math.imul(Math.round(a * 10) | 0, 374761393) ^ Math.imul(Math.round(b * 10) | 0, 668265263) ^ Math.imul(Math.round(c * 10) | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export const q2 = (v: number) => Math.round(v * 50) / 50;
export const S = (mat: HeroSurface['mat'], tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, wear: 0.2, ...o });
/** Atlas surface taking raw UVs. */
export const ART = (o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', atlas: true, rough: 0.7, metal: 0, wear: 0.1, ...o });
export const xz = (f: HeroFrame, s: number, d = 0): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];

/** A local plan: s along a to b, d outward. */
export function plan(a: Vec2, b: Vec2) {
  const F = frameOn(a, b);
  const P = (s: number, d: number) => xz(F, s, d);
  const fr = (s0: number, d0: number, s1: number, d1: number) => frameOn(P(s0, d0), P(s1, d1));
  const ring = (s0: number, d0: number, s1: number, d1: number) => orient([P(s0, d0), P(s1, d0), P(s1, d1), P(s0, d1)]);
  /** Outward faces of a rectangle: front (+d), right (+s), back (-d), left (-s). */
  const faces = (s0: number, d0: number, s1: number, d1: number): [HeroFrame, HeroFrame, HeroFrame, HeroFrame] =>
    [fr(s0, d1, s1, d1), fr(s1, d1, s1, d0), fr(s1, d0, s0, d0), fr(s0, d0, s0, d1)];
  return { F, P, fr, ring, faces };
}

export const FIN = 13, LEDGE = 49, BOX = 61;

export class Kit {
  m: HeroMesh; lod: 0 | 1 | 2; g: number; R: Record<string, HeroRect>;
  constructor(c: HeroCtx, R: Record<string, HeroRect>, i = 0) { this.m = c.m; this.lod = c.lod; this.g = c.b[i]?.groundY ?? 4; this.R = R; }
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }
  use(s: HeroSurface) { this.m.use(s); return this; }
  p(f: HeroFrame, s: number, h: number, d = 0): Vec3 { return at(f, s, this.g + h, d); }
  rect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) { if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.rect(f, s0, this.g + h0, s1, this.g + h1, d); }
  box(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides: number = SIDES.outer) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3 && d1 - d0 > 1e-3) this.m.box(f, s0, this.g + h0, d0, s1, this.g + h1, d1, sides);
  }
  floor(f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number, down = false) {
    const a = this.p(f, s0, h, d1), b = this.p(f, s1, h, d1), c = this.p(f, s1, h, d0), d = this.p(f, s0, h, d0);
    if (down) this.m.quad(d, c, b, a); else this.m.quad(a, b, c, d);
  }
  side(f: HeroFrame, s: number, d0: number, d1: number, h0: number, h1: number, dir: number) {
    const [a, b] = dir > 0 ? [d1, d0] : [d0, d1];
    this.m.quad(this.p(f, s, h0, a), this.p(f, s, h0, b), this.p(f, s, h1, b), this.p(f, s, h1, a));
  }
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.pane(f, s0, this.g + h0, s1, this.g + h1, d, w);
  }
  cap(r: Vec2[], h: number, down = false) { this.m.cap(r, this.g + h, down); }
  cyl(f: HeroFrame, s: number, d: number, r: number, h0: number, h1: number, seg = 12) { const [x, z] = xz(f, s, d); this.m.cyl(x, z, r, this.g + h0, this.g + h1, seg, r, false); }
  light(f: HeroFrame, s: number, h: number, d: number, color: Hex, intensity: number, range: number) {
    this.m.light({ pos: this.p(f, s, h, d), color, intensity, range, spill: false });
  }
  uv(r: string, u: number, v: number): Vec2 { const R = this.R[r]; return [R[0] + (R[2] - R[0]) * u, R[1] + (R[3] - R[1]) * v]; }
  /** Quad showing part of an atlas region. */
  uvq(r: string, a: Vec3, b: Vec3, c: Vec3, d: Vec3, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    const i = this.m.uv.length, n = this.m.idx.length;
    this.m.quad(a, b, c, d);
    if (this.m.idx.length === n) return;
    this.m.uv.splice(i, 8, ...this.uv(r, u0, v0), ...this.uv(r, u1, v0), ...this.uv(r, u1, v1), ...this.uv(r, u0, v1));
  }
  art(r: string, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.uvq(r, this.p(f, s0, h0, d), this.p(f, s1, h0, d), this.p(f, s1, h1, d), this.p(f, s0, h1, d), u0, v0, u1, v1);
  }
  /** Repeats a region every `tw` by `th` metres over a rectangle. */
  tile(r: string, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, tw: number, th = h1 - h0, off = 0) {
    let s = s0, u = ((off / tw) % 1 + 1) % 1;
    while (s < s1 - 1e-3) {
      const len = Math.min(s1 - s, (1 - u) * tw);
      for (let h = h0; h < h1 - 1e-3; h += th) {
        const hh = Math.min(th, h1 - h);
        this.art(r, f, s, h, s + len, h + hh, d, u, 0, u + len / tw, hh / th);
      }
      s += len; u = 0;
    }
  }
  /** Smooth strip between two rows of points; winding follows the normals. */
  strip(lo: Vec3[], hi: Vec3[], nl: Vec3[], nh: Vec3[], ul: Vec2[], uh: Vec2[]) {
    const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    for (let i = 0; i < lo.length; i++) { pos.push(lo[i], hi[i]); nrm.push(nl[i], nh[i]); uv.push(ul[i], uh[i]); }
    for (let i = 0; i + 1 < lo.length; i++) {
      const a = i * 2, p = lo[i], q = lo[i + 1], r = hi[i + 1], n = nl[i];
      const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
      const c = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2];
      if (c >= 0) idx.push(a, a + 2, a + 3, a, a + 3, a + 1); else idx.push(a, a + 3, a + 2, a, a + 1, a + 3);
    }
    if (idx.length === 6) idx.push(idx.shift()!);
    this.m.raw(pos, nrm, uv, idx);
  }
  /** Low-poly shrub. */
  shrub(f: HeroFrame, s: number, h: number, d: number, r: number, tall = r * 1.6, seg = 6) {
    const [x, z] = xz(f, s, d), y = this.g + h;
    this.m.cyl(x, z, r * 0.6, y, y + tall * 0.45, seg, r, false);
    this.m.cyl(x, z, r, y + tall * 0.45, y + tall, seg, r * 0.25, true);
  }
}
