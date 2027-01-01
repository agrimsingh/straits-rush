/** Applies a tier the player picked by reloading the page, since switching live recompiles the city's shaders at once. */
import type { GameParams } from '../../core/params';
import { evaluationGate, type KeyValueStore } from './settings';

/** Time for the player to finish stepping through the options. */
export const RELOAD_DELAY_MS = 1500;
const PROBE_KEY = 'straits-rush.perf.reload';

type Params = Pick<GameParams, 'raw' | 'manual' | 'cam' | 'view' | 'sandbox' | 'quality' | 'menu'>;

/** Only ordinary play, where the next page load will read the saved choice. */
export function mayReload(p: Params, active: boolean, automated: boolean, store: KeyValueStore | null): boolean {
  if (!active || automated || !store || evaluationGate(p)) return false;
  if (p.quality || ['quality', 'cinematic', 'demo', 'screen', 'standalone'].some((k) => p.raw.has(k))) return false;
  // The UI keeps settings in memory on other routes.
  if (!p.menu) return false;
  try { store.setItem(PROBE_KEY, '1'); const ok = store.getItem(PROBE_KEY) === '1'; store.removeItem(PROBE_KEY); return ok; } catch { return false; }
}

/** Runs the latest request once requests stop arriving. */
export class ReloadLater {
  private timer: ReturnType<typeof setTimeout> | null = null;
  constructor(private run: () => void, private ms = RELOAD_DELAY_MS) {}
  get waiting() { return this.timer !== null; }
  ask() { this.cancel(); this.timer = setTimeout(() => { this.timer = null; this.run(); }, this.ms); }
  cancel() { if (this.timer !== null) clearTimeout(this.timer); this.timer = null; }
}
