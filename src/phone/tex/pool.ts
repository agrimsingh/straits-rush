/** At most two transcoder workers, shared by the page and shut down when idle. */
import basisJsUrl from 'three/examples/jsm/libs/basis/basis_transcoder.js?url';
import basisWasmUrl from 'three/examples/jsm/libs/basis/basis_transcoder.wasm?url';
import { startBasis, transcode, type TranscodeJob, type Transcoded } from './transcode';

export interface WorkerLike {
  onmessage: ((e: MessageEvent) => void) | null;
  onerror: ((e: any) => void) | null;
  postMessage(m: unknown, t?: Transferable[]): void;
  terminate(): void;
}
interface Task { job: TranscodeJob; ok(r: Transcoded): void; fail(e: Error): void; spare?: ArrayBuffer }
interface Slot { w: WorkerLike; task: Task | null; id: number }

export interface PoolOptions {
  limit?: number;
  idleMs?: number;
  timeoutMs?: number;
  source?: () => Promise<{ js: string; wasm: ArrayBuffer }>;
  spawn?: (() => WorkerLike) | null;
}

async function fetchSource() {
  const get = async (u: string) => { const r = await fetch(u); if (!r.ok) throw new Error(`transcoder ${u}: ${r.status}`); return r; };
  const [js, wasm] = await Promise.all([get(basisJsUrl).then((r) => r.text()), get(basisWasmUrl).then((r) => r.arrayBuffer())]);
  return { js, wasm };
}
const spawnWorker = (): WorkerLike => new Worker(new URL('./transcode.worker.ts', import.meta.url), { type: 'module', name: 'phone-tex' }) as unknown as WorkerLike;

export class TranscoderPool {
  readonly limit: number;
  readonly idleMs: number;
  private timeoutMs: number;
  private load: () => Promise<{ js: string; wasm: ArrayBuffer }>;
  private spawn: (() => WorkerLike) | null;
  private src: Promise<{ js: string; wasm: ArrayBuffer }> | null = null;
  private inline: Promise<any> | null = null;
  private slots: Slot[] = [];
  private queue: Task[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private seq = 0;
  private proven = false;
  started = 0;
  done = 0;

  constructor(o: PoolOptions = {}) {
    const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
    this.limit = Math.max(1, Math.min(2, o.limit ?? (cores >= 6 ? 2 : 1)));
    this.idleMs = o.idleMs ?? 4000;
    this.timeoutMs = o.timeoutMs ?? 30000;
    this.load = o.source ?? fetchSource;
    this.spawn = o.spawn !== undefined ? o.spawn : typeof Worker === 'function' ? spawnWorker : null;
  }

  get workers() { return this.slots.length; }
  get pending() { return this.queue.length + this.slots.filter((s) => s.task).length; }

  private source() {
    return (this.src ??= this.load().catch((e) => { this.src = null; throw e; }));
  }

  async run(job: TranscodeJob): Promise<Transcoded> {
    const src = await this.source();
    clearTimeout(this.timer);
    if (!this.spawn) return this.runInline(src, job);
    return new Promise<Transcoded>((ok, fail) => { this.queue.push({ job, ok, fail }); this.pump(src); });
  }

  private async runInline(src: { js: string; wasm: ArrayBuffer }, job: TranscodeJob) {
    const b = await (this.inline ??= startBasis(src.js, src.wasm));
    try { const r = transcode(b, job); this.done++; return r; } finally { this.arm(); }
  }

  /** Workers cannot start here: carry on in this thread. */
  private abandon(src: { js: string; wasm: ArrayBuffer }, lost: Task[]) {
    this.spawn = null;
    for (const s of this.slots) { s.w.terminate(); if (s.task) lost.push(s.task); s.task = null; }
    this.slots = [];
    for (const t of [...lost, ...this.queue.splice(0)]) {
      const buf = t.spare ?? t.job.buf;
      if (!buf.byteLength) { t.fail(new Error('transcoder worker failed')); continue; }
      this.runInline(src, { ...t.job, buf }).then(t.ok, t.fail);
    }
  }

  private pump(src: { js: string; wasm: ArrayBuffer }) {
    if (!this.spawn) { if (this.queue.length) this.abandon(src, []); return; }
    while (this.queue.length) {
      let s = this.slots.find((x) => !x.task);
      if (!s) {
        // A second worker only pays off for a real backlog.
        if (this.slots.length >= this.limit || (this.slots.length && this.queue.length < 3)) return;
        let w: WorkerLike;
        try { w = this.spawn(); w.postMessage({ js: src.js, wasm: src.wasm }); } catch { this.abandon(src, []); return; }
        const slot: Slot = (s = { w, task: null, id: 0 });
        w.onmessage = (e) => {
          const t = slot.task;
          if (!t || e.data.id !== slot.id) return;
          slot.task = null;
          if (e.data.broken) { this.abandon(src, [t]); return; }
          if (e.data.error) t.fail(new Error(e.data.error)); else { this.done++; this.proven = true; t.ok(e.data.r); }
          this.pump(src);
        };
        w.onerror = (e) => {
          if (!this.proven) { e?.preventDefault?.(); this.abandon(src, []); return; }
          this.kill(slot, new Error(`transcoder worker failed: ${e?.message ?? 'error'}`), src);
        };
        this.slots.push(slot);
        this.started++;
      }
      const slot = s, t = (slot.task = this.queue.shift()!), id = (slot.id = ++this.seq);
      const dog = setTimeout(() => { if (slot.task === t) this.kill(slot, new Error('transcoder timed out'), src); }, this.timeoutMs);
      const ok = t.ok, fail = t.fail;
      t.ok = (r) => { clearTimeout(dog); ok(r); };
      t.fail = (e) => { clearTimeout(dog); fail(e); };
      // Until a worker has proved itself, keep the bytes for the fallback.
      if (!this.proven) t.spare = t.job.buf.slice(0);
      slot.w.postMessage({ id, job: t.job }, [t.job.buf]);
    }
    if (!this.slots.some((s) => s.task)) this.arm();
  }

  private kill(s: Slot, err: Error, src: { js: string; wasm: ArrayBuffer }) {
    s.w.terminate();
    this.slots = this.slots.filter((x) => x !== s);
    const t = s.task; s.task = null;
    t?.fail(err);
    this.pump(src);
  }

  private arm() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.stop(), this.idleMs);
    (this.timer as any).unref?.();
  }

  /** Shut down idle workers now. The next job starts them again. */
  stop() {
    clearTimeout(this.timer);
    if (this.pending) return;
    for (const s of this.slots) s.w.terminate();
    this.slots = [];
    this.inline = null;
  }
}
