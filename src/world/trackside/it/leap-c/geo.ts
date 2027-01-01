// Geometry in the vertex layout of the street-race kit, so new parts and kit modules share one buffer and one material.
import * as THREE from 'three';
import { merge, type Item, type Kit, type Rect } from '../street-b/kit';

export type V3 = [number, number, number];
export const PLASTIC = 0, METAL = 1, RUBBER = 2, PRINT = 3, CONCRETE = 4, CLOTH = 5, WIRE = 6, LAMP = 7, PAINT = 8;
const LOOK: [number, number][] = [[0.52, 0], [0.46, 0.75], [0.86, 0], [0.55, 0], [0.9, 0], [0.85, 0], [0.5, 0.5], [0.3, 0], [0.6, 0]];

export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const up = (a: V3, h: number): V3 => [a[0], a[1] + h, a[2]];
export const UP: V3 = [0, 1, 0], DOWN: V3 = [0, -1, 0];
export const tone = (c: number, k: number) => {
  const f = (s: number) => Math.max(0, Math.min(255, Math.round(((c >> s) & 255) * k)));
  return (f(16) << 16) | (f(8) << 8) | f(0);
};

/** Local frame: x across, y up, z toward the front. */
export class Xf {
  constructor(public o: V3, public x: V3, public y: V3, public z: V3) {}
  static facing(o: V3, fx: number, fz: number) { const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l; return new Xf(o, [fz, 0, -fx], UP, [fx, 0, fz]); }
  /** Frame whose z runs along `dir`, keeping y as upright as it can. */
  static along(o: V3, dir: V3) { const z = norm(dir); const x = norm(cross(Math.abs(z[1]) > 0.98 ? [1, 0, 0] : UP, z)); return new Xf(o, x, cross(z, x), z); }
  p(x: number, y: number, z: number): V3 { const { o, x: a, y: b, z: c } = this; return [o[0] + a[0] * x + b[0] * y + c[0] * z, o[1] + a[1] * x + b[1] * y + c[1] * z, o[2] + a[2] * x + b[2] * y + c[2] * z]; }
  d(x: number, y: number, z: number): V3 { const { x: a, y: b, z: c } = this; return [a[0] * x + b[0] * y + c[0] * z, a[1] * x + b[1] * y + c[1] * z, a[2] * x + b[2] * y + c[2] * z]; }
  at(x: number, y: number, z: number, turn = 0) {
    const c = Math.cos(turn), s = Math.sin(turn);
    return new Xf(this.p(x, y, z), this.d(c, 0, -s), this.y, this.d(s, 0, c));
  }
}

export type KitData = Pick<Kit, 'modules' | 'rects'>;

export class Pen {
  P: number[] = []; N: number[] = []; U: number[] = []; C: number[] = []; M: number[] = []; I: number[] = [];
  items: Item[] = [];
  f = new Xf([0, 0, 0], [1, 0, 0], UP, [0, 0, 1]);
  /** World height of the ground under the part being built, for grime at its foot. */
  foot = -1e4;
  private r = 255; private g = 255; private b = 255;
  private code = 0; private rough = 0; private metal = 0;
  private rect: Rect | null = null;
  ao = 1;
  private seed = 0;

  constructor(public kit: KitData, public hi = true) {}
  get count() { return this.P.length / 3; }
  n(hi: number, lo: number) { return this.hi ? hi : lo; }

  m(kind: number, col: number, rough?: number, metal?: number, ao = 1) {
    this.r = (col >> 16) & 255; this.g = (col >> 8) & 255; this.b = col & 255;
    this.code = kind; this.rough = Math.round((rough ?? LOOK[kind]![0]) * 255); this.metal = Math.round((metal ?? LOOK[kind]![1]) * 255);
    this.rect = null; this.ao = ao; this.seed = (this.seed + 0.37) % 5;
    return this;
  }
  sign(name: string, kind = PRINT, col = 0xffffff, rough?: number) {
    this.m(kind, col, rough); this.code = kind + 16;
    this.rect = this.kit.rects[name] ?? this.kit.rects.b0!;
    return this;
  }
  in(f: Xf, fn: () => void) { const o = this.f; this.f = f; fn(); this.f = o; }

