import type { Image } from '../lib/png';
import { luma } from './heuristics';

export interface Comparison {
  /** Mean absolute channel error, 0..255. */ meanError: number;
  /** Fraction of pixels whose largest channel error exceeds the pixel threshold. */ changed: number;
  /** Mean structural similarity of luma over 8x8 windows, 0..1. */ ssim: number;
  diff: Image;
}
export interface RegressLimits { maxError: number; maxChanged: number; minSsim: number }
export const DEFAULT_LIMITS: RegressLimits = { maxError: 4, maxChanged: 0.02, minSsim: 0.95 };

/** Bilinear resize. */
export function resize(img: Image, w: number, h: number): Image {
  if (img.width === w && img.height === h) return img;
  const data = new Uint8Array(w * h * 4), s = img.data;
  for (let y = 0; y < h; y++) {
    const fy = Math.max(0, Math.min(img.height - 1, ((y + 0.5) * img.height) / h - 0.5)), y0 = Math.floor(fy), y1 = Math.min(img.height - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.max(0, Math.min(img.width - 1, ((x + 0.5) * img.width) / w - 0.5)), x0 = Math.floor(fx), x1 = Math.min(img.width - 1, x0 + 1), tx = fx - x0;
      for (let c = 0; c < 3; c++) {
        const a = s[(y0 * img.width + x0) * 4 + c] * (1 - tx) + s[(y0 * img.width + x1) * 4 + c] * tx;
        const b = s[(y1 * img.width + x0) * 4 + c] * (1 - tx) + s[(y1 * img.width + x1) * 4 + c] * tx;
        data[(y * w + x) * 4 + c] = Math.round(a * (1 - ty) + b * ty);
      }
      data[(y * w + x) * 4 + 3] = 255;
    }
  }
  return { width: w, height: h, data };
}

export function ssim(a: Float32Array, b: Float32Array, w: number, h: number, win = 8): number {
  const C1 = 6.5025, C2 = 58.5225, W = Math.min(win, w, h), step = Math.max(1, W >> 1), N = W * W;
  let total = 0, count = 0;
  for (let y = 0; y + W <= h; y += step) for (let x = 0; x + W <= w; x += step) {
    let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const p = (y + j) * w + x + i, u = a[p], v = b[p];
      sa += u; sb += v; saa += u * u; sbb += v * v; sab += u * v;
    }
    const ma = sa / N, mb = sb / N, va = saa / N - ma * ma, vb = sbb / N - mb * mb, cov = sab / N - ma * mb;
    total += ((2 * ma * mb + C1) * (2 * cov + C2)) / ((ma * ma + mb * mb + C1) * (va + vb + C2));
    count++;
  }
  return count ? total / count : 1;
}

export function compareFrames(base: Image, cur: Image, pixelThreshold = 24): Comparison {
  const { width: w, height: h } = cur, b = resize(base, w, h), n = w * h;
  const diff = new Uint8Array(n * 4);
  let sum = 0, changed = 0;
  for (let i = 0; i < n; i++) {
    const p = i * 4;
    const dr = Math.abs(b.data[p] - cur.data[p]), dg = Math.abs(b.data[p + 1] - cur.data[p + 1]), db = Math.abs(b.data[p + 2] - cur.data[p + 2]);
    sum += dr + dg + db;
    const d = Math.max(dr, dg, db);
    if (d > pixelThreshold) {
      changed++;
      const t = Math.min(1, d / 128);
      diff[p] = 255; diff[p + 1] = Math.round(40 + 215 * Math.max(0, t - 0.3) / 0.7); diff[p + 2] = Math.round(160 * (1 - t));
    } else {
      const g = (cur.data[p + 1] >> 2) + 10; diff[p] = g; diff[p + 1] = g; diff[p + 2] = g;
    }
    diff[p + 3] = 255;
  }
  // SSIM on a half-size copy for large frames tolerates sub-pixel noise.
  const k = w > 800 ? 2 : 1;
  const A = k > 1 ? resize(b, w >> 1, h >> 1) : b, B = k > 1 ? resize(cur, w >> 1, h >> 1) : cur;
  return { meanError: sum / (n * 3), changed: changed / n, ssim: ssim(luma(A), luma(B), A.width, A.height), diff: { width: w, height: h, data: diff } };
}

export function regressions(c: Omit<Comparison, 'diff'>, l: RegressLimits): string[] {
  const r: string[] = [];
  if (c.meanError > l.maxError) r.push(`mean error ${c.meanError.toFixed(2)} > ${l.maxError}`);
  if (c.changed > l.maxChanged) r.push(`changed ${(c.changed * 100).toFixed(2)}% > ${(l.maxChanged * 100).toFixed(2)}%`);
  if (c.ssim < l.minSsim) r.push(`SSIM ${c.ssim.toFixed(3)} < ${l.minSsim}`);
  return r;
}
