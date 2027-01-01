/**
 * Adaptive quality: device classification, startup selection and the dynamic-resolution controller.
 * The running instance is `ctx.services.get('perfAdaptive')`.
 *
 * URL: autoq=0|1, dynres=0|1, gpuprobe=0|1 (skip / force a fresh probe), gputimer=0, shed=0 (no second stage), quality=cinematic.
 */
import type { QualityTier } from '../../core/quality';
import type { GpuClass } from './classify';
import type { DynResStatus } from './controller';
import type { QualityChoice, QualitySource } from './settings';
import type { BudgetService } from './shed';

export * from './classify';
export * from './controller';
export * from './settings';
export * from './shed';
export { preselectQuality, selectStartupQuality, type Selection } from './select';

export interface AdaptiveState {
  tier: QualityTier;
  mode: 'auto' | 'manual';
  source: QualitySource;
  /** What the player picked ('auto' unless they chose a tier). */
  choice: QualityChoice;
  /** Tier automatic selection uses in this visit, once known. */
  autoTier: QualityTier | null;
  gpu: GpuClass | null;
  score: number | null;
  /** Why automatic selection is off for this session. */
  autoBlocked: string | null;
  dynres: boolean;
  /** Why dynamic resolution is unavailable for this session. */
  dynresBlocked: string | null;
  scale: number;
  minScale: number;
  status: DynResStatus | 'off';
  frameMs: number;
  cpuMs: number | null;
  gpuMs: number | null;
  scalePath: string | null;
  scaleChanges: number;
  /** Set when sustained low fps lowered the tier this session. */
  droppedFrom: QualityTier | null;
  /** Lower tier saved for the next visit. The running tier stays. */
  pendingTier: QualityTier | null;
  /** Level of the second stage, 0 = none. See `perfBudget`. */
  shed: number;
  /** The opt-in 30 fps preset is active, or picked while `reloading`. */
  cinematic: boolean;
  /** The page is about to reload into the tier the player picked. */
  reloading?: boolean;
  /** Picking another tier reloads the page. */
  reloads?: boolean;
  /** Multiplier applied by the tier's pixel cap, 1 = uncapped. */
  pixelCap: number;
}

export interface AdaptiveService {
  getState(): AdaptiveState;
  /** Choose a tier or 'auto'. Persisted for the next visit unless `persist` is false. */
  setQuality(choice: QualityChoice, persist?: boolean): void;
  setDynamicResolution(on: boolean, persist?: boolean): void;
  /** Switch the opt-in 30 fps cinematic preset. Never chosen automatically. */
  setCinematic(on: boolean, persist?: boolean): void;
  /** Tell the controller to disregard the next moments (loading bursts, cuts). */
  suspend(seconds?: number): void;
  /** Forget the cached detection and measure again. */
  redetect(): QualityTier | null;
  /** Fires on any change of tier, mode, toggle or scale. */
  onChange(fn: (s: AdaptiveState) => void): () => void;
}

declare module '../../core/world-types' {
  interface ServiceMap { perfAdaptive: AdaptiveService; perfBudget: BudgetService }
}
