/** Deterministic hashing and the tileable noise the surface shader and the CPU queries share. */

export function hash32(n: number): number {
  let h = Math.imul(n | 0, 0x27d4eb2d) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export function rand(seed: number, i = 0): number {
  return hash32(hash32(seed) + Math.imul(i + 1, 0x632be5ab)) / 4294967296;
}

export const NOISE_SIZE = 256;

/** Tileable value noise with `period` cells across the tile. */
function lattice(period: number, seed: number): (u: number, v: number) => number {
  const g = new Float32Array(period * period);
  for (let i = 0; i < g.length; i++) g[i] = rand(seed, i);
  return (u, v) => {
    const x = u * period, y = v * period;
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % period) + period) % period, y0 = ((yi % period) + period) % period;
    const x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
    const a = g[y0 * period + x0], b = g[y0 * period + x1], c = g[y1 * period + x0], d = g[y1 * period + x1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

function fbm(base: number, octaves: number, seed: number, gain = 0.5): (u: number, v: number) => number {
  const ls = Array.from({ length: octaves }, (_, i) => lattice(base << i, seed + i * 17));
  let norm = 0;
  for (let i = 0, a = 1; i < octaves; i++, a *= gain) norm += a;
  return (u, v) => {
    let s = 0;
    for (let i = 0, a = 1; i < octaves; i++, a *= gain) s += ls[i](u, v) * a;
    return s / norm;
  };
}

/** Remap to a uniform 0..1 distribution so coverage thresholds are predictable. */
function equalize(ch: Float32Array): void {
  const B = 4096, hist = new Float32Array(B + 1);
  let lo = Infinity, hi = -Infinity;
  for (const v of ch) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const k = (B - 1) / (hi - lo || 1);
  for (const v of ch) hist[Math.floor((v - lo) * k) + 1]++;
  for (let i = 1; i <= B; i++) hist[i] += hist[i - 1];
  const inv = 1 / ch.length;
  for (let i = 0; i < ch.length; i++) {
    const x = (ch[i] - lo) * k, b = Math.min(B - 1, Math.floor(x));
    ch[i] = (hist[b] + (hist[b + 1] - hist[b]) * (x - b)) * inv;
  }
}

export interface WeatherNoise {
  size: number;
  /** Interleaved RGBA, 0..1: r puddle basins, g drying patches, b fine grain, a smooth warp. */
  data: Float32Array;
}

let cached: WeatherNoise | null = null;

export function weatherNoise(): WeatherNoise {
  if (cached) return cached;
  const n = NOISE_SIZE;
  const chans = [0, 1, 2, 3].map(() => new Float32Array(n * n));
  const wx = fbm(4, 2, 11), wy = fbm(4, 2, 12);
  const basin = fbm(6, 5, 21, 0.55);
  const dry = fbm(7, 4, 31, 0.55);
  const grain = fbm(32, 3, 41, 0.7);
  const warp = fbm(3, 2, 51);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x + 0.5) / n, v = (y + 0.5) / n, i = y * n + x;
    const du = (wx(u, v) - 0.5) * 0.16, dv = (wy(u, v) - 0.5) * 0.16;
    chans[0][i] = basin(u + du, v + dv);
    chans[1][i] = dry(u - dv, v + du);
    chans[2][i] = grain(u, v);
    chans[3][i] = warp(u, v);
  }
  chans.forEach(equalize);
  const data = new Float32Array(n * n * 4);
  for (let i = 0; i < n * n; i++) for (let c = 0; c < 4; c++) data[i * 4 + c] = chans[c][i];
  return (cached = { size: n, data });
}

/** Bilinear, repeating sample matching texture() with LinearFilter. */
export function sampleNoise(u: number, v: number, c: number): number {
  const { size: n, data } = weatherNoise();
  const x = u * n - 0.5, y = v * n - 0.5;
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const x0 = ((xi % n) + n) % n, y0 = ((yi % n) + n) % n, x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
  const a = data[(y0 * n + x0) * 4 + c], b = data[(y0 * n + x1) * 4 + c];
  const d = data[(y1 * n + x0) * 4 + c], e = data[(y1 * n + x1) * 4 + c];
  return a + (b - a) * fx + (d - a) * fy + (a - b - d + e) * fx * fy;
}
