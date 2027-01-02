import * as THREE from 'three';
import { contextLoss } from '../../core/contextLoss';

export function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Tileable fractal value noise in 0..1. */
function fbm(n: number, base: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(n * n), rnd = seeded(seed);
  let amp = 0.5, cells = base;
  for (let o = 0; o < octaves && cells <= n; o++, amp *= 0.5, cells *= 2) {
    const g = Float32Array.from({ length: cells * cells }, rnd), k = cells / n;
    for (let y = 0; y < n; y++) {
      const fy = y * k, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty), r0 = y0 * cells, r1 = ((y0 + 1) % cells) * cells;
      for (let x = 0; x < n; x++) {
        const fx = x * k, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % cells;
        const a = g[r0 + x0] + (g[r0 + x1] - g[r0 + x0]) * sx, b = g[r1 + x0] + (g[r1 + x1] - g[r1 + x0]) * sx;
        out[y * n + x] += (a + (b - a) * sy) * amp;
      }
    }
  }
  let lo = Infinity, hi = -Infinity;
  for (const v of out) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo);
  return out;
}

/** Sum of tileable wave trains; returns slopes. */
function waves(n: number): [Float32Array, Float32Array] {
  const rnd = seeded(77), h = new Float32Array(n * n);
  for (let i = 0; i < 22; i++) {
    const f = 3 + i * 0.9, a = (rnd() - 0.5) * 2.6;
    const kx = Math.round(Math.cos(a) * f), ky = Math.round(Math.sin(a) * f), ph = rnd() * 6.283, amp = 1 / f ** 1.1;
    const sx = (kx * 2 * Math.PI) / n, sy = (ky * 2 * Math.PI) / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const s = Math.sin(x * sx + y * sy + ph);
      h[y * n + x] += amp * (s + 0.25 * (s * s - 0.5));
    }
  }
  const dx = new Float32Array(n * n), dy = new Float32Array(n * n);
  let m = 1e-6;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    dx[i] = h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)];
    dy[i] = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x];
    m = Math.max(m, Math.abs(dx[i]), Math.abs(dy[i]));
  }
  for (let i = 0; i < n * n; i++) { dx[i] = 0.5 + (0.5 * dx[i]) / m; dy[i] = 0.5 + (0.5 * dy[i]) / m; }
  return [dx, dy];
}

export function dataTexture(data: Uint8Array, w: number, h: number, repeat = true): THREE.DataTexture {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  if (contextLoss.canRelease) t.onUpdate = () => { (t.image as { data: unknown }).data = null; t.onUpdate = null; };
  return t;
}

/** rg: wave slopes. b: broad cloud noise. a: fine noise. */
export function makeNoise(n = 128): THREE.DataTexture {
  const [dx, dy] = waves(n), c = fbm(n, 4, 5, 11), f = fbm(n, 16, 3, 23);
  const d = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) { d[i * 4] = dx[i] * 255; d[i * 4 + 1] = dy[i] * 255; d[i * 4 + 2] = c[i] * 255; d[i * 4 + 3] = f[i] * 255; }
  const t = dataTexture(d, n, n);
  t.name = 'phone-noise';
  return t;
}
