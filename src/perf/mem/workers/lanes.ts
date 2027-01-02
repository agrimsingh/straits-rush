import type { WorkerLike } from '../../../world/engine/stream/pool';

interface Real { w: WorkerLike; lanes: Set<Lane>; load: number; warm: Set<string>; /** Building a practice job before it takes real ones. */ practice?: boolean }

class Lane implements WorkerLike {
  onmessage: WorkerLike['onmessage'] = null;
  onerror: WorkerLike['onerror'] = null;
  onmessageerror: WorkerLike['onmessageerror'] = null;
  real: Real | null = null;
  job = -1;
  constructor(private mux: Lanes) {}
  postMessage(m: any) { this.mux.post(this, m); }
  terminate() { this.mux.close(this); }
}

/**
 * Lets a worker pool keep several jobs queued on each real worker, so workers carry on while the
 * main thread is busy. Each lane looks like a worker of its own to the pool.
 */
export class Lanes {
  private reals: Real[] = [];
  private jobs = new Map<number, Lane>();
  private open = new Set<Lane>();
  /** Real workers allowed. */
  max: number;
  spawned = 0;
  onPost: ((type: string) => void) | null = null;
  /** Called when a helper is ready for jobs. */
  onReady: (() => void) | null = null;
  private recent: any = null;

  constructor(private create: () => WorkerLike, max: number) { this.max = max; }

  get alive() { return this.reals.length; }
  get ready() { return this.reals.filter((r) => !r.practice).length; }

  /** Start one more worker and let it practise on a recent job, since a worker's first build is slow. */
  help() {
    const m = this.recent;
    if (!m || !this.reals.length) return false;
    let r: Real;
    try { r = this.spawn(); } catch { return false; }
    r.practice = true; r.warm.add(m.path);
    try { r.w.postMessage({ ...m, job: -1 }); } catch { this.drop(r); return false; }
    return true;
  }
  get busy() { return this.reals.filter((r) => r.load > 0).length; }

  lane(): WorkerLike {
    // Surface a failure to create workers where the pool expects it.
    if (!this.reals.length) this.spawn();
    const l = new Lane(this);
    this.open.add(l);
    return l;
  }

  private spawn(): Real {
    const r: Real = { w: this.create(), lanes: new Set(), load: 0, warm: new Set() };
    this.spawned++;
    r.w.onmessage = (e) => {
      if (r.practice) {
        if (e.data?.started) return;
        if (e.data?.error) { this.drop(r); return; }
        r.practice = false; this.onReady?.();
        return;
      }
      const l = this.jobs.get(e.data?.job);
      if (!l) return;
      if (!e.data.started) { this.jobs.delete(l.job); l.job = -1; r.load--; }
      // A worker may remember a failed download, so retries need a fresh one.
      if (e.data.init && e.data.error) {
        r.lanes.delete(l); l.real = null;
        const hit = [...r.lanes].filter((o) => o.job >= 0), ids = hit.map((o) => o.job);
        this.drop(r);
        l.onmessage?.(e);
        hit.forEach((o, i) => o.onmessage?.({ data: { ...e.data, job: ids[i] } }));
        return;
      }
      l.onmessage?.(e);
    };
    r.w.onerror = (e) => this.fail(r, (l) => l.onerror?.(e));
    r.w.onmessageerror = (e) => this.fail(r, (l) => l.onmessageerror?.(e));
    this.reals.push(r);
    return r;
  }

  private drop(r: Real) {
    const i = this.reals.indexOf(r);
    if (i < 0) return;
    this.reals.splice(i, 1);
    r.w.onmessage = r.w.onerror = r.w.onmessageerror = null;
    r.w.terminate();
    for (const l of r.lanes) { l.real = null; if (l.job >= 0) this.jobs.delete(l.job); l.job = -1; }
    r.lanes.clear();
  }

  private fail(r: Real, tell: (l: Lane) => void) {
    const hit = [...r.lanes].filter((l) => l.job >= 0);
    this.drop(r);
    for (const l of hit) tell(l);
  }

  private bind(l: Lane, r: Real) {
    if (l.real === r) return;
    l.real?.lanes.delete(l);
    l.real = r; r.lanes.add(l);
  }

  post(l: Lane, m: any) {
    if (m.type === 'cancel') { if (l.job === m.job) l.real?.w.postMessage(m); return; }
    this.onPost?.(m.type);
    if (m.type === 'warm') {
      while (this.reals.length < this.max) { try { this.spawn(); } catch { break; } }
      for (const r of this.reals) if (!r.warm.has(m.path)) { r.warm.add(m.path); r.w.postMessage(m); }
      return;
    }
    let r: Real | undefined;
    for (const x of this.reals) if (!x.practice && (!r || x.load < r.load)) r = x;
    // A middling tile exercises most of the code cheaply.
    if (!this.recent || m.input.lod === 1 || m.path !== this.recent.path || (this.recent.input.lod > 1 && m.input.lod < 2)) this.recent = m;
    if (!r || (r.load > 0 && this.reals.length < this.max)) {
      try { r = this.spawn(); } catch (e) {
        if (!r) { queueMicrotask(() => l.onerror?.({ message: String((e as Error)?.message ?? e) })); return; }
      }
    }
    this.bind(l, r);
    r.warm.add(m.path);
    l.job = m.job; r.load++; this.jobs.set(m.job, l);
    try { r.w.postMessage(m); } catch (e) { this.jobs.delete(m.job); l.job = -1; r.load--; throw e; }
  }

  close(l: Lane) {
    if (!this.open.delete(l)) return;
    const r = l.real;
    if (r) {
      r.lanes.delete(l); l.real = null;
      if (l.job >= 0) {
        // The pool gave up on a running job: the worker goes with it, and its other jobs are retried.
        this.jobs.delete(l.job); l.job = -1;
        this.fail(r, (o) => o.onerror?.({ message: 'worker restarted' }));
      } else if (!r.load && this.reals.length > this.max) this.drop(r);
    }
    if (!this.open.size) { this.recent = null; for (const x of this.reals.slice()) this.drop(x); }
  }

  /** Stop idle real workers beyond `keep`. */
  shrink(keep: number) {
    this.max = Math.max(1, keep);
    for (const r of this.reals.slice().reverse()) if (this.reals.length > keep && !r.load) this.drop(r);
  }
}
