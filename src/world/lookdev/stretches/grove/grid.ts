import type { Track } from '../../../../sim/track';
import { edgeOf } from '../../stretch/nature/site';

/** Scalar raster over the stretch's square, sampled bilinearly. */
export class Raster {
  readonly d: Float32Array; readonly cell: number;
  constructor(readonly x0: number, readonly z0: number, size: number, readonly n: number, fill = 0) {
    this.cell = size / n; this.d = new Float32Array(n * n).fill(fill);
  }
  each(fn: (x: number, z: number, k: number) => number) {
    for (let j = 0, k = 0; j < this.n; j++) for (let i = 0; i < this.n; i++, k++) this.d[k] = fn(this.x0 + (i + 0.5) * this.cell, this.z0 + (j + 0.5) * this.cell, k);
    return this;
  }
  at(x: number, z: number) {
    const n = this.n, fx = Math.max(0, Math.min(n - 1.001, (x - this.x0) / this.cell - 0.5)), fz = Math.max(0, Math.min(n - 1.001, (z - this.z0) / this.cell - 0.5));
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * n + i, D = this.d;
    return (D[k] * (1 - u) + D[k + 1] * u) * (1 - v) + (D[k + n] * (1 - u) + D[k + n + 1] * u) * v;
  }
  /** Box blur, `passes` times. */
  blur(r: number, passes = 2) {
    const n = this.n, t = new Float32Array(n * n), w = 1 / (2 * r + 1), c = (i: number) => (i < 0 ? 0 : i >= n ? n - 1 : i);
    const run = (A: Float32Array, B: Float32Array, s: number, l: number) => {
      for (let j = 0; j < n; j++) {
        let acc = 0;
        for (let i = -r; i <= r; i++) acc += A[j * l + c(i) * s];
        for (let i = 0; i < n; i++) { B[j * l + i * s] = acc * w; acc += A[j * l + c(i + r + 1) * s] - A[j * l + c(i - r) * s]; }
      }
    };
    for (let p = 0; p < passes; p++) { run(this.d, t, 1, n); run(t, this.d, n, 1); }
    return this;
  }
}

/** Distance outside the main route, the height of its nearest edge, and clearance to the branch decks. */
export class Route {
  readonly n: number;
  readonly dist: Float32Array; readonly y: Float32Array; readonly s: Float32Array; readonly side: Int8Array;
  /** Distance outside a branch deck and that deck's height. */
  readonly other: Float32Array; readonly otherY: Float32Array;
  constructor(t: Track, readonly x0: number, readonly z0: number, size: number, readonly cell: number, reach: number) {
    const n = (this.n = Math.ceil(size / cell) + 1), N = n * n;
    this.dist = new Float32Array(N).fill(1e3); this.y = new Float32Array(N); this.s = new Float32Array(N).fill(-1); this.side = new Int8Array(N);
    this.other = new Float32Array(N).fill(1e3); this.otherY = new Float32Array(N);
    for (const p of t.data.paths) {
      const main = p.index === 0, every = Math.max(1, Math.round(8 / p.spacing)), half = p.spacing * 0.5;
      p.samples.forEach((q, idx) => {
        const far = main && idx % every === 0, near = main ? 14 : 16, R = q.halfWidth + 3 + (far ? reach : near);
        if (q.pos.x < x0 - R || q.pos.z < z0 - R || q.pos.x > x0 + size + R || q.pos.z > z0 + size + R) return;
        const lx = -Math.cos(q.heading), lz = Math.sin(q.heading), eL = edgeOf(q, 1), eR = edgeOf(q, -1);
        const i0 = Math.max(0, Math.floor((q.pos.x - R - x0) / cell)), i1 = Math.min(n - 1, Math.ceil((q.pos.x + R - x0) / cell));
        const j0 = Math.max(0, Math.floor((q.pos.z - R - z0) / cell)), j1 = Math.min(n - 1, Math.ceil((q.pos.z + R - z0) / cell));
        const D = main ? this.dist : this.other;
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const dx = x0 + i * cell - q.pos.x, dz = z0 + j * cell - q.pos.z, lat = dx * lx + dz * lz;
          const e = lat > 0 ? eL : eR, a = Math.abs(lat) - e, k = j * n + i;
          if (a >= D[k]) continue;
          const b = Math.max(0, Math.abs(dx * lz - dz * lx) - (far && a > 10 ? half * every : half));
          const d = a > 0 ? (b > 0 ? Math.sqrt(a * a + b * b) : a) : b > 0 ? b : a;
          if (d >= D[k]) continue;
          D[k] = d;
          const y = q.pos.y + q.crossSlope * Math.max(-e, Math.min(e, lat));
          if (main) { this.y[k] = y; this.s[k] = q.s; this.side[k] = lat > 0 ? 1 : -1; } else this.otherY[k] = y;
        }
      });
    }
  }
  k(x: number, z: number) {
    const i = Math.max(0, Math.min(this.n - 1, Math.round((x - this.x0) / this.cell))), j = Math.max(0, Math.min(this.n - 1, Math.round((z - this.z0) / this.cell)));
    return j * this.n + i;
  }
  at(x: number, z: number) {
    const fx = Math.max(0, Math.min(this.n - 1.001, (x - this.x0) / this.cell)), fz = Math.max(0, Math.min(this.n - 1.001, (z - this.z0) / this.cell));
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * this.n + i, D = this.dist;
    return (D[k] * (1 - u) + D[k + 1] * u) * (1 - v) + (D[k + this.n] * (1 - u) + D[k + this.n + 1] * u) * v;
  }
}
