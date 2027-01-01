/** Pure dynamic-resolution controller. Feed one sample per frame; read `scale`. */
import { BUDGETS, tierBudget, type BudgetTier } from '../budgets';

export interface DynResConfig {
  minScale: number;
  maxScale: number;
  step: number;
  targetMs: number;
  /** Evaluation window length. */
  windowS: number;
  /** Frame time / target above which the frame path considers a window slow. */
  downRatio: number;
  /** Frame time / target below which a window counts as healthy. */
  upRatio: number;
  /** GPU time / target that triggers a reduction. */
  gpuDown: number;
  /** Predicted GPU time / target at the next step up must be below this. */
  gpuUp: number;
  downDelayS: number;
  upDelayS: number;
  /** Up delay multiplier when headroom is invisible (vsync, no GPU timer). */
  blindUpFactor: number;
  /** Ignored time after a scale change. */
  settleS: number;
  /** Ignored time after loading, a tier change or start. */
  graceS: number;
  maxUpDelayS: number;
  /** Share of GPU cost assumed pixel bound before it is measured. */
  pixelShare: number;
  /** Main-thread time / frame time that marks a slow window CPU bound. */
  cpuRatio: number;
  dropRatio: number;
  dropDelayS: number;
  /** Levels of non-pixel cost shedding used once resolution is exhausted. 0 disables. */
  shedLevels: number;
  /** Share of frame cost one shed level is assumed to save. */
  shedGain: number;
  /** GPU time / target below which, sustained for `raiseDelayS` at full scale, a higher tier is advised. */
  raiseRatio: number;
  raiseDelayS: number;
  /** Seconds after `beginRace` in which the controller settles faster. 0 disables. */
  openingS: number;
}

export const DEFAULT_DYNRES: DynResConfig = {
  minScale: 0.7, maxScale: 1, step: 0.05, targetMs: 1000 / 60, windowS: 0.5,
  downRatio: 1.08, upRatio: 1.045, gpuDown: 1.03, gpuUp: 0.88,
  downDelayS: 1, upDelayS: 4, blindUpFactor: 1.5, settleS: 0.6, graceS: 2.5, maxUpDelayS: 300,
  pixelShare: 0.55, cpuRatio: 0.8, dropRatio: 1.2, dropDelayS: 12, shedLevels: 0, shedGain: 0.15, raiseRatio: 0.5, raiseDelayS: 45, openingS: 0,
};

export function dynResForTier(tier: BudgetTier, targetFps = 60): DynResConfig {
  const fps = Number.isFinite(targetFps) && targetFps >= 20 ? targetFps : 60;
  return { ...DEFAULT_DYNRES, shedLevels: 2, openingS: 6, minScale: tierBudget(tier)?.renderScaleMin ?? DEFAULT_DYNRES.minScale, targetMs: 1000 / fps };
}

/** Quantised ladder from max down to min; the last rung is exactly `min`. */
export function scaleSteps(min: number, max = 1, step = 0.05): number[] {
  const lo = Math.min(max, Math.max(0.1, min)), out = [max];
  for (let i = 1; ; i++) {
    const v = Math.round((max - i * step) * 1000) / 1000;
    if (v <= lo + step * 0.4) break;
    out.push(v);
  }
  if (lo < max - 1e-6) out.push(lo);
  return out;
}

export interface FrameSample {
  frameMs: number;
  /** Main-thread work for the frame. */
  cpuMs?: number | null;
  /** Of cpuMs, the part spent inside the render call (may include driver back-pressure). */
  submitMs?: number | null;
  gpuMs?: number | null;
}

export type DynResStatus = 'warmup' | 'steady' | 'overloaded' | 'headroom' | 'cpu-bound' | 'limited';

const MAX_SAMPLES = 128;
const HITCH_MS = BUDGETS.target?.hitchMs ?? 50;

function pick(buf: Float32Array, n: number, q: number) { const s = buf.subarray(0, n).sort(); return s[Math.min(n - 1, Math.floor(q * n))]; }

/** Mean over the window with the single slowest and fastest frame clamped: missed vsyncs count, lone outliers don't. */
function robustMean(sorted: Float32Array): number {
  const n = sorted.length;
  const lo = sorted[1], hi = sorted[n - 2];
  let sum = lo + hi;
  for (let i = 1; i < n - 1; i++) sum += sorted[i];
  return sum / n;
}

