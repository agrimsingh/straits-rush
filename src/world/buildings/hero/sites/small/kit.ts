// Small modelling helpers for the pavilion and kiosk.
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, type HeroCtx, type HeroFrame, type HeroMat, type HeroMesh, type HeroSurface, SIDES } from '../../api';

export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const UP: Vec3 = [0, 1, 0], DOWN: Vec3 = [0, -1, 0];

/** Deterministic 0..1 noise so every LOD agrees on layout. */
export function hash(a: number, b = 0, c = 0) {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Frame whose origin is (x, z) and whose outward normal points along compass bearing `deg`. */
export function facing(x: number, z: number, deg: number): HeroFrame {
  const a = (deg * Math.PI) / 180, n: Vec2 = [Math.sin(a), -Math.cos(a)];
  return { o: [x, z], t: [n[1], -n[0]], n, len: 1 };
}
export const dirOf = (f: HeroFrame, s: number, h: number, d: number): Vec3 => [f.t[0] * s + f.n[0] * d, h, f.t[1] * s + f.n[1] * d];

export const glow = (color: Hex, k = 1, tint: Hex = color): HeroSurface => ({ mat: 'emissive', tint, glow: k, glowColor: color });

export class Kit {
  m: HeroMesh; lod: 0 | 1 | 2;
  /** While set, surfaces are marked as interior. */
  indoor = 0;
  constructor(c: HeroCtx) { this.m = c.m; this.lod = c.lod; }
  use(s: HeroSurface | HeroMat) {
    if (this.indoor) { const v = typeof s === 'string' ? { mat: s } : s; this.m.use(v.mat === 'emissive' ? v : { mat: v.mat, tint: v.tint, rough: v.rough, wear: 0, indoor: this.indoor }); }
    else this.m.use(s);
    return this;
  }

  /** Quad facing roughly along `out`, whatever the winding. */
  q(a: Vec3, b: Vec3, c: Vec3, d: Vec3, out: Vec3) {
    const n = cross(sub(c, a), sub(d, b));
    if (dot(n, out) < 0) this.m.quad(b, a, d, c); else this.m.quad(a, b, c, d);
  }
  p(pts: Vec3[], out: Vec3) {
    let n: Vec3 = [0, 0, 0];
    for (let i = 0; i < pts.length; i++) n = add(n, cross(sub(pts[i], pts[0]), sub(pts[(i + 1) % pts.length], pts[0])));
    this.m.poly(dot(n, out) < 0 ? pts.slice().reverse() : pts);
  }
  /** Smooth grid patch. f(u, v) in 0..1 returns position and normal. */
  patch(nu: number, nv: number, f: (u: number, v: number) => [Vec3, Vec3], su = 1, sv = 1) {
    const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const [p, n] = f(i / nu, j / nv); pos.push(p); nrm.push(n); uv.push([(i / nu) * su, (j / nv) * sv]); }
    const w = nu + 1;
    const flip = dot(cross(sub(pos[w + 1], pos[0]), sub(pos[w], pos[1])), nrm[0]) < 0;
    // The baker pulls light samples toward each face's centre, which sinks them under a curved face,
    // so curved patches go out cell by cell. The index order keeps per-vertex normals.
    const cells = nu * nv > 1 && nrm.some((n) => dot(n, nrm[0]) < 0.9995);
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * w + i, b = a + 1, c = a + w + 1, d = a + w;
      if (cells) {
        const q = [a, b, c, d];
        this.m.raw(q.map((v) => pos[v]), q.map((v) => nrm[v]), q.map((v) => uv[v]), flip ? [0, 2, 1, 0, 3, 2] : [1, 2, 3, 1, 3, 0]);
      } else if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
    }
    if (!cells) this.m.raw(pos, nrm, uv, idx);
  }
  /** Bar swept along a path. `up` gives the outward direction at each point; section is w wide and from o0 to o1 along up. */
  sweep(path: Vec3[], up: Vec3[], w: number, o0: number, o1: number, sides = true, caps = false) {
    const n = path.length; if (n < 2) return;
    const L: Vec3[] = [], R: Vec3[] = [], L0: Vec3[] = [], R0: Vec3[] = [], S: Vec3[] = [];
    for (let i = 0; i < n; i++) {
      const t = norm(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)])), s = norm(cross(t, up[i])), u = cross(s, t);
      S.push(s);
      const top = add(path[i], u, o1), bot = add(path[i], u, o0);
      L.push(add(top, s, -w / 2)); R.push(add(top, s, w / 2)); L0.push(add(bot, s, -w / 2)); R0.push(add(bot, s, w / 2));
    }
    for (let i = 0; i < n - 1; i++) {
      this.q(L[i], R[i], R[i + 1], L[i + 1], up[i]);
      if (sides) {
        this.q(R0[i], R[i], R[i + 1], R0[i + 1], S[i]);
        this.q(L0[i], L[i], L[i + 1], L0[i + 1], [-S[i][0], -S[i][1], -S[i][2]]);
      }
    }
    if (caps) { this.q(L0[0], R0[0], R[0], L[0], sub(path[0], path[1])); this.q(L0[n - 1], R0[n - 1], R[n - 1], L[n - 1], sub(path[n - 1], path[n - 2])); }
  }
  /** Straight bar between two points. */
  bar(a: Vec3, b: Vec3, w: number, h = w, up: Vec3 = UP) {
    const t = norm(sub(b, a));
    const u = Math.abs(dot(t, up)) > 0.95 ? ([1, 0, 0] as Vec3) : up;
    this.sweep([a, b], [u, u], w, -h / 2, h / 2);
    this.sweep([a, b], [u, u].map((v) => [-v[0], -v[1], -v[2]] as Vec3), w, 0, h / 2, false);
  }
  box(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides: number = SIDES.all) {
    this.m.box(f, Math.min(s0, s1), Math.min(h0, h1), Math.min(d0, d1), Math.max(s0, s1), Math.max(h0, h1), Math.max(d0, d1), sides);
  }
  /** Box with chamfered vertical and top edges. */
  bevel(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, e = 0.03) {
    if (this.lod > 0) { this.box(f, s0, h0, d0, s1, h1, d1, SIDES.all & ~SIDES.bottom); return; }
    const ring = (g: number): Vec2[] => [[s0 + e, d1 - g], [s1 - e, d1 - g], [s1 - g, d1 - e], [s1 - g, d0 + e], [s1 - e, d0 + g], [s0 + e, d0 + g], [s0 + g, d0 + e], [s0 + g, d1 - e]];
    const A = ring(0), B = ring(e), cs = (s0 + s1) / 2, cd = (d0 + d1) / 2;
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8, o = dirOf(f, (A[i][0] + A[j][0]) / 2 - cs, 0, (A[i][1] + A[j][1]) / 2 - cd);
      this.q(at(f, A[i][0], h0, A[i][1]), at(f, A[j][0], h0, A[j][1]), at(f, A[j][0], h1 - e, A[j][1]), at(f, A[i][0], h1 - e, A[i][1]), o);
      this.q(at(f, A[i][0], h1 - e, A[i][1]), at(f, A[j][0], h1 - e, A[j][1]), at(f, B[j][0], h1, B[j][1]), at(f, B[i][0], h1, B[i][1]), add(norm(o), UP));
    }
    this.p(B.map((v) => at(f, v[0], h1, v[1])), UP);
  }
  /** Clump of arching strap leaves. */
  shrub(c: Vec3, r: number, h: number, seed: number, n = 14) {
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + hash(seed, i) * 0.8, L = r * (0.6 + 0.6 * hash(seed, i, 1)), H = h * (0.6 + 0.6 * hash(seed, i, 2));
      const d: Vec3 = [Math.cos(a), 0, Math.sin(a)], s: Vec3 = [-d[2] * 0.045, 0, d[0] * 0.045];
      const b = add(c, d, r * 0.25 * hash(seed, i, 3)), mid = add(add(b, d, L * 0.45), UP, H), tip = add(add(b, d, L), UP, H * 0.7);
      const b0 = add(b, s, -0.6), b1 = add(b, s, 0.6), m0 = add(mid, s, -1), m1 = add(mid, s, 1);
      for (const o of [UP, DOWN]) { this.q(b0, b1, m1, m0, o); this.p([m0, m1, tip], o); }
    }
  }
  /** Inward-facing room shell behind a facade opening. */
  room(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number, floor: HeroSurface, wall: HeroSurface, ceil: HeroSurface) {
    const P = (s: number, h: number, d: number) => at(f, s, h, d);
    this.use(floor).q(P(s0, h0, d1), P(s1, h0, d1), P(s1, h0, d0), P(s0, h0, d0), UP);
    this.use(ceil).q(P(s0, h1, d1), P(s1, h1, d1), P(s1, h1, d0), P(s0, h1, d0), DOWN);
    this.use(wall).q(P(s0, h0, d0), P(s1, h0, d0), P(s1, h1, d0), P(s0, h1, d0), dirOf(f, 0, 0, 1));
    this.q(P(s0, h0, d1), P(s0, h0, d0), P(s0, h1, d0), P(s0, h1, d1), dirOf(f, 1, 0, 0));
    this.q(P(s1, h0, d1), P(s1, h0, d0), P(s1, h1, d0), P(s1, h1, d1), dirOf(f, -1, 0, 0));
  }
  /** Table with chairs. */
  table(x: number, y: number, z: number, deg: number, cloth: HeroSurface, seat: HeroSurface, chairs = 4) {
    this.use(cloth); this.m.cyl(x, z, 0.5, y + 0.72, y + 0.76, 10);
    if (this.lod > 0) return;
    this.use('steel-dark'); this.m.cyl(x, z, 0.04, y, y + 0.72, 5, 0.04, false); this.m.cyl(x, z, 0.25, y, y + 0.03, 6);
    for (let i = 0; i < chairs; i++) {
      const g = facing(x, z, deg + (i * 360) / chairs);
      this.use(seat).box(g, -0.22, y + 0.4, 0.55, 0.22, y + 0.47, 0.97);
      this.box(g, -0.22, y + 0.47, 0.92, 0.22, y + 0.92, 0.98);
      this.use('steel-dark');
      for (const s of [-0.2, 0.17]) this.box(g, s, y, 0.6, s + 0.03, y + 0.4, 0.92, 13);
    }
    this.use(glow('#ffb866', 1.6, '#e8d2b0')); this.m.cyl(x, z, 0.05, y + 0.76, y + 0.88, 6);
  }
}
