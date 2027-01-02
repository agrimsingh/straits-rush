import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from '../../perf/mem/loaders/ktx2';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { DRACOLoader, DRACO_GLTF_CONFIG } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { AssetLoader, MaterialService } from '../../core/world-types';
import { guardedRead } from '../../core/guardedAsset';
import { loadGuard } from '../../core/loadGuard';
import { assetIO, assetKey, fetchAsset, AssetError, hasCustomReader, isNotFound, loadedIndex, movedKey, packAddress, packedKey, type AssetIO } from '../../core/assets-io';
import { QUALITY_PRESETS, type QualitySettings, type QualityTier } from '../../core/quality';
import { AssetCache, LoadQueue, Priority, abortError, type CacheEntry } from './assets/queue';
import { UploadQueue, collectObject, geometryBytes, textureBytes } from './assets/upload';
import { decodeImage, extOf, ktxAdapter, limitAll, limitTexture, mimeOf } from './assets/textures';
import { instanceModel, type InstanceOptions, type Placements } from './assets/instancing';
import { dropParserBytes } from '../../perf/mem/loaders/idle';
import { phoneAssets, type PhoneAssetHook } from './assets/phoneHook';
import { isPhone } from '../../phone/mode';
import type { StreamBudget } from './stream/budget';
import type { AssetScope, AssetKind, AssetPipeline, AssetProgress, AssetRef, AssetStats, LoadOptions, TextureOptions } from './assets/types';

export const ASSET_BASE = `${import.meta.env?.BASE_URL ?? '/'}__cursor/assets/`;

export interface AssetsConfig {
  concurrency?: number; retries?: number; retryDelayMs?: number; quality?: QualitySettings | QualityTier;
  memoryBudgetMB?: number; upload?: boolean;
  /** Opt in to downscaling: a fixed cap, or `downscale` for the cap of the current quality tier. */
  maxTextureSize?: number; downscale?: boolean;
  /** Custom backing store for tools and tests. */
  io?: AssetIO;
}

type Kind = Exclude<AssetKind, 'model'>;
type Opts = TextureOptions & { kind?: AssetKind };
const TEX_EXT = /^(png|jpe?g|webp|avif|ktx2|hdr|exr)$/;
const MB = 1048576;
const isExternal = (p: string) => /^(https?:|data:|blob:|\/)/.test(p) && !p.startsWith('/__cursor/assets/');

export function kindOf(path: string): Kind {
  const e = extOf(path);
  return e === 'glb' || e === 'gltf' ? 'gltf' : e === 'json' ? 'json' : TEX_EXT.test(e) ? 'texture' : 'binary';
}

/** The extended API of ctx.assets, or null for a mock that implements only AssetLoader. */
export const assetManager = (a: AssetLoader): Assets | null => (typeof (a as Assets).acquire === 'function' ? (a as Assets) : null);

/** Texture and buffer side data captured at load, before a material service swaps materials. */
interface Owned { geometries: Set<THREE.BufferGeometry>; materials: Set<THREE.Material>; textures: Set<THREE.Texture> }
interface Job { bytes: number; total: number; ctrl: AbortController; opts: Opts; maxSize: number; waiters: number }

let sharedKtx: { r: unknown; loader: KTX2Loader } | null = null;
let meshoptWorkers = false;

export class Assets implements AssetLoader, AssetPipeline {
  readonly queue: LoadQueue;
  readonly cache = new AssetCache();
  readonly uploads = new UploadQueue();
  private owned = new WeakMap<object, Owned>();
  private jobs = new Map<CacheEntry, Job>();
  private ktx: KTX2Loader | null = null;
  private draco: DRACOLoader | null = null;
  private io: AssetIO;
  private direct: boolean;
  private prog = { loaded: 0, failed: 0, total: 0, bytesLoaded: 0, bytesTotal: 0 };
  private listeners = new Set<(p: AssetProgress) => void>();
  private idleWaiters: (() => void)[] = [];
  private failedCount = 0;
  private indexBytes: number | null = null;
  private warned = false;
  private fixedBudget = false;
  private downscale = false;
  private phone: PhoneAssetHook | null = isPhone() ? phoneAssets.hook : null;
  materials?: MaterialService;
  anisotropy = 4;
  /** Longest texture edge for subsequent loads. Infinity (default) leaves textures untouched. */
  maxTextureSize = Infinity;
  retries = 2;
  retryDelayMs = 250;

