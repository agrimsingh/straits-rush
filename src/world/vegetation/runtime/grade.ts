/**
 * Adaptation to what each atlas and model already carries. Builders grade their albedo and bake
 * occlusion differently, so the shared lighting meets each of them partway.
 */
import type { AtlasManifest } from '../core/model';

type RGB = [number, number, number];
const lum = (c: readonly number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const isGreen = (c: readonly number[] | undefined): c is RGB => !!c && c.length >= 3 && c[1] > 0 && c[1] > c[0] * 1.08 && c[1] > c[2] * 1.25;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Linear albedo of mature leaves that the lighting below is tuned for. */
export const LEAF_TARGET: RGB = [0.051, 0.068, 0.035];
/** Share of the gap to the target that is closed; the rest keeps each family's character. */
const PULL = 0.65, PULL_VALUE = 0.4;
export const GRADE_LAYERS = 32;
/** Foliage atlases each of the two arrays can hold. */
export const MAX_LAYERS = GRADE_LAYERS / 2;
/** Foliage layers from here on live in the separate array for atlases above 2048. */
export const BIG_LAYER = 128;

/** Mean albedo of the green leaves in an atlas, leaving flowers out where per-cell means exist. */
export function leafMean(m: AtlasManifest): RGB | null {
  const stats = (m as AtlasManifest & { cellStats?: Record<string, { cover?: number; mean?: number[] }> }).cellStats;
  const acc: RGB = [0, 0, 0];
  let w = 0;
  if (stats && typeof stats === 'object') for (const [k, s] of Object.entries(stats)) {
    const r = m.cells?.[k]?.rect;
    if (!r || !isGreen(s?.mean)) continue;
    const a = Math.abs((r[2] - r[0]) * (r[3] - r[1])) * (s.cover ?? 0.5);
    if (!(a > 0)) continue;
    for (let i = 0; i < 3; i++) acc[i] += s.mean[i] * a;
    w += a;
  }
  if (w > 0) return [acc[0] / w, acc[1] / w, acc[2] / w];
  return isGreen(m.meanAlbedo) ? m.meanAlbedo : null;
}

/** Per-channel multiplier that moves an atlas's leaves toward the target. */
export function leafGrade(m: AtlasManifest | undefined): RGB {
  const c = m && m.kind === 'foliage' ? leafMean(m) : null;
  if (!c) return [1, 1, 1];
  const l = lum(c), k = clamp(Math.pow(lum(LEAF_TARGET) / l, PULL_VALUE), 0.85, 1.2);
  const t = lum(LEAF_TARGET);
  return [0, 1, 2].map((i) => k * clamp(Math.pow((LEAF_TARGET[i] / t) / Math.max(c[i] / l, 1e-3), PULL), 0.75, 1.35)) as RGB;
}

export function gradeTable(grades: RGB[] = []) {
  const t = new Float32Array(GRADE_LAYERS * 3).fill(1);
  grades.slice(0, GRADE_LAYERS).forEach((g, i) => { if (g) t.set(g, i * 3); });
  return t;
}

/** 1 on green leaves, 0 on petals and dead foliage. */
export const GREEN_GLSL = /* glsl */ `
float vegGreen(vec3 c) {
  float g = max(c.g, 1e-4);
  return smoothstep(0.95, 1.1, g / max(c.r, 1e-4)) * smoothstep(1.1, 1.4, g / max(c.b, 1e-4));
}
`;

/** Canonical range of baked visibility that the shader expects. */
export const VIS_LO = 0.3, VIS_HI = 0.8;

/**
 * Mapping from one model's baked visibility to the canonical range, so a crown whose values sit
 * high or low still shows its inner-to-outer gradient. Models with little spread are left alone.
 */
export function visRemap(hist: ArrayLike<number>, n: number): ((v: number) => number) | null {
  if (n < 16) return null;
  const q = (f: number) => { let s = 0; for (let i = 0; i < 256; i++) { s += hist[i]; if (s >= f * n) return i / 255; } return 1; };
  const lo = q(0.05), hi = q(0.95);
  if (hi - lo < 0.12) return null;
  const a = VIS_LO + (lo - VIS_LO) * 0.85, span = Math.max(VIS_HI + (hi - VIS_HI) * 0.85 - a, 0.25);
  return (v) => clamp(VIS_LO + ((v - a) / span) * (VIS_HI - VIS_LO), 0, 1);
}