/** True for the even cadence of a browser frame cap (Low Power / Energy Saver), chiefly 30 fps. */
export function looksCapped(sorted: Float32Array, mean: number, targetMs = 1000 / 60): boolean {
  const n = sorted.length, k = targetMs / (1000 / 60);
  if (n < 5 || mean < 22 * k || mean > 45 * k) return false;
  const spread = sorted[Math.floor((n - 1) * 0.9)] - sorted[Math.ceil((n - 1) * 0.1)];
  return spread < mean * 0.12 && Math.abs(mean - sorted[n >> 1]) < mean * 0.03;
}

export class DynResController {
  cfg: DynResConfig;
  steps: number[];
  index = 0;
  status: DynResStatus = 'warmup';
  changes = 0;
  /** Window statistics of the last evaluation. */
  frameMs = 0;
  cpuMs: number | null = null;
  gpuMs: number | null = null;
  usingGpu = false;
  /** Set once when a tier step-down is advised; cleared by `consumeDrop`. */
  dropRequested = false;
  dropped = false;
  /** Second-stage level, 0 = nothing shed. */
  shed = 0;
  /** Set once when sustained GPU headroom suggests the next tier up would hold. */
  raiseRequested = false;
  private raised = false;
  private roomS = 0;
  private openingFrom = 0;
  private openingUntil = 0;
  private guessed = false;
  private get opening() { return this.t < this.openingUntil; }

  private t = 0; // seconds of evaluated time
  private grace: number;
  private winMs = 0;
  private nF = 0; private nC = 0; private nG = 0; private nU = 0;
  private F = new Float32Array(MAX_SAMPLES);
  private C = new Float32Array(MAX_SAMPLES);
  private U = new Float32Array(MAX_SAMPLES);
  private G = new Float32Array(MAX_SAMPLES);
  private base = 0;
  private sinceSpike = 1e9;
  private slowS = 0; private fastS = 0; private lowS = 0;
  private share: number;
  private upBackoff = 1;
  private lastUpAt = -1e9; private lastFlipAt = -1e9; private lastChangeAt = -1e9;
  private ceiling = 0; private ceilingUntil = 0;
  private before: { index: number; gpu: number | null; frame: number } | null = null;
  private descent: { index: number; frame: number; at: number; moves: number; steady: boolean } | null = null;
  private steady = false;
  /** Frame interval of a detected external cap, 0 if none. */
  private capMs = 0;
  private limitedUntil = 0;
  private flipGpu = 0;
  private limitedBackoff = 30;
  private badGpu = 0;
  private oddS = 0;
  /** The GPU timer under-reports: frames stay slow while it claims headroom. */
  private distrust = false;
  private distrustUntil = 0;
  private shedSlow = 0; private shedFast = 0; private shedUpAt = -1e9; private shedHold = 0; private shedBackoff = 1;
  private shedTry: { level: number; frame: number } | null = null;
  private shedOff = 0;

  constructor(cfg: Partial<DynResConfig> = {}) {
    this.cfg = { ...DEFAULT_DYNRES, ...cfg };
    this.steps = scaleSteps(this.cfg.minScale, this.cfg.maxScale, this.cfg.step);
    this.grace = this.cfg.graceS;
    this.share = this.cfg.pixelShare;
  }

  get scale() { return this.steps[this.index]; }
  get atMin() { return this.index === this.steps.length - 1; }
  private get exhausted() { return this.shed >= this.cfg.shedLevels || this.t < this.shedOff; }

  /** A race is starting: settle quickly, ideally within the countdown. */
  beginRace() {
    if (this.cfg.openingS <= 0) { this.suspend(2); return; }
    this.grace = 0; this.suspend(0.5);
    this.openingFrom = this.t; this.openingUntil = this.t + this.cfg.openingS;
  }

  /** Begin at a remembered or estimated scale and shed level. */
  seed(scale: number, shed = 0, guessed = false) {
    this.guessed = guessed;
    let i = 0;
    while (i < this.steps.length - 1 && this.steps[i + 1] >= scale - 1e-3) i++;
    this.index = i;
    this.shed = Math.min(this.cfg.shedLevels, Math.max(0, Math.round(shed)));
  }