  constructor(private renderer?: THREE.WebGLRenderer, cfg: AssetsConfig = {}) {
    this.queue = new LoadQueue(cfg.concurrency ?? 8);
    this.io = cfg.io ?? assetIO;
    this.direct = !!cfg.io;
    this.retries = cfg.retries ?? 2;
    this.retryDelayMs = cfg.retryDelayMs ?? 250;
    if (cfg.maxTextureSize) this.maxTextureSize = cfg.maxTextureSize;
    this.downscale = !!cfg.downscale;
    if (cfg.quality) this.setQuality(cfg.quality);
    if (cfg.memoryBudgetMB) this.setMemoryBudget(cfg.memoryBudgetMB);
    if (cfg.upload === false) this.uploads.enabled = false;
    this.phone?.attach(renderer);
  }
  get pending() { return this.jobs.size; }

  /** Apply a quality tier's anisotropy and budgets. Half of the tier's memory budget goes to assets. */
  setQuality(q: QualitySettings | QualityTier) {
    const s = typeof q === 'string' ? QUALITY_PRESETS[q] : q, cap = this.renderer?.capabilities;
    if (this.downscale) this.maxTextureSize = Math.min(Number(s.custom?.maxTextureSize ?? s.maxTextureSize), cap?.maxTextureSize ?? Infinity);
    if (!this.fixedBudget) this.cache.setBudget(Number(s.custom?.assetBudgetMB ?? s.memoryBudgetMB / 2) * MB);
    this.anisotropy = Math.min(s.anisotropy, cap?.getMaxAnisotropy() ?? Infinity);
    this.uploads.budgetMs = Math.max(2, s.streamBudgetMs);
  }

  url(path: string) {
    if (/^(https?:|data:|blob:|\/)/.test(path)) return path;
    return ASSET_BASE + path;
  }

  private get viaIO() { return this.direct || hasCustomReader(); }
  private async bytes(path: string, job?: Job): Promise<ArrayBuffer> {
    if (isExternal(path)) return this.net(path, job);
    if (!this.viaIO) {
      if (!packAddress(path) && !(await packedKey(path, this.io))) {
        try { return await this.net(path, job); } catch (e) {
          // A release published since this page loaded may have moved the file into a pack.
          if (job?.ctrl.signal.aborted || !(await movedKey(path, e, this.io))) throw e;
          if (job?.ctrl.signal.aborted) throw abortError();
        }
      }
    }
    const buf = await this.io.read(path);
    if (job) this.advance(job, buf.byteLength, buf.byteLength);
    return buf;
  }
  private async net(path: string, job?: Job) {
    const track = job && this.listeners.size ? (n: number, t: number) => this.advance(job, n, t || job.total) : undefined;
    const { buf } = await fetchAsset(this.url(path), { retries: this.retries, retryDelayMs: this.retryDelayMs, signal: job?.ctrl.signal, onBytes: track });
    if (job) this.advance(job, buf.byteLength, buf.byteLength);
    return buf;
  }

  // ---------- cache plumbing ----------
  private keyFor(kind: Kind, path: string, o: Opts) {
    if (kind === 'texture') return `t:${path}:${o.srgb ?? ''}:${o.repeat ? 1 : 0}:${o.flipY ?? ''}:${o.maxSize ?? ''}`;
    return `${kind[0]}:${path}`;
  }

