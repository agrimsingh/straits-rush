/**
 * Per-tier limits (low, medium, high, ultra, cinematic). The studio ceilings are 350k/700k/1050k/1400k triangles,
 * but foliage cards stack several deep per pixel, so dense views are held well below them.
 */
export interface TierLimits {
  tris: number; draws: number; shadowTris: number; shadowDist: number; far: number;
  atlasMB: number; atlasCap: number; barkCap: number; impMB: number; impTile: number; texMB: number; lod0Trees: number;
  /** Scale on the catalog LOD ranges. */
  range: number;
}
export const LIMITS: TierLimits[] = [
  { tris: 150e3, draws: 32, shadowTris: 0, shadowDist: 0, far: 1800, atlasMB: 22, atlasCap: 1024, barkCap: 512, impMB: 16, impTile: 96, texMB: 42, lod0Trees: 8, range: 0.75 },
  { tris: 240e3, draws: 60, shadowTris: 80e3, shadowDist: 75, far: 2500, atlasMB: 56, atlasCap: 2048, barkCap: 1024, impMB: 56, impTile: 160, texMB: 84, lod0Trees: 12, range: 0.72 },
  { tris: 600e3, draws: 97, shadowTris: 180e3, shadowDist: 110, far: 3200, atlasMB: 110, atlasCap: 2048, barkCap: 1024, impMB: 100, impTile: 224, texMB: 180, lod0Trees: 36, range: 0.95 },
  { tris: 900e3, draws: 135, shadowTris: 260e3, shadowDist: 140, far: 3800, atlasMB: 180, atlasCap: 2048, barkCap: 2048, impMB: 150, impTile: 288, texMB: 300, lod0Trees: 56, range: 1.05 },
  { tris: 1300e3, draws: 194, shadowTris: 380e3, shadowDist: 180, far: 4500, atlasMB: 220, atlasCap: 2048, barkCap: 2048, impMB: 180, impTile: 320, texMB: 360, lod0Trees: 80, range: 1.05 },
];

/** Longest reach per tier, inside the last sun cascade (src/render/lighting/sun/index.ts). */
const RAISED_MAX = [0, 400, 450, 500, 550];
/** Extra caster triangles allowed from above, as a share of the tier's usual allowance. */
const RAISED_EXTRA = [0, 1.5, 0.6, 0.5, 0.5];

/** 0 for cameras near the ground, 1 from about 24 m up. */
export const elevation = (height: number) => (height > 10 ? Math.min(1, (height - 10) / 14) : 0);

/**
 * Shadow reach for a camera `height` metres above the ground. From above, tree shadows on open
 * ground are a large part of the view and lie further away, so the reach grows with height.
 */
export function raisedShadowReach(base: number, height: number, level: number) {
  const e = elevation(height);
  if (!base || e <= 0) return base;
  const k = e * e * (3 - 2 * e);
  return Math.min(Math.max(base, RAISED_MAX[level]), base + k * (180 + height * 1.5));
}

/** Multiplier on the caster allowance for a camera raised by `raised` (0..1). */
export const raisedShadowBudget = (raised: number, level: number) => 1 + RAISED_EXTRA[level] * raised;
