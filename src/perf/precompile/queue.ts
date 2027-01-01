/** Time-sliced job queue, independent of WebGL. */

export interface Backend<T> {
  /** Start compiling `items` synchronously; resolves when they are ready. */
  issue(items: T[]): Promise<void>;
}

export interface QueueOptions {
  sliceMs: number;
  /** Max batches compiling at once. */
  maxInflight: number;
  /** Hard limit on waiting for one batch. */
  batchTimeoutMs: number;
  now?: () => number;
  schedule?: (fn: () => void, delayMs: number) => void;
}

interface Job<T> { items: T[]; at: number; open: number; finish: () => void; urgent: boolean }

export class WarmQueue<T> {
  sliceMs: number;
  gapMs = 0;
  maxInflight: number;
  inflight = 0;
  queued = 0;
  cpuMs = 0;
  maxSliceMs = 0;
  errors = 0;
  /** Items per issue call; adapts to the measured cost. */
  chunk = 1;
  maxChunk = 8;
  private jobs: Job<T>[] = [];
  private scheduled = false;
  private disposed = false;
  private waiters = new Set<() => void>();
  private now: () => number;
  private schedule: (fn: () => void, ms: number) => void;

  constructor(private backend: Backend<T>, private opt: QueueOptions) {
    this.sliceMs = opt.sliceMs; this.maxInflight = opt.maxInflight;
    this.now = opt.now ?? (() => performance.now());
    this.schedule = opt.schedule ?? ((fn, ms) => { setTimeout(fn, ms); });
  }

  get busy() { return this.jobs.length > 0 || this.inflight > 0; }

  add(items: T[], urgent = false): Promise<void> {
    if (!items.length || this.disposed) return Promise.resolve();
    return new Promise((finish) => {
      const j: Job<T> = { items, at: 0, open: 0, finish, urgent };
      if (urgent) { const i = this.jobs.findIndex((x) => !x.urgent); if (i < 0) this.jobs.push(j); else this.jobs.splice(i, 0, j); }
      else this.jobs.push(j);
      this.queued += items.length;
      this.kick();
    });
  }

  idle(timeoutMs: number): Promise<boolean> {
    if (!this.busy) return Promise.resolve(true);
    return new Promise((res) => {
      const w = () => { clearTimeout(t); res(true); };
      const t = setTimeout(() => { this.waiters.delete(w); res(false); }, timeoutMs);
      this.waiters.add(w);
    });
  }

  dispose() {
    this.disposed = true;
    for (const j of this.jobs) j.finish();
    this.jobs = []; this.queued = 0;
    this.flushWaiters(true);
  }

  private flushWaiters(force = false) {
    if (!force && this.busy) return;
    for (const w of this.waiters) w();
    this.waiters.clear();
  }

  private kick() {
    if (this.scheduled || this.disposed) return;
    this.scheduled = true;
    this.schedule(this.run, this.gapMs);
  }

  private track(j: Job<T>, p: Promise<void>) {
    j.open++; this.inflight++;
    let over = false;
    const end = () => {
      if (over) return;
      over = true; clearTimeout(t);
      j.open--; this.inflight--;
      if (!j.open && j.at >= j.items.length) j.finish();
      if (this.jobs.length) this.kick(); else this.flushWaiters();
    };
    const t = setTimeout(end, this.opt.batchTimeoutMs);
    p.then(end, () => { this.errors++; end(); });
  }

  private run = () => {
    this.scheduled = false;
    if (this.disposed) return;
    const t0 = this.now();
    while (this.jobs.length && this.inflight < this.maxInflight) {
      const j = this.jobs[0];
      const batch = j.items.slice(j.at, j.at + this.chunk);
      j.at += batch.length; this.queued -= batch.length;
      if (j.at >= j.items.length) this.jobs.shift();
      const b0 = this.now();
      let p: Promise<void>;
      try { p = this.backend.issue(batch); } catch (err) { p = Promise.reject(err); }
      const cost = this.now() - b0;
      this.track(j, p);
      const per = cost / batch.length, want = Math.floor((this.sliceMs * 0.6) / Math.max(0.05, per));
      this.chunk = Math.max(1, Math.min(this.maxChunk, want, this.chunk + 1));
      if (this.now() - t0 >= this.sliceMs * 0.7) break;
    }
    const spent = this.now() - t0;
    this.cpuMs += spent;
    this.maxSliceMs = Math.max(this.maxSliceMs, spent);
    if (this.jobs.length && this.inflight < this.maxInflight) this.kick();
    else this.flushWaiters();
  };
}

/** Resolve with `fallback` if `p` takes longer than `ms`. */
export function withTimeout<R>(p: Promise<R>, ms: number, fallback: () => R): Promise<R> {
  let t: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<R>((r) => { t = setTimeout(() => r(fallback()), ms); })]).finally(() => clearTimeout(t));
}
