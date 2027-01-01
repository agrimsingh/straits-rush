// Voxel density of the dense source crown, used to bake sky visibility and bent normals.
import type { V3 } from '../../../core/build';

const DIRS: V3[] = [];
for (let i = 0; i < 40; i++) {
  const y = 1 - (2 * (i + 0.5)) / 40, r = Math.sqrt(1 - y * y), a = i * 2.39996;
  DIRS.push([Math.cos(a) * r, y, Math.sin(a) * r]);
}

export class Volume {
  lo: V3; n: number[]; d: Float32Array;
  private cache = new Map<number, number[]>();
  constructor(lo: V3, hi: V3, readonly h = 0.5, public ext = 0.35) {
    this.lo = [lo[0] - 2, lo[1] - 2, lo[2] - 2];
    this.n = [0, 1, 2].map((i) => Math.ceil((hi[i] - this.lo[i] + 2) / h));
    this.d = new Float32Array(this.n[0] * this.n[1] * this.n[2]);
  }
  private ix(x: number, y: number, z: number) {
    const i = Math.floor((x - this.lo[0]) / this.h), j = Math.floor((y - this.lo[1]) / this.h), k = Math.floor((z - this.lo[2]) / this.h);
    return i < 0 || j < 0 || k < 0 || i >= this.n[0] || j >= this.n[1] || k >= this.n[2] ? -1 : i + this.n[0] * (j + this.n[1] * k);
  }
  /** Deposit leaf area (m²). */
  add(p: V3, area: number) { const o = this.ix(p[0], p[1], p[2]); if (o >= 0) this.d[o] += area / (this.h ** 3); }

  blur() {
    const [nx, ny, nz] = this.n;
    for (const s of [1, nx, nx * ny]) {
      const src = this.d.slice();
      for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
        const o = i + nx * (j + ny * k);
        this.d[o] = src[o] * 0.5 + (src[o - s] + src[o + s]) * 0.25;
      }
    }
  }

  private trace(p: V3): number[] {
    let vis = 0, wsum = 0, bx = 0, by = 0, bz = 0;
    const step = this.h * 1.2, maxS = Math.ceil(14 / step);
    for (const D of DIRS) {
      let tau = 0;
      for (let s = 1; s < maxS && tau < 5; s++) {
        const o = this.ix(p[0] + D[0] * s * step, p[1] + D[1] * s * step, p[2] + D[2] * s * step);
        if (o < 0) break;
        tau += this.d[o] * step * this.ext;
      }
      const T = Math.exp(-tau), w = D[1] > 0 ? 0.6 + D[1] * 0.8 : 0.6 * Math.max(0.1, 1 + D[1] * 1.4);
      vis += T * w; wsum += w;
      bx += D[0] * T * w; by += D[1] * T * w; bz += D[2] * T * w;
    }
    return [vis / wsum, bx / wsum, by / wsum, bz / wsum];
  }

  private seenCache = new Map<number, number>();
  /** How well a point can be seen from any side, including from below: the mean of its clearest directions. */
  seen(p: V3): number {
    const g = p.map((x) => Math.round(x / this.s)), key = (g[0] + 512) + (g[1] + 512) * 1024 + (g[2] + 512) * 1048576;
    let c = this.seenCache.get(key);
    if (c !== undefined) return c;
    const step = this.h * 1.2, maxS = Math.ceil(14 / step), T: number[] = [];
    for (const D of DIRS) {
      let tau = 0;
      for (let s = 1; s < maxS && tau < 5; s++) {
        const o = this.ix(g[0] * this.s + D[0] * s * step, g[1] * this.s + D[1] * s * step, g[2] * this.s + D[2] * s * step);
        if (o < 0) break;
        tau += this.d[o] * step * this.ext;
      }
      T.push(Math.exp(-tau));
    }
    T.sort((a, b) => b - a);
    c = 0;
    for (let i = 0; i < 10; i++) c += T[i] / 10;
    this.seenCache.set(key, c);
    return c;
  }

  private node(i: number, j: number, k: number) {
    const key = (i + 512) + (j + 512) * 1024 + (k + 512) * 1048576;
    let c = this.cache.get(key);
    if (!c) this.cache.set(key, (c = this.trace([i * this.s, j * this.s, k * this.s])));
    return c;
  }
  s = 1.0;

  /** Trilinear lookup of [visibility, bent x, bent y, bent z]. */
  sample(p: V3): number[] {
    const f = p.map((x) => x / this.s), b = f.map(Math.floor), t = f.map((x, i) => x - b[i]);
    const out = [0, 0, 0, 0];
    for (let c = 0; c < 8; c++) {
      const i = c & 1, j = (c >> 1) & 1, k = c >> 2;
      const w = (i ? t[0] : 1 - t[0]) * (j ? t[1] : 1 - t[1]) * (k ? t[2] : 1 - t[2]);
      const v = this.node(b[0] + i, b[1] + j, b[2] + k);
      for (let q = 0; q < 4; q++) out[q] += v[q] * w;
    }
    return out;
  }

}
