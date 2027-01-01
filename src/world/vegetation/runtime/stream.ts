/** Background loading of finer vegetation detail after play starts. */

export interface StreamTask {
  /** Lower runs first; Infinity means not wanted now. */
  rank: () => number;
  run: () => Promise<void>;
  /** Expected bytes, for loading within a budget. */
  cost?: number;
}

export interface StreamStats { pending: number; active: number; done: number; failed: number; mb: number }

/** Runs wanted tasks nearest first, a few at a time. */
export class Streamer {
  private tasks: StreamTask[] = [];
  private running = new Set<Promise<void>>();
  private open = false;
  private dead = false;
  bytes = 0;
  readonly stats: StreamStats = { pending: 0, active: 0, done: 0, failed: 0, mb: 0 };
  constructor(private limit = 3) {}

  add(t: StreamTask) { this.tasks.push(t); this.stats.pending = this.tasks.length; }
  get idle() { return !this.tasks.length && !this.stats.active; }
  start() { this.open = true; this.pump(); }
  stop() { this.dead = true; this.tasks = []; }

  pump() {
    if (!this.open || this.dead) return;
    while (this.stats.active < this.limit && this.tasks.length) {
      let best = -1, r = Infinity;
      for (let i = 0; i < this.tasks.length; i++) { const k = this.tasks[i].rank(); if (k < r) { r = k; best = i; } }
      if (best < 0) break;
      const [t] = this.tasks.splice(best, 1);
      const p: Promise<void> = this.exec(t).then(() => { this.running.delete(p); this.pump(); });
      this.running.add(p);
    }
    this.stats.pending = this.tasks.length;
  }

  /** Run the wanted tasks at once, best first, while they fit in `budget` bytes. */
  async preload(budget: number) {
    const list = this.tasks.map((t) => [t.rank(), t] as const).filter(([k, t]) => k < Infinity && t.cost !== undefined).sort((a, b) => a[0] - b[0]);
    const now: Promise<void>[] = [];
    for (const [, t] of list) {
      if (t.cost! > budget) continue;
      budget -= t.cost!;
      this.tasks.splice(this.tasks.indexOf(t), 1);
      now.push(this.exec(t));
    }
    this.stats.pending = this.tasks.length;
    await Promise.all(now);
  }

  /** Resolves when nothing wanted is still loading. */
  async drain() {
    this.start();
    while (this.running.size && !this.dead) { await Promise.race(this.running); await null; }
  }

  private async exec(t: StreamTask) {
    this.stats.active++;
    try { await t.run(); this.stats.done++; } catch (e) { this.stats.failed++; console.debug('[vegetation] detail unavailable', e); }
    this.stats.active--;
    this.stats.mb = +(this.bytes / 1048576).toFixed(2);
  }
}
