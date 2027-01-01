/** Spreads main-thread work over frames. */

type Job = () => void | Iterator<unknown>;

/** Runs queued callbacks and generators within a time budget per call to `run()`. */
export class JobQueue {
  private q: { job: Job | null; it: Iterator<unknown> | null }[] = [];
  constructor(public budgetMs = 2, private clock: () => number = () => performance.now()) {}
  get size() { return this.q.length; }
  /** A generator job yields between slices of work. Returns a cancel function. */
  add(job: (() => void) | Generator | Iterable<unknown>): () => void {
    const e = typeof job === 'function' ? { job: job as Job, it: null } : { job: null, it: job[Symbol.iterator]() };
    this.q.push(e);
    return () => { const i = this.q.indexOf(e); if (i >= 0) this.q.splice(i, 1); };
  }
  run(budgetMs = this.budgetMs) {
    const end = this.clock() + budgetMs;
    do {
      const e = this.q[0]; if (!e) return;
      try {
        if (e.job) { this.q.shift(); e.job(); }
        else if (e.it!.next().done) { const i = this.q.indexOf(e); if (i >= 0) this.q.splice(i, 1); }
      } catch (err) { const i = this.q.indexOf(e); if (i >= 0) this.q.splice(i, 1); throw err; }
    } while (this.clock() < end);
  }
}

/** Visits roughly 1/`every` of the items per frame, passing the time accumulated since that item's last visit. */
export class Staggered {
  private phase = 0; private acc: number[];
  constructor(private every = 4) { this.acc = new Array(every).fill(0); }
  each<T>(items: ArrayLike<T>, dt: number, fn: (item: T, dt: number, i: number) => void) {
    for (let i = 0; i < this.every; i++) this.acc[i] += dt;
    const p = (this.phase = (this.phase + 1) % this.every), d = this.acc[p]; this.acc[p] = 0;
    for (let i = p; i < items.length; i += this.every) fn(items[i], d, i);
  }
}