  private entry(kind: Kind, path: string, o: Opts): CacheEntry {
    const key = this.keyFor(kind, path, o);
    const hit = this.cache.get(key);
    if (hit) { if ((o.priority ?? 0) > hit.priority) hit.priority = o.priority!; return hit; }
    if (!this.jobs.size) this.prog = { loaded: 0, failed: 0, total: 0, bytesLoaded: 0, bytesTotal: 0 };
    const maxSize = o.maxSize ?? this.maxTextureSize;
    const job: Job = { bytes: 0, total: 0, ctrl: new AbortController(), opts: o, waiters: 0, maxSize };
    const entry = this.cache.add({
      key, path, kind, priority: o.priority ?? 0, promise: null!,
      dispose: (v) => this.free(kind, v),
    });
    this.jobs.set(entry, job);
    this.prog.total++;
    this.emit();
    const idx = this.direct ? null : loadedIndex();
    if (idx) {
      this.indexBytes = idx.total.bytes;
      if (!isExternal(path)) { job.total = Number(idx.files[assetKey(path)]) || 0; this.prog.bytesTotal += job.total; }
    }
    entry.promise = (async () => {
      return this.queue.push(async () => {
        if (job.ctrl.signal.aborted) throw abortError();
        return this.create(kind, path, job);
      }, () => entry.priority).promise;
    })().then(async (v) => {
      // Upload outside the download queue so decoding of later assets overlaps.
      if (this.renderer && o.upload !== false && (kind === 'texture' || kind === 'gltf')) {
        await (kind === 'texture' ? this.upload(v) : this.uploadOwned(this.owned.get(v)!));
      }
      return v;
    }).then((v) => {
      const size = this.measure(kind, v, job);
      this.finish(entry, true);
      this.cache.settle(entry, v, size);
      this.onUsage?.();
      if (this.cache.bytes > this.cache.budget && !this.warned) { this.warned = true; console.warn(`[assets] ${(this.cache.bytes / MB).toFixed(0)} MB in use exceeds the ${(this.cache.budget / MB).toFixed(0)} MB budget`); }
      return v;
    }, (err) => {
      this.finish(entry, false, err?.name !== 'AbortError');
      // Legacy callers keep seeing the cached failure for missing files; later callers may retry transient errors.
      const known = loadGuard.on ? loadedIndex()?.files : undefined, forget = !!known && Object.prototype.hasOwnProperty.call(known, assetKey(path));
      if (!isNotFound(err) || !entry.pinned || forget) this.cache.drop(entry); else this.cache.remember(entry);
      throw err;
    });
    entry.promise.catch(() => {});
    return entry;
  }

  private finish(e: CacheEntry, ok: boolean, count = true) {
    const j = this.jobs.get(e);
    if (j) { this.prog.bytesLoaded += Math.max(0, j.total - j.bytes); j.bytes = j.total; }
    this.jobs.delete(e);
    if (ok) this.prog.loaded++; else { this.prog.failed++; if (count) this.failedCount++; }
    this.emit();
    if (!this.jobs.size) for (const w of this.idleWaiters.splice(0)) w();
  }

  private measure(kind: Kind, v: any, job: Job): number {
    if (kind === 'binary') return v.byteLength;
    if (kind === 'json') return job.total * 3;
    if (kind === 'texture') return textureBytes(v);
    const o = this.owned.get(v)!, seen = new Set<object>();
    let n = 0;
    for (const g of o.geometries) n += geometryBytes(g, seen);
    for (const t of o.textures) if (!seen.has(t.source)) { seen.add(t.source); n += textureBytes(t); }
    return n;
  }
  private free(kind: Kind, v: any) {
    const tex = (t: THREE.Texture) => { t.dispose(); (t.image as any)?.close?.(); };
    if (kind === 'texture') tex(v);
    else if (kind === 'gltf') {
      const o = this.owned.get(v);
      if (!o) return;
      for (const g of o.geometries) g.dispose();
      for (const t of o.textures) tex(t);
      for (const m of o.materials) m.dispose();
    }
  }

  /** Wait on an entry with per-caller cancellation. */
  private wait(e: CacheEntry, job: Job | undefined, signal?: AbortSignal): Promise<any> {
    if (!job) return e.promise;
    job.waiters++;
    if (!signal) return e.promise;
    return new Promise((ok, fail) => {
      const onAbort = () => {
        if (--job.waiters <= 0 && this.jobs.has(e)) { job.ctrl.abort(); this.cache.map.delete(e.key); e.promise.then((v) => this.free(e.kind as Kind, v), () => {}); }
        fail(abortError());
      };
      signal.addEventListener('abort', onAbort, { once: true });
      e.promise.then(ok, fail).finally(() => signal.removeEventListener('abort', onAbort));
    });
  }

