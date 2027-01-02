import type { TileBuildInput, TileBuildOutput } from '../../../core/world-types';
import { now, realTimeout } from './clock';
import type { PrepOpts } from './prep';

export interface WorkerLike {
  postMessage(m: unknown): void;
  terminate(): void;
  onmessage: ((e: { data: any }) => void) | null;
  onerror: ((e: any) => void) | null;
  onmessageerror?: ((e: any) => void) | null;
}
export interface PoolJobMsg { type: 'build'; job: number; path: string; input: TileBuildInput; prep?: PrepOpts }
export interface PoolOpts {
  size: number;
  create: () => WorkerLike;
  /** Retries on another worker after a crash. */
  retries?: number;
  /** A cancelled job still running after this long, while others wait, costs its worker. 0 = never. */
  cancelGraceMs?: number;
  /** Kill and retry a job that runs this long. 0 = off. */
  jobTimeoutMs?: number;
  /** Consecutive crashes before the pool stops respawning. */
  maxCrashes?: number;
  /** Waits before starting workers again when they cannot start or load their builder. Off when absent. */
  recover?: readonly number[];
}
/** A failure of the pool itself, which has already retried. */
export class PoolDownError extends Error { constructor(message: string) { super(message); this.name = 'Error'; } }
interface Job {
  id: number; path: string; input: TileBuildInput; prep?: PrepOpts; signal: AbortSignal;
  prio: () => number; tries: number; settled: boolean; slot: Slot | null;
  resolve: (o: TileBuildOutput | null) => void; reject: (e: Error) => void; onAbort: () => void;
  stopTimer?: () => void;
}
interface Slot { w: WorkerLike; job: Job | null; warm: Set<string>; lastUsed: number; up: boolean }

export class WorkerPool {
  private slots: Slot[] = [];
  private queue: Job[] = [];
  private seq = 0;
  private crashes = 0;
  private dead = false;
  private recover: readonly number[] | undefined;
  /** Rounds of recovery used since a worker last started a job. */
  private round = 0;
  private resume: (() => void) | null = null;
  private downWhy = '';
  private diedAt = 0;
  /** Wait before a dead pool tries again on its own. */
  cooldownMs = 10000;
  readonly counters = { spawned: 0, completed: 0, reused: 0, cancelled: 0, killed: 0, crashes: 0, retries: 0 };
  constructor(private o: PoolOpts) { this.recover = o.recover; }

  /** Hold jobs and retry with these waits when workers cannot start. */
  setRecovery(delays: readonly number[] | undefined) { this.recover = delays; }
  get down() { return this.dead; }

  get size() { return this.o.size; }
  /** Most jobs in flight at once, up to `size`. */
  limit = Infinity;
  setLimit(n: number) { const more = n > this.limit; this.limit = n; if (more) this.pump(); }
  get queued() { return this.queue.length; }
  get busy() { return this.slots.filter((s) => s.job).length; }
  get workers() { return this.slots.length; }

  /** Lower priority values run first and are re-read at every dispatch. Aborting resolves null. */
  run(path: string, input: TileBuildInput, signal: AbortSignal, prio: () => number = () => 0, prep?: PrepOpts): Promise<TileBuildOutput | null> {
    if (signal.aborted) return Promise.resolve(null);
    if (this.dead && this.recover && now() - this.diedAt >= this.cooldownMs) {
      // One more attempt; another failure puts the pool straight back down.
      this.dead = false; this.crashes = 0; this.round = this.recover.length;
    }
    if (this.dead) return Promise.reject(this.recover ? new PoolDownError(`tile worker pool is unavailable: ${this.downWhy}`) : new Error('tile worker pool is unavailable'));
    return new Promise((resolve, reject) => {
      const j: Job = { id: ++this.seq, path, input, prep, signal, prio, tries: 0, settled: false, slot: null, resolve, reject, onAbort: () => this.cancel(j) };
      signal.addEventListener('abort', j.onAbort, { once: true });
      this.queue.push(j);
      // Dispatch on a microtask so a burst of submissions is ordered by priority.
      if (!this.pumping) { this.pumping = true; queueMicrotask(() => { this.pumping = false; this.pump(); }); }
    });
  }
  private pumping = false;

