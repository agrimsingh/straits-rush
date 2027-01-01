/** Higher runs first. Any finite number works. */
export const Priority = { critical: 100, high: 50, normal: 0, low: -50, background: -100 } as const;

export interface Ticket<T> { promise: Promise<T>; priority: number; cancel(): boolean }

interface Job<T = any> { run: () => Promise<T>; prio: () => number; seq: number; ok: (v: T) => void; fail: (e: unknown) => void }

export const abortError = () => Object.assign(new Error('asset load aborted'), { name: 'AbortError' });

/** Concurrency-limited priority queue. Priorities are read at dispatch, and waiting jobs age so they cannot starve. */
export class LoadQueue {
  private waiting: Job[] = [];
  private seq = 0;
  active = 0;
  /** Priority gained per job dispatched while waiting. */
  aging = 0.2;
  constructor(public concurrency = 8) {}
  get queued() { return this.waiting.length; }

  push<T>(run: () => Promise<T>, priority: number | (() => number) = 0): Ticket<T> {
    const t: Ticket<T> = { promise: null!, priority: typeof priority === 'number' ? priority : 0, cancel: () => false };
    let job!: Job<T>;
    t.promise = new Promise<T>((ok, fail) => { job = { run, ok, fail, seq: this.seq++, prio: typeof priority === 'function' ? priority : () => t.priority }; });
    t.cancel = () => {
      const i = this.waiting.indexOf(job);
      if (i < 0) return false;
      this.waiting.splice(i, 1); job.fail(abortError()); return true;
    };
    this.waiting.push(job);
    // Defer dispatch one microtask so a burst of requests is ordered.
    queueMicrotask(() => this.pump());
    return t;
  }
  pump() {
    while (this.active < this.concurrency && this.waiting.length) {
      let best = 0, score = -Infinity;
      for (let i = 0; i < this.waiting.length; i++) {
        const j = this.waiting[i], s = j.prio() + (this.seq - j.seq) * this.aging;
        if (s > score) { score = s; best = i; }
      }
      const [j] = this.waiting.splice(best, 1);
      this.active++;
      let p: Promise<any>;
      try { p = Promise.resolve(j.run()); } catch (e) { p = Promise.reject(e); }
      p.then(j.ok, j.fail).finally(() => { this.active--; this.pump(); });
    }
  }
}

export interface CacheEntry<T = any> {
  key: string; path: string; kind: string;
  promise: Promise<T>;
  value?: T;
  ready: boolean;
  bytes: number;
  refs: number;
  /** Held by the legacy API until release(path). */
  pinned: boolean;
  used: number;
  priority: number;
  dispose(v: T): void;
}

/** Ref-counted LRU cache. Only settled entries with no references are evicted. */
export class AssetCache {
  readonly map = new Map<string, CacheEntry>();
  bytes = 0;
  evicted = 0;
  private clock = 0;
  constructor(public budget = 512 * 1048576) {}

  /** Cap on entries; idle ones are evicted beyond it. */
  maxEntries = 4096;
  private misses: CacheEntry[] = [];
  /** The map stays in least-recently-used order. */
  get(key: string) { const e = this.map.get(key); if (e) { e.used = ++this.clock; this.map.delete(key); this.map.set(key, e); } return e; }
  remember(e: CacheEntry) {
    this.misses.push(e);
    while (this.misses.length > 512) this.drop(this.misses.shift()!);
  }
  add(e: Omit<CacheEntry, 'used' | 'ready' | 'bytes' | 'refs' | 'pinned'>): CacheEntry {
    const full: CacheEntry = { ...e, used: ++this.clock, ready: false, bytes: 0, refs: 0, pinned: false };
    this.map.set(e.key, full);
    return full;
  }
  settle(e: CacheEntry, v: unknown, bytes: number) {
    if (this.map.get(e.key) !== e) { e.dispose(v); return; }
    e.value = v; e.ready = true; e.bytes = bytes; this.bytes += bytes;
    this.trim(this.budget, e);
  }
  static held(e: CacheEntry) { return e.refs > 0 || e.pinned; }
  drop(e: CacheEntry) {
    if (this.map.get(e.key) !== e) return;
    this.map.delete(e.key);
    if (e.ready) { this.bytes -= e.bytes; e.ready = false; try { e.dispose(e.value); } catch (err) { console.warn('[assets] dispose failed', err); } e.value = undefined; }
  }
  /** Evict least recently used idle entries until at most `target` bytes remain. */
  trim(target = this.budget, keep?: CacheEntry): number {
    if (this.bytes <= target && this.map.size <= this.maxEntries) return 0;
    let freed = 0;
    for (const e of this.map.values()) {
      if (this.bytes <= target && this.map.size <= this.maxEntries) break;
      if (!e.ready || e === keep || AssetCache.held(e)) continue;
      freed += e.bytes; this.evicted++; this.drop(e);
    }
    return freed;
  }
  setBudget(b: number) { this.budget = b; this.trim(); }
  idleBytes() { let n = 0; for (const e of this.map.values()) if (!AssetCache.held(e)) n += e.bytes; return n; }
}
