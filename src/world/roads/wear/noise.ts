import { rng, smooth } from '../kit/geom';

/**
 * Tileable RGBA noise for the decals. v runs along the road.
 * R mottling, G lengthwise streaks, B droplets, A grain.
 */
export function wearNoise(n = 256): Uint8Array {
  const r = rng(4471), L = n * n, out = new Uint8Array(L * 4);
  const value = (f: Float32Array, cx: number, cy: number, amp: number) => {
    const g = Float32Array.from({ length: cx * cy }, () => r() * 2 - 1);
    for (let y = 0; y < n; y++) {
      const fy = (y / n) * cy, j = Math.floor(fy); let v = fy - j; v = v * v * (3 - 2 * v);
      const j0 = j * cx, j1 = ((j + 1) % cy) * cx;
      for (let x = 0; x < n; x++) {
        const fx = (x / n) * cx, i = Math.floor(fx), i1 = (i + 1) % cx; let u = fx - i; u = u * u * (3 - 2 * u);
        const a = g[j0 + i] + (g[j0 + i1] - g[j0 + i]) * u, b = g[j1 + i] + (g[j1 + i1] - g[j1 + i]) * u;
        f[y * n + x] += (a + (b - a) * v) * amp;
      }
    }
  };
  const fbm = (cx: number, cy: number, oct: number, gain = 0.6) => {
    const f = new Float32Array(L); let amp = 1;
    for (let k = 0; k < oct; k++, cx *= 2, cy *= 2, amp *= gain) value(f, Math.min(cx, n / 2), Math.min(cy, n / 2), amp);
    let m = 0, s = 0; for (let i = 0; i < L; i++) m += f[i]; m /= L;
    for (let i = 0; i < L; i++) s += (f[i] - m) ** 2;
    s = 0.22 / Math.sqrt(s / L);
    return f.map((v) => 0.5 + (v - m) * s);
  };
  const R = fbm(4, 4, 5), G = fbm(32, 3, 3, 0.7), A = fbm(48, 48, 3, 0.8), B = new Float32Array(L);
  for (let i = 0; i < L; i++) A[i] = A[i] * 0.7 + r() * 0.3;
  for (let c = 0; c < 60; c++) {
    const cx = r() * n, cy = r() * n, drops = 2 + Math.floor(r() * 9), spread = n * (0.01 + r() * 0.03);
    for (let d = 0; d < drops; d++) {
      const x0 = cx + (r() - 0.5) * spread * 2, y0 = cy + (r() - 0.5) * spread * 4, rad = n * (0.005 + r() * r() * 0.018), st = 1 + r() * 1.5, amp = 0.4 + r() * 0.6;
      for (let y = Math.floor(y0 - rad * st); y <= y0 + rad * st; y++) for (let x = Math.floor(x0 - rad); x <= x0 + rad; x++) {
        const i = (((y % n) + n) % n) * n + (((x % n) + n) % n);
        B[i] = Math.min(1, B[i] + amp * (1 - smooth(0.45, 1, Math.hypot((x - x0) / rad, (y - y0) / (rad * st)) + (A[i] - 0.5) * 0.4)));
      }
    }
  }
  [R, G, B, A].forEach((f, c) => { for (let i = 0; i < L; i++) out[i * 4 + c] = Math.max(0, Math.min(255, f[i] * 255)); });
  return out;
}
