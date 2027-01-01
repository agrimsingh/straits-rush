/** Implicit, bilaterally symmetric shell surfaces for the two Esplanade domes. */
import { type P2, type V3, cross, dot, norm, sub, add, mul, len, clamp } from './layout';

export interface ShellSpec {
  name: string;
  cx: number; cz: number; bearing: number;
  /** Half length of the glass base. */
  A: number;
  /** Half width at inner (-u) and outer (+u) reference. */
  B0: number; B1: number;
  /** Plan superellipse exponents: inner end, outer end. */
  q0: number; q1: number;
  /** Base height at -A and +A. */
  y0: number; y1: number;
  /** Crest height above ground, sampled over u/A from -1..1. */
  top: number[];
  /** Shoulder boxiness: across, inner end, outer end. */
  mz: number; m0: number; m1: number;
  /** Outward bulge (fraction) and the height fraction where it peaks. */
  bulge: number;
  /** Extra outward bulge at the outer end. */
  nose?: number;
}

export class Shape {
  fx: number; fz: number; sx: number; sz: number;
  constructor(readonly s: ShellSpec) {
    const r = (s.bearing * Math.PI) / 180;
    this.fx = Math.sin(r); this.fz = -Math.cos(r);
    this.sx = -this.fz; this.sz = this.fx;
  }
  world(p: V3): V3 { const s = this.s; return [s.cx + this.fx * p[0] + this.sx * p[2], p[1], s.cz + this.fz * p[0] + this.sz * p[2]]; }
  dir(p: V3): V3 { return [this.fx * p[0] + this.sx * p[2], p[1], this.fz * p[0] + this.sz * p[2]]; }
  base(u: number) { return this.s.y0 + (this.s.y1 - this.s.y0) * (u / this.s.A * 0.5 + 0.5); }
  crest(u: number) {
    const T = this.s.top, n = T.length - 1;
    const x = clamp((u / this.s.A) * 0.5 + 0.5) * n, i = Math.min(n - 1, Math.floor(x)), f = x - i;
    const a = T[Math.max(0, i - 1)], b = T[i], c = T[i + 1], d = T[Math.min(n, i + 2)];
    return 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f);
  }
  half(u: number) { const t = clamp((u / this.s.A) * 0.5 + 0.5); return this.s.B0 + (this.s.B1 - this.s.B0) * t; }
  /** < 0 inside. Roughly in metres. */
  f(u: number, y: number, w: number) {
    const s = this.s;
    const X = u / s.A, Z = Math.abs(w) / this.half(u);
    const q = X < 0 ? s.q0 : s.q1;
    const ax = Math.pow(Math.abs(X), q), az = Math.pow(Z, q);
    const g = Math.pow(ax + az, 1 / q);
    const yb = this.base(u), H = this.crest(u) - yb;
    const t = (y - yb) / H;
    const tt = Math.max(0, t);
    // bulge: expand outward in the lower half
    let bl = 1;
    if (s.nose === undefined) bl = 1 + s.bulge * Math.sin(Math.PI * Math.min(1, tt / 0.75)) * (t < 0 ? 0 : 1);
    else if (tt > 0) {
      // Leaves the eave leaning outward and peaks about a third of the way up.
      const k = Math.min(1, tt / 0.95), prof = Math.sin(Math.PI * k * (1.5 - 0.5 * k));
      bl = 1 + (s.bulge + s.nose * clamp((X - 0.1) / 0.8)) * prof;
    }
    const gx = g / bl;
    // weight between end and side boxiness
    const e = ax / (ax + az + 1e-9);
    const m = s.mz + ((X < 0 ? s.m0 : s.m1) - s.mz) * e;
    const k = Math.pow(Math.pow(gx, m) + Math.pow(tt, m), 1 / m);
    return (k - 1) * 28;
  }
  n(p: V3): V3 {
    const e = 0.05;
    return norm([this.f(p[0] + e, p[1], p[2]) - this.f(p[0] - e, p[1], p[2]), this.f(p[0], p[1] + e, p[2]) - this.f(p[0], p[1] - e, p[2]), this.f(p[0], p[1], p[2] + e) - this.f(p[0], p[1], p[2] - e)]);
  }
  proj(p: V3): V3 {
    let q = p;
    for (let i = 0; i < 6; i++) {
      const d = this.f(q[0], q[1], q[2]);
      if (Math.abs(d) < 0.003) break;
      q = add(q, this.n(q), -Math.max(-5, Math.min(5, d)));
    }
    return q;
  }
  /** March from an interior point along dir to the surface. */
  cast(o: V3, d: V3): V3 {
    let a = 0, b = 1;
    while (this.f(o[0] + d[0] * b, o[1] + d[1] * b, o[2] + d[2] * b) < 0 && b < 150) { a = b; b += 2; }
    for (let i = 0; i < 18; i++) {
      const m = (a + b) / 2;
      if (this.f(o[0] + d[0] * m, o[1] + d[1] * m, o[2] + d[2] * m) < 0) a = m; else b = m;
    }
    return add(o, d, (a + b) / 2);
  }
  /** Base outline in local (u, y, w), n points around. */
  rim(n: number): V3[] {
    const raw: V3[] = [];
    const N = 720;
    for (let i = 0; i < N; i++) {
      const th = (i / N) * Math.PI * 2;
      const cu = Math.cos(th), cw = Math.sin(th);
      let a = 0, b = 90;
      for (let k = 0; k < 22; k++) {
        const m = (a + b) / 2, u = cu * m * 1.0, w = cw * m * 0.65;
        if (this.f(u, this.base(u), w) < 0) a = m; else b = m;
      }
      raw.push([cu * a, this.base(cu * a), cw * a * 0.65]);
    }
    const L = [0];
    for (let i = 0; i < N; i++) L.push(L[i] + len(sub(raw[(i + 1) % N], raw[i])));
    const out: V3[] = []; let k = 0;
    for (let i = 0; i < n; i++) {
      const t = (L[N] * i) / n; while (L[k + 1] < t) k++;
      const f = (t - L[k]) / (L[k + 1] - L[k]); const A = raw[k], B = raw[(k + 1) % N];
      out.push(add(A, sub(B, A), f));
    }
    return out;
  }
  rimWorld(n: number, off = 0): P2[] {
    return this.rim(n).map((p, i, R) => {
      const a = R[(i - 1 + n) % n], b = R[(i + 1) % n];
      const t = norm([b[0] - a[0], 0, b[2] - a[2]]);
      const q = this.world([p[0] + t[2] * off, 0, p[2] - t[0] * off]);
      return [q[0], q[2]];
    });
  }
  /** Surface point on the meridian through rim point r at elevation angle-ish s in 0 (rim) .. 1 (top). */
  meridian(r: V3, s: number): V3 {
    const core = clamp(r[0], -this.s.A * 0.45, this.s.A * 0.45);
    const o: V3 = [core, this.base(core) + 0.01, 0];
    const h = sub(r, o); const hl = len(h);
    if (s <= 0) return r;
    const ang = s * Math.PI / 2;
    const d = norm(add(mul(h, Math.cos(ang) / hl), [0, Math.sin(ang) * 0.9, 0]));
    return this.cast(o, d);
  }

  /** Chebyshev (compass) net of quads over the w >= 0 half. */
  net(L: number, diag: boolean, seedU: number, relax = 0): { cells: V3[][]; ij: [number, number][] } {
    const R = Math.ceil((this.s.A + (diag ? 20 : 50)) / L);
    const M = 2 * R + 1;
    const P: (V3 | null)[] = new Array(M * M).fill(null);
    const id = (i: number, j: number) => (i + R) * M + (j + R);
    const S0 = this.cast([seedU, this.base(seedU) + 1, 0], [0, 1, 0]);
    const inside = (p: V3) => p[1] > this.base(p[0]) - L * 1.5 && p[1] > -10;
    P[id(0, 0)] = S0;
    const d1: V3 = diag ? norm([1, 0, -1]) : [1, 0, 0], d2: V3 = diag ? norm([1, 0, 1]) : [0, 0, 1];
    const march = (di: number, dj: number, d0: V3) => {
      const lock: 0 | 2 | -1 = diag ? -1 : dj === 0 ? 2 : 0;
      let a = S0, dir = d0;
      for (let k = 1; k <= R; k++) {
        const n = this.n(a);
        let p = add(a, norm(sub(dir, mul(n, dot(dir, n)))), L);
        for (let it = 0; it < 4; it++) { p = this.proj(add(a, norm(sub(p, a)), L)); if (lock !== -1) (p as number[])[lock] = S0[lock]; }
        P[id(di * k, dj * k)] = p; dir = norm(sub(p, a)); a = p;
        if (!inside(p)) break;
      }
    };
    march(1, 0, d1); march(-1, 0, mul(d1, -1)); march(0, 1, d2);
    if (diag) march(0, -1, mul(d2, -1));
    for (const si of [1, -1]) for (const sj of diag ? [1, -1] : [1]) for (let k = 2; k <= 2 * R; k++) {
      let any = false;
      for (let i = Math.max(1, k - R); i < Math.min(k, R + 1); i++) {
        const j = k - i;
        const C = P[id(si * (i - 1), sj * (j - 1))], A = P[id(si * i, sj * (j - 1))], B = P[id(si * (i - 1), sj * j)];
        if (!C || !A || !B) continue;
        const p = this.compass(A, B, C, L);
        if (p && inside(p)) { P[id(si * i, sj * j)] = p; any = true; }
      }
      if (!any) break;
    }
    if (relax) this.relax(P, M, L, relax, diag);
    const cells: V3[][] = [], ij: [number, number][] = [];
    for (let i = -R; i < R; i++) for (let j = -R; j < R; j++) {
      const c = [P[id(i, j)], P[id(i + 1, j)], P[id(i + 1, j + 1)], P[id(i, j + 1)]];
      if (c[0] && c[1] && c[2] && c[3] && c.some((q) => q![1] > this.base(q![0]))) { cells.push(c as V3[]); ij.push([i, j]); }
    }
    return { cells, ij };
  }
  /** Gap-free diagonal net: a flat grid wrapped over the shell from above, then relaxed. */
  draped(L: number, iters: number): { cells: V3[][]; ij: [number, number][] } {
    const NA = 160, NS = 48, o: V3 = [0, this.base(0), 0];
    const tab: V3[][] = [], arcs: number[][] = [];
    for (let i = 0; i <= NA; i++) {
      const th = (i / NA) * Math.PI * 2, pts: V3[] = [], ar = [0];
      const hu = Math.cos(th) * 1.3, hw = Math.sin(th);
      // Follow the inclined eave so the low end is covered too.
      let slope = 0;
      for (let k = 0; k < 3; k++) { const e = this.cast(o, norm([hu, slope * 1.3, hw])); slope = ((this.base(e[0]) - o[1]) * Math.hypot(hu, hw)) / (Math.hypot(e[0], e[2]) * 1.3); }
      const el0 = Math.atan(slope);
      for (let j = 0; j <= NS; j++) {
        const el = el0 + (Math.PI / 2 - el0) * (1 - j / NS), c = Math.cos(el);
        pts.push(this.cast(o, norm([hu * c, Math.sin(el) * 1.3, hw * c])));
        if (j) ar.push(ar[j - 1] + len(sub(pts[j], pts[j - 1])));
      }
      tab.push(pts); arcs.push(ar);
    }
    const at = (i: number, s: number): V3 => {
      const ar = arcs[i]; let j = 0;
      while (j < NS - 1 && ar[j + 1] < s) j++;
      return add(tab[i][j], sub(tab[i][j + 1], tab[i][j]), (s - ar[j]) / (ar[j + 1] - ar[j]));
    };
    const R = Math.ceil((this.s.A + 70) / L), M = 2 * R + 1, P: (V3 | null)[] = new Array(M * M).fill(null);
    const id = (i: number, j: number) => (i + R) * M + j + R, c = L * Math.SQRT1_2;
    for (let i = -R + 2; i < R - 2; i++) for (let j = -R + 2; j < R - 2; j++) {
      const X = (i + j) * c, Z = (j - i) * c, r = Math.hypot(X, Z);
      if (r > this.s.A + 50) continue;
      const fi = (((Math.atan2(Z, X) / (2 * Math.PI)) + 1) % 1) * NA, a = Math.min(NA - 1, Math.floor(fi)), t = fi - a;
      const tot = arcs[a][NS] * (1 - t) + arcs[a + 1][NS] * t;
      const s = r * (1 + (0.3 * r) / tot);
      if (s > tot + 4 * L) continue;
      const p = at(a, s);
      P[id(i, j)] = add(p, sub(at(a + 1, s), p), t);
    }
    this.relax(P, M, L, iters, true);
    const cells: V3[][] = [], ij: [number, number][] = [];
    for (let i = -R; i < R; i++) for (let j = -R; j < R; j++) {
      const q = [P[id(i, j)], P[id(i + 1, j)], P[id(i + 1, j + 1)], P[id(i, j + 1)]];
      if (q[0] && q[1] && q[2] && q[3] && q.some((p) => p![1] > this.base(p![0]))) { cells.push(q as V3[]); ij.push([i, j]); }
    }
    return { cells, ij };
  }
  /** Let edges stretch a little so strongly sheared cells open up again. */
  private relax(P: (V3 | null)[], M: number, L: number, iters: number, diag: boolean) {
    const ids: number[] = [];
    for (let k = 0; k < P.length; k++) if (P[k]) ids.push(k);
    const R = (M - 1) / 2;
    const H = L * Math.SQRT2;
    const links: number[] = [], lens: number[] = [], ks: number[] = [];
    const link = (a: number, b: number, l: number, k: number) => { if (P[b]) { links.push(a, b); lens.push(l); ks.push(k); } };
    const X = new Float64Array(P.length * 3), F = new Float64Array(P.length * 3);
    for (const k of ids) {
      X.set(P[k]!, k * 3);
      link(k, k + M, L, 1); link(k, k + 1, L, 1); link(k, k + M + 1, H, 0.5); link(k, k + M - 1, H, 0.5);
      link(k, k + 2 * M, 2 * L, 0.3); link(k, k + 2, 2 * L, 0.3);
    }
    const Nn = new Float64Array(P.length * 3);
    for (let it = 0; it < iters; it++) {
      const fresh = it % 8 === 0, last = it === iters - 1;
      F.fill(0);
      for (let e = 0; e < lens.length; e++) {
        const a = links[e * 2] * 3, b = links[e * 2 + 1] * 3;
        const dx = X[b] - X[a], dy = X[b + 1] - X[a + 1], dz = X[b + 2] - X[a + 2];
        const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1, s = ((l - lens[e]) / l) * ks[e] * 0.2;
        F[a] += dx * s; F[a + 1] += dy * s; F[a + 2] += dz * s;
        F[b] -= dx * s; F[b + 1] -= dy * s; F[b + 2] -= dz * s;
      }
      for (const k of ids) {
        const o = k * 3, j = k % M - R, i = Math.floor(k / M) - R;
        const p: V3 = [X[o] + F[o], X[o + 1] + F[o + 1], X[o + 2] + F[o + 2]];
        if (!diag && j === 0) p[2] = 0;
        if (!diag && i === 0) p[0] = P[k]![0];
        if (fresh) Nn.set(this.n(p), o);
        if (fresh || last || it % 3 === 0) for (let r = 0; r < (last ? 3 : 1); r++) {
          const d = clamp(this.f(p[0], p[1], p[2]), -2, 2);
          p[0] -= Nn[o] * d; p[1] -= Nn[o + 1] * d; p[2] -= Nn[o + 2] * d;
        }
        if (!diag && j === 0) p[2] = 0;
        else if (diag && P[k]![1] < this.base(p[0]) - L) {
          // Hold the skirt below the eave so the net cannot creep upward.
          const a = P[k]!; p[0] = a[0]; p[1] = a[1]; p[2] = a[2];
        }
        X.set(p, o);
      }
    }
    for (const k of ids) P[k] = [X[k * 3], X[k * 3 + 1], X[k * 3 + 2]];
  }
  compass(A: V3, B: V3, C: V3, L: number): V3 | null {
    const ab = sub(B, A), l = len(ab);
    if (l > 2 * L * 0.995 || l < L * 0.3) return null;
    const m = add(A, ab, 0.5), e = mul(ab, 1 / l), r = Math.sqrt(L * L - (l * l) / 4);
    const n = this.n(m);
    let o = norm(cross(e, n));
    if (dot(o, sub(m, C)) < 0) o = mul(o, -1);
    // rotate about the chord until F = 0
    const up = cross(o, e);
    const at = (a: number) => add(add(m, o, r * Math.cos(a)), up, r * Math.sin(a));
    const F = (a: number) => { const p = at(a); return this.f(p[0], p[1], p[2]); };
    let a0 = 0, f0 = F(0), a1 = f0 > 0 ? -0.3 : 0.3, f1 = F(a1);
    if (Math.abs(f1) > Math.abs(f0) && f0 * f1 > 0) { a1 = -a1; f1 = F(a1); }
    for (let k = 0; k < 8 && Math.abs(f1) > 0.004; k++) {
      const a2 = Math.abs(f1 - f0) < 1e-9 ? a1 + 0.1 : a1 - (f1 * (a1 - a0)) / (f1 - f0);
      a0 = a1; f0 = f1; a1 = clamp(a2, -1.4, 1.4); f1 = F(a1);
    }
    return at(a1);
  }
}

export const CONCERT: ShellSpec = {
  name: 'concert', cx: 242.32, cz: -704.37, bearing: 250.4,
  A: 46.2, B0: 25.4, B1: 32.6, q0: 5.0, q1: 2.75,
  y0: 23.5, y1: 11.5, top: [41, 42.5, 43, 43, 41], mz: 2.7, m0: 3.0, m1: 2.5, bulge: 0.02,
};
export const THEATRE: ShellSpec = {
  name: 'theatre', cx: 282.99, cz: -797.5, bearing: 340.4,
  A: 51.5, B0: 26.0, B1: 32.6, q0: 5.0, q1: 2.8,
  y0: 21, y1: 10, top: [44, 44, 42.5, 39.8, 37.5], mz: 2.75, m0: 2.9, m1: 2.45, bulge: 0.05, nose: 0.05,
};
