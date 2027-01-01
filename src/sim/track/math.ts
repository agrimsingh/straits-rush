import type { XZ } from './def';
import type { Vec3 } from './types';

export const DEG = Math.PI / 180;
export const GRAVITY = 22;
export const REF_SPEED = 28;

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (t: number) => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};
export const headingOf = (x: number, z: number) => Math.atan2(-x, -z);
export function wrapAngle(a: number): number {
  a = (a + Math.PI) % (2 * Math.PI);
  if (a < 0) a += 2 * Math.PI;
  return a - Math.PI;
}
export const mod = (a: number, m: number) => ((a % m) + m) % m;
/** Signed shortest difference b - a on a loop of length L. */
export function loopDelta(a: number, b: number, L: number): number {
  let d = mod(b - a, L);
  if (d > L / 2) d -= L;
  return d;
}
export const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
export const fromXYZ = (p: readonly number[]): Vec3 => ({ x: p[0], y: p[1], z: p[2] });
export function norm3(x: number, y: number, z: number): Vec3 {
  const l = Math.hypot(x, y, z) || 1;
  return { x: x / l, y: y / l, z: z / l };
}

export function hashString(str: string, seed = 0x811c9dc5): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** In-place repeated box blur (approximates a Gaussian). */
export function blur(a: Float64Array, radius: number, closed: boolean, passes = 2): void {
  const n = a.length;
  const r = Math.min(Math.round(radius), Math.floor((n - 1) / 2));
  if (r < 1 || n < 3) return;
  const tmp = new Float64Array(n);
  for (let p = 0; p < passes; p++) {
    const get = (i: number) => (closed ? a[mod(i, n)] : i < 0 ? a[0] : i >= n ? a[n - 1] : a[i]);
    let sum = 0;
    for (let i = -r; i <= r; i++) sum += get(i);
    const w = 1 / (2 * r + 1);
    for (let i = 0; i < n; i++) {
      tmp[i] = sum * w;
      sum += get(i + r + 1) - get(i - r);
    }
    a.set(tmp);
  }
}

/** Cubic Hermite with tangents in value-per-segment. */
export function hermite(a: number, b: number, ma: number, mb: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * ma + (-2 * t3 + 3 * t2) * b + (t3 - t2) * mb;
}
export function hermiteD(a: number, b: number, ma: number, mb: number, t: number): number {
  const t2 = t * t;
  return (6 * t2 - 6 * t) * a + (3 * t2 - 4 * t + 1) * ma + (-6 * t2 + 6 * t) * b + (3 * t2 - 2 * t) * mb;
}

export function segDist2(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1) : 0;
  const ex = ax + dx * t - px;
  const ez = az + dz * t - pz;
  return ex * ex + ez * ez;
}

export function pointInPoly(x: number, z: number, poly: readonly XZ[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export function segsCross(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): boolean {
  const d1 = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  const d2 = (bx - ax) * (dz - az) - (bz - az) * (dx - ax);
  const d3 = (dx - cx) * (az - cz) - (dz - cz) * (ax - cx);
  const d4 = (dx - cx) * (bz - cz) - (dz - cz) * (bx - cx);
  return d1 * d2 <= 0 && d3 * d4 <= 0 && !(d1 === 0 && d2 === 0);
}

/** Uniform hash grid of integer ids. */
export class Grid {
  readonly cells = new Map<number, number[]>();
  constructor(readonly size: number) {}
  key(ix: number, iz: number) {
    return (ix + 32768) * 65536 + (iz + 32768);
  }
  insert(id: number, minX: number, minZ: number, maxX: number, maxZ: number) {
    const s = this.size;
    for (let ix = Math.floor(minX / s); ix <= Math.floor(maxX / s); ix++)
      for (let iz = Math.floor(minZ / s); iz <= Math.floor(maxZ / s); iz++) {
        const k = this.key(ix, iz);
        const c = this.cells.get(k);
        if (c) c.push(id);
        else this.cells.set(k, [id]);
      }
  }
  at(x: number, z: number): number[] | undefined {
    return this.cells.get(this.key(Math.floor(x / this.size), Math.floor(z / this.size)));
  }
}

/** Handling guide values. */
export const CLASS_SCALE: Record<string, number> = { relaxed: 0.8, casual: 0.9, standard: 1, expert: 1.35 };
export const DEFAULT_GLIDE_RATIO = 12;
export const PAD_MULT = 1.25;
