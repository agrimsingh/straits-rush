/**
 * Shader precompilation. Both entry points work before the renderer exists; requests queue until then.
 *
 *   await prewarm(object);                       // before adding it to the scene
 *   registerPrewarm('fx-sparks', (ctx) => makeSampleSparks(ctx));
 *
 * `?prewarm=0` disables. Set `object.userData.noPrewarm = true` to exclude a subtree.
 * `object.userData.prewarmMaterials = [dayMat, nightMat]` also warms materials the object will switch to.
 */
import type { Camera, Object3D, Scene, WebGLRenderTarget } from 'three';
import type { WorldContext } from '../../core/world-types';

type MaybePromise<T> = T | Promise<T>;

export interface PrewarmOptions {
  /** Upper bound on how long the returned promise waits. Work continues in the background. */
  timeoutMs?: number;
  /** Include shadow depth variants. Default true. */
  shadows?: boolean;
  /** Include objects with visible=false. Default true. */
  hidden?: boolean;
  /** Compile even objects already inside the view. Default true for explicit calls. */
  inView?: boolean;
}

/** 'queued': requested before the renderer was ready; it will be compiled once loading starts. */
export type PrewarmStatus = 'done' | 'timeout' | 'queued' | 'skipped' | 'error';
export interface PrewarmResult {
  status: PrewarmStatus;
  /** Material variants prepared for this request. */
  variants: number;
  /** New GPU programs created. */
  programs: number;
  ms: number;
}

export type PrewarmContent = Object3D | Object3D[] | null | void;
export type PrewarmFactory = (ctx: WorldContext) => MaybePromise<PrewarmContent>;

/** `name` lists objects (and materials); `objects` holds one entry per program. */
export interface LateCompile { at: number; name: string; count: number; frameMs: number; objects?: { object: string; material: string }[] }
export interface PrewarmStats {
  enabled: boolean;
  /** Why the system is off. */
  reason: string | null;
  parallel: boolean;
  queued: number;
  inflight: number;
  jobs: number;
  timeouts: number;
  errors: number;
  objects: number;
  variants: number;
  shadowVariants: number;
  /** Programs created by prewarming. */
  programs: number;
  /** Programs given a first draw into a scratch target. */
  warmDraws: number;
  /** Programs held alive after their materials were disposed. */
  pinned: number;
  /** Main-thread time spent issuing compiles. */
  cpuMs: number;
  maxSliceMs: number;
  /** Time the last race load was held. */
  loadWaitMs: number;
  /** Programs first created inside a rendered frame after loading. */
  lateCompiles: number;
  lateFrames: number;
  /** Slowest frame in which a late compile happened. */
  lateWorstMs: number;
  lateTotalMs: number;
  recent: LateCompile[];
  /** 'target' when compiling for an offscreen scene pass, 'screen' otherwise. */
  output: 'target' | 'screen' | null;
  registered: string[];
}

export interface PrewarmService {
  prewarm(object: Object3D, opts?: PrewarmOptions): Promise<PrewarmResult>;
  registerPrewarm(id: string, factory: PrewarmFactory): () => void;
  prewarmPass(pass: PrewarmPass, opts?: PrewarmOptions): Promise<PrewarmResult>;
  stats(): PrewarmStats;
  /** Resolves when the queue is empty or after `timeoutMs`. */
  idle(timeoutMs?: number): Promise<boolean>;
  resetStats(): void;
}

declare module '../../core/world-types' {
  interface ServiceMap { perfPrewarm: PrewarmService }
}

export interface PrewarmBackend {
  prewarm(object: Object3D, opts?: PrewarmOptions): Promise<PrewarmResult>;
  added(id: string, factory: PrewarmFactory): void;
}

const MAX_PENDING = 256;

/**
 * A pass a render system draws later into its own target with its own scene, e.g. wake maps.
 * List these in a `prewarmPasses` array on the render system; see also `service.prewarmPass`.
 */
export interface PrewarmPass { scene: Scene | Object3D; camera: Camera; target: () => WebGLRenderTarget | null }

export const emptyResult = (status: PrewarmStatus): PrewarmResult => ({ status, variants: 0, programs: 0, ms: 0 });

export function emptyStats(enabled = false, reason: string | null = null): PrewarmStats {
  return { enabled, reason, parallel: false, queued: 0, inflight: 0, jobs: 0, timeouts: 0, errors: 0, objects: 0, variants: 0, shadowVariants: 0, programs: 0, warmDraws: 0, pinned: 0, cpuMs: 0, maxSliceMs: 0, loadWaitMs: 0, lateCompiles: 0, lateFrames: 0, lateWorstMs: 0, lateTotalMs: 0, recent: [], output: null, registered: [] };
}

/** Module-level hub so callers need no reference to the system. */
export class PrewarmHub {
  readonly factories = new Map<string, PrewarmFactory>();
  private backend: PrewarmBackend | null = null;
  private pending: [Object3D, PrewarmOptions | undefined][] = [];
  private off: boolean;

  constructor(accepting = typeof window !== 'undefined') { this.off = !accepting; }

  prewarm(object: Object3D, opts?: PrewarmOptions): Promise<PrewarmResult> {
    if (!object) return Promise.resolve(emptyResult('skipped'));
    if (this.backend) return this.backend.prewarm(object, opts);
    if (this.off || this.pending.length >= MAX_PENDING) return Promise.resolve(emptyResult('skipped'));
    // Resolve at once: a caller awaiting us inside another system's init would otherwise deadlock startup.
    this.pending.push([object, opts]);
    return Promise.resolve(emptyResult('queued'));
  }

  register(id: string, factory: PrewarmFactory): () => void {
    this.factories.set(id, factory);
    this.backend?.added(id, factory);
    return () => { if (this.factories.get(id) === factory) this.factories.delete(id); };
  }

  attach(b: PrewarmBackend) {
    this.backend = b; this.off = false;
    for (const [o, opts] of this.pending) void b.prewarm(o, opts);
    this.pending = [];
  }

  /** Stop serving; later requests resolve immediately as skipped. */
  detach() { this.backend = null; this.off = true; this.pending = []; }
}

export const hub = new PrewarmHub();

/** Compile the shaders `object` needs. Never rejects. */
export function prewarm(object: Object3D, opts?: PrewarmOptions): Promise<PrewarmResult> { return hub.prewarm(object, opts); }

/**
 * Register representative content (effects, items, pooled vehicles) compiled during race loading.
 * The factory may run again after a quality or lighting change. Its output is never added to the scene,
 * retained or disposed. Returns an unregister function.
 */
export function registerPrewarm(id: string, factory: PrewarmFactory): () => void { return hub.register(id, factory); }

export function prewarmBlock(ctx: Pick<WorldContext, 'params'>): string | null {
  const v = ctx.params.raw.get('prewarm');
  if (v === '0' || v === 'false' || v === 'off') return 'prewarm=0';
  // Capture must not depend on compile timing or timers.
  return ctx.params.manual ? 'capture' : null;
}