  /** Start every worker and let each initialize `path` before real jobs arrive. */
  warm(path: string, base: string) {
    if (this.dead || this.resume || this.round) return;
    while (this.slots.length < this.o.size) if (!this.spawn()) break;
    for (const s of this.slots) if (!s.job && !s.warm.has(path)) s.w.postMessage({ type: 'warm', path, base });
  }

  private settleJob(j: Job, out: TileBuildOutput | null, err?: Error) {
    if (j.settled) return;
    j.settled = true;
    j.signal.removeEventListener('abort', j.onAbort);
    if (err) j.reject(err); else j.resolve(out);
  }

  private cancel(j: Job) {
    if (j.settled) return;
    this.counters.cancelled++;
    this.settleJob(j, null);
    const s = j.slot;
    if (!s) { this.queue.splice(this.queue.indexOf(j), 1); return; }
    s.w.postMessage({ type: 'cancel', job: j.id });
    const grace = this.o.cancelGraceMs ?? 400;
    if (grace > 0) {
      j.stopTimer?.();
      j.stopTimer = realTimeout(grace, () => {
        if (s.job !== j || !this.queue.length) return;
        this.counters.killed++;
        this.remove(s); this.pump();
      });
    }
  }

  private remove(s: Slot) {
    s.job?.stopTimer?.();
    s.job = null;
    s.w.onmessage = s.w.onerror = null;
    s.w.terminate();
    this.slots.splice(this.slots.indexOf(s), 1);
  }

  private spawn(): Slot | null {
    let w: WorkerLike;
    try { w = this.o.create(); } catch (e) { if (this.recover) this.outage(String((e as Error)?.message ?? e)); else this.giveUp(e); return null; }
    const s: Slot = { w, job: null, warm: new Set(), lastUsed: 0, up: false };
    this.counters.spawned++;
    w.onmessage = (e) => this.onMessage(s, e.data);
    w.onerror = (e) => { e?.preventDefault?.(); this.onCrash(s, String(e?.message ?? 'worker crashed')); };
    w.onmessageerror = () => this.onCrash(s, 'worker message could not be decoded');
    this.slots.push(s);
    return s;
  }

  private onMessage(s: Slot, m: { job: number; out?: TileBuildOutput | null; error?: string; started?: boolean; init?: boolean }) {
    const j = s.job;
    if (!j || j.id !== m.job) return;
    s.up = true;
    if (this.recover && m.init && m.error) {
      // The worker may remember a failed module download, so the retry gets a fresh one.
      this.remove(s);
      this.requeue(j);
      this.outage(m.error.split('\n')[0]);
      return;
    }
    const probing = this.round > 0;
    if (probing) this.recovered();
    if (m.started) { if (!j.settled) { j.stopTimer?.(); this.arm(s, j, 1); } if (probing) this.pump(); return; }
    j.stopTimer?.();
    s.job = j.slot = null; s.lastUsed = now();
    if (m.error) this.settleJob(j, null, new Error(m.error));
    else {
      this.crashes = 0; s.warm.add(j.path);
      if (!j.settled) this.counters.completed++;
      this.settleJob(j, m.out ?? null);
    }
    this.pump();
  }

  private requeue(j: Job | null) {
    if (!j || j.settled) return;
    this.counters.retries++;
    j.slot = null; j.id = ++this.seq;
    this.queue.push(j);
  }