  v(p: V3, n: V3, u: number, w: number, ao = 1) {
    this.P.push(p[0], p[1], p[2]);
    this.N.push(Math.round(n[0] * 127), Math.round(n[1] * 127), Math.round(n[2] * 127), 0);
    const r = this.rect;
    if (r) this.U.push(r[0] + (r[2] - r[0]) * u, r[1] + (r[3] - r[1]) * w); else this.U.push(u + this.seed, w + this.seed * 0.7);
    this.C.push(this.r, this.g, this.b, Math.round(255 * Math.max(0, Math.min(1, ao * this.ao))));
    this.M.push(this.code, this.rough, this.metal, Math.max(0, Math.min(255, Math.round((p[1] - this.foot) * 50))));
    return this.count - 1;
  }
  /** Flat quad in world space, wound to face `hint`. u runs a->b, v runs a->d. */
  quad(a: V3, b: V3, c: V3, d: V3, hint?: V3, o0 = 1, o1 = o0, uv?: [number, number, number, number]) {
    let n = norm(cross(sub(c, a), sub(d, b)));
    const flip = !!hint && dot(n, hint) < 0;
    if (flip) n = mul(n, -1);
    const [u0, v0, u1, v1] = uv ?? (this.rect ? [0, 0, 1, 1] : [0, 0, len(sub(b, a)), len(sub(d, a))]);
    const i = this.v(a, n, u0, v0, o0); this.v(b, n, u1, v0, o0); this.v(c, n, u1, v1, o1); this.v(d, n, u0, v1, o1);
    if (flip) this.I.push(i, i + 2, i + 1, i, i + 3, i + 2); else this.I.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  quad2(a: V3, b: V3, c: V3, d: V3, o0 = 1, o1 = o0) { this.quad(a, b, c, d, undefined, o0, o1); this.quad(b, a, d, c, undefined, o0, o1); }

  /** Smooth sheet over f(u, v) in world space. */
  grid(nu: number, nv: number, f: (u: number, v: number) => V3, o: { hint?: V3; both?: boolean; ao?: (u: number, v: number) => number; uv?: [number, number, number, number]; wrap?: boolean } = {}) {
    const W = nu + 1, pts: V3[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(f(i / nu, j / nv));
    const at = (i: number, j: number) => {
      if (o.wrap) i = i < 0 ? nu - 1 : i > nu ? 1 : i;
      return pts[Math.max(0, Math.min(nv, j)) * W + Math.max(0, Math.min(nu, i))]!;
    };
    const ns: V3[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      let n = cross(sub(at(i + 1, j), at(i - 1, j)), sub(at(i, j + 1), at(i, j - 1)));
      if (len(n) < 1e-9) { const k = j === 0 ? 1 : j === nv ? nv - 1 : j; n = cross(sub(at(i + 1, k), at(i - 1, k)), sub(at(i, j + 1), at(i, j - 1))); }
      ns.push(norm(n));
    }
    const mid = (nv >> 1) * W + (nu >> 1), flip = !!o.hint && dot(ns[mid]!, o.hint) < 0;
    const uv = o.uv ?? (this.rect ? [0, 0, 1, 1] : [0, 0, len(sub(at(nu, nv >> 1), at(0, nv >> 1))) || 1, len(sub(at(nu >> 1, nv), at(nu >> 1, 0))) || 1]);
    for (const back of o.both ? [flip, !flip] : [flip]) {
      const base = this.count;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const k = j * W + i, u = i / nu, v = j / nv, uu = back && this.rect && o.both ? 1 - u : u;
        this.v(pts[k]!, back ? mul(ns[k]!, -1) : ns[k]!, uv[0]! + (uv[2]! - uv[0]!) * uu, uv[1]! + (uv[3]! - uv[1]!) * v, o.ao ? o.ao(u, v) : 1);
      }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const a = base + j * W + i, b = a + 1, c = a + W + 1, d = a + W;
        if (back) this.I.push(a, c, b, a, d, c); else this.I.push(a, b, c, a, c, d);
      }
    }
  }

