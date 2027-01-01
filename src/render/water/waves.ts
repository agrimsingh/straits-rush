import { DataTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from 'three';

export function mulberry(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** In-place radix-2 inverse FFT of one line. */
function ifft(re: Float64Array, im: Float64Array, n: number): void {
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (2 * Math.PI) / len;
    const wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k, q = p + len / 2;
        const tr = re[q]! * cr - im[q]! * ci, ti = re[q]! * ci + im[q]! * cr;
        re[q] = re[p]! - tr; im[q] = im[p]! - ti;
        re[p]! += tr; im[p]! += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}

/** Synthesise a tileable real field from a spectral amplitude function over integer wave numbers. */
function spectral(n: number, seed: number, amp: (kx: number, ky: number) => number): Float32Array {
  const rnd = mulberry(seed);
  const re = new Float64Array(n * n), im = new Float64Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const kx = x < n / 2 ? x : x - n, ky = y < n / 2 ? y : y - n;
    const u = Math.max(rnd(), 1e-9), v = rnd();
    const g = Math.sqrt(-2 * Math.log(u));
    const a = kx === 0 && ky === 0 ? 0 : amp(kx, ky) * g * Math.SQRT2 * 0.5;
    re[y * n + x] = a * Math.cos(2 * Math.PI * v);
    im[y * n + x] = a * Math.sin(2 * Math.PI * v);
  }
  const lr = new Float64Array(n), li = new Float64Array(n);
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) {
    const idx = (k: number) => (pass === 0 ? i * n + k : k * n + i);
    for (let k = 0; k < n; k++) { lr[k] = re[idx(k)]!; li[k] = im[idx(k)]!; }
    ifft(lr, li, n);
    for (let k = 0; k < n; k++) { re[idx(k)] = lr[k]!; im[idx(k)] = li[k]!; }
  }
  return Float32Array.from(re);
}

function normalise(f: Float32Array): Float32Array {
  let m = 0, s = 0;
  for (const v of f) m += v;
  m /= f.length;
  for (const v of f) s += (v - m) ** 2;
  s = Math.sqrt(s / f.length) || 1;
  return f.map((v) => (v - m) / s);
}

/**
 * Tileable wave field, RGBA16F:
 * xy = surface slope (dh/dx, dh/dz) with total mean square 1, dominant travel along +x,
 * z = mean square slope so mipmapping preserves the filtered-out variance,
 * w = foam / gust noise in 0..1.
 */
export function buildWaveData(n = 256): Float32Array {
  // Short-crested wind ripples with broad directional spread.
  const h = spectral(n, 1337, (kx, ky) => {
    const k = Math.hypot(kx, ky);
    if (k < 4 || k > n / 3) return 0;
    const c = kx / k;
    const spread = 0.45 + 0.55 * Math.pow(Math.abs(c), 2);
    const band = 1 - Math.exp(-((k / 7) ** 4));
    const fall = Math.exp(-((k / 48) ** 2));
    return (spread * band * fall) / Math.pow(k, 1.85);
  });
  const noise = normalise(spectral(n, 99, (kx, ky) => {
    const k = Math.hypot(kx, ky);
    return k < 3 || k > n / 3 ? 0 : 1 / Math.pow(k, 1.1);
  }));
  // Lacy foam: ridges between scattered cells, modulated by the noise.
  const rnd = mulberry(7);
  const cells = 16, pts = Array.from({ length: cells * cells * 2 }, () => rnd());
  const lace = (x: number, y: number) => {
    let d1 = 9, d2 = 9;
    const u = (x / n) * cells, v = (y / n) * cells, cu = Math.floor(u), cv = Math.floor(v);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const id = (((cv + j + cells) % cells) * cells + ((cu + i + cells) % cells)) * 2;
      const d = Math.hypot(cu + i + pts[id]! - u, cv + j + pts[id + 1]! - v);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    return d2 - d1;
  };
  const out = new Float32Array(n * n * 4);
  // Sharpen crests a little.
  const hn = normalise(h).map((v) => v + 0.22 * v * v);
  let ms = 0;
  const at = (x: number, y: number) => hn[((y + n) % n) * n + ((x + n) % n)]!;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const sx = at(x + 1, y) - at(x - 1, y), sy = at(x, y + 1) - at(x, y - 1);
    out[(y * n + x) * 4] = sx; out[(y * n + x) * 4 + 1] = sy;
    ms += sx * sx + sy * sy;
  }
  const inv = 1 / Math.sqrt(ms / (n * n));
  for (let i = 0; i < n * n; i++) {
    const sx = out[i * 4]! * inv, sy = out[i * 4 + 1]! * inv;
    out[i * 4] = sx; out[i * 4 + 1] = sy; out[i * 4 + 2] = sx * sx + sy * sy;
    const e = 1 - Math.min(1, lace(i % n, Math.floor(i / n)) * 1.6);
    out[i * 4 + 3] = Math.min(1, Math.max(0, 0.5 + noise[i]! * 0.17 + (e - 0.45) * 0.15));
  }
  return out;
}

let cached: DataTexture | null = null;

export function waveTexture(): DataTexture {
  if (cached) return cached;
  const n = 256;
  const f = buildWaveData(n);
  const half = new Uint16Array(f.length);
  for (let i = 0; i < f.length; i++) half[i] = DataUtils.toHalfFloat(f[i]!);
  const t = new DataTexture(half, n, n, RGBAFormat, HalfFloatType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  t.name = 'water-waves';
  cached = t;
  return t;
}