  /** Start over at full scale, e.g. after a tier change. Keeps the once-only drop flag. */
  reset(cfg: Partial<DynResConfig> = {}) {
    this.cfg = { ...this.cfg, ...cfg };
    this.steps = scaleSteps(this.cfg.minScale, this.cfg.maxScale, this.cfg.step);
    this.index = 0; this.status = 'warmup';
    this.clearWindow();
    this.grace = this.cfg.graceS;
    this.slowS = this.fastS = this.lowS = this.base = this.badGpu = 0;
    this.share = this.cfg.pixelShare;
    this.upBackoff = 1; this.ceiling = 0; this.ceilingUntil = 0; this.limitedUntil = 0;
    this.lastUpAt = this.lastChangeAt = this.lastFlipAt = -1e9;
    this.before = this.descent = null;
    this.dropRequested = this.distrust = this.raiseRequested = false;
    this.roomS = this.openingUntil = 0; this.guessed = false;
    this.shed = this.oddS = this.shedSlow = this.shedFast = this.shedHold = this.shedOff = 0;
    this.shedUpAt = -1e9; this.shedBackoff = 1; this.shedTry = null;
  }

  /** Ignore samples for a while and drop partial evidence (loading, resize, teleport). */
  suspend(seconds = this.cfg.graceS) {
    // The menu holds the game paused while the world settles; that must not eat into the countdown.
    if (this.opening && this.t === this.openingFrom) seconds = Math.min(seconds, 0.5);
    this.grace = Math.max(this.grace, seconds);
    this.slowS = this.shedSlow = 0; this.sinceSpike = 1e9;
    this.clearWindow();
  }

  consumeRaise(): boolean { const r = this.raiseRequested; this.raiseRequested = false; return r; }
  consumeDrop(): boolean { const d = this.dropRequested; this.dropRequested = false; return d; }

  private clearWindow() { this.winMs = this.nF = this.nC = this.nG = this.nU = 0; }

  /** Returns true when `scale` or `shed` changed. */
  push(s: FrameSample): boolean {
    const ms = s.frameMs;
    if (!(ms > 0) || !Number.isFinite(ms)) return false;
    // A hidden tab or a long stall restarts the evidence.
    if (ms > Math.max(1000, this.base * 10)) { this.suspend(1); this.base = 0; return false; }
    if (this.grace > 0) {
      this.grace -= ms / 1000;
      return false;
    }
    // Ignore an isolated hitch. Browsers under heavy GPU load deliver bursts of short frames between long
    // ones, so once hitches recur within a second they are load and every frame counts.
    const ref = Math.max(this.base || this.cfg.targetMs, this.cfg.targetMs);
    this.sinceSpike += ms;
    if (ms > Math.max(HITCH_MS, ref * 2.5)) {
      const isolated = this.sinceSpike - ms > 1000;
      this.sinceSpike = 0;
      if (isolated) return false;
    }
    if (this.nF < MAX_SAMPLES) this.F[this.nF++] = ms;
    if (s.cpuMs != null && s.cpuMs >= 0 && this.nC < MAX_SAMPLES) {
      this.C[this.nC++] = s.cpuMs;
      this.U[this.nU++] = Math.max(0, s.cpuMs - (s.submitMs ?? 0));
    }
    if (s.gpuMs != null && s.gpuMs > 0.05 && s.gpuMs < 2000 && this.nG < MAX_SAMPLES) this.G[this.nG++] = s.gpuMs;
    this.winMs += ms;
    if (this.winMs < this.cfg.windowS * (this.opening ? 700 : 1000) || this.nF < 5) return false;
    return this.evaluate();
  }

  private predict(gpu: number, from: number, to: number) {
    const r = (to / from) ** 2;
    return gpu * (1 - this.share + this.share * r);
  }

