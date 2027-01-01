import type { ScheduleOpts } from '../../../core/world-types';
import { now } from './clock';

/** Sentinel yielded by a step that cannot make progress this frame. */
export const WAIT: unique symbol = Symbol('wait');

interface Task {
  it: Iterator<unknown>;
  rank: number;
  prio: number | (() => number);
  signal?: AbortSignal;
  label: string;
  done: (ok: boolean) => void;
  fail: (e: unknown) => void;
  est: number;
  seq: number;
  onAbort?: () => void;
}

/**
 * Runs generator work inside one per-frame budget. A generator may yield a number to
 * declare the estimated millisecond cost of the step it just ran; that estimate bounds
 * the frame when the page clock is frozen.
 */
export class FrameScheduler {
  private tasks: Task[] = [];
  private seq = 0;
  /** ms spent in the last run and the worst single frame. */
  lastMs = 0;
  maxMs = 0;
  overruns = 0;
  /** Called when work is added. */
  onAdd: (() => void) | null = null;
  constructor(private clock: () => number = now) {}

  get size() { return this.tasks.length; }

  add(it: Iterator<unknown>, o: ScheduleOpts = {}): Promise<boolean> {
    if (o.signal?.aborted) { it.return?.(); return Promise.resolve(false); }
    return new Promise<boolean>((done, fail) => {
      const t: Task = { it, rank: 0, prio: o.priority ?? 0, signal: o.signal, label: o.label ?? '', done, fail, est: 0, seq: this.seq++ };
      if (o.signal) { t.onAbort = () => this.finish(t, false); o.signal.addEventListener('abort', t.onAbort, { once: true }); }
      this.tasks.push(t);
      this.onAdd?.();
    });
  }

  /** Resolves inside the budget on a later run. */
  slot(o: ScheduleOpts = {}) { return this.add((function* () {})(), o); }

  private finish(t: Task, ok: boolean, err?: unknown) {
    const i = this.tasks.indexOf(t);
    if (i < 0) return;
    this.tasks.splice(i, 1);
    if (t.onAbort) t.signal!.removeEventListener('abort', t.onAbort);
    if (!ok) try { t.it.return?.(); } catch { /* cleanup errors are irrelevant after abort */ }
    if (err !== undefined) t.fail(err); else t.done(ok);
  }

  run(budgetMs: number, unlimited = false) {
    const t0 = this.clock();
    let charged = 0, steps = 0;
    const list = this.tasks.slice();
    for (const t of list) t.rank = typeof t.prio === 'function' ? t.prio() : t.prio;
    if (list.length > 1) list.sort((a, b) => a.rank - b.rank || a.seq - b.seq);
    outer: for (const t of list) {
      if (t.signal?.aborted) continue;
      for (;;) {
        if (!unlimited && steps > 0) {
          const used = Math.max(this.clock() - t0, charged);
          // Only start another step if a step like the last one still fits.
          if (used + t.est * 0.5 >= budgetMs) break outer;
        } else if (unlimited && this.clock() - t0 > budgetMs) break outer;
        const s0 = this.clock();
        let r: IteratorResult<unknown>;
        try { r = t.it.next(); } catch (e) { this.finish(t, false, e ?? new Error(`${t.label} failed`)); break; }
        const dt = this.clock() - s0;
        if (r.done) { this.finish(t, true); steps += dt > 0.05 ? 1 : 0; charged += 0.01; break; }
        if (r.value === WAIT) break;
        steps++;
        const est = typeof r.value === 'number' ? r.value : 0.05;
        charged += est;
        t.est = Math.max(dt, est);
      }
    }
    this.lastMs = this.clock() - t0;
    if (!unlimited) { if (this.lastMs > this.maxMs) this.maxMs = this.lastMs; if (this.lastMs > budgetMs * 1.5 + 1) this.overruns++; }
  }

  clear() { for (const t of this.tasks.slice()) this.finish(t, false); }
}
