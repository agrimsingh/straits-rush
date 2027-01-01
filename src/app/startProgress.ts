/** Progress and time limits for the steps of starting a race. */
export type Timer = (ms: number, fn: () => void) => () => void;
const plainTimer: Timer = (ms, fn) => { const t = setTimeout(fn, ms); return () => clearTimeout(t); };

export interface StepOpts<T> {
  /** Longest wait for this step. */
  limitMs?: number;
  /** Called when the step finishes after its limit passed. */
  late?: (v: T) => void;
  lateError?: (err: unknown) => void;
}

export class StartProgress {
  /** True while a start is running. */
  active = false;
  step = '';
  readonly timedOut: string[] = [];
  private from = 0;
  private to = 0;
  private since = 0;
  private shown = 0;
  private lost = 0;

  /** `limitMs` bounds each step and `budgetMs` the time all timed-out steps may cost together. Infinity disables limits. */
  constructor(public limitMs = 15000, public budgetMs = 25000, private timer: Timer = plainTimer, private clock: () => number = () => performance.now()) {}

  begin() { this.active = true; this.step = ''; this.from = this.to = this.shown = this.lost = 0; this.since = this.clock(); this.timedOut.length = 0; }
  end() { this.active = false; this.step = ''; this.from = this.to = this.shown = 1; }

  /** 0..1. Creeps toward the end of the current step so the bar keeps moving. */
  get value() {
    if (!this.active) return this.shown;
    const creep = 1 - Math.exp(-(this.clock() - this.since) / 4000);
    this.shown = Math.max(this.shown, this.from + (this.to - this.from) * 0.9 * creep);
    return this.shown;
  }

  enter(name: string, to: number) { this.from = Math.max(this.to, this.shown); this.to = Math.max(this.from, to); this.step = name; this.since = this.clock(); }

  /** Run one step. Resolves undefined when it overruns; the step then carries on in the background. */
  async run<T>(name: string, to: number, fn: () => T | Promise<T>, o: StepOpts<T> = {}): Promise<T | undefined> {
    this.enter(name, to);
    const r = fn();
    if (!r || typeof (r as Promise<T>).then !== 'function') return r as T;
    const p = Promise.resolve(r);
    if (!Number.isFinite(this.limitMs)) return p;
    const limit = Math.max(Math.min(1000, this.limitMs), Math.min(o.limitMs ?? this.limitMs, this.budgetMs - this.lost));
    return new Promise<T | undefined>((ok, fail) => {
      let over = false;
      const stop = this.timer(limit, () => {
        over = true; this.lost += limit; this.timedOut.push(name);
        console.warn(`[app] '${name}' is still loading after ${(limit / 1000).toFixed(0)} s; starting without waiting for it`);
        ok(undefined);
      });
      p.then((v) => { if (over) o.late?.(v); else { stop(); ok(v); } }, (err) => { if (over) o.lateError?.(err); else { stop(); fail(err); } });
    });
  }
}

/** Programs drawn for the first time so far, and programs still waiting for their first draw. */
export interface DrawCounts { done: number; waiting: number }

/** Where the bar stands when every phase has used its full time. The rest covers overruns. */
const FULL = 0.96;
/** Share of the ramp's span that moves with time, so the bar keeps going between paced frames. */
const DRIFT = 0.35;

/** 0..1 over `ms`, then creeping on toward 1 + `over` without ever arriving. */
const paced = (t: number, ms: number, over: number) => {
  const x = Math.max(0, t) / Math.max(1, ms);
  return x <= 1 ? x : 1 + over * (1 - Math.exp(-(x - 1)));
};

/** Progress of `settle()`: by time while loading, then by programs drawn during the paced ramp. Only moves forward. */
export class SettleProgress {
  active = false;
  private since = 0;
  private ms = 1;
  private from = 0;
  private to = 0;
  private shown = 0;
  private counts: (() => DrawCounts) | null = null;
  private base = 0;
  private ratio = 0;

  constructor(private clock: () => number = () => performance.now()) {}

  /** Start over. `rampMs`, the longest a paced ramp after the wait may take, reserves part of the bar for it. */
  begin(waitMs: number, rampMs = 0) {
    this.active = true; this.shown = this.from = 0; this.counts = null;
    this.to = rampMs > 0 ? FULL * Math.min(0.8, Math.max(0.3, waitMs / (waitMs + rampMs))) : FULL;
    this.since = this.clock(); this.ms = waitMs;
  }

  /** Switch to the ramp. Programs drawn before this call don't count. */
  ramp(maxMs: number, counts: () => DrawCounts) {
    if (!this.active) return;
    this.from = this.value; this.to = FULL;
    this.since = this.clock(); this.ms = maxMs;
    this.base = counts().done; this.ratio = 0; this.counts = counts;
  }

  end() { this.active = false; this.counts = null; this.shown = 1; }

  /** 0..1. Stays below 1 until `end()`. */
  get value() {
    if (!this.active) return this.shown;
    const span = this.to - this.from, t = this.clock() - this.since;
    // Past the limit the wait may borrow a little of the ramp's span; the last phase uses the headroom.
    const over = this.to < FULL ? 0.1 : (1 - FULL) / span;
    let x = paced(t, this.ms, over);
    if (this.counts) {
      const c = this.counts(), done = Math.max(0, c.done - this.base), waiting = Math.max(0, c.waiting);
      if (done + waiting > 0) this.ratio = Math.max(this.ratio, done / (done + waiting));
      x = (1 - DRIFT) * this.ratio + DRIFT * paced(t, this.ms, over / DRIFT);
    }
    this.shown = Math.max(this.shown, this.from + span * x);
    return this.shown;
  }
}
