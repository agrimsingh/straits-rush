import type { QualityTier, WaterBodyDesc } from '../lighting/shared';

export type WaterKind = WaterBodyDesc['kind'];
export const WATER_KINDS: readonly WaterKind[] = ['bay', 'river', 'sea', 'canal', 'pond'];

export interface WaterProfile {
  /** Effective diffuse albedo of the water column (upwelling scatter), linear. */
  scatter: [number, number, number];
  /** Multiplier on wind-driven slope. Sheltered water sees less fetch. */
  roughness: number;
  /** 0..1 clarity: how far the lighter near-shore tint reaches and how bright churn looks. */
  clarity: number;
  /** 0..1 amount of lapping foam at the shore. */
  shoreFoam: number;
  /** Default flow speed in m/s when a flow direction is given without magnitude. */
  flowSpeed: number;
}

export const PROFILES: Record<WaterKind, WaterProfile> = {
  // Marina Reservoir: freshwater, mildly turbid, green-grey.
  bay: { scatter: [0.1, 0.112, 0.06], roughness: 0.95, clarity: 0.35, shoreFoam: 0.18, flowSpeed: 0.1 },
  // Singapore River: dark, murky grey-olive, slow drift toward the bay.
  river: { scatter: [0.068, 0.062, 0.034], roughness: 0.62, clarity: 0.25, shoreFoam: 0.08, flowSpeed: 0.35 },
  // Singapore Strait: greener-blue grey, more open fetch.
  sea: { scatter: [0.05, 0.1, 0.105], roughness: 1.15, clarity: 0.8, shoreFoam: 0.85, flowSpeed: 0.2 },
  canal: { scatter: [0.08, 0.088, 0.055], roughness: 0.5, clarity: 0.2, shoreFoam: 0.05, flowSpeed: 0.5 },
  pond: { scatter: [0.05, 0.07, 0.04], roughness: 0.42, clarity: 0.3, shoreFoam: 0.03, flowSpeed: 0 },
};

/** Map a geo `water.json` kind to a shader kind. */
export function waterKindFromGeo(kind: string): WaterKind {
  switch (kind) {
    case 'sea': case 'ocean': case 'strait': return 'sea';
    case 'river': case 'stream': case 'riverbank': return 'river';
    case 'canal': case 'drain': case 'ditch': return 'canal';
    case 'bay': case 'reservoir': case 'harbour': case 'basin': return 'bay';
    default: return 'pond';
  }
}

export interface TierSettings {
  /** Reflection resolution relative to the drawing buffer; 0 disables the planar pass. */
  reflectionScale: number;
  /** Render the reflection every n-th frame. */
  reflectionInterval: number;
  msaa: number;
  /** Objects whose projected radius is below this fraction of view height are skipped. */
  cullSize: number;
  layers: number;
  wakeRes: number;
  wakeSpan: number;
  maxWakes: number;
  shadows: boolean;
}

export const TIERS: Record<QualityTier, TierSettings> = {
  low: { reflectionScale: 0, reflectionInterval: 1, msaa: 0, cullSize: 1, layers: 2, wakeRes: 256, wakeSpan: 96, maxWakes: 6, shadows: false },
  medium: { reflectionScale: 0.33, reflectionInterval: 2, msaa: 0, cullSize: 0.01, layers: 3, wakeRes: 512, wakeSpan: 128, maxWakes: 12, shadows: true },
  high: { reflectionScale: 0.4, reflectionInterval: 1, msaa: 0, cullSize: 0.006, layers: 4, wakeRes: 512, wakeSpan: 160, maxWakes: 16, shadows: true },
  ultra: { reflectionScale: 0.5, reflectionInterval: 1, msaa: 4, cullSize: 0.003, layers: 4, wakeRes: 1024, wakeSpan: 160, maxWakes: 16, shadows: true },
};
