/** Timeline of boot and race-start phases. Read by src/world/engine/bench/boot.mjs through `__game.app.bootTrace`. */
export interface BootSpan { name: string; start: number; ms: number; sync?: number }

const now = () => performance.now();

export const bootTrace = {
  spans: [] as BootSpan[],
  /** Time spent in live frames while booting. */
  live: { frames: 0, ms: 0 },
  on: true,
  /** Record how long `fn` takes. `sync` is the part before its first await. */
  async span<T>(name: string, fn: () => T | Promise<T>): Promise<T> {
    if (!this.on) return fn();
    const start = now();
    let sync = 0;
    try { const r = fn(); sync = now() - start; return await r; }
    finally { this.add(name, start, sync); }
  },
  add(name: string, start: number, sync?: number) {
    if (this.on && this.spans.length < 2000) this.spans.push({ name, start: Math.round(start), ms: Math.round(now() - start), ...(sync === undefined ? {} : { sync: Math.round(sync) }) });
  },
  /** Note when a tracked job finishes, without changing it. */
  watch(name: string, p: Promise<unknown>) {
    if (!this.on) return;
    const start = now();
    const done = () => { if (now() - start > 100) this.add(name, start); };
    p.then(done, done);
  },
};

let current = 'boot';
export const bootPhase = () => current;
/** Mark the phase that later tracked jobs are attributed to. */
export function enterPhase(name: string) { current = name; return now(); }
export function leavePhase(name: string, start: number) { bootTrace.add(name, start); }