  /** Tube through world points. */
  tube(pts: V3[], r: number | number[], seg = 6, caps = false, closed = false) {
    const n = pts.length, base = this.count;
    let t0 = norm(sub(pts[1]!, pts[0]!));
    let A = norm(cross(t0, Math.abs(t0[1]) < 0.9 ? UP : [1, 0, 0]));
    let acc = 0;
    for (let i = 0; i < n; i++) {
      const p = pts[i]!;
      const t = closed ? norm(sub(pts[(i + 1) % n]!, pts[(i + n - 1) % n]!)) : i === 0 ? t0 : i === n - 1 ? norm(sub(p, pts[i - 1]!)) : norm(add(norm(sub(p, pts[i - 1]!)), norm(sub(pts[i + 1]!, p))));
      t0 = t;
      A = norm(add(A, t, -dot(A, t)));
      const B = cross(t, A), rr = typeof r === 'number' ? r : r[i]!;
      if (i) acc += len(sub(p, pts[i - 1]!));
      for (let k = 0; k < seg; k++) {
        const a = ((k + 0.5) / seg) * Math.PI * 2, d = add(mul(A, Math.cos(a)), B, Math.sin(a));
        this.v(add(p, d, rr), d, (k / seg) * rr * 6.28, acc);
      }
    }
    for (let i = 0; i < (closed ? n : n - 1); i++) for (let k = 0; k < seg; k++) {
      const a = base + i * seg + k, b = base + i * seg + ((k + 1) % seg), c = base + ((i + 1) % n) * seg + ((k + 1) % seg), d = base + ((i + 1) % n) * seg + k;
      this.I.push(a, b, c, a, c, d);
    }
    if (caps && !closed) for (const [i, s] of [[0, -1], [n - 1, 1]] as const) {
      const t = mul(norm(s < 0 ? sub(pts[1]!, pts[0]!) : sub(pts[n - 1]!, pts[n - 2]!)), s), rr = typeof r === 'number' ? r : r[i]!;
      const c0 = this.v(pts[i]!, t, 0, 0);
      for (let k = 0; k < seg; k++) {
        const q = (base + i * seg + k) * 3;
        this.v([this.P[q]!, this.P[q + 1]!, this.P[q + 2]!], t, rr, 0);
      }
      for (let k = 0; k < seg; k++) { const a = c0 + 1 + k, b = c0 + 1 + ((k + 1) % seg); if (s > 0) this.I.push(c0, a, b); else this.I.push(c0, b, a); }
    }
  }
  rod(a: V3, b: V3, r: number, seg = 6, caps = false, r1 = r) { this.tube([a, b], r1 === r ? r : [r, r1], seg, caps); }