  private evaluate(): boolean {
    const c = this.cfg, dt = this.winMs / 1000;
    this.t += dt;
    const sorted = this.F.subarray(0, this.nF).sort();
    const frame = robustMean(sorted);
    this.steady = looksCapped(sorted, frame, Math.max(c.targetMs, 1000 / 60));
    const cpu = this.nC >= this.nF / 2 ? pick(this.C, this.nC, 0.5) : null;
    const upd = this.nU >= this.nF / 2 ? pick(this.U, this.nU, 0.5) : 0;
    let gpu = this.nG >= Math.min(5, this.nF / 2) && this.nG >= this.nF / 4 ? pick(this.G, this.nG, 0.5) : null;
    this.clearWindow();
    this.base = this.base ? this.base + (frame - this.base) * 0.5 : frame;

    if (gpu != null && gpu > frame * 1.35 + 1) { this.badGpu++; if (this.badGpu > 4) gpu = null; }
    else if (gpu != null && this.badGpu > 4) gpu = null;
    const T = c.targetMs;
    const slowFrame = frame > T * c.downRatio;
    // A timer that keeps reporting headroom through slow, uneven frames is missing part of the work.
    if (this.distrust && this.t > this.distrustUntil && !slowFrame) this.distrust = false;
    if (gpu != null && !this.distrust) {
      const odd = slowFrame && gpu <= T * 0.75 && !this.steady && (cpu == null || cpu < frame * 0.6);
      this.oddS = odd ? this.oddS + dt : Math.max(0, this.oddS - dt);
      if (this.oddS >= 3) { this.distrust = true; this.distrustUntil = this.t + 30; this.oddS = 0; }
    }
    if (this.distrust) gpu = null;
    this.frameMs = frame; this.cpuMs = cpu; this.gpuMs = gpu; this.usingGpu = gpu != null;
    this.learn(gpu);

    const cpuHeavy = cpu != null && slowFrame && (gpu != null
      ? gpu < frame * 0.7 && cpu > Math.max(gpu, frame * 0.6)
      : upd > frame * 0.65 || cpu > Math.max(frame * c.cpuRatio, T * c.cpuRatio));
    let over: boolean, room: boolean, status: DynResStatus = 'steady';
    const nextUp = this.steps[Math.max(0, this.index - 1)];
    if (gpu != null) {
      over = gpu > T * c.gpuDown || (slowFrame && gpu > T * 0.75);
      const unexplained = slowFrame && !over && !cpuHeavy;
      room = !slowFrame && this.index > 0 && this.predict(gpu, this.scale, nextUp) < T * c.gpuUp;
      if (cpuHeavy) status = 'cpu-bound'; else if (unexplained) status = 'limited';
    } else {
      over = slowFrame && !cpuHeavy;
      if (this.capMs && frame < this.capMs * 0.94) this.capMs = 0; // the cap was lifted
      // Frames slower than the remembered cap are real load again.
      if (over && (this.t < this.limitedUntil || frame < this.capMs * 1.08)) { over = false; status = 'limited'; }
      else if (cpuHeavy) status = 'cpu-bound';
      room = frame < T * c.upRatio && this.index > 0;
    }
    if (over) status = 'overloaded'; else if (room) status = 'headroom';
    this.status = status;

    // Ample headroom at full detail. Without a trusted GPU timer headroom is invisible.
    if (!this.raised && !this.dropped) {
      const ample = gpu != null && this.index === 0 && this.shed === 0 && gpu < T * c.raiseRatio && frame < T * c.upRatio && (cpu == null || cpu < T * 0.6);
      this.roomS = ample ? this.roomS + dt : Math.max(0, this.roomS - dt * 2);
      if (this.roomS >= c.raiseDelayS) { this.raised = this.raiseRequested = true; this.roomS = 0; }
    }

    const shedding = c.shedLevels > 0;
    // Sustained shortfall at the floor.
    if ((this.atMin || (shedding && cpuHeavy)) && this.exhausted && !this.dropped) {
      if (frame > T * c.dropRatio) this.lowS += dt; else this.lowS = Math.max(0, this.lowS - dt * 0.5);
      if (this.lowS >= c.dropDelayS) { this.dropped = this.dropRequested = true; this.lowS = 0; }
    } else this.lowS = 0;

    if (shedding) {
      // Time inside the render call can be the GPU pushing back, so try resolution first unless updates dominate
      // or a recent reduction did not help.
      const cpuOnly = cpuHeavy && (upd > frame * 0.5 || this.atMin || gpu != null || this.t < this.limitedUntil);
      if (cpuHeavy && !cpuOnly) { over = true; this.status = 'overloaded'; }
      const r = this.shedStage(frame, gpu, dt, over, cpuOnly);
      if (r !== null) return r;
      // Give shed detail back before resolution.
      if (this.shed > 0) room = false;
    }

    if (over) {
      this.fastS = 0;
      this.slowS += dt * ((gpu ?? frame) > T * 1.6 ? 2 : 1);
      const quick = this.opening && (gpu != null ? gpu > T * 1.1 : frame > T * 1.2 && !this.steady);
      if ((quick || this.slowS >= c.downDelayS) && !this.atMin) return this.down(frame, gpu);
      if (this.atMin && gpu == null && this.slowS >= c.downDelayS * 3 && this.checkFutile(frame)) return true;
      return false;
    }
    this.slowS = Math.max(0, this.slowS - dt * (frame > T * 1.03 ? 0.25 : 1));
    // A descent that brought frames back to target worked; a later hitch must not undo it.
    const d = this.descent;
    if (d && frame < T * c.downRatio && 1 - frame / d.frame > (1 - (this.scale / this.steps[d.index]) ** 2) * 0.25) this.descent = null;
    if (!room) {
      this.fastS = Math.max(0, this.fastS - dt * 2);
      if (this.descent && this.t - this.descent.at > 10) this.descent = null;
      return false;
    }
    this.fastS += dt;
    if (this.index - 1 < this.ceiling && this.t < this.ceilingUntil && !(gpu != null && gpu < this.flipGpu * 0.6)) return false;
    const base = c.upDelayS * (gpu != null ? 1 : c.blindUpFactor);
    const need = this.guessed ? base / 3 : Math.min(c.maxUpDelayS, base * Math.min(this.upBackoff, gpu != null ? 4 : 16));
    if (this.fastS < need) return false;
    return this.up(frame, gpu);
  }

