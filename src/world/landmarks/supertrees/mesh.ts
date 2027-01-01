// Fast low-level emission on top of MeshBuilder. Coordinates are relative to (ox, oz).
import type { MeshBuilder, Surface } from '../_kit/kit';

export type P3 = [number, number, number];

export class Emit {
  ox = 0; oz = 0; id = 0;
  /** Current per-vertex channels. */
  ao = 1; glow = 1; pr = 0; k = 1;
  /** Light strips as part of the canopy shell around the origin; the shader keeps these normals on both faces. */
  shell = false;
  private cur: Surface | null = null;
  constructor(readonly b: MeshBuilder) {}

  run(fn: () => void) {
    this.b.shade({ ao: () => this.ao, glow: () => this.glow, phase: () => this.id + 0.98 * Math.min(1, Math.max(0, this.pr)), tint: () => this.k }, fn);
  }
  use(s: Surface) { this.b.begin(s); this.cur = s; }
  /** Run kit primitives in this frame with constant channels. */
  kit(fn: (b: MeshBuilder) => void, pr = 0, glow = 1, ao = 1) {
    this.pr = pr; this.glow = glow; this.ao = ao; this.k = 1;
    this.b.at(this.ox, 0, this.oz, 0, () => fn(this.b));
    if (this.cur) this.b.begin(this.cur);
  }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number): number {
    return this.b.vert(this.ox + x, y, this.oz + z, nx, ny, nz, u, w);
  }
  tri(a: number, b: number, c: number) {
    this.b.tri(a, b, c);
  }
  quad(a: number, b: number, c: number, d: number) { this.b.tri(a, b, c); this.b.tri(a, c, d); }

  /**
   * A member of the lattice: sides 3 = triangular prism, 2 = crossed strips, 1 = single strip.
   * `up` hints the strip width direction.
   */
  member(pts: P3[], w0: number, w1: number, sides: number, pr0: number, pr1: number, hintN?: (p: P3) => P3, g0 = 1, g1 = g0) {
    const n = pts.length;
    let len = 0;
    const rows: number[][] = [];
    const strip: number[][] = [[], []];
    for (let i = 0; i < n; i++) {
      const p = pts[i], a = pts[Math.max(0, i - 1)], c = pts[Math.min(n - 1, i + 1)];
      if (i > 0) len += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]);
      const t = norm(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
      const h = hintN ? hintN(p) : (Math.abs(t[1]) > 0.95 ? [1, 0, 0] as P3 : [0, 1, 0] as P3);
      let s = norm(...cross(t, h));
      if (!Number.isFinite(s[0]) || s[0] + s[1] + s[2] === 0) s = [1, 0, 0];
      const m = cross(s, t);
      const f = i / (n - 1), w = (w0 + (w1 - w0) * f) / 2;
      this.pr = pr0 + (pr1 - pr0) * f; this.glow = g0 + (g1 - g0) * f;
      if (sides >= 3) {
        const r: number[] = [];
        for (let k = 0; k < sides; k++) {
          const an = (k / sides) * Math.PI * 2 + 0.5, ca = Math.cos(an), sa = Math.sin(an);
          const dx = s[0] * ca + m[0] * sa, dy = s[1] * ca + m[1] * sa, dz = s[2] * ca + m[2] * sa;
          r.push(this.v(p[0] + dx * w * 1.2, p[1] + dy * w * 1.2, p[2] + dz * w * 1.2, dx, dy, dz, len, k * 0.2));
        }
        if (i > 0) for (let k = 0; k < sides; k++) { const q = (k + 1) % sides; this.quad(rows[i - 1][k], r[k], r[q], rows[i - 1][q]); }
        rows.push(r);
      } else {
        for (let k = 0; k < sides; k++) {
          const d = k === 0 ? s : m;
          let nn = k === 0 ? m : s;
          if (this.shell) nn = norm(p[0] / (Math.hypot(p[0], p[2]) || 1) + nn[0] * 0.4, -0.15 + nn[1] * 0.4, p[2] / (Math.hypot(p[0], p[2]) || 1) + nn[2] * 0.4);
          else if (nn[1] < 0) nn = [-nn[0], -nn[1], -nn[2]];
          const A = this.v(p[0] - d[0] * w, p[1] - d[1] * w, p[2] - d[2] * w, nn[0], nn[1], nn[2], len, 0);
          const B = this.v(p[0] + d[0] * w, p[1] + d[1] * w, p[2] + d[2] * w, nn[0], nn[1], nn[2], len, w * 2);
          if (i > 0) this.quad(strip[k][0], strip[k][1], B, A);
          strip[k] = [A, B];
        }
      }
    }
    this.glow = 1; this.pr = 0;
  }

  /**
   * Folded ribbon along `pts`. `side` is the half-width vector at each point; the centre line sits `fold`
   * along `nrm`. With fold 0 it is a flat strip. uv runs across (u0..u1) and along (v0..v1).
   */
  ribbon(pts: P3[], side: P3[], nrm: (i: number) => P3, uv: readonly [number, number, number, number], k0 = 1, k1 = 1, fold = 0) {
    const n = pts.length, ao0 = this.ao;
    let prev: number[] = [];
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1), p = pts[i], s = side[i], m = nrm(i), v = uv[2] + (uv[3] - uv[2]) * f;
      this.k = k0 + (k1 - k0) * f; this.ao = ao0 * (0.6 + 0.4 * Math.min(1, f * 2));
      const row = [this.v(p[0] - s[0], p[1] - s[1], p[2] - s[2], m[0] - s[0] * 2, m[1] - s[1] * 2, m[2] - s[2] * 2, uv[0], v)];
      if (fold) row.push(this.v(p[0] - m[0] * fold, p[1] - m[1] * fold, p[2] - m[2] * fold, m[0], m[1], m[2], (uv[0] + uv[1]) / 2, v));
      row.push(this.v(p[0] + s[0], p[1] + s[1], p[2] + s[2], m[0] + s[0] * 2, m[1] + s[1] * 2, m[2] + s[2] * 2, uv[1], v));
      if (i > 0) for (let j = 0; j < row.length - 1; j++) this.quad(prev[j], prev[j + 1], row[j + 1], row[j]);
      prev = row;
    }
    this.k = 1; this.ao = ao0;
  }

  /**
   * Surface of revolution. prof = [r, y, pr, glow, ao]. Rows run so that the outside is on the right walking along it
   * (bottom to top for a wall). `jit` perturbs radius.
   */
  rev(prof: number[][], seg: number, o: { uTurns?: boolean; flat?: boolean; jit?: (a: number, j: number) => number; circ?: number; plan?: boolean; from?: number; to?: number } = {}) {
    let rmax = 0; for (const p of prof) rmax = Math.max(rmax, p[0]);
    const circ = o.circ ?? rmax * Math.PI * 2;
    const nrm: [number, number][] = prof.map((_, j) => {
      const a = prof[Math.max(0, j - 1)], c = prof[Math.min(prof.length - 1, j + 1)];
      const dr = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dr, dy) || 1;
      return [dy / l, -dr / l];
    });
    if (o.flat) {
      for (let j = 0; j < prof.length - 1; j++) this.rev([prof[j], prof[j + 1]], seg, { ...o, flat: false, circ, plan: o.plan ?? Math.abs(prof[j + 1][0] - prof[j][0]) > Math.abs(prof[j + 1][1] - prof[j][1]) * 2 });
      return;
    }
    let prev: number[] = [];
    for (let j = 0; j < prof.length; j++) {
      const [r, y, pr = 0, glow = 1, ao = 1] = prof[j];
      this.pr = pr; this.glow = glow; this.ao = ao;
      const row: number[] = [];
      for (let i = 0; i <= seg; i++) {
        const a = (o.from ?? 0) + (i / seg) * ((o.to ?? Math.PI * 2) - (o.from ?? 0)), c = Math.cos(a), s = -Math.sin(a);
        const rr = r + (o.jit ? o.jit(a, j) : 0);
        const plan = !o.uTurns && o.plan;
        row.push(this.v(c * rr, y, s * rr, c * nrm[j][0], nrm[j][1], s * nrm[j][0], o.uTurns ? i / seg : plan ? c * rr : (i / seg) * circ, o.uTurns ? pr : plan ? s * rr : y));
      }
      if (j > 0) for (let i = 0; i < seg; i++) this.quad(prev[i], prev[i + 1], row[i + 1], row[i]);
      prev = row;
    }
    this.pr = 0; this.glow = 1; this.ao = 1;
  }
}

export const polar = (r: number, a: number, y: number): P3 => [Math.cos(a) * r, y, -Math.sin(a) * r];
export function norm(x: number, y: number, z: number): P3 { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; }
export const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
