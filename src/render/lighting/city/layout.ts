import { PROFILE } from './presets';
import type { Profile, ResolvedLight } from './presets';
import { packThrow } from './throw';

/** Data texture: RGBA32F, indexed by texel number. */
export const DATA_W = 512;
/**
 * Per light, four texels. Index 0 terminates a list.
 *  0 pos.xyz, 1/r² (negative for outdoor fittings)
 *  1 rgb, softening d²
 *  2 emission axis, cone start
 *  3 1/cone width, floor, amplitude, profile
 */
export const MAX_LIGHTS = 2048;
export const STRIDE = 4;
export const MOVING_BASE = 1;
export const MOVING_SLOTS = 47;
export const STREAK_BASE = MOVING_BASE + MOVING_SLOTS;
export const STREAK_SLOTS = 80;
export const STATIC_BASE = STREAK_BASE + STREAK_SLOTS;
export const GRID_N = 128;
/** Two texels of 8 indices per cell. */
export const CELL_CAP = 16;
export const GRID_ROW = (MAX_LIGHTS * STRIDE) / DATA_W;
export const BIN_ROW = GRID_ROW + (GRID_N * GRID_N * 2) / DATA_W;
export const BINS = 128;
export const BIN_CAP = 8;
export const DATA_H = BIN_ROW + 1;

/** Softening radius as a fraction of reach; attenuation is 1 / (d² + s²). Mirrors glsl.ts. */
export const SOFT = [0.15, 0.6, 0.3, 0.4, 0.3, 0.2, 0.15, 0.15];
/** Range / reach ratio the profiles assume; softening derives from range. */
export const SOFT_R = SOFT.map((s) => (s * 0.3) ** 2);

/** Irradiance below which a light's contribution is dropped. It fades in up to twice this. */
export const CUTOFF = 0.012;

export function sstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Mirrors srCityShape. c = cosine between straight down and the emission direction. */
export function axial(profile: Profile, c: number): number {
  if (profile === PROFILE.road) return 0.03 + sstep(0.12, 0.5, c) * (0.97 + 0.5 * (1 - c));
  if (profile === PROFILE.down) return 0.16 + 0.84 * sstep(-0.4, 0.6, c);
  return 1;
}

export function falloff(profile: Profile, range: number, d2: number): number {
  const r2 = range * range;
  const q = d2 / r2;
  if (q >= 1) return 0;
  const w = 1 - q * q;
  return (w * w) / (d2 + SOFT_R[profile]! * r2);
}

/** Emission toward a receiver. (lx, ly, lz) points from the receiver to the light. Mirrors srCityBeam. */
export function beam(l: ResolvedLight, lx: number, ly: number, lz: number): number {
  if (l.profile < PROFILE.spot) return axial(l.profile, ly);
  const w = -(lx * l.dx + ly * l.dy + lz * l.dz), co = l.cosOuter;
  if (l.profile === PROFILE.spot) return sstep(co, co + (1 - co) * 0.65, w);
  if (w <= 0) return 0;
  const sn = Math.hypot(l.dz, l.dx) || 1, sx = -l.dz / sn, sz = l.dx / sn;
  const ux = -sz * l.dy, uy = sz * l.dx - sx * l.dz, uz = sx * l.dy;
  const v = -(lx * ux + ly * uy + lz * uz);
  const u = -(lx * sx + lz * sz) / (w * 0.5 + 0.15);
  return Math.exp(-u * u * 1.5) * sstep(0, 0.6, w) * (1 - sstep(0, 0.35, v));
}

const peak = (l: ResolvedLight) => l.intensity * Math.max(l.r, l.g, l.b) * (l.profile === PROFILE.road ? 1.25 : 1);

/** Distance beyond which the light stays under CUTOFF. */
export function reachOf(l: ResolvedLight, range: number): number {
  const lim = CUTOFF / Math.max(peak(l), 1e-6);
  if (falloff(l.profile, range, (range * 0.98) ** 2) >= lim) return range;
  let lo = 0, hi = range;
  for (let i = 0; i < 12; i++) {
    const m = (lo + hi) / 2;
    if (falloff(l.profile, range, m * m) >= lim) lo = m; else hi = m;
  }
  return hi;
}

export function writeLight(buf: Float32Array, i: number, l: ResolvedLight, gain: number, scale = 1): void {
  const o = i * STRIDE * 4;
  const k = l.intensity * gain;
  const r = Math.max(0.01, l.range * scale), r2 = r * r;
  const p = l.profile, co = l.cosOuter;
  // Negative marks an outdoor fitting, which enclosed surfaces ignore.
  buf[o] = l.x; buf[o + 1] = l.y; buf[o + 2] = l.z; buf[o + 3] = (l.outdoor ? -1 : 1) / r2;
  buf[o + 4] = l.r * k; buf[o + 5] = l.g * k; buf[o + 6] = l.b * k; buf[o + 7] = SOFT_R[p]! * r2;
  let c0 = -2, width = 1, floor = 1, amp = 0;
  if (p === PROFILE.road) { c0 = 0.12; width = 0.38; floor = 0.03; amp = 0.97; }
  else if (p === PROFILE.down) { c0 = -0.4; width = 1; floor = 0.16; amp = 0.84; }
  else if (p === PROFILE.spot) { c0 = co; width = (1 - co) * 0.65; floor = 0; amp = 1; }
  else if (p === PROFILE.beam) { c0 = co; width = (1 - co) * 0.95; floor = 0; amp = 1; }
  const dir = p >= PROFILE.spot;
  buf[o + 8] = dir ? l.dx : 0; buf[o + 9] = dir ? l.dy : -1; buf[o + 10] = dir ? l.dz : 0; buf[o + 11] = c0;
  buf[o + 12] = 1 / width; buf[o + 13] = floor; buf[o + 14] = amp; buf[o + 15] = p;
  if (l.roadThrow && p === PROFILE.road) packThrow(buf, o, l.roadThrow);
}
