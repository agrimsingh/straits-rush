import { QUALITY_PRESETS, type QualitySettings } from '../core/quality';
import { BUDGETS, isCinematic } from './budgets';

/**
 * Opt-in preset: `ultra` plus richer limits, paced at 30 fps. Systems see `tier: 'ultra'` and
 * `custom.cinematic === true`, and read their limits with `budgetTier(ctx.quality)`.
 * Enable with `?quality=cinematic`.
 */
export function cinematicSettings(): QualitySettings {
  const q = structuredClone(QUALITY_PRESETS.ultra), c = BUDGETS.cinematic;
  return {
    ...q, targetFps: c.fps, distanceScale: q.distanceScale * 1.35, streamRadius: 1400, streamBudgetMs: 6, memoryBudgetMB: 4096,
    density: { traffic: 1.5, crowds: 1.5, vegetation: 1.5, fx: 1.5, props: 1.5 },
    custom: { ...q.custom, cinematic: true },
  };
}

export const wantsCinematic = (raw: URLSearchParams): boolean => raw.get('quality') === 'cinematic' || ['1', 'true', 'on'].includes(raw.get('cinematic') ?? '');

/** Switch live settings in place. Call before the systems that read them initialise. */
export function applyCinematic(q: QualitySettings): void { Object.assign(q, cinematicSettings()); }

/** Even frame pacing for presets below 60 fps. */
export class FramePacer {
  private due = 0;
  /** False when this display refresh should be skipped. */
  ready(now: number, q: Pick<QualitySettings, 'custom' | 'targetFps'>): boolean {
    if (!isCinematic(q)) return true;
    const step = 1000 / q.targetFps;
    if (now < this.due - 4) return false;
    this.due = now - this.due > step ? now + step : this.due + step;
    return true;
  }
}
