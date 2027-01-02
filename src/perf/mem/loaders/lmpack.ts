import type * as THREE from 'three';
import { canRelease, isReleased, releaseCopy } from '../../../core/releaseCopy';
import { memSave } from '../flags';

/** Tells whether the world is loading behind a loading screen. */
export const lmLoad = { busy: () => false };

/** Whether landmark texture compression runs early and lets go of its copies. */
export const leanPack = () => memSave('loaders') && canRelease();

export const lmStats = { early: 0, released: 0, forgotten: 0, repainted: 0, reuploads: 0 };

/** How an original texture's pixels can be made again. */
const makers = new WeakMap<THREE.Texture, () => unknown>();
/** Remember how to paint `t` again, for textures that are disposed and used later. */
export function canRepaint(t: THREE.Texture, make: () => unknown) { if (memSave('loaders')) makers.set(t, make); }
export const repaintable = (t: THREE.Texture) => makers.has(t);
export function repaint(t: THREE.Texture): boolean {
  const make = makers.get(t);
  if (!make) return false;
  const img = make();
  if (!img) return false;
  (t.source as any).data = img;
  (t.source as any).dataReady = true;
  t.needsUpdate = true;
  lmStats.repainted++;
  return true;
}

/** Drop the CPU copy of an uploaded compressed texture. */
export function dropPacked(c: THREE.Texture) {
  const n = releaseCopy(c, 'landmark textures');
  if (!n) return;
  lmStats.released += n;
  // Counts uploads that find the copy gone.
  Object.defineProperty(c.source, 'dataReady', { configurable: true, enumerable: true, get: () => { lmStats.reuploads++; return false; }, set: () => {} });
}

/** Lets go of cached references to an original that was disposed and can't be rebuilt. */
export const lmCache = { drop: (_t: THREE.Texture): void => {} };

/** Make `lmCache.drop` evict such an original, and materials showing it, from these caches. */
export function evictDead(texs: Map<string, THREE.Texture>, mats: Map<string, THREE.Material>) {
  lmCache.drop = (t) => {
    for (const [k, v] of texs) if (v === t) texs.delete(k);
    for (const [k, m] of mats) { const a = m as THREE.MeshStandardMaterial; if (a.map === t || a.emissiveMap === t) mats.delete(k); }
  };
}

/** Whether the pixels of a compressed copy were let go. */
export const dropped = (c: THREE.Texture) => isReleased((c.mipmaps as unknown as { data?: unknown }[])[0]?.data);

interface Job { n: number }
interface Wait<P> { ok(p: P): void; no(e: Error): void }
interface Slot<P> { w: Worker; jobs: Map<number, Wait<P>>; dog?: ReturnType<typeof setTimeout> }

/**
 * A few compression workers. Each holds one job in hand and one queued behind it, so a busy main
 * thread doesn't leave workers idle. A worker that fails or stays silent for `limitMs` is stopped and its jobs fail.
 */
export class Lanes<J extends Job, P> {
  private slots: Slot<P>[] = [];
  private queue: (() => void)[] = [];
  private busy = 0;
  private idle: ReturnType<typeof setTimeout> | undefined;
  /** Called when a worker with jobs in hand is stopped. */
  onDeath?: () => void;

  constructor(private make: () => Worker, private width: () => number, private idleMs = 5000, private ahead = 2, private limitMs = 30000) {}

  private get room() { return this.width() * this.ahead; }

  async run<R>(f: () => Promise<R>): Promise<R> {
    if (this.busy >= this.room) await new Promise<void>((r) => this.queue.push(r));
    else this.busy++;
    try { return await f(); } finally {
      this.busy--;
      while (this.queue.length && this.busy < this.room) { this.busy++; this.queue.shift()!(); }
    }
  }

  post(job: J, move: Transferable[]): Promise<P> {
    clearTimeout(this.idle);
    let s = this.slots.reduce<Slot<P> | null>((a, x) => (!a || x.jobs.size < a.jobs.size ? x : a), null);
    if (!s || (s.jobs.size && this.slots.length < this.width())) s = this.start();
    const slot = s;
    return new Promise<P>((ok, no) => {
      slot.jobs.set(job.n, { ok, no });
      try { slot.w.postMessage(job, move); } catch (e) { slot.jobs.delete(job.n); no(e as Error); return; }
      if (slot.jobs.size === 1) this.watch(slot);
    });
  }

  /** Time the job in hand. */
  private watch(s: Slot<P>) {
    clearTimeout(s.dog);
    if (s.jobs.size) s.dog = setTimeout(() => this.kill(s, 'worker timed out'), this.limitMs);
  }

  private kill(s: Slot<P>, why: string) {
    clearTimeout(s.dog);
    s.w.terminate();
    this.slots = this.slots.filter((x) => x !== s);
    const all = [...s.jobs.values()]; s.jobs.clear();
    if (all.length) this.onDeath?.();
    for (const j of all) j.no(new Error(why));
  }

  private start(): Slot<P> {
    const s: Slot<P> = { w: this.make(), jobs: new Map() };
    s.w.onmessage = (e) => {
      const j = s.jobs.get(e.data.n); s.jobs.delete(e.data.n);
      if (e.data.packed) j?.ok(e.data.packed); else j?.no(new Error(e.data.error));
      this.watch(s);
      if (this.slots.every((x) => !x.jobs.size)) { clearTimeout(this.idle); this.idle = setTimeout(() => this.stop(), this.idleMs); }
    };
    s.w.onerror = (e) => this.kill(s, e.message || 'worker failed');
    this.slots.push(s);
    return s;
  }

  stop() {
    for (const s of this.slots) if (!s.jobs.size) s.w.terminate();
    this.slots = this.slots.filter((s) => s.jobs.size);
  }
}

/** Resolves with `p`, or after `ms` at the latest. */
export function atMost(p: Promise<unknown>, ms: number): Promise<void> {
  return new Promise((done) => {
    const end = () => { clearTimeout(timer); done(); };
    const timer = setTimeout(end, ms);
    p.then(end, end);
  });
}
