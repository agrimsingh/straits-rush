/** Phase alignment of engine loops: profiles of one firing cycle, compared by cross-correlation. */
import type { SampleRef } from '../bank';
import type { Pcm } from './dsp';

export const BINS = 64;

export interface Cycle {
  /** Loop bounds in source frames. */
  start: number;
  len: number;
  /** Whole firing cycles in the loop. */
  cycles: number;
  /** Normalised average cycle. */
  shape: Float32Array;
  /** Share of variance explained by the average cycle (0..1). */
  strength: number;
}

export function loopBounds(ref: SampleRef, pcm: { sr: number; length: number }): [number, number] {
  let a = Math.round((ref.loopStart ?? 0) * pcm.sr);
  let len = ref.loopEnd !== undefined ? Math.round((ref.loopEnd - (ref.loopStart ?? 0)) * pcm.sr) : 0;
  if (len <= 0 || a + len > pcm.length) {
    if (len > 0 && len <= pcm.length) a = Math.max(0, Math.min(a, pcm.length - len));
    else { a = 0; len = pcm.length; }
  }
  return [a, len];
}

/** Fold the loop onto its firing period. Null when the loop is not a whole number of cycles. */
export function cycleOf(pcm: Pcm, ref: SampleRef, hz: number): Cycle | null {
  const [start, len] = loopBounds(ref, pcm);
  const exact = (len / pcm.sr) * hz, cycles = Math.round(exact);
  if (cycles < 1 || Math.abs(exact - cycles) > 0.08) return null;
  const shape = new Float32Array(BINS), cnt = new Float32Array(BINS);
  const src = pcm.ch[0], per = len / cycles, step = Math.max(1, Math.floor(per / (BINS * 4)));
  let tot = 0, n = 0, mean = 0;
  for (let i = 0; i < len; i += step) {
    const x = src[start + i], b = Math.floor(((i / per) % 1) * BINS) % BINS;
    shape[b] += x; cnt[b]++; tot += x * x; mean += x; n++;
  }
  mean /= n;
  let ex = 0;
  for (let b = 0; b < BINS; b++) { shape[b] = shape[b] / Math.max(1, cnt[b]) - mean; ex += shape[b] * shape[b]; }
  ex /= BINS;
  const norm = Math.sqrt(ex) || 1;
  for (let b = 0; b < BINS; b++) shape[b] /= norm;
  return { start, len, cycles, shape, strength: Math.min(1, ex / Math.max(1, tot / n - mean * mean)) };
}

/** Phase shift (cycles) to add to `b` so it lines up with `a`, and the resulting correlation. */
export function align(a: Float32Array, b: Float32Array): { shift: number; corr: number } {
  let best = 0, corr = -2;
  for (let s = 0; s < BINS; s++) {
    let c = 0;
    for (let i = 0; i < BINS; i++) c += a[i] * b[(i + s) % BINS];
    if (c > corr) { corr = c; best = s; }
  }
  return { shift: best / BINS, corr: corr / BINS };
}

export function shifted(a: Float32Array, shift: number): Float32Array {
  const s = Math.round(shift * BINS), o = new Float32Array(BINS);
  for (let i = 0; i < BINS; i++) o[i] = a[(i + s) % BINS];
  return o;
}

/**
 * Gains for mixing x (weight 1-t) and y (t) at constant power given their correlation.
 */
export function mixGains(t: number, corr: number): [number, number] {
  const c = Math.max(0, Math.min(1, corr));
  const x = Math.cos(t * Math.PI * 0.5), y = Math.sin(t * Math.PI * 0.5);
  const k = 1 / Math.sqrt(1 + 2 * c * x * y);
  return [x * k, y * k];
}

/** Confine a 0..1 crossfade to the central `width` of the span. */
export function narrow(t: number, width: number) {
  const u = Math.max(0, Math.min(1, (t - 0.5) / width + 0.5));
  return u * u * (3 - 2 * u);
}
