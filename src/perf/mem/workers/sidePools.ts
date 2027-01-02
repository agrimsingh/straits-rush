import { workersOn } from './tilePool';

interface Port { postMessage(m: any): void; terminate(): void; onmessage: ((e: any) => void) | null; onerror: ((e: any) => void) | null }
interface Slot<W extends Port = Port> { w: W; busy: number }

/**
 * Trims a pool of interchangeable building workers that each take one start-up message, then
 * state messages and jobs. At most two run; the second stops once idle and comes back for a
 * backlog with the same start-up and state messages.
 */
export class SpareWorkers<W extends Port> {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private state = new Map<string, unknown>();
  private stopped = false;
  private readonly max: number;

  /** Takes over `pool` right after its workers started. Null when there is nothing to trim. */
  static adopt<W extends Port>(pool: Slot<W>[], create: () => W, init: () => unknown, o?: { idleMs: number; backlog: number }) {
    return workersOn() && pool.length > 1 ? new SpareWorkers(pool, create, init(), o) : null;
  }

  private constructor(private pool: Slot<W>[], private create: () => W, private init: unknown, private o = { idleMs: 8000, backlog: 12 }) {
    this.max = Math.min(pool.length, 2);
    for (const s of pool.splice(this.max)) s.w.terminate();
    for (const s of pool) this.watch(s, s === pool[0]);
  }

  private watch(s: Slot<W>, first: boolean) {
    const w = s.w, post = w.postMessage.bind(w), land = w.onmessage;
    if (first) w.postMessage = (m: any) => { if (m.job === undefined) this.state.set(m.t, m); post(m); };
    w.onmessage = (e) => { land?.call(w, e); this.settled(); };
  }

  /** Called before queued work is handed out. */
  demand(queued: number) {
    while (!this.stopped && queued >= this.o.backlog && this.pool.length < this.max) {
      let w: W;
      try { w = this.create(); } catch { return; }
      const s: Slot<W> = { w, busy: 0 }, lead = this.pool[0];
      w.onerror = lead.w.onerror;
      // The lead's handler counts its own jobs down, so lend it this one's.
      w.onmessage = (e) => { s.busy--; lead.busy++; lead.w.onmessage?.call(lead.w, e); };
      w.postMessage(this.init);
      for (const m of this.state.values()) w.postMessage(m);
      this.pool.push(s);
    }
  }

  private settled() {
    if (this.stopped || this.pool.length <= 1) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.trim(), this.o.idleMs);
  }

  trim() {
    if (this.stopped) return;
    if (this.pool.some((s) => s.busy > 0)) { this.settled(); return; }
    for (const s of this.pool.splice(1)) s.w.terminate();
  }

  stop() { this.stopped = true; clearTimeout(this.timer); this.init = null; this.state.clear(); }
}
