// Low-level emission helpers over the kit builder, with explicit per-vertex shading.
import type { MeshBuilder, Surf } from '../_kit/kit';
import { add, cross, dist, dot, len, lerp3, madd, mul, norm, sub, type V3 } from './vec';

/** `rgb` overrides the vertex colour; custom-shaded faces carry parameters in it. */
export interface Attr { ao?: number; glow?: number; phase?: number; tint?: number; rgb?: V3; u?: number; v?: number }

export class Skin {
  private ao = 1; private glow = 1; private phase = 0; private tint = 1;
  constructor(readonly b: MeshBuilder) {}
  private begin(s: Surf, fn: () => void) {
    this.b.shade({ ao: () => this.ao, glow: () => this.glow, phase: () => this.phase, tint: () => this.tint }, () => { this.b.begin(s); fn(); });
    this.ao = 1; this.glow = 1; this.phase = 0; this.tint = 1;
  }
  vert(p: V3, n: V3, a?: Attr) {
    this.ao = a?.ao ?? 1; this.glow = a?.glow ?? 1; this.phase = a?.phase ?? 0; this.tint = a?.tint ?? 1;
    const u = a?.u ?? p[0] + p[2] * 0.5, v = a?.v ?? (Math.abs(n[1]) > 0.7 ? -p[2] : p[1]);
    if (!a?.rgb) return this.b.vert(p[0], p[1], p[2], n[0], n[1], n[2], u, v);
    let i = 0;
    this.b.shade({ tint: a.rgb }, () => { i = this.b.vert(p[0], p[1], p[2], n[0], n[1], n[2], u, v); });
    return i;
  }
  /**
   * Smooth grid G[i][j]. The front face looks toward `hint`.
   * UVs default to arc length along j (u) and i (v).
   */
  grid(s: Surf, G: V3[][], hint: V3 | ((p: V3) => V3), attr?: (i: number, j: number, p: V3, n: V3) => Attr, mask?: (i: number, j: number) => boolean) {
    const ni = G.length, nj = G[0].length;
    const Nr: V3[][] = G.map((r, i) => r.map((_, j) => cross(sub(G[Math.min(i + 1, ni - 1)][j], G[Math.max(i - 1, 0)][j]), sub(r[Math.min(j + 1, nj - 1)], r[Math.max(j - 1, 0)]))));
    let sgn = 0, acc: V3 = [0, 0, 0];
    for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) {
      acc = add(acc, Nr[i][j]);
      sgn += dot(Nr[i][j], typeof hint === 'function' ? hint(G[i][j]) : hint);
    }
    if (len(acc) < 1e-7) return;
    const flip = sgn < 0, mid = nj >> 1, vacc = [0];
    for (let i = 1; i < ni; i++) vacc.push(vacc[i - 1] + dist(G[i][mid], G[i - 1][mid]));
    this.begin(s, () => {
      const base: number[] = [];
      for (let i = 0; i < ni; i++) {
        let u = 0;
        for (let j = 0; j < nj; j++) {
          if (j) u += dist(G[i][j], G[i][j - 1]);
          let n = Nr[i][j];
          if (len(n) < 1e-8) n = Nr[i < ni - 1 ? i + 1 : i - 1][j];
          if (len(n) < 1e-8) n = acc;
          n = norm(flip ? mul(n, -1) : n);
          const a = attr ? attr(i, j, G[i][j], n) : {};
          a.u ??= u; a.v ??= vacc[i];
          base.push(this.vert(G[i][j], n, a));
        }
      }
      for (let i = 0; i < ni - 1; i++) for (let j = 0; j < nj - 1; j++) {
        if (mask && !mask(i, j)) continue;
        const A = base[i * nj + j], B = A + nj;
        if (flip) { this.b.tri(A, B + 1, B); this.b.tri(A, A + 1, B + 1); } else { this.b.tri(A, B, B + 1); this.b.tri(A, B + 1, A + 1); }
      }
    });
  }
  /** Batch of flat quads on one surface. */
  batch(s: Surf, fn: (q: QuadFn) => void) {
    this.begin(s, () => fn((a, b, c, d, out, at, uv, at2) => {
      let n = cross(sub(c, a), sub(d, b));
      if (len(n) < 1e-9) return;
      const fl = !!out && dot(n, out) < 0;
      n = norm(fl ? mul(n, -1) : n);
      const [u0, v0, u1, v1] = uv ?? [0, 0, dist(a, b), dist(a, d)];
      const A: Attr = { ...at, u: u0, v: v0 };
      const i0 = this.vert(a, n, A);
      A.u = u1; this.vert(b, n, A);
      const C: Attr = { ...(at2 ?? at), u: u1, v: v1 };
      this.vert(c, n, C); C.u = u0; this.vert(d, n, C);
      if (fl) { this.b.tri(i0, i0 + 2, i0 + 1); this.b.tri(i0, i0 + 3, i0 + 2); } else { this.b.tri(i0, i0 + 1, i0 + 2); this.b.tri(i0, i0 + 2, i0 + 3); }
    }));
  }
}

export type QuadFn = (a: V3, b: V3, c: V3, d: V3, out?: V3, at?: Attr, uv?: [number, number, number, number], at2?: Attr) => void;

/** Oriented box from centre o and half axes. `skip` lists omitted faces, e.g. '-y'. */
export function obox(q: QuadFn, o: V3, x: V3, y: V3, z: V3, at?: Attr, skip = '-y') {
  const P = (i: number, j: number, k: number) => madd(madd(madd(o, x, i), y, j), z, k);
  const f = (id: string, out: V3, a: V3, b: V3, c: V3, d: V3) => { if (!skip.includes(id)) q(a, b, c, d, out, at); };
  f('+x', x, P(1, -1, -1), P(1, -1, 1), P(1, 1, 1), P(1, 1, -1));
  f('-x', mul(x, -1), P(-1, -1, 1), P(-1, -1, -1), P(-1, 1, -1), P(-1, 1, 1));
  f('+z', z, P(1, -1, 1), P(-1, -1, 1), P(-1, 1, 1), P(1, 1, 1));
  f('-z', mul(z, -1), P(-1, -1, -1), P(1, -1, -1), P(1, 1, -1), P(-1, 1, -1));
  f('+y', y, P(-1, 1, -1), P(1, 1, -1), P(1, 1, 1), P(-1, 1, 1));
  f('-y', mul(y, -1), P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1));
}
/** Beam between two points, width w, depth h. */
export function bar(q: QuadFn, a: V3, b: V3, w: number, h = w, at?: Attr, up: V3 = [0, 1, 0], caps = false) {
  const d = sub(b, a), t = norm(d);
  let s = cross(t, up);
  if (len(s) < 1e-3) s = cross(t, [1, 0, 0]);
  s = norm(s);
  obox(q, lerp3(a, b, 0.5), mul(s, w / 2), mul(d, 0.5), mul(cross(s, t), h / 2), at, caps ? '' : '+y-y');
}
