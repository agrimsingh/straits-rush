export type QualityTier = 'low' | 'medium' | 'high' | 'ultra';
export const QUALITY_TIERS: QualityTier[] = ['low', 'medium', 'high', 'ultra'];

/** Budgets each system should respect. Teams may read extra keys via `custom`. */
export interface QualitySettings {
  tier: QualityTier;
  /** 0 low .. 3 ultra, handy for scaling. */
  level: number;
  pixelRatio: number;
  /** Multiplier on draw and LOD distances. */
  distanceScale: number;
  /** Radius in metres for near tiles. */
  streamRadius: number;
  farRadius: number;
  shadowMapSize: number;
  shadows: boolean;
  reflections: boolean;
  postProcessing: boolean;
  antialias: boolean;
  /** 0..1 density multipliers. */
  density: { traffic: number; crowds: number; vegetation: number; fx: number; props: number };
  maxTextureSize: number;
  anisotropy: number;
  /** Main-thread ms per frame for streaming integration. */
  streamBudgetMs: number;
  memoryBudgetMB: number;
  targetFps: number;
  custom: Record<string, number | boolean | string>;
}

const dens = (v: number) => ({ traffic: v, crowds: v, vegetation: v, fx: v, props: v });
const mk = (tier: QualityTier, level: number, o: Partial<QualitySettings>): QualitySettings => ({
  tier, level, pixelRatio: 1, distanceScale: 1, streamRadius: 700, farRadius: 4000, shadowMapSize: 2048,
  shadows: true, reflections: true, postProcessing: true, antialias: true, density: dens(1), maxTextureSize: 2048,
  anisotropy: 8, streamBudgetMs: 3, memoryBudgetMB: 1024, targetFps: 60, custom: {}, ...o,
});

export const QUALITY_PRESETS: Record<QualityTier, QualitySettings> = {
  low: mk('low', 0, { pixelRatio: 0.75, distanceScale: 0.6, streamRadius: 400, farRadius: 2500, shadowMapSize: 1024, shadows: false, reflections: false, postProcessing: false, antialias: false, density: dens(0.35), maxTextureSize: 512, anisotropy: 2, memoryBudgetMB: 512 }),
  medium: mk('medium', 1, { pixelRatio: 1, distanceScale: 0.85, streamRadius: 600, farRadius: 3500, shadowMapSize: 2048, density: dens(0.7), maxTextureSize: 1024, anisotropy: 4, memoryBudgetMB: 768 }),
  high: mk('high', 2, { pixelRatio: 1.25, distanceScale: 1, streamRadius: 800, farRadius: 4500, memoryBudgetMB: 2000 }),
  ultra: mk('ultra', 3, { pixelRatio: 2, distanceScale: 1.4, streamRadius: 1100, farRadius: 6000, shadowMapSize: 4096, density: dens(1.25), maxTextureSize: 4096, anisotropy: 16, streamBudgetMs: 4, memoryBudgetMB: 3500 }),
};