  /** Workers cannot start or load their builder: hold every job and try again later. */
  private outage(why: string) {
    if (this.resume && this.waiting) return;
    this.resume?.(); this.resume = null;
    const delays = this.recover!;
    this.downWhy = why;
    if (this.round >= delays.length) { this.giveUp(new PoolDownError(`tile workers could not start: ${why}`)); return; }
    const ms = delays[this.round++];
    console.warn(`[load] tile workers could not start, retrying in ${ms} ms: ${why}`);
    for (const s of this.slots.slice()) if (!s.up) { const j = s.job; this.remove(s); this.requeue(j); }
    this.waiting = true;
    this.resume = realTimeout(ms, () => { this.resume = null; this.waiting = false; this.pump(); });
  }
  private waiting = false;
  private recovered() { this.resume?.(); this.resume = null; this.waiting = false; this.round = 0; }

  private onCrash(s: Slot, why: string) {
    if (!this.slots.includes(s)) return;
    const j = s.job;
    this.remove(s);
    this.counters.crashes++;
    if (this.recover && !s.up && !why.startsWith('job exceeded')) { this.requeue(j); this.outage(why); return; }
    this.crashes++;
    if (j && !j.settled) {
      j.slot = null;
      if (j.tries++ < (this.o.retries ?? 1)) { this.counters.retries++; j.id = ++this.seq; this.queue.push(j); }
      else this.settleJob(j, null, new Error(`tile worker failed: ${why}`));
    }
    if (this.recover) {
      // Space out respawns, and give repeated crashes the same grace as a failed start.
      if (this.crashes > (this.o.maxCrashes ?? 6)) { this.crashes = 0; this.outage(why); return; }
      if (!this.resume) this.resume = realTimeout(Math.min(this.recover[0] ?? 0, 250 * this.crashes), () => { this.resume = null; this.pump(); });
      return;
    }
    if (this.crashes > (this.o.maxCrashes ?? 6)) { this.giveUp(new Error(`tile workers keep crashing: ${why}`)); return; }
    this.pump();
  }

  private giveUp(e: unknown) {
    this.dead = true; this.diedAt = now();
    for (const j of this.queue.splice(0)) this.settleJob(j, null, e as Error);
    for (const s of this.slots.slice()) { if (s.job) this.settleJob(s.job, null, e as Error); this.remove(s); }
  }

  /** Allow spawning again, e.g. after invalidate(). */
  revive() { this.dead = false; this.crashes = 0; if (!this.resume) this.round = 0; }

  private pump() {
    while (this.queue.length && !this.dead && !this.resume) {
      const idle = this.slots.filter((s) => !s.job);
      // One worker probes whether the outage is over.
      if (!idle.length && this.slots.length >= (this.round ? 1 : Math.min(this.o.size, this.limit))) return;
      let bi = 0, best = Infinity;
      for (let i = 0; i < this.queue.length; i++) { const p = this.queue[i].prio(); if (p < best) { best = p; bi = i; } }
      const j = this.queue[bi];
      // Prefer an idle worker that already holds this builder's state; otherwise the most recent.
      const s = idle.find((x) => x.warm.has(j.path)) ?? idle.sort((a, b) => b.lastUsed - a.lastUsed)[0] ?? this.spawn();
      if (!s) return;
      this.queue.splice(bi, 1);
      if (s.warm.size) this.counters.reused++;
      s.job = j; j.slot = s;
      // A builder's first init may legitimately take long; the normal limit starts once it is done.
      this.arm(s, j, s.warm.has(j.path) ? 1 : 5);
      try { s.w.postMessage({ type: 'build', job: j.id, path: j.path, input: j.input, prep: j.prep } satisfies PoolJobMsg); }
      catch (e) { j.stopTimer?.(); s.job = j.slot = null; this.settleJob(j, null, e as Error); }
    }
  }

  private arm(s: Slot, j: Job, k: number) {
    const limit = (this.o.jobTimeoutMs ?? 0) * k;
    if (limit > 0) j.stopTimer = realTimeout(limit, () => this.onCrash(s, `job exceeded ${limit} ms`));
  }

  dispose() {
    this.recovered();
    for (const j of this.queue.splice(0)) this.settleJob(j, null);
    for (const s of this.slots.slice()) { if (s.job) this.settleJob(s.job, null); this.remove(s); }
  }
}
