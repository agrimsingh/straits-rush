import * as THREE from 'three';
import type { C3 } from './mesh';

export interface Lamp {
  x: number; y: number; z: number; c: C3; power: number; range: number;
  /** 0 omni, 1 downward, 2 upward, 3 spot aimed at `aim` with half-angle cosine `cone` */
  kind: 0 | 1 | 2 | 3; aim?: [number, number, number]; cone?: number;
  crown?: number;
}
export const HIGH = 6;

/**
 * Baked garden light over a square of ground. Layer 0: irradiance at 1 m, a = sky visibility.
 * Layer 1: irradiance at 6 m, a = ground height above `base`. Layer 2: dominant horizontal direction of the low light.
 */
export class LightField {
  readonly n: number; readonly cell: number;
  low: Float32Array; high: Float32Array; dir: Float32Array;
  tex: THREE.DataArrayTexture;
  constructor(readonly x0: number, readonly z0: number, readonly size: number, n: number, readonly base: number) {
    this.n = n; this.cell = size / n;
    this.low = new Float32Array(n * n * 4); this.high = new Float32Array(n * n * 4); this.dir = new Float32Array(n * n * 4);
    for (let i = 0; i < n * n; i++) this.low[i * 4 + 3] = 1;
    this.tex = new THREE.DataArrayTexture(new Uint16Array(n * n * 12), n, n, 3);
    this.tex.type = THREE.HalfFloatType; this.tex.format = THREE.RGBAFormat;
    this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; this.tex.needsUpdate = true;
  }
  each(x: number, z: number, r: number, fn: (i: number, dx: number, dz: number) => void) {
    const n = this.n, c = this.cell;
    const i0 = Math.max(0, Math.floor((x - r - this.x0) / c)), i1 = Math.min(n - 1, Math.ceil((x + r - this.x0) / c));
    const j0 = Math.max(0, Math.floor((z - r - this.z0) / c)), j1 = Math.min(n - 1, Math.ceil((z + r - this.z0) / c));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn((j * n + i) * 4, this.x0 + (i + 0.5) * c - x, this.z0 + (j + 0.5) * c - z);
  }
  occlude(x: number, z: number, r: number, k: number) {
    this.each(x, z, r, (i, dx, dz) => { const q = (dx * dx + dz * dz) / (r * r); if (q < 1) this.low[i + 3] *= 1 - k * (1 - q) * (1 - q * 0.5); });
  }
  lamp(l: Lamp) {
    const R = l.range, cone = l.cone ?? 0.8;
    let ax = 0, ay = -1, az = 0;
    if (l.aim) { ax = l.aim[0] - l.x; ay = l.aim[1] - l.y; az = l.aim[2] - l.z; const n = Math.hypot(ax, ay, az) || 1; ax /= n; ay /= n; az /= n; }
    this.each(l.x, l.z, R, (i, dx, dz) => {
      const h2 = dx * dx + dz * dz;
      if (h2 > R * R) return;
      const g = this.high[i + 3] + this.base;
      for (let s = 0; s < 2; s++) {
        const dy = g + (s ? HIGH : 0.3) - l.y, d2 = h2 + dy * dy, q = d2 / (R * R);
        if (q >= 1) continue;
        const d = Math.sqrt(d2) + 1e-3, vy = dy / d;
        let w = (1 - q * q) ** 2 / (d2 + 1.5);
        if (l.kind === 1) w *= 0.06 + 0.94 * THREE.MathUtils.smoothstep(-vy, -0.1, 0.6);
        if (l.kind === 2) w *= 0.02 + 0.98 * THREE.MathUtils.smoothstep(vy, 0.68, 0.93);
        if (l.kind === 3) w *= 0.02 + 0.98 * THREE.MathUtils.smoothstep((dx * ax + dy * ay + dz * az) / d, cone - 0.2, cone + 0.12);
        const e = l.power * w, A = s ? this.high : this.low;
        A[i] += l.c[0] * e; A[i + 1] += l.c[1] * e; A[i + 2] += l.c[2] * e;
        if (!s) { this.dir[i] -= (dx / d) * e; this.dir[i + 1] -= (dz / d) * e; this.dir[i + 2] -= vy * e; this.dir[i + 3] += e; }
      }
    });
  }
  upload() {
    const out = this.tex.image.data as Uint16Array, N = this.n * this.n * 4, h = THREE.DataUtils.toHalfFloat;
    for (let i = 0; i < N; i++) { out[i] = h(this.low[i]); out[N + i] = h(this.high[i]); }
    for (let i = 0; i < N; i += 4) {
      const w = this.dir[i + 3] || 1;
      out[2 * N + i] = h(this.dir[i] / w); out[2 * N + i + 1] = h(this.dir[i + 2] / w); out[2 * N + i + 2] = h(this.dir[i + 1] / w); out[2 * N + i + 3] = 0;
    }
    this.tex.needsUpdate = true;
  }
  get box() { return new THREE.Vector4(this.x0, this.z0, 1 / this.size, this.base); }
}
