/** Per-tile walkability raster. */
import type { R2 } from './geom';

export const TILE = 256, CELL = 0.5, N = TILE / CELL;
/** Cell kinds. */
export const OPEN = 0, GREEN = 1, PAVED = 2, COVER = 3, WATER = 4, BLDG = 5, ROAD = 6, DECKC = 7, VOID = 8;
export const WALKABLE = (c: number) => c <= COVER || c === DECKC;

export interface Shape { ring: R2; holes?: readonly R2[] }

export class Raster {
  readonly x0: number; readonly z0: number;
  readonly c = new Uint8Array(N * N);
  /** 1 where inside a bridge/pier deck polygon. */
  readonly deck = new Uint8Array(N * N);
  private xs: number[] = [];
  constructor(readonly tx: number, readonly tz: number) { this.x0 = tx * TILE; this.z0 = tz * TILE; }

  idx(x: number, z: number) {
    let i = Math.floor((x - this.x0) / CELL), j = Math.floor((z - this.z0) / CELL);
    i = i < 0 ? 0 : i >= N ? N - 1 : i; j = j < 0 ? 0 : j >= N ? N - 1 : j;
    return j * N + i;
  }

  /** Even-odd scanline fill. `only` restricts overwriting to a bitmask of existing kinds. */
  fill(s: Shape, v: number, arr: Uint8Array = this.c, only = 0xffff) {
    let minZ = Infinity, maxZ = -Infinity;
    for (const p of s.ring) { if (p[1] < minZ) minZ = p[1]; if (p[1] > maxZ) maxZ = p[1]; }
    const j0 = Math.max(0, Math.ceil((minZ - this.z0) / CELL - 0.5)), j1 = Math.min(N - 1, Math.floor((maxZ - this.z0) / CELL - 0.5));
    if (j1 < j0) return;
    const rings = s.holes?.length ? [s.ring, ...s.holes] : [s.ring], xs = this.xs;
    for (let j = j0; j <= j1; j++) {
      const z = this.z0 + (j + 0.5) * CELL;
      let n = 0;
      for (let r = 0; r < rings.length; r++) {
        const ring = rings[r], L = ring.length;
        for (let i = 0, k = L - 1; i < L; k = i++) {
          const a = ring[k], b = ring[i];
          if ((a[1] > z) !== (b[1] > z)) xs[n++] = a[0] + ((z - a[1]) * (b[0] - a[0])) / (b[1] - a[1]);
        }
      }
      for (let i = 1; i < n; i++) { const t = xs[i]; let k = i - 1; while (k >= 0 && xs[k] > t) { xs[k + 1] = xs[k]; k--; } xs[k + 1] = t; }
      for (let i = 0; i + 1 < n; i += 2) {
        const a = Math.max(0, Math.ceil((xs[i] - this.x0) / CELL - 0.5)), b = Math.min(N - 1, Math.floor((xs[i + 1] - this.x0) / CELL - 0.5));
        if (b < a) continue;
        const o = j * N;
        if (only === 0xffff) arr.fill(v, o + a, o + b + 1);
        else for (let q = o + a; q <= o + b; q++) if (only & (1 << arr[q])) arr[q] = v;
      }
    }
  }

  /** Stroke a polyline with a half width. */
  stroke(pts: R2, half: number, v: number, arr: Uint8Array = this.c, only = 0xffff) {
    const h2 = half * half;
    for (let k = 0; k + 1 < pts.length; k++) {
      const ax = pts[k][0], az = pts[k][1], bx = pts[k + 1][0], bz = pts[k + 1][1];
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - half - this.x0) / CELL)), i1 = Math.min(N - 1, Math.floor((Math.max(ax, bx) + half - this.x0) / CELL));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz) - half - this.z0) / CELL)), j1 = Math.min(N - 1, Math.floor((Math.max(az, bz) + half - this.z0) / CELL));
      const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz || 1;
      for (let j = j0; j <= j1; j++) {
        const z = this.z0 + (j + 0.5) * CELL - az;
        for (let i = i0; i <= i1; i++) {
          const q = j * N + i;
          if (!(only & (1 << arr[q]))) continue;
          const x = this.x0 + (i + 0.5) * CELL - ax;
          let t = (x * dx + z * dz) / l; t = t < 0 ? 0 : t > 1 ? 1 : t;
          const ex = x - dx * t, ez = z - dz * t;
          if (ex * ex + ez * ez <= h2) arr[q] = v;
        }
      }
    }
  }
}
export const mask = (...k: number[]) => k.reduce((m, v) => m | (1 << v), 0);
