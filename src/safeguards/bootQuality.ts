import type { GameParams } from '../core/params';
import { QUALITY_PRESETS, type QualitySettings } from '../core/quality';
import { preselectQuality } from '../perf/adaptive/select';
import { cinematicSettings, wantsCinematic } from '../perf/cinematic';

/** Settings chosen before the renderer exists, so every system's `enabled()` sees the real tier. */
export function bootQuality(p: GameParams): QualitySettings {
  if (wantsCinematic(p.raw)) return cinematicSettings();
  return structuredClone(QUALITY_PRESETS[p.quality ?? preselectQuality(p) ?? 'medium']);
}