  private learn(gpu: number | null) {
    const b = this.before;
    if (!b) return;
    this.before = null;
    if (gpu == null || b.gpu == null) return;
    const r = (this.scale / this.steps[b.index]) ** 2;
    if (Math.abs(1 - r) < 0.05) return;
    const est = (1 - gpu / b.gpu) / (1 - r);
    if (est > -0.5 && est < 2) this.share += (Math.min(1, Math.max(0.4, est)) - this.share) * 0.3;
  }

  private move(i: number, frame: number, gpu: number | null) {
    this.before = { index: this.index, gpu, frame };
    this.index = i; this.changes++; if (this.status === 'headroom') this.status = 'steady';
    this.lastChangeAt = this.t;
    this.slowS = this.fastS = 0;
    this.base = 0;
    this.grace = this.cfg.settleS * (this.opening ? 0.5 : 1);
    return true;
  }

  private checkFutile(frame: number) {
    const d = this.descent;
    if (!d) return false;
    d.steady &&= this.steady;
    if (this.index - d.index < 2) return false;
    const kept = this.scale / this.steps[d.index];
    const expected = 1 - kept ** 2;
    const gained = 1 - frame / d.frame;
    if (gained > expected * 0.25) { this.descent = { index: this.index, frame, at: this.t, moves: 0, steady: this.steady }; return false; }
    const cpuish = this.cpuMs != null && this.cpuMs >= frame * 0.6;
    // Give a GPU on hard vsync several reductions to break through before concluding the browser caps frames.
    const capped = !cpuish && d.steady && Math.abs(gained) < 0.04 && d.moves >= 2 && (this.atMin || kept <= 0.8);
    if (!cpuish && !capped) return false;
    this.descent = null;
    if (capped) this.capMs = frame;
    else {
      this.limitedUntil = this.t + this.limitedBackoff;
      this.limitedBackoff = Math.min(600, this.limitedBackoff * 2);
    }
    this.status = 'limited';
    this.lowS = 0;
    return this.move(d.index, frame, null);
  }

  private setShed(level: number) {
    this.shed = level; this.changes++; this.before = null; this.base = 0;
    this.shedSlow = this.shedFast = this.slowS = this.fastS = 0;
    this.grace = this.cfg.settleS;
    return true;
  }