  /** Rectangular member between two world points; `side` sets the direction of its width. */
  beam(a: V3, b: V3, w: number, h = w, side?: V3, caps = true) {
    const t = norm(sub(b, a));
    let s = side ?? (Math.abs(t[1]) < 0.95 ? cross(UP, t) : [1, 0, 0] as V3);
    s = norm(add(s, t, -dot(s, t)));
    const X = mul(s, w / 2), Y = mul(norm(cross(t, s)), h / 2);
    const c = (p: V3, i: number, j: number) => add(add(p, X, i), Y, j);
    const K = [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const;
    for (let k = 0; k < 4; k++) {
      const [i0, j0] = K[k]!, [i1, j1] = K[(k + 1) % 4]!;
      this.quad(c(a, i0, j0), c(b, i0, j0), c(b, i1, j1), c(a, i1, j1), add(mul(X, i0 + i1), Y, j0 + j1));
    }
    if (caps) for (const [p, sg] of [[a, -1], [b, 1]] as const) this.quad(c(p, 1, 1), c(p, -1, 1), c(p, -1, -1), c(p, 1, -1), mul(t, sg));
  }
  /** Thin member as two crossed double-sided strips. */
  wire(a: V3, b: V3, w: number) {
    const t = norm(sub(b, a)), u = mul(norm(cross(t, Math.abs(t[1]) < 0.9 ? UP : [1, 0, 0])), w / 2), v = mul(norm(cross(t, u)), w / 2);
    for (const o of [u, v]) this.quad2(add(a, o, -1), add(a, o), add(b, o), add(b, o, -1));
  }

  /** Box in the local frame. `bev` chamfers the top edges. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, bev = 0, bottom = false, o0 = 0.8) {
    const f = this.f, e = this.hi ? Math.min(bev, (x1 - x0) * 0.4, (z1 - z0) * 0.4, (y1 - y0) * 0.4) : 0, yt = y1 - e;
    const P = (x: number, y: number, z: number) => f.p(x, y, z);
    const ring = (y: number, i: number) => [P(x0 + i, y, z1 - i), P(x1 - i, y, z1 - i), P(x1 - i, y, z0 + i), P(x0 + i, y, z0 + i)];
    const lo = ring(y0, 0), hi = ring(yt, 0), tp = e > 0 ? ring(y1, e) : hi;
    const dirs = [f.z, f.x, mul(f.z, -1), mul(f.x, -1)];
    for (let k = 0; k < 4; k++) {
      const j = (k + 1) % 4;
      this.quad(lo[k]!, lo[j]!, hi[j]!, hi[k]!, dirs[k], o0, 1);
      if (e > 0) this.quad(hi[k]!, hi[j]!, tp[j]!, tp[k]!, add(dirs[k]!, f.y));
    }
    this.quad(tp[0]!, tp[1]!, tp[2]!, tp[3]!, f.y);
    if (bottom) this.quad(lo[0]!, lo[1]!, lo[2]!, lo[3]!, mul(f.y, -1), 0.6);
  }
  cbox(x: number, y: number, z: number, w: number, h: number, d: number, bev = 0, bottom = false, o0 = 0.8) { this.box(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, bev, bottom, o0); }

  /** Turned shape about local y. Profile runs bottom to top. */
  lathe(prof: [number, number][], x = 0, y = 0, z = 0, seg = 10, o: { ao?: (v: number) => number; a0?: number; a1?: number; sx?: number; sz?: number; both?: boolean } = {}) {
    const f = this.f, a0 = o.a0 ?? 0, a1 = o.a1 ?? Math.PI * 2, sx = o.sx ?? 1, sz = o.sz ?? 1;
    const at = (u: number, v: number): V3 => {
      const q = v * (prof.length - 1), i = Math.min(prof.length - 2, Math.floor(q)), t = q - i;
      const r = prof[i]![0] + (prof[i + 1]![0] - prof[i]![0]) * t, h = prof[i]![1] + (prof[i + 1]![1] - prof[i]![1]) * t, a = a0 + (a1 - a0) * u;
      return f.p(x + Math.sin(a) * r * sx, y + h, z + Math.cos(a) * r * sz);
    };
    const am = a0 + (a1 - a0) * 0.5;
    this.grid(seg, prof.length - 1, at, { hint: f.d(Math.sin(am), 0.3, Math.cos(am)), wrap: !o.a1, ao: o.ao && ((_u, v) => o.ao!(v)), both: o.both });
  }
  /** Printed panel in the local frame facing +z. */
  panel(x0: number, y0: number, x1: number, y1: number, z: number, back = false) {
    const f = this.f;
    if (back) this.quad(f.p(x1, y0, z), f.p(x0, y0, z), f.p(x0, y1, z), f.p(x1, y1, z), mul(f.z, -1));
    else this.quad(f.p(x0, y0, z), f.p(x1, y0, z), f.p(x1, y1, z), f.p(x0, y1, z), f.z);
  }

  /** Square box truss between two world points. */
  truss(a: V3, b: V3, w: number, r = w * 0.07, pitch = w * 1.2, side?: V3) {
    const d = sub(b, a), L = len(d), t = mul(d, 1 / L);
    let s = side ?? (Math.abs(t[1]) < 0.95 ? cross(UP, t) : [1, 0, 0] as V3);
    s = norm(add(s, t, -dot(s, t)));
    const u = mul(s, w / 2), v = mul(norm(cross(t, s)), w / 2);
    const cs = [add(u, v), add(u, v, -1), add(mul(u, -1), v, -1), add(mul(u, -1), v)];
    for (const c of cs) this.rod(add(a, c), add(b, c), r, this.n(5, 3));
    const n = Math.max(1, Math.round(L / (pitch * this.n(1, 2))));
    for (let i = 0; i < n; i++) {
      const p = add(a, t, (L * i) / n), q = add(a, t, (L * (i + 1)) / n);
      for (let j = 0; j < 4; j += this.n(1, 2)) {
        let c0 = cs[j]!, c1 = cs[(j + 1) % 4]!;
        if (i % 2) [c0, c1] = [c1, c0];
        this.rod(add(p, c0), add(q, c1), r * 0.5, 3);
      }
    }
  }

  /** Fold placed kit modules into this buffer. */
  bake() {
    if (!this.items.length) return;
    const g = merge(this.kit, this.items, this.hi ? 0 : 1);
    this.items = [];
    if (!g) return;
    const base = this.count, A = (k: string) => g.attributes[k]!.array as ArrayLike<number>;
    const push = (dst: number[], src: ArrayLike<number>, off = 0) => { for (let i = 0; i < src.length; i++) dst.push(src[i]! + off); };
    push(this.P, A('position')); push(this.N, A('normal')); push(this.U, A('kUv')); push(this.C, A('kCol')); push(this.M, A('kMat'));
    push(this.I, g.index!.array as ArrayLike<number>, base);
    g.dispose();
  }
  append(o: Pen) {
    o.bake();
    const base = this.count, push = (dst: number[], src: number[], off = 0) => { for (let i = 0; i < src.length; i++) dst.push(src[i]! + off); };
    push(this.P, o.P); push(this.N, o.N); push(this.U, o.U); push(this.C, o.C); push(this.M, o.M); push(this.I, o.I, base);
  }
  geometry(): THREE.BufferGeometry | null {
    this.bake();
    if (!this.I.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.N), 4, true));
    g.setAttribute('kUv', new THREE.Float32BufferAttribute(this.U, 2));
    g.setAttribute('kCol', new THREE.BufferAttribute(Uint8Array.from(this.C), 4, true));
    g.setAttribute('kMat', new THREE.BufferAttribute(Uint8Array.from(this.M), 4, false));
    g.setIndex(new THREE.BufferAttribute(this.count < 65536 ? Uint16Array.from(this.I) : Uint32Array.from(this.I), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}
