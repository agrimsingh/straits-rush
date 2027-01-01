// Immediate-mode geometry helpers for the base, with per-call shading and recorded light fixtures.
import * as THREE from 'three';
import type { BakeLight, MeshBuilder, Surface } from '../_kit/kit';
import { GLYPHS } from './glyphs';
import { add, cross, dist, dot, len, lerp, lerp3, madd, mul, norm, sub, TAU, type P2, type V3 } from './vec';

export const UP: V3 = [0, 1, 0], DOWN: V3 = [0, -1, 0];
export const WARM = 0xffc890, NEUTRAL = 0xd8e6ff;

/** Hex colour as a linear tint for white-based surfaces. */
export function rgb(hex: number): V3 { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; }

export class Geo {
  readonly lights: BakeLight[] = [];
  private ao = 1; private glow = 1; private phase = 0; private col: V3 = [1, 1, 1];
  private m: THREE.Matrix4 | null = null;
  constructor(readonly b: MeshBuilder) {}
  get near() { return this.b.lod === 0; }
  get lod() { return this.b.lod; }
  pick<T>(a: T, b: T, c?: T): T { return this.b.pick(a, b, c); }

  /** Override shading for everything emitted in fn. */
  with(o: { ao?: number; glow?: number; phase?: number; col?: number | V3 }, fn: () => void) {
    const p = [this.ao, this.glow, this.phase] as const, c = this.col;
    this.ao = o.ao ?? this.ao; this.glow = o.glow ?? this.glow; this.phase = o.phase ?? this.phase;
    if (o.col !== undefined) this.col = typeof o.col === 'number' ? rgb(o.col) : o.col;
    fn();
    [this.ao, this.glow, this.phase] = p; this.col = c;
  }
  /** Emit in a frame at (x, y, z) turned by rotY. */
  at(x: number, y: number, z: number, rot: number, fn: () => void) {
    const prev = this.m, n = new THREE.Matrix4().makeRotationY(rot).setPosition(x, y, z);
    this.m = prev ? prev.clone().multiply(n) : n;
    fn();
    this.m = prev;
  }
  /** Current frame to landmark frame. */
  W(p: V3): V3 { if (!this.m) return p; const v = new THREE.Vector3(...p).applyMatrix4(this.m); return [v.x, v.y, v.z]; }
  D(d: V3): V3 { if (!this.m) return d; const v = new THREE.Vector3(...d).transformDirection(this.m); return [v.x, v.y, v.z]; }
  light(l: BakeLight) {
    if (l.type === 'strip') this.lights.push({ ...l, points: l.points.map((p) => this.W(p as V3)), dir: l.dir && this.D(l.dir as V3) });
    else if (l.type === 'area') this.lights.push({ ...l, pos: this.W(l.pos as V3), u: mul(this.D(l.u as V3), len(l.u as V3)), v: mul(this.D(l.v as V3), len(l.v as V3)), dir: l.dir && this.D(l.dir as V3) });
    else if (l.type === 'point') this.lights.push({ ...l, pos: this.W(l.pos as V3) });
    else this.lights.push({ ...l, pos: this.W(l.pos as V3), dir: l.dir && this.D(l.dir as V3), target: l.target && this.W(l.target as V3) });
  }

