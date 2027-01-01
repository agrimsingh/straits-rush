// Drawing helpers in an item-local frame: a along the item, b across, h above its base.
import { hexToRgb, rgbToHex } from '../../core/geom';
import type { Sink } from '../../core/sink';
import type { Hex, Material } from '../../core/types';
import type { Deck, R } from './deck';

export type Ground = { m: Material; c: Hex; own: boolean };
type P3 = [number, number, number];
const DOWN = [0.62, 0.62, 1, 1];

export class Pen {
  x = 0; y = 0; z = 0; ax = 1; az = 0; bx = 0; bz = 1;
  /** uv scale */
  k = 1;
  uvO = 0;
  ground: Ground = { m: 'membrane', c: '#7d7b76', own: false };
  constructor(public g: Sink, public d: Deck, public y0: number) {}

  at(r: R | { u: number; v: number; c?: number; s?: number }, h = 0) {
    const c = r.c ?? 1, s = r.s ?? 0, d = this.d;
    const w = d.toW(r.u, r.v);
    this.x = w[0]; this.z = w[1]; this.y = this.y0 + h;
    this.ax = d.ux * c - d.uz * s; this.az = d.uz * c + d.ux * s; this.bx = -this.az; this.bz = this.ax;
    this.uvO = (r.u * 1.7 + r.v * 0.9) % 7;
    this.k = 1;
    return this;
  }
  S(m: Material, c: Hex, glow = 0, rough = 0) { this.g.surf({ mat: m, color: c, glow, rough }); this.k = 1; return this; }
  L(c: Hex, i = 2) { this.g.light(c, i); return this; }
  C(c: Hex) { this.g.color(c); return this; }

  private v(a: number, b: number, h: number, na: number, nb: number, nh: number, u: number, vv: number, ao = 1) {
    return this.g.vtx(this.x + this.ax * a + this.bx * b, this.y + h, this.z + this.az * a + this.bz * b,
      this.ax * na + this.bx * nb, nh, this.az * na + this.bz * nb, u * this.k, vv * this.k, ao);
  }