  /** Second stage. Returns null when resolution scaling should decide. */
  private shedStage(frame: number, gpu: number | null, dt: number, over: boolean, cpuHeavy: boolean): boolean | null {
    const c = this.cfg, T = c.targetMs;
    // Resolution cannot help a CPU-bound frame; fewer draws and less simulation can.
    if (cpuHeavy || (over && this.atMin)) {
      this.shedFast = 0;
      if (this.t < this.shedOff) return null;
      this.shedSlow += dt * (frame > T * 1.4 ? 2 : 1);
      if (this.shedSlow < c.downDelayS * 1.5) return false;
      if (this.descent) { if (this.checkFutile(frame)) return true; this.descent = null; }
      if (this.shed >= c.shedLevels) {
        // Shedding everything bought nothing: give the detail back for a while.
        const tr = this.shedTry;
        if (tr && this.shedSlow >= c.downDelayS * 5) {
          this.shedTry = null;
          if (frame > tr.frame * 0.97) { this.shedOff = this.t + 120; this.status = 'limited'; return this.setShed(tr.level); }
        }
        return false;
      }
      this.shedTry ??= { level: this.shed, frame };
      if (this.t - this.shedUpAt < 60) {
        this.shedHold = this.t + Math.min(c.maxUpDelayS, 30 * this.shedBackoff);
        this.shedBackoff = Math.min(16, this.shedBackoff * 2); this.shedUpAt = -1e9;
      }
      return this.setShed(this.shed + 1);
    }
    this.shedSlow = Math.max(0, this.shedSlow - dt);
    if (!this.shed) return null;
    const fits = frame < T * c.upRatio && (gpu == null || gpu / (1 - c.shedGain) < T * c.gpuUp);
    if (!fits) { this.shedFast = Math.max(0, this.shedFast - dt * 2); return null; }
    this.shedTry = null;
    this.shedFast += dt;
    if (this.t < this.shedHold || this.shedFast < c.upDelayS * (gpu != null ? 1.5 : 2.5)) return null;
    this.shedUpAt = this.t;
    return this.setShed(this.shed - 1);
  }

  private down(frame: number, gpu: number | null): boolean {
    this.guessed = false;
    const c = this.cfg, T = c.targetMs;
    if (gpu == null) {
      if (!this.descent) this.descent = { index: this.index, frame, at: this.t, moves: 0, steady: this.steady };
      else if (this.checkFutile(frame)) return true;
      this.descent!.at = this.t; this.descent!.moves++;
    }
    const last = this.steps.length - 1;
    let i = this.index + 1;
    if (gpu != null) {
      const cap = Math.min(last, this.index + (gpu > T * 1.6 || this.opening ? 6 : 3));
      while (i < cap && this.predict(gpu, this.scale, this.steps[i]) > T * 0.93) i++;
    } else if (this.steady) {
      // An even cadence may be a browser cap; keep measured steps so it can be recognised.
      const r = frame / T;
      i = Math.min(last, this.index + (r > 1.7 ? 3 : r > 1.3 ? 2 : 1));
    } else {
      const cap = Math.min(last, this.index + (frame > T * 1.6 || this.opening ? 6 : 4));
      while (i < cap && this.predict(frame, this.scale, this.steps[i]) > T) i++;
    }
    if (this.t - this.lastUpAt < (gpu != null ? 30 : 90)) {
      // A raise that had to be undone: go back to the rung that held and stay there for exponentially longer.
      if (gpu == null || this.t - this.lastUpAt < 10) i = this.index + 1;
      this.ceiling = this.index + 1;
      this.ceilingUntil = this.t + Math.min(c.maxUpDelayS, (gpu != null ? 20 : 30) * this.upBackoff);
      this.upBackoff = Math.min(64, this.upBackoff * 2);
      this.lastUpAt = -1e9; this.lastFlipAt = this.t; this.flipGpu = gpu != null ? this.predict(gpu, this.scale, this.steps[i]) : 0;
    } else if (this.t - this.lastFlipAt < 30 && this.index >= this.ceiling) {
      this.ceiling = this.index + 1;
    }
    return this.move(i, frame, gpu);
  }

  private up(frame: number, gpu: number | null): boolean {
    if (this.t - this.lastChangeAt > this.cfg.maxUpDelayS + 120) this.upBackoff = Math.max(1, this.upBackoff / 2);
    this.lastUpAt = this.t;
    this.descent = null;
    let i = this.index - 1;
    // Climb back quickly from an estimate that was too cautious.
    if (this.guessed && gpu != null) while (i > 0 && this.predict(gpu, this.scale, this.steps[i - 1]) < this.cfg.targetMs * 0.75) i--;
    if (i === 0) this.guessed = false;
    return this.move(i, frame, gpu);
  }
}