  private use(s: Surface) { this.b.begin(s); }
  private v(p: V3, n: V3, u: number, w: number) {
    let i = 0;
    const P = this.W(p), N = this.D(n);
    this.b.shade({ ao: this.ao, glow: this.glow, phase: this.phase, tint: this.col }, () => { i = this.b.vert(P[0], P[1], P[2], N[0], N[1], N[2], u, w); });
    return i;
  }
  private uvOf(p: V3, n: V3): P2 {
    if (Math.abs(n[1]) > 0.75) return [p[0], -p[2]];
    const l = Math.hypot(n[0], n[2]) || 1;
    return [(p[0] * n[2] - p[2] * n[0]) / l, p[1]];
  }
  /** Flat convex polygon facing `hint`. */
  poly(s: Surface, pts: V3[], hint: V3, uv?: P2[]) {
    let n: V3 = [0, 0, 0];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      n = [n[0] + (a[1] - b[1]) * (a[2] + b[2]), n[1] + (a[2] - b[2]) * (a[0] + b[0]), n[2] + (a[0] - b[0]) * (a[1] + b[1])];
    }
    if (len(n) < 1e-9) return;
    const flip = dot(n, hint) < 0;
    n = norm(flip ? mul(n, -1) : n);
    this.use(s);
    const ids = pts.map((p, i) => { const t = uv?.[i] ?? this.uvOf(p, n); return this.v(p, n, t[0], t[1]); });
    for (let i = 1; i + 1 < ids.length; i++) flip ? this.b.tri(ids[0], ids[i + 1], ids[i]) : this.b.tri(ids[0], ids[i], ids[i + 1]);
  }
  quad(s: Surface, a: V3, b: V3, c: V3, d: V3, hint: V3, uv?: P2[]) { this.poly(s, [a, b, c, d], hint, uv); }
  /** Smooth grid G[i][j]. */
  grid(s: Surface, G: V3[][], hint: V3 | ((p: V3) => V3)) {
    const ni = G.length, nj = G[0].length;
    const N = G.map((r, i) => r.map((_, j) => cross(sub(G[Math.min(i + 1, ni - 1)][j], G[Math.max(i - 1, 0)][j]), sub(r[Math.min(j + 1, nj - 1)], r[Math.max(j - 1, 0)]))));
    let sg = 0;
    for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) sg += dot(N[i][j], typeof hint === 'function' ? hint(G[i][j]) : hint);
    const flip = sg < 0;
    this.use(s);
    let v = 0; const base: number[] = [];
    for (let i = 0; i < ni; i++) {
      if (i) v += dist(G[i][0], G[i - 1][0]);
      let u = 0;
      for (let j = 0; j < nj; j++) {
        if (j) u += dist(G[i][j], G[i][j - 1]);
        const n = len(N[i][j]) < 1e-10 ? UP : norm(flip ? mul(N[i][j], -1) : N[i][j]);
        base.push(this.v(G[i][j], n, u, v));
      }
    }
    for (let i = 0; i + 1 < ni; i++) for (let j = 0; j + 1 < nj; j++) {
      const A = base[i * nj + j], B = A + nj;
      if (flip) { this.b.tri(A, B + 1, B); this.b.tri(A, A + 1, B + 1); } else { this.b.tri(A, B, B + 1); this.b.tri(A, B + 1, A + 1); }
    }
  }
  /** Oriented box from centre and half axes. skip: any of 'xXzZtd' (minus/plus x, z, top, down). */
  obox(s: Surface, o: V3, x: V3, y: V3, z: V3, skip = 'd') {
    const P = (i: number, j: number, k: number) => madd(madd(madd(o, x, i), y, j), z, k);
    const lx = len(x) * 2, ly = len(y) * 2, lz = len(z) * 2;
    const f = (id: string, out: V3, a: V3, b: V3, c: V3, d: V3, w: number, h: number) => {
      if (!skip.includes(id)) this.quad(s, a, b, c, d, out, [[0, 0], [w, 0], [w, h], [0, h]]);
    };
    f('X', x, P(1, -1, -1), P(1, -1, 1), P(1, 1, 1), P(1, 1, -1), lz, ly);
    f('x', mul(x, -1), P(-1, -1, 1), P(-1, -1, -1), P(-1, 1, -1), P(-1, 1, 1), lz, ly);
    f('Z', z, P(1, -1, 1), P(-1, -1, 1), P(-1, 1, 1), P(1, 1, 1), lx, ly);
    f('z', mul(z, -1), P(-1, -1, -1), P(1, -1, -1), P(1, 1, -1), P(-1, 1, -1), lx, ly);
    f('t', y, P(-1, 1, -1), P(1, 1, -1), P(1, 1, 1), P(-1, 1, 1), lx, lz);
    f('d', mul(y, -1), P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1), lx, lz);
  }
  box(s: Surface, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 'd') {
    this.obox(s, [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], [Math.abs(x1 - x0) / 2, 0, 0], [0, Math.abs(y1 - y0) / 2, 0], [0, 0, Math.abs(z1 - z0) / 2], skip);
  }
  /** Beam from a to b; h is measured along `up`. */
  bar(s: Surface, a: V3, b: V3, w: number, h = w, up: V3 = UP, caps = false) {
    const d = sub(b, a), t = norm(d);
    let sd = cross(t, up);
    if (len(sd) < 1e-3) sd = cross(t, Math.abs(t[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]);
    sd = norm(sd);
    this.obox(s, lerp3(a, b, 0.5), mul(sd, w / 2), mul(d, 0.5), mul(cross(sd, t), h / 2), caps ? '' : 'td');
  }
  /** Smooth round member. */
  rod(s: Surface, a: V3, b: V3, r: number, n = 8, r1 = r, caps = false) {
    const t = norm(sub(b, a)), x = norm(cross(t, Math.abs(t[1]) < 0.9 ? UP : [1, 0, 0])), z = cross(t, x);
    this.use(s);
    const L = dist(a, b), ids: number[] = [];
    for (let i = 0; i <= n; i++) {
      const c = Math.cos((i / n) * TAU), q = Math.sin((i / n) * TAU), d = add(mul(x, c), mul(z, q));
      ids.push(this.v(madd(a, d, r), d, (i / n) * TAU * r, 0), this.v(madd(b, d, r1), d, (i / n) * TAU * r, L));
    }
    // (x, z, t) is right-handed, so going round then up winds counter-clockwise from outside.
    for (let i = 0; i < n; i++) { const k = ids[i * 2]; this.b.tri(k, k + 2, k + 3); this.b.tri(k, k + 3, k + 1); }
    if (caps) {
      const ring = (c: V3, rr: number) => Array.from({ length: n }, (_, i) => madd(madd(c, x, Math.cos((i / n) * TAU) * rr), z, Math.sin((i / n) * TAU) * rr));
      this.poly(s, ring(b, r1), t); this.poly(s, ring(a, r), mul(t, -1));
    }
  }
  post(s: Surface, x: number, z: number, y0: number, y1: number, r: number, n = 8, cap = true) {
    this.rod(s, [x, y0, z], [x, y1, z], r, n);
    if (cap) this.disc(s, [x, y1, z], r, n);
  }
  disc(s: Surface, c: V3, r: number, n = 10, down = false) {
    this.poly(s, Array.from({ length: n }, (_, i): V3 => [c[0] + Math.cos((i / n) * TAU) * r, c[1], c[2] + Math.sin((i / n) * TAU) * r]), down ? DOWN : UP);
  }
  /** Lathe about the vertical through (x, z). Profile [r, y] runs upward for outward faces. */
  lathe(s: Surface, x: number, z: number, prof: P2[], n = 12, a0 = 0, a1 = TAU) {
    const G = prof.map(([r, y]) => Array.from({ length: n + 1 }, (_, i): V3 => { const a = lerp(a0, a1, i / n); return [x + Math.cos(a) * r, y, z + Math.sin(a) * r]; }));
    // Orient from the profile's own winding.
    const [r0, y0] = prof[0], [r1, y1] = prof[prof.length - 1];
    const out = y1 - y0, up = r0 - r1;
    this.grid(s, G, (p) => { const l = Math.hypot(p[0] - x, p[2] - z) || 1; return [((p[0] - x) / l) * out, up, ((p[2] - z) / l) * out]; });
  }
  ball(s: Surface, c: V3, r: number, sy = 1, n = 10) {
    const m = Math.max(3, n >> 1);
    this.lathe(s, c[0], c[2], Array.from({ length: m + 1 }, (_, i): P2 => { const a = -Math.PI / 2 + (i / m) * Math.PI; return [Math.max(0.001, Math.cos(a) * r), c[1] + Math.sin(a) * r * sy]; }), n);
  }
  /** Horizontal polygon with optional holes. */
  cap(s: Surface, ring: readonly P2[], y: number, down = false, holes: readonly (readonly P2[])[] = []) {
    const v2 = (r: readonly P2[]) => r.map((p) => new THREE.Vector2(p[0], p[1]));
    const all = [...ring, ...holes.flat()], tris = THREE.ShapeUtils.triangulateShape(v2(ring), holes.map(v2));
    this.use(s);
    const ids = all.map((p) => this.v([p[0], y, p[1]], down ? DOWN : UP, p[0], -p[1]));
    for (const [i, j, k] of tris) {
      const A = all[i], B = all[j], C = all[k], cy = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]);
      (cy > 0) !== down ? this.b.tri(ids[i], ids[j], ids[k]) : this.b.tri(ids[i], ids[k], ids[j]);
    }
  }
  /** Vertical walls around a closed ring. */
  walls(s: Surface, ring: readonly P2[], y0: number, y1: number, inward = false) {
    let area = 0;
    ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; area += a[0] * b[1] - b[0] * a[1]; });
    const sg = (area > 0 ? 1 : -1) * (inward ? -1 : 1);
    let u = 0;
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      this.quad(s, [a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], [(b[1] - a[1]) * sg, 0, -(b[0] - a[0]) * sg], [[u, y0], [u + L, y0], [u + L, y1], [u, y1]]);
      u += L;
    });
  }
  prism(s: Surface, ring: readonly P2[], y0: number, y1: number, top: Surface = s) { this.walls(s, ring, y0, y1); this.cap(top, ring, y1); }
  /** Extrude a 2D outline with holes. `map` places (u, v, depth). */
  extrude2(front: Surface, side: Surface, rings: P2[][], map: (u: number, v: number, d: number) => V3, depth: number, back = true) {
    const v2 = rings.map((r) => r.map((p) => new THREE.Vector2(p[0], p[1])));
    const tris = THREE.ShapeUtils.triangulateShape(v2[0], v2.slice(1)), all = v2.flat();
    const o = map(0, 0, 0), N = norm(sub(map(0, 0, 1), o));
    for (const [d, sg] of back ? [[depth, 1], [0, -1]] : [[depth, 1]]) {
      this.use(front);
      const n = mul(N, sg), ids = all.map((p) => this.v(map(p.x, p.y, d), n, p.x, p.y));
      for (const [i, j, k] of tris) {
        const c = cross(sub(map(all[j].x, all[j].y, d), map(all[i].x, all[i].y, d)), sub(map(all[k].x, all[k].y, d), map(all[i].x, all[i].y, d)));
        dot(c, n) > 0 ? this.b.tri(ids[i], ids[j], ids[k]) : this.b.tri(ids[i], ids[k], ids[j]);
      }
    }
    if (depth <= 0) return;
    v2.forEach((r, ri) => {
      const sg = (!THREE.ShapeUtils.isClockWise(r)) === (ri === 0) ? 1 : -1;
      r.forEach((A, j) => {
        const B = r[(j + 1) % r.length], p0 = map(A.x, A.y, 0), out = sub(map(A.x + (B.y - A.y) * sg, A.y - (B.x - A.x) * sg, 0), p0);
        this.quad(side, p0, map(B.x, B.y, 0), map(B.x, B.y, depth), map(A.x, A.y, depth), out);
      });
    });
  }
  /** Sweep a cross-section [offset, y] along a plan path; +offset is to the right of travel. Faces look left of the profile direction. */
  sweep(s: Surface, path: P2[], prof: P2[], caps = true) {
    const n = path.length;
    const side = path.map((_, i): P2 => {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    });
    const at = (i: number, [o, y]: P2): V3 => [path[i][0] + side[i][0] * o, y, path[i][1] + side[i][1] * o];
    for (let j = 0; j + 1 < prof.length; j++) {
      const A = prof[j], B = prof[j + 1], oo = -(B[1] - A[1]), oy = B[0] - A[0];
      this.use(s);
      let u = 0; const w = Math.hypot(oo, oy), ids: number[] = [];
      for (let i = 0; i < n; i++) {
        if (i) u += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
        const N = norm([side[i][0] * oo, oy, side[i][1] * oo]);
        ids.push(this.v(at(i, A), N, u, 0), this.v(at(i, B), N, u, w));
      }
      const k = ids[0], p0 = at(0, A), c = cross(sub(at(1, A), p0), sub(at(0, B), p0));
      const flip = dot(c, [side[0][0] * oo, oy, side[0][1] * oo]) < 0;
      for (let i = 0; i + 1 < n; i++) {
        const q = k + i * 2;
        if (flip) { this.b.tri(q, q + 3, q + 2); this.b.tri(q, q + 1, q + 3); } else { this.b.tri(q, q + 2, q + 3); this.b.tri(q, q + 3, q + 1); }
      }
    }
    if (caps) {
      const ring = prof.slice(0, Math.hypot(prof[0][0] - prof[prof.length - 1][0], prof[0][1] - prof[prof.length - 1][1]) < 1e-6 ? -1 : undefined);
      this.poly(s, ring.map((p) => at(0, p)), [path[0][0] - path[1][0], 0, path[0][1] - path[1][1]]);
      this.poly(s, ring.map((p) => at(n - 1, p)), [path[n - 1][0] - path[n - 2][0], 0, path[n - 1][1] - path[n - 2][1]]);
    }
  }
  /** Solid lettering. `place(u)` gives the baseline point and the reading direction at u metres from the centre. */
  letters(front: Surface, side: Surface, text: string, h: number, width: number, depth: number, place: (u: number) => { p: V3; t: V3 }, each?: (p: V3, t: V3, w: number) => void) {
    const adv = (ch: string) => (ch === ' ' ? 0.5 : GLYPHS[ch].w / 1000) * h;
    const raw = [...text].reduce((a, ch) => a + adv(ch), 0), track = (width - raw) / (text.length - 1);
    let x = -width / 2;
    for (const ch of text) {
      const g = GLYPHS[ch], w = adv(ch);
      if (g) {
        const { p, t } = place(x + w / 2), N: V3 = [-t[2], 0, t[0]], o = madd(p, t, -w / 2);
        for (const poly of this.near ? g.hi : g.lo) {
          const rings = poly.map((r) => { const out: P2[] = []; for (let j = 0; j < r.length; j += 2) out.push([(r[j] / 1000) * h, (r[j + 1] / 1000) * h]); return out; });
          this.extrude2(front, side, rings, (u, v, d) => madd(madd(add(o, [0, v, 0]), t, u), N, d - depth / 2), depth);
        }
        each?.(p, t, w);
      }
      x += w + track;
    }
  }
}
