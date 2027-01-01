import type { Track, TrackSample } from '../../../../sim/track';

export const pt = (q: TrackSample, d: number, h = 0) => ({ x: q.pos.x - Math.cos(q.heading) * d, y: q.pos.y + q.crossSlope * d + h, z: q.pos.z + Math.sin(q.heading) * d });
export const edgeOf = (q: TrackSample, side: number) => q.halfWidth + (side > 0 ? q.shoulderL : q.shoulderR);

/** Raster of distance outside the nearest drivable corridor. */
export class Corridor {
  readonly n: number;
  dist: Float32Array; y: Float32Array; s: Float32Array; over: Float32Array;
  constructor(t: Track, readonly x0: number, readonly z0: number, size: number, readonly cell: number, reach: number, ground: (x: number, z: number) => number) {
    const n = (this.n = Math.ceil(size / cell));
    this.dist = new Float32Array(n * n).fill(1e3); this.y = new Float32Array(n * n); this.s = new Float32Array(n * n).fill(-1); this.over = new Float32Array(n * n).fill(1e3);
    for (const p of t.data.paths) for (const q of p.samples) {
      const R = q.halfWidth + reach;
      if (q.pos.x < x0 - R || q.pos.z < z0 - R || q.pos.x > x0 + size + R || q.pos.z > z0 + size + R) continue;
      const high = q.pos.y - ground(q.pos.x, q.pos.z) > 6;
      const lx = -Math.cos(q.heading), lz = Math.sin(q.heading);
      const i0 = Math.max(0, Math.floor((q.pos.x - R - x0) / cell)), i1 = Math.min(n - 1, Math.ceil((q.pos.x + R - x0) / cell));
      const j0 = Math.max(0, Math.floor((q.pos.z - R - z0) / cell)), j1 = Math.min(n - 1, Math.ceil((q.pos.z + R - z0) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const dx = x0 + i * cell - q.pos.x, dz = z0 + j * cell - q.pos.z;
        const lat = dx * lx + dz * lz, lon = dx * lz - dz * lx;
        const e = edgeOf(q, lat) + (lat > 0 ? q.runoffL : q.runoffR);
        const a = Math.abs(lat) - e, b = Math.max(0, Math.abs(lon) - p.spacing * 0.5);
        const d = a > 0 ? Math.hypot(a, b) : b > 0 ? b : a;
        const k = j * n + i;
        if (high) { if (d < this.over[k]) this.over[k] = d; continue; }
        if (d < this.dist[k]) { this.dist[k] = d; this.y[k] = q.pos.y + q.crossSlope * Math.max(-e, Math.min(e, lat)); this.s[k] = q.mainS; }
      }
    }
  }
  private k(x: number, z: number) {
    const i = Math.round((x - this.x0) / this.cell), j = Math.round((z - this.z0) / this.cell);
    return i < 0 || j < 0 || i >= this.n || j >= this.n ? -1 : j * this.n + i;
  }
  at(x: number, z: number) {
    const fx = (x - this.x0) / this.cell, fz = (z - this.z0) / this.cell, i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= this.n - 1 || j >= this.n - 1) return 1e3;
    const k = j * this.n + i, u = fx - i, v = fz - j, D = this.dist;
    return (D[k] * (1 - u) + D[k + 1] * u) * (1 - v) + (D[k + this.n] * (1 - u) + D[k + this.n + 1] * u) * v;
  }
  roadY(x: number, z: number) { const k = this.k(x, z); return k < 0 ? 0 : this.y[k]; }
  sAt(x: number, z: number) { const k = this.k(x, z); return k < 0 ? -1 : this.s[k]; }
  overhead(x: number, z: number) { const k = this.k(x, z); return k < 0 ? 1e3 : this.over[k]; }
}

const h2 = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
export function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  return (h2(i, j) * (1 - u) + h2(i + 1, j) * u) * (1 - v) + (h2(i, j + 1) * (1 - u) + h2(i + 1, j + 1) * u) * v;
}
export const fbm = (x: number, y: number) => noise(x, y) * 0.6 + noise(x * 2.1 + 5, y * 2.1 + 9) * 0.28 + noise(x * 4.3 + 1, y * 4.3 + 3) * 0.12;
export const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