  private pinned<T>(kind: Kind, path: string, o: Opts = {}): Promise<T> {
    if (o.signal?.aborted) return Promise.reject(abortError());
    const e = this.entry(kind, path, o);
    if (!o.signal) { e.pinned = true; return this.wait(e, this.jobs.get(e)); }
    return this.wait(e, this.jobs.get(e), o.signal).then((v) => { e.pinned = true; return v; });
  }

  // ---------- legacy API ----------
  async tryLoad<T>(p: Promise<T>) { try { return await p; } catch { return null; } }
  binary(path: string) { return this.pinned<ArrayBuffer>('binary', path); }
  json<T = any>(path: string): Promise<T> { return this.pinned<T>('json', path); }
  gltf(path: string): Promise<GLTF> { return this.pinned<GLTF>('gltf', path); }
  texture(path: string, opts: TextureOptions = {}): Promise<THREE.Texture> { return this.pinned('texture', path, opts); }
  private instance(g: GLTF) {
    const o = cloneSkinned(g.scene);
    o.animations = g.animations;
    this.materials?.adopt?.(o);
    return o;
  }
  async model(path: string) { return this.instance(await this.gltf(path)); }
  async preload(paths: string[], opts: LoadOptions = {}) {
    await Promise.allSettled(paths.map((p) => this.pinned(kindOf(p), p, opts)));
  }
  /** Drops the pin taken by the legacy methods and frees the asset now unless an acquire() holds it. */
  release(path: string) {
    for (const e of [...this.cache.map.values()]) if (e.path === path) {
      e.pinned = false;
      if (e.refs === 0) this.cache.drop(e);
    }
  }

