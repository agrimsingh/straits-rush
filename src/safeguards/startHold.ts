/** Keeps a race from running before the player has it. */
import type { GameParams } from '../core/params';
import { evaluationGate } from '../perf/adaptive/settings';

export const START_HOLD = {
  /** Frames are always held this long while a race starts. */
  baseMs: 20000,
  /** Past that, they stay held while the current step is younger than this. */
  stepMs: 8000,
  /** Frames resume by this time whatever happens. */
  maxMs: 40000,
};

type GateParams = Pick<GameParams, 'raw' | 'manual' | 'cam' | 'view' | 'sandbox'>;
const automated = () => typeof navigator !== 'undefined' && (navigator.webdriver === true || /HeadlessChrome/.test(navigator.userAgent ?? ''));

/** Live play only. `?startHold=1` forces it on and `?startHold=0` turns it off. */
export function wantsStartHold(p: GateParams | undefined, auto = automated()): boolean {
  const q = p?.raw;
  if (!p || !q) return false;
  const f = q.get('startHold');
  if (f !== null) return !['0', 'false', 'off', 'no'].includes(f.toLowerCase());
  if (auto || evaluationGate(p) || ['perf', 'capture', 'standalone', 'cinematic'].some((k) => q.has(k))) return false;
  return q.get('quality') !== 'cinematic';
}

/** Decides how long frames stay held during a race start. */
export class StartValve {
  private from = -1;
  private since = 0;
  private step = '';
  constructor(public on = false, private o = START_HOLD) {}

  begin(on = this.on) { this.on = on; this.from = -1; this.since = 0; this.step = ''; }

  /** True while frames should wait. `step` names the work in progress. */
  holds(now: number, step: string): boolean {
    if (this.from < 0) { this.from = this.since = now; this.step = step; }
    else if (step !== this.step) { this.step = step; this.since = now; }
    const t = now - this.from;
    if (t < this.o.baseMs) return true;
    return this.on && t < this.o.maxMs && now - this.since < this.o.stepMs;
  }
}

interface HoldRace { sim: { status: { phase: string }; config?: { mode?: string }; services?: Record<string, any> } }

/**
 * Pause a started race while the scene settles behind the loading screen.
 * Open free roam keeps running: nothing is at stake there, and its markers, jetties and moored boat
 * only appear while the clock runs. An errand started with it is held so its countdown survives.
 */
export function holdForSettle(g: { pause(p: boolean): void }, race: HoldRace | null | undefined, on: boolean) {
  if (!race) return;
  const { status, config, services } = race.sim;
  if (status.phase === 'countdown') { g.pause(true); return; }
  if (!on) return;
  const roam = config?.mode === 'freeroam' || config?.mode === 'lepak_cruise';
  if (!roam || services?.freeroam?.active) g.pause(true);
}