  /** Quad with automatic winding; `o` is a rough outward hint [a, b, h]. */
  q(p: P3, q: P3, r: P3, s: P3, o: P3, ao?: number[], uv?: number[]) {
    const e1 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], e2 = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    // (a, b, h) maps to world (x, z, y), which is left-handed, so world normal = -(local cross)
    n = [-n[0], -n[1], -n[2]];
    const l = Math.hypot(n[0], n[1], n[2]); if (l < 1e-10) return;
    let flip = false;
    if (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0) { n = [-n[0], -n[1], -n[2]]; flip = true; }
    n = [n[0] / l, n[1] / l, n[2] / l];
    const pts = [p, q, r, s]; const i0 = this.g.vertexCount;
    const flat = Math.abs(n[2]) > 0.6, alongA = Math.abs(n[1]) > Math.abs(n[0]);
    for (let i = 0; i < 4; i++) {
      const t = pts[i];
      const u = uv ? uv[i * 2] : flat ? t[0] + this.uvO : alongA ? t[0] + this.uvO : t[1] + this.uvO;
      const w = uv ? uv[i * 2 + 1] : flat ? t[1] + this.uvO * 0.5 : this.y - this.g.groundY + t[2];
      this.v(t[0], t[1], t[2], n[0], n[1], n[2], u, w, ao ? ao[i] : 1);
    }
    if (flip) { this.g.tri(i0, i0 + 2, i0 + 1); this.g.tri(i0, i0 + 3, i0 + 2); } else { this.g.tri(i0, i0 + 1, i0 + 2); this.g.tri(i0, i0 + 2, i0 + 3); }
  }
  t(p: P3, q: P3, r: P3, o: P3, ao?: number[]) {
    const e1 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], e2 = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    let n = [-(e1[1] * e2[2] - e1[2] * e2[1]), -(e1[2] * e2[0] - e1[0] * e2[2]), -(e1[0] * e2[1] - e1[1] * e2[0])];
    const l = Math.hypot(n[0], n[1], n[2]); if (l < 1e-10) return;
    const flip = n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0, k = (flip ? -1 : 1) / l;
    n = [n[0] * k, n[1] * k, n[2] * k];
    const pts = [p, q, r], i0 = this.g.vertexCount;
    for (let i = 0; i < 3; i++) this.v(pts[i][0], pts[i][1], pts[i][2], n[0], n[1], n[2], pts[i][0] + pts[i][2] * 0.7, pts[i][1] + pts[i][2] * 0.7 + this.uvO, ao ? ao[i] : 1);
    if (flip) this.g.tri(i0, i0 + 2, i0 + 1); else this.g.tri(i0, i0 + 1, i0 + 2);
  }

  top(a0: number, b0: number, a1: number, b1: number, h: number, ao = 1) {
    this.q([a0, b0, h], [a1, b0, h], [a1, b1, h], [a0, b1, h], [0, 0, 1], ao < 1 ? [ao, ao, ao, ao] : undefined);
  }
  /** Top rectangle with a colour gradient along a. */
  grad(a0: number, b0: number, a1: number, b1: number, h: number, c0: Hex, c1: Hex) {
    const g = this.g; g.color(c0);
    const i = this.v(a0, b0, h, 0, 0, 1, a0, b0); this.v(a0, b1, h, 0, 0, 1, a0, b1);
    g.color(c1); this.v(a1, b1, h, 0, 0, 1, a1, b1); this.v(a1, b0, h, 0, 0, 1, a1, b0);
    g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
  }
  /** Four sides. Mask 32 turns them inward. faces bitmask: 1 -b, 2 +b, 4 -a, 8 +a. */
  sides(a0: number, b0: number, a1: number, b1: number, h0: number, h1: number, lo = 0.62, mask = 15, hi = 1) {
    const ao = lo === 0.62 && hi === 1 ? DOWN : [lo, lo, hi, hi], inn = mask & 32 ? -1 : 1;
    if (mask & 1) this.q([a0, b0, h0], [a1, b0, h0], [a1, b0, h1], [a0, b0, h1], [0, -inn, 0], ao);
    if (mask & 2) this.q([a0, b1, h0], [a1, b1, h0], [a1, b1, h1], [a0, b1, h1], [0, inn, 0], ao);
    if (mask & 4) this.q([a0, b0, h0], [a0, b1, h0], [a0, b1, h1], [a0, b0, h1], [-inn, 0, 0], ao);
    if (mask & 8) this.q([a1, b0, h0], [a1, b1, h0], [a1, b1, h1], [a1, b0, h1], [inn, 0, 0], ao);
  }
  /** Solid box; mask adds 16 for the top and 64 for the underside. */
  box(a0: number, b0: number, h0: number, a1: number, b1: number, h1: number, mask = 31, lo = 0.62) {
    if (a1 < a0) [a0, a1] = [a1, a0]; if (b1 < b0) [b0, b1] = [b1, b0];
    this.sides(a0, b0, a1, b1, h0, h1, lo, mask & 15);
    if (mask & 16) this.top(a0, b0, a1, b1, h1);
    if (mask & 64) this.q([a0, b0, h0], [a1, b0, h0], [a1, b1, h0], [a0, b1, h0], [0, 0, -1], [0.5, 0.5, 0.5, 0.5]);
  }
  /** Box centred at (a, b). */
  cbox(a: number, b: number, h0: number, w: number, d: number, h: number, mask = 31, lo = 0.62) { this.box(a - w / 2, b - d / 2, h0, a + w / 2, b + d / 2, h0 + h, mask, lo); }
  /** Tapered box: bottom half extents (ha, hb), top (ta, tb). */
  taper(a: number, b: number, h0: number, ha: number, hb: number, h1: number, ta: number, tb: number, cap = true, lo = 0.7) {
    const B: P3[] = [[a - ha, b - hb, h0], [a + ha, b - hb, h0], [a + ha, b + hb, h0], [a - ha, b + hb, h0]];
    const T: P3[] = [[a - ta, b - tb, h1], [a + ta, b - tb, h1], [a + ta, b + tb, h1], [a - ta, b + tb, h1]];
    const O: P3[] = [[0, -1, 0.3], [1, 0, 0.3], [0, 1, 0.3], [-1, 0, 0.3]];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.q(B[i], B[j], T[j], T[i], O[i], [lo, lo, 1, 1]); }
    if (cap && ta > 0.01) this.top(a - ta, b - tb, a + ta, b + tb, h1);
  }
  /** Rectangular frame band between an outer and inner rectangle. */
  band(a0: number, b0: number, a1: number, b1: number, w: number, h: number) {
    this.q([a0, b0, h], [a1, b0, h], [a1 - w, b0 + w, h], [a0 + w, b0 + w, h], [0, 0, 1]);
    this.q([a1, b0, h], [a1, b1, h], [a1 - w, b1 - w, h], [a1 - w, b0 + w, h], [0, 0, 1]);
    this.q([a1, b1, h], [a0, b1, h], [a0 + w, b1 - w, h], [a1 - w, b1 - w, h], [0, 0, 1]);
    this.q([a0, b1, h], [a0, b0, h], [a0 + w, b0 + w, h], [a0 + w, b1 - w, h], [0, 0, 1]);
  }

  /** Smooth open cylinder. */
  cyl(a: number, b: number, h0: number, r0: number, h: number, n = 8, r1 = r0, cap = true, lo = 0.65) {
    const g = this.g, i0 = g.vertexCount, sl = (r0 - r1) / (h || 1), k = 1 / Math.hypot(1, sl), v0 = this.y - g.groundY + h0;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2, ca = Math.cos(t), cb = Math.sin(t);
      this.v(a + ca * r0, b + cb * r0, h0, ca * k, cb * k, sl * k, t * r0, v0, lo);
      this.v(a + ca * r1, b + cb * r1, h0 + h, ca * k, cb * k, sl * k, t * r0, v0 + h, 1);
      if (i) { const p = i0 + i * 2 - 2; g.tri(p, p + 3, p + 2); g.tri(p, p + 1, p + 3); }
    }
    if (cap && r1 > 0) this.disc(a, b, h0 + h, r1, n);
  }
  /** Upward disc; `inner` darkens or tints the centre. */
  disc(a: number, b: number, h: number, r: number, n = 8, aoC = 1, cC?: Hex, cE?: Hex, aoE = 1) {
    const g = this.g;
    if (cC) g.color(cC);
    const i0 = this.v(a, b, h, 0, 0, 1, this.uvO, 0, aoC);
    if (cE) g.color(cE);
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2, ca = Math.cos(t), cb = Math.sin(t);
      this.v(a + ca * r, b + cb * r, h, 0, 0, 1, this.uvO + ca * r, cb * r, aoE);
      g.tri(i0, i0 + 1 + ((i + 1) % n), i0 + 1 + i);
    }
  }
  ring(a: number, b: number, h: number, r0: number, r1: number, n: number, c0?: Hex, c1?: Hex, ao0 = 1) {
    const g = this.g, base = g.vertexCount;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2, ca = Math.cos(t), cb = Math.sin(t);
      if (c0) g.color(c0); this.v(a + ca * r0, b + cb * r0, h, 0, 0, 1, ca * r0 + this.uvO, cb * r0, ao0);
      if (c1) g.color(c1); this.v(a + ca * r1, b + cb * r1, h, 0, 0, 1, ca * r1 + this.uvO, cb * r1, 1);
      const p = base + i * 2, q = base + ((i + 1) % n) * 2;
      g.tri(p, q + 1, p + 1); g.tri(p, q, q + 1);
    }
  }

  /** Thin member between two points; three sides with smooth normals. */
  tube(p: P3, q: P3, r: number, n = 3) {
    let d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]]; const l = Math.hypot(d[0], d[1], d[2]); if (l < 1e-4) return;
    d = [d[0] / l, d[1] / l, d[2] / l];
    let e = Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [-d[1], d[0], 0]; const el = Math.hypot(e[0], e[1]); e = [e[0] / el, e[1] / el, 0];
    if (Math.abs(d[2]) > 0.9) { const dd = d[0]; e = [1 - d[0] * dd, -d[1] * dd, -d[2] * dd]; const m = Math.hypot(e[0], e[1], e[2]); e = e.map((x) => x / m); }
    const f = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]];
    const g = this.g, i0 = g.vertexCount, rr = n === 3 ? r * 1.15 : r;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2 + Math.PI / 2, c = Math.cos(t), s = Math.sin(t);
      const N = [e[0] * c + f[0] * s, e[1] * c + f[1] * s, e[2] * c + f[2] * s], ao = N[2] < -0.2 ? 0.7 : 1;
      // left-handed frame: winding flips relative to right-handed cross(e, f) = d
      this.v(p[0] + N[0] * rr, p[1] + N[1] * rr, p[2] + N[2] * rr, N[0], N[1], N[2], i * 0.3, 0, ao);
      this.v(q[0] + N[0] * rr, q[1] + N[1] * rr, q[2] + N[2] * rr, N[0], N[1], N[2], i * 0.3, l, ao);
      const A = i0 + i * 2, B = i0 + ((i + 1) % n) * 2;
      g.tri(A, B + 1, B); g.tri(A, A + 1, B + 1);
    }
  }
  /** Triangular-section rail along a: cheap and visible from all sides above. */
  rail(a0: number, a1: number, b: number, h: number, w: number, t: number) {
    this.q([a0, b - w / 2, h - t], [a1, b - w / 2, h - t], [a1, b, h], [a0, b, h], [0, -1, 1]);
    this.q([a0, b + w / 2, h - t], [a1, b + w / 2, h - t], [a1, b, h], [a0, b, h], [0, 1, 1]);
  }

  /**
   * Contact shading on the surface under an item. The outer colour equals the surface beneath,
   * so the skirt disappears into it. On surfaces this layer does not own, world UVs keep the pattern.
   */
  ao(a0: number, b0: number, a1: number, b1: number, w = 0.8, gr = this.ground, h = 0.07, k = 0.62) {
    w = Math.min(w, this.d.margin * 1.2);
    const ca = (a0 + a1) / 2, cb = (b0 + b1) / 2, [u, vv] = this.d.toL(this.x + this.ax * ca + this.bx * cb, this.z + this.az * ca + this.bz * cb);
    const ha = (a1 - a0) / 2 + w * 0.8, hb = (b1 - b0) / 2 + w * 0.8;
    if (!gr.own && !this.d.exact({ u, v: vv, hu: ha, hv: hb, c: this.ax * this.d.ux + this.az * this.d.uz, s: -this.ax * this.d.uz + this.az * this.d.ux }, 0)) return;
    const [r, gg, bb] = hexToRgb(gr.c), dark = rgbToHex(r * k, gg * k, bb * k * 0.98);
    this.S(gr.m, gr.c);
    const g = this.g, P: [number, number][] = [[a0, b0], [a1, b0], [a1, b1], [a0, b1]], Sg = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const put = (a: number, b: number, inn: boolean) => {
      const x = this.x + this.ax * a + this.bx * b, z = this.z + this.az * a + this.bz * b;
      g.color(inn ? dark : gr.c);
      return g.vtx(x, this.y + h, z, 0, 1, 0, gr.own ? a + this.uvO : x - g.ox, gr.own ? b + this.uvO * 0.5 : z - g.oz, inn ? 0.3 : 1);
    };
    const i0 = g.vertexCount;
    for (let i = 0; i < 4; i++) { put(P[i][0], P[i][1], true); put(P[i][0] + Sg[i][0] * w * 0.8, P[i][1] + Sg[i][1] * w * 0.8, false); }
    for (let i = 0; i < 4; i++) { const p = i0 + i * 2, q = i0 + ((i + 1) % 4) * 2; g.tri(p, q + 1, p + 1); g.tri(p, q, q + 1); }
    g.color(gr.c);
  }

  /**
   * Irregular foliage clump that never extends beyond ra/rb.
   * lvl 0: 5 tris, 1: 15 (dome), 2: 36 and 3: 18 (closed underside).
   */
  clump(a: number, b: number, h: number, ra: number, rb: number, up: number, seed: number, lvl = 1, tint = '#4a5c32') {
    const g = this.g, n = lvl === 2 ? 6 : 5;
    const [cr, cg, cb] = hexToRgb(tint);
    const hs = (i: number) => { const x = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453; return x - Math.floor(x); };
    g.surf('foliage', rgbToHex(cr * 1.1, cg * 1.1, cb * 1.02));
    const i0 = this.v(a + (hs(1) - 0.5) * ra * 0.4, b + (hs(2) - 0.5) * rb * 0.4, h + up, 0, 0, 1, a * 1.8, (b + up) * 1.8, 1);
    const ph = hs(3) * 6.28;
    const ringAt = (rad: number, hh: number, nz: number, col: number, ao: number, off: number, isBase: boolean) => {
      const s0 = g.vertexCount, nr = Math.sqrt(1 - nz * nz);
      for (let i = 0; i < n; i++) {
        const t = ph + ((i + off + (hs(i + off * 7) - 0.5) * 0.5) / n) * Math.PI * 2, ca = Math.cos(t), cbb = Math.sin(t);
        const m = rad * (0.78 + 0.22 * hs(i + 10 + off * 20)), j = 0.85 + hs(i + 30 + off) * 0.3;
        const dh = isBase ? 0 : (hs(i + 50) - 0.5) * up * 0.25;
        g.color(rgbToHex(cr * col * j, cg * col * j, cb * col * (2 - j)));
        this.v(a + ca * ra * m, b + cbb * rb * m, h + hh + dh, ca * nr * 0.9 + (hs(i + 70) - 0.5) * 0.3, cbb * nr * 0.9 + (hs(i + 90) - 0.5) * 0.3, nz, (a + ca * ra) * 1.8, (b + cbb * rb + hh) * 1.8, ao);
      }
      return s0;
    };
    const join = (U: number, D: number) => { for (let i = 0; i < n; i++) { const j = (i + 1) % n; g.tri(U + i, U + j, D + j); g.tri(U + i, D + j, D + i); } };
    const dome = (R0: number) => { for (let i = 0; i < n; i++) g.tri(i0, R0 + ((i + 1) % n), R0 + i); };
    const under = (mid: number) => {
      const low = ringAt(0.62, -up * 0.55, -0.5, 0.55, 0.35, 0.5, true);
      join(mid, low);
      if (lvl === 2) {
        g.color(rgbToHex(cr * 0.5, cg * 0.5, cb * 0.5));
        const e = this.v(a, b, h - up * 0.7, 0, 0, -1, seed % 5, this.uvO, 0.3);
        for (let i = 0; i < n; i++) g.tri(e, low + i, low + ((i + 1) % n));
      } else for (let i = 1; i < n - 1; i++) g.tri(low, low + i, low + i + 1);
    };
    if (lvl === 3) { const mid = ringAt(1, up * 0.2, 0.5, 0.9, 0.8, 0, false); dome(mid); under(mid); return; }
    const top = ringAt(lvl === 0 ? 1 : 0.78, lvl === 0 ? 0 : up * 0.62, lvl === 0 ? 0.55 : 0.72, lvl === 0 ? 0.82 : 1, lvl === 0 ? 0.7 : 0.95, 0, lvl === 0);
    dome(top);
    if (lvl === 0) return;
    const mid = ringAt(1, lvl === 1 ? 0 : up * 0.12, 0.25, 0.72, 0.5, 0.3, true);
    join(top, mid);
    if (lvl === 2) under(mid);
  }

  /** Small emissive pyramid (beacon, bollard head). */
  lamp(a: number, b: number, h: number, s: number, c: Hex, i = 3) {
    this.L(c, i);
    const T: P3 = [a, b, h + s * 1.5], n = 3, B = [0, 1, 2].map((k): P3 => [a + Math.cos(k * 2.094) * s, b + Math.sin(k * 2.094) * s, h]);
    for (let k = 0; k < n; k++) { const p = B[k], q = B[(k + 1) % n]; this.t(p, q, T, [(p[0] + q[0]) / 2 - a, (p[1] + q[1]) / 2 - b, 0.5]); }
  }
}