  // ---------- extended API ----------
  async load<T = any>(path: string, o: Opts = {}): Promise<T> {
    const k = o.kind ?? kindOf(path);
    return k === 'model' ? (this.instance(await this.pinned<GLTF>('gltf', path, o)) as T) : this.pinned<T>(k, path, o);
  }
  async acquire<T = any>(path: string, o: Opts = {}): Promise<AssetRef<T>> {
    if (o.signal?.aborted) throw abortError();
    const k = o.kind ?? kindOf(path);
    const e = this.entry(k === 'model' ? 'gltf' : k, path, o);
    e.refs++;
    let live = true;
    const release = () => {
      if (!live) return;
      live = false; e.refs--; if (this.cache.map.get(e.key) === e) this.cache.get(e.key);
      this.cache.trim(); this.onUsage?.();
    };
    try {
      const v = await this.wait(e, this.jobs.get(e), o.signal);
      const value = k === 'model' ? this.instance(v) : v;
      return { path, value, release };
    } catch (err) { release(); throw err; }
  }
  async prefetch(paths: string[], o: LoadOptions = {}) {
    const all = (await Promise.all(paths.map((p) => (p.endsWith('/') ? this.io.list(p).then((l) => l.filter((f) => !f.endsWith('.pack.bin'))) : [p])))).flat();
    await Promise.allSettled(all.map((p) => { const e = this.entry(kindOf(p), p, { priority: Priority.background, ...o }); return this.wait(e, this.jobs.get(e), o.signal); }));
  }
  async instanced(path: string, placements: Placements, o: InstanceOptions & LoadOptions = {}) {
    const ref = await this.acquire<THREE.Object3D>(path, { ...o, kind: 'model' });
    const g = instanceModel(ref.value, placements, o), d = g.dispose;
    g.dispose = () => { d(); ref.release(); };
    return g;
  }
  has(path: string) { return this.io.has(path); }
  list(prefix?: string) { return this.io.list(prefix); }
  async findVariant(path: string, exts = ['ktx2', 'webp', 'png', 'jpg']) {
    const idx = await this.io.index();
    if (isExternal(path) || !idx || (await this.io.has(path))) return path;
    const stem = path.replace(/\.[a-z0-9]+$/i, '');
    for (const x of exts) if (await this.io.has(`${stem}.${x}`)) return `${stem}.${x}`;
    return null;
  }
  async objectUrl(path: string) {
    if (isExternal(path)) return path;
    const idx = await this.io.index();
    if (!this.viaIO && (!idx || (this.io.peek(path) && !(await packedKey(path, this.io))))) return this.url(path);
    const audio: Record<string, string> = { ogg: 'audio/ogg', mp3: 'audio/mpeg', wav: 'audio/wav', json: 'application/json', glb: 'model/gltf-binary' };
    return URL.createObjectURL(new Blob([await this.io.read(path)], { type: mimeOf(path) || audio[extOf(path)] || 'application/octet-stream' }));
  }
  setPriority(path: string, p: number) { for (const e of this.jobs.keys()) if (e.path === path) e.priority = p; }
  /** A group of references released together, e.g. everything one district streamed in. */
  scope(defaults: Opts = {}): AssetScope {
    const refs = new Set<AssetRef>(), ctl = new AbortController();
    return {
      acquire: async <T = any>(path: string, o: Opts = {}) => {
        const r = await this.acquire<T>(path, { signal: ctl.signal, ...defaults, ...o });
        if (ctl.signal.aborted) { r.release(); throw abortError(); }
        refs.add(r);
        return r.value;
      },
      get size() { return refs.size; },
      dispose: () => { ctl.abort(); for (const r of refs) r.release(); refs.clear(); },
    };
  }
  /** Opt in: report usage to a shared budget and give back idle assets when it asks. Returns a function that leaves. */
  shareBudget(pool: StreamBudget, id = 'assets', memoryMB = 200) {
    const before = this.cache.budget, fixed = this.fixedBudget;
    const lease = pool.join(id, { memoryMB, reclaim: (b) => { this.cache.trim(Math.max(0, this.cache.bytes - b)); lease.report(this.cache.bytes); } });
    this.onUsage = () => { lease.report(this.cache.bytes); this.cache.budget = lease.limit; };
    this.fixedBudget = true; this.onUsage();
    return () => { this.onUsage = null; lease.leave(); this.fixedBudget = fixed; this.cache.setBudget(before); };
  }
  private onUsage: (() => void) | null = null;
  setMemoryBudget(mb: number) { this.warned = false; this.fixedBudget = true; this.cache.setBudget(mb * MB); }
  trim(targetMB = 0) { const n = this.cache.trim(targetMB * MB) / MB; this.onUsage?.(); return n; }
  idle() { return this.jobs.size ? new Promise<void>((r) => this.idleWaiters.push(r)) : Promise.resolve(); }

