// Sends landmark builds to workers. A landmark whose build cannot cross threads stays on the main thread.
import type * as THREE from 'three';
import { applyGlassPass } from '../glasspass';
import { runHostLoads } from '../hostload';
import { getShaderTier } from '../material';
import type { Lod, QualityTier } from '../pure';
import { measure, type LandmarkDef, type LandmarkEnv, type LodStats } from '../runtime';
import type { BuildJob } from './build.worker';
import { unpack, type Packed } from './pack';

type Built = { root: THREE.Object3D; stats: LodStats };
type Reply = { n: number; packed?: Packed; stats?: LodStats; error?: string; glb?: string; bakes?: string[] };
export interface WorkerPort { postMessage(m: BuildJob): void; onmessage: ((e: { data: Reply }) => void) | null; onerror: ((e: unknown) => void) | null; terminate(): void }
/** Told about builds started ahead of need. */
export interface AheadHooks { bakes?(id: string, lod: Lod, paths: string[]): void; glb?(id: string, file: string): void }

const TIMEOUT_MS = 30000;
const MAIN = 'main thread';

interface Slot { w: WorkerPort; jobs: Map<number, { ok(r: Reply): void; no(e: Error): void }>; dead: boolean }
type Job = Omit<BuildJob, 'n'>;

export class Offload {
  private slots: Slot[] = [];
  private home = new Map<string, Slot>();
  private ahead = new Map<string, { job: Job; r: Promise<Reply> }>();
  private n = 0;
  private gone = false;
  readonly stats = { built: 0, ahead: 0, workerMs: 0, adoptMs: 0, adoptMaxMs: 0, fallback: {} as Record<string, string> };

  constructor(private size = 2, private create: () => WorkerPort = () => new Worker(new URL('./entry.worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerPort) {}

  /** Whether this landmark builds in a worker. */
  handles(def: LandmarkDef) {
    return !def.update && !def.movers && def.worker !== false && !(def.id in this.stats.fallback);
  }

  private spawn(): Slot {
    const s: Slot = { w: this.create(), jobs: new Map(), dead: false };
    s.w.onmessage = (e) => { const j = s.jobs.get(e.data.n); s.jobs.delete(e.data.n); j?.ok(e.data); };
    s.w.onerror = (e) => this.kill(s, (e as ErrorEvent)?.message || 'worker failed');
    this.slots.push(s);
    return s;
  }
  private kill(s: Slot, why: string) {
    s.dead = true; s.w.terminate();
    for (const j of s.jobs.values()) j.no(new Error(why));
    s.jobs.clear();
   
  }

  private send(job: Job): Promise<Reply> {
    return new Promise<Reply>((ok, no) => {
      if (this.gone) { no(new Error('disposed')); return; }
      // Module state inside a worker belongs to one landmark, so it always returns to the same one.
      let s = this.home.get(job.id);
      if (!s) {
        s = this.slots.length < this.size ? this.spawn() : this.slots.filter((x) => !x.dead).sort((x, y) => x.jobs.size - y.jobs.size)[0] ?? this.slots[0];
        this.home.set(job.id, s);
      }
      if (s.dead) { no(new Error('worker stopped')); return; }
      const slot = s, n = ++this.n, t = setTimeout(() => this.kill(slot, 'worker timed out'), TIMEOUT_MS);
      slot.jobs.set(n, { ok: (x) => { clearTimeout(t); ok(x); }, no: (e) => { clearTimeout(t); no(e); } });
      slot.w.postMessage({ n, ...job });
    });
  }

  /** Generate a level now and hold the result, unadopted, until build() asks for it. */
  prepare(id: string, lod: Lod, quality: LandmarkEnv['quality'], tier: QualityTier, shaderTier: number, hooks: AheadHooks = {}) {
    const key = id + ':' + lod;
    if (this.ahead.has(key) || id in this.stats.fallback) return;
    const job: Job = { id, lod, quality, tier, shaderTier, ahead: true };
    const r = this.send(job).catch((e: Error): Reply => ({ n: 0, error: e.message }));
    this.ahead.set(key, { job, r });
    void r.then((x) => {
      if (this.gone) return;
      if (x.bakes?.length) hooks.bakes?.(id, lod, x.bakes);
      if (x.error && x.error !== MAIN) this.stats.fallback[id] = x.error;
      if (x.glb) hooks.glb?.(id, x.glb);
    });
  }
  /** Drop held results nobody asked for. */
  dropPrepared() {
    for (const { r } of this.ahead.values()) void r.then((x) => x.packed?.texs.forEach((t) => t.image?.close()));
    this.ahead.clear();
  }

  /** Resolves null when the caller should build on the main thread. */
  async build(def: LandmarkDef, lod: Lod, quality: LandmarkEnv['quality'], tier: QualityTier): Promise<Built | null> {
    if (!this.handles(def)) return null;
    try {
      const job: Job = { id: def.id, lod, quality, tier, shaderTier: getShaderTier() };
      const key = def.id + ':' + lod, a = this.ahead.get(key);
      let r: Reply | null = null;
      if (a) {
        this.ahead.delete(key);
        const x = await a.r;
        if (a.job.quality === quality && a.job.tier === tier && a.job.shaderTier === job.shaderTier) { r = x; if (x.packed) this.stats.ahead++; }
        else x.packed?.texs.forEach((t) => t.image?.close());
      }
      r ??= await this.send(job);
      if (!r.packed) throw new Error(r.error ?? 'empty reply');
      if (r.packed.loads && !(await runHostLoads(r.packed.loads))) { r.packed.texs.forEach((t) => t.image?.close()); throw new Error('unknown loader'); }
      const t0 = performance.now();
      const root = unpack(r.packed);
      applyGlassPass(root);
      const ms = performance.now() - t0;
      this.stats.built++; this.stats.workerMs += r.stats!.buildMs; this.stats.adoptMs += ms; this.stats.adoptMaxMs = Math.max(this.stats.adoptMaxMs, ms);
      // Sign quads only exist once placed here.
      return { root, stats: { ...r.stats!, tris: measure(root).tris } };
    } catch (e) {
      this.stats.fallback[def.id] = (e as Error)?.message ?? String(e);
      return null;
    }
  }
  dispose() { this.gone = true; for (const s of this.slots) if (!s.dead) this.kill(s, 'disposed'); this.slots = []; this.home.clear(); this.ahead.clear(); }
}
