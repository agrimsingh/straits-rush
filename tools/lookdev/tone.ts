// Exposure and colour statistics used to compare renders with photographs.
import type { Image } from '../eval/lib/png';
import { resize } from '../eval/match/imaging';

export const TONE_SIZE = 384;

export const METRICS = {
  p5: 'shadow level (5th percentile luma, 0-255)',
  p50: 'midtone level (median luma)',
  p95: 'highlight level (95th percentile luma)',
  p99: 'peak highlights (99th percentile luma)',
  contrast: 'global contrast (luma standard deviation)',
  local: 'local contrast (mean luma deviation from a ~6% wide blur)',
  chroma: 'colourfulness (mean CIELAB chroma)',
  chroma95: 'strongest colours (95th percentile chroma)',
  warmth: 'white balance (mean CIELAB b*, + warm, - cool)',
  tint: 'tint (mean CIELAB a*, + magenta, - green)',
} as const;
export type Metric = keyof typeof METRICS;
export type Tone = Record<Metric, number>;
/** [10th, 50th, 90th] percentile across photographs. */
export type Band = [number, number, number];
export interface Target { n: number; label: string; bands: Record<Metric, Band> }
export const KEYS = Object.keys(METRICS) as Metric[];

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
const r1 = (x: number) => Math.round(x * 10) / 10;

export function quantile(sorted: ArrayLike<number>, q: number) {
  const x = (sorted.length - 1) * q, i = Math.floor(x), j = Math.min(sorted.length - 1, i + 1);
  return sorted[i] + (sorted[j] - sorted[i]) * (x - i);
}

function box(g: Float32Array, w: number, h: number, r: number) {
  const pass = (src: Float32Array, n: number, lines: number, st: number, ls: number) => {
    const o = new Float32Array(src.length);
    for (let l = 0; l < lines; l++) {
      const at = (i: number) => src[l * ls + Math.max(0, Math.min(n - 1, i)) * st];
      let acc = 0;
      for (let i = -r; i <= r; i++) acc += at(i);
      for (let i = 0; i < n; i++) { o[l * ls + i * st] = acc / (2 * r + 1); acc += at(i + r + 1) - at(i - r); }
    }
    return o;
  };
  return pass(pass(g, w, h, 1, w), h, w, w, 1);
}

export function measure(src: Image): Tone {
  const k = TONE_SIZE / Math.max(src.width, src.height);
  const img = k < 1 ? resize(src, Math.max(1, Math.round(src.width * k)), Math.max(1, Math.round(src.height * k))) : src;
  const { width: w, height: h, data: d } = img, n = w * h;
  const g = new Float32Array(n), c = new Float32Array(n);
  let s = 0, s2 = 0, sc = 0, sa = 0, sb = 0;
  for (let i = 0; i < n; i++) {
    const R = d[i * 4], G = d[i * 4 + 1], B = d[i * 4 + 2], y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
    g[i] = y; s += y; s2 += y * y;
    const r = LIN[R], gg = LIN[G], b = LIN[B];
    const X = f((0.4124 * r + 0.3576 * gg + 0.1805 * b) / 0.95047), Y = f(0.2126 * r + 0.7152 * gg + 0.0722 * b), Z = f((0.0193 * r + 0.1192 * gg + 0.9505 * b) / 1.08883);
    const A = 500 * (X - Y), Bb = 200 * (Y - Z);
    c[i] = Math.hypot(A, Bb); sc += c[i]; sa += A; sb += Bb;
  }
  const bl = box(g, w, h, Math.max(1, Math.round(Math.max(w, h) * 0.03)));
  let loc = 0;
  for (let i = 0; i < n; i++) loc += Math.abs(g[i] - bl[i]);
  g.sort(); c.sort();
  return { p5: r1(quantile(g, 0.05)), p50: r1(quantile(g, 0.5)), p95: r1(quantile(g, 0.95)), p99: r1(quantile(g, 0.99)),
    contrast: r1(Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2))), local: r1(loc / n), chroma: r1(sc / n), chroma95: r1(quantile(c, 0.95)), warmth: r1(sb / n), tint: r1(sa / n) };
}

export function bands(all: Tone[]): Record<Metric, Band> {
  return Object.fromEntries(KEYS.map((k) => { const v = all.map((t) => t[k]).sort((a, b) => a - b); return [k, [0.1, 0.5, 0.9].map((q) => r1(quantile(v, q)))]; })) as Record<Metric, Band>;
}

export interface Miss { metric: Metric; value: number; band: Band; side: 'low' | 'high' }
export const check = (t: Tone, target: Target): Miss[] => KEYS.flatMap((metric): Miss[] => {
  const band = target.bands[metric], value = t[metric];
  return value < band[0] ? [{ metric, value, band, side: 'low' as const }] : value > band[2] ? [{ metric, value, band, side: 'high' as const }] : [];
});
export const describe = (m: Miss) => `${m.metric} ${m.value} ${m.side} (${m.band[0]}-${m.band[2]})`;

/** Outdoor scene class for an hour of the day. */
export const sceneAt = (hour: number) => (hour >= 7.5 && hour < 18.75 ? 'day-street' : hour >= 18.75 && hour < 19.6 ? 'dusk' : hour >= 6.5 && hour < 7.5 ? 'dusk' : 'night-street');