  progress(): AssetProgress {
    const p = this.prog, done = p.loaded + p.failed;
    const ratio = !p.total || done === p.total ? 1 : p.bytesTotal > 0 ? Math.min(0.999, p.bytesLoaded / p.bytesTotal) : done / p.total;
    return { ...p, ratio, pending: this.jobs.size };
  }
  onProgress(fn: (p: AssetProgress) => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  private emit() { if (this.listeners.size) { const p = this.progress(); for (const f of this.listeners) f(p); } }
  private advance(j: Job, n: number, total: number) {
    if (total > j.total || (n === total && total !== j.total)) { this.prog.bytesTotal += total - j.total; j.total = total; }
    this.prog.bytesLoaded += n - j.bytes; j.bytes = n;
    this.emit();
  }
  stats(): AssetStats {
    void this.io.index().then((i) => { if (i) this.indexBytes = i.total.bytes; });
    const byKind: AssetStats['byKind'] = {}, r = (b: number) => Math.round((b / MB) * 100) / 100;
    for (const e of this.cache.map.values()) if (e.ready) { const k = (byKind[e.kind] ??= { count: 0, mb: 0 }); k.count++; k.mb = Math.round((k.mb + e.bytes / MB) * 1000) / 1000; }
    return { entries: this.cache.map.size, memoryMB: r(this.cache.bytes), idleMB: r(this.cache.idleBytes()), budgetMB: r(this.cache.budget), evicted: this.cache.evicted,
      active: this.queue.active, queued: this.queue.queued, uploads: this.uploads.pending, failed: this.failedCount, byKind, indexMB: this.indexBytes === null ? null : r(this.indexBytes) };
  }

  // ---------- GPU ----------
  async upload(res: THREE.Texture | THREE.BufferGeometry | THREE.Object3D) {
    const r = this.renderer;
    if (!r) return;
    if ((res as THREE.Texture).isTexture) return this.uploads.texture(r, res as THREE.Texture, textureBytes(res as THREE.Texture));
    if ((res as THREE.BufferGeometry).isBufferGeometry) return this.uploads.geometry(r, res as THREE.BufferGeometry, geometryBytes(res as THREE.BufferGeometry));
    return this.uploadOwned(collectObject(res as THREE.Object3D));
  }
  private async uploadOwned(o: Owned) {
    const r = this.renderer!, seen = new Set<string>(), ps: Promise<void>[] = [];
    for (const g of o.geometries) ps.push(this.uploads.geometry(r, g, geometryBytes(g)));
    for (const t of o.textures) {
      const id = `${t.source.uuid}:${t.colorSpace}`;
      if (seen.has(id)) continue;
      seen.add(id); ps.push(this.uploads.texture(r, t, textureBytes(t)));
    }
    await Promise.all(ps);
    this.phone?.uploaded(r, o.textures);
  }
  /** Precompile shaders so first use does not stall. */
  async compile(obj: THREE.Object3D, camera: THREE.Camera, scene?: THREE.Scene) {
    if (this.renderer) await this.renderer.compileAsync(obj, camera, scene ?? null);
  }

  // ---------- decoding ----------
  private ktx2(max: number, path?: string) {
    if (this.phone) return this.phone.ktx(this.renderer, max, path);
    if (!this.ktx) {
      if (sharedKtx && sharedKtx.r === this.renderer) this.ktx = sharedKtx.loader;
      else {
        this.ktx = new KTX2Loader();
        if (this.renderer) { this.ktx.detectSupport(this.renderer); sharedKtx = { r: this.renderer, loader: this.ktx }; }
        else (this.ktx as any).workerConfig = { astcSupported: false, astcHDRSupported: false, etc1Supported: false, etc2Supported: false, dxtSupported: false, bptcSupported: false, pvrtcSupported: false };
      }
    }
    return ktxAdapter(this.ktx, () => max);
  }

  private async create(kind: Kind, path: string, job: Job): Promise<any> {
    if (this.phone && !isExternal(path)) {
      if (kind === 'texture') {
        const t = this.phone.texture(this.renderer, path, job.opts, job.maxSize, (p) => this.bytes(p, job), this.io, this.anisotropy);
        if (t) return t;
        job.maxSize = this.phone.maxSize(path, job.maxSize);
      } else {
        if (kind === 'gltf') job.maxSize = this.phone.maxSize(path, job.maxSize);
        path = this.phone.path(path);
      }
    }
    const buf = loadGuard.on && kind === 'binary' && /^(vehicles|roads)\//.test(assetKey(path)) ? await guardedRead(path, () => this.bytes(path, job)) : await this.bytes(path, job);
    switch (kind) {
      case 'binary': return buf;
      case 'json': return JSON.parse(new TextDecoder().decode(buf));
      case 'texture': return this.makeTexture(buf, path, job);
      case 'gltf': return this.makeGltf(buf, path, job);
      default: { const never: never = kind; throw new Error(`unknown asset kind ${never}`); }
    }
  }

  private async makeTexture(buf: ArrayBuffer, path: string, job: Job): Promise<THREE.Texture> {
    const o = job.opts, e = extOf(path);
    let t: THREE.Texture;
    if (e === 'ktx2') {
      t = await this.ktx2(job.maxSize).parseAsync(buf);
      if (o.srgb !== undefined) t.colorSpace = o.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      if (job.maxSize < Infinity) await limitTexture(t, job.maxSize);
    } else if (e === 'hdr' || e === 'exr') {
      t = (e === 'hdr' ? new HDRLoader() : new EXRLoader()).createDataTexture(buf);
      const img: any = t.image;
      if (e === 'hdr' || img.width === img.height * 2) t.mapping = THREE.EquirectangularReflectionMapping;
      if (job.maxSize < Infinity) await limitTexture(t, job.maxSize);
    } else {
      t = await decodeImage(buf, path, job.maxSize);
      if (o.srgb ?? true) t.colorSpace = THREE.SRGBColorSpace;
      if (o.flipY !== undefined && o.flipY !== t.flipY) { t.flipY = o.flipY; t.needsUpdate = true; }
    }
    if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = this.anisotropy;
    return t;
  }

  private async makeGltf(buf: ArrayBuffer, path: string, job: Job): Promise<GLTF> {
    if (!meshoptWorkers && this.renderer && typeof Worker === 'function') { meshoptWorkers = true; MeshoptDecoder.useWorkers(2); }
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(this.ktx2(job.maxSize, path) as any);
    loader.setDRACOLoader((this.draco ??= new DRACOLoader().setDecoderPath(DRACO_GLTF_CONFIG)));
    const url = this.url(path), self = this;
    // External buffers and images go through the same transport, so they may live in packs.
    const dir = assetKey(path).replace(/[^/]*$/, ''), resolve = (uri: string) => assetKey(uri.startsWith('/') ? uri : dir + uri);
    const external = (uri?: string) => !!uri && !/^(data:|blob:|https?:)/.test(uri) && (!uri.startsWith('/') || uri.startsWith('/__cursor/assets/'));
    if (!isExternal(path)) loader.register((parser: any): any => {
      const loadBuffer = parser.loadBuffer.bind(parser), blobs: string[] = [];
      parser.loadBuffer = (i: number) => { const u = parser.json.buffers[i].uri; return external(u) ? self.bytes(resolve(u)) : loadBuffer(i); };
      return {
        name: 'ENGINE_asset_io',
        beforeRoot: () => Promise.all((parser.json.images ?? []).map(async (def: any) => {
          if (!external(def.uri) || !def.mimeType && /\.dds$/i.test(def.uri)) return;
          try {
            const data = await self.bytes(resolve(def.uri));
            def.name ??= def.uri;
            def.mimeType ||= mimeOf(def.uri) || (extOf(def.uri) === 'ktx2' ? 'image/ktx2' : '');
            def.uri = URL.createObjectURL(new Blob([data], { type: def.mimeType }));
            blobs.push(def.uri);
          } catch (err) { console.warn(`[assets] missing glTF texture ${def.uri} in ${path}`, String(err)); }
        })),
        afterRoot: () => { for (const b of blobs) URL.revokeObjectURL(b); return Promise.resolve(); },
      };
    });
    const g = await loader.parseAsync(buf, url.slice(0, url.lastIndexOf('/') + 1));
    g.scene ??= new THREE.Group();
    const o: Owned = { geometries: new Set(), materials: new Set(), textures: new Set() };
    for (const s of g.scenes?.length ? g.scenes : [g.scene]) {
      const c = collectObject(s);
      c.geometries.forEach((x) => { x.userData.shared = true; o.geometries.add(x); });
      c.materials.forEach((x) => { x.userData.shared = true; o.materials.add(x); });
      c.textures.forEach((x) => o.textures.add(x));
    }
    if (job.maxSize < Infinity) await limitAll(o.textures, () => job.maxSize);
    for (const t of o.textures) {
      const a = t as any;
      // glTF defaults to mip filtering even when a compressed texture has no mips.
      if (a.isCompressedTexture && t.mipmaps.length <= 1 && t.minFilter !== THREE.NearestFilter) t.minFilter = THREE.LinearFilter;
    }
    this.owned.set(g, o);
    if (this.renderer && !this.direct) dropParserBytes(g);
    return g;
  }

  dispose() {
    this.uploads.flush();
    for (const e of [...this.cache.map.values()]) this.cache.drop(e);
    this.uploads.dispose();
    this.draco?.dispose(); this.draco = null;
    if (this.ktx) { this.ktx.dispose(); if (sharedKtx?.loader === this.ktx) sharedKtx = null; this.ktx = null; }
    this.listeners.clear();
  }
}
