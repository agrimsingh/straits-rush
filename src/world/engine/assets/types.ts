import type * as THREE from 'three';
import type { InstanceGroup, InstanceOptions, Placements } from './instancing';

export type AssetKind = 'gltf' | 'model' | 'texture' | 'json' | 'binary';

export interface LoadOptions {
  /** Higher loads first. See `Priority` in assets/queue.ts. Default 0. */
  priority?: number;
  /** Cancels the wait; the download is dropped too when nobody else needs it. */
  signal?: AbortSignal;
  /** Upload to the GPU through the frame-budgeted queue before resolving. Default true when a renderer exists. */
  upload?: boolean;
}
export interface TextureOptions extends LoadOptions {
  srgb?: boolean; repeat?: boolean; flipY?: boolean;
  /** Opt in to downscaling this texture or glTF to at most this longest edge. */
  maxSize?: number;
}

export interface AssetRef<T = any> {
  readonly path: string;
  readonly value: T;
  /** Idempotent. */
  release(): void;
}

export interface AssetScope {
  acquire<T = any>(path: string, opts?: TextureOptions & { kind?: AssetKind }): Promise<T>;
  readonly size: number;
  /** Cancels pending loads and releases every reference. */
  dispose(): void;
}

export interface AssetProgress {
  /** Counts since loading last became idle. */
  loaded: number; failed: number; total: number;
  bytesLoaded: number; bytesTotal: number;
  /** 0..1, by bytes when sizes are known. */
  ratio: number;
  pending: number;
}

export interface AssetStats {
  entries: number; memoryMB: number; idleMB: number; budgetMB: number; evicted: number;
  active: number; queued: number; uploads: number; failed: number;
  byKind: Record<string, { count: number; mb: number }>;
  indexMB: number | null;
}

/** Extended loader API. Reach it with `assetManager(ctx.assets)`. */
export interface AssetPipeline {
  /** Ref-counted load. The value stays valid until release(); afterwards it may be evicted. */
  acquire<T = any>(path: string, opts?: TextureOptions & { kind?: AssetKind }): Promise<AssetRef<T>>;
  /** Legacy-style (pinned) load with options. */
  load<T = any>(path: string, opts?: TextureOptions & { kind?: AssetKind }): Promise<T>;
  /** Warm the cache at background priority without pinning. Entries ending in '/' expand to the known files below them. */
  prefetch(paths: string[], opts?: LoadOptions): Promise<void>;
  /** Instanced copies of a model. The returned group's dispose() also releases its reference. */
  instanced(path: string, placements: Placements, opts?: InstanceOptions & LoadOptions): Promise<InstanceGroup>;
  has(path: string): Promise<boolean>;
  list(prefix?: string): Promise<string[]>;
  /** First existing path among `path` and same-named siblings with other extensions. */
  findVariant(path: string, exts?: string[]): Promise<string | null>;
  /** A direct URL, including for packed entries (returns a blob: URL the caller revokes). */
  objectUrl(path: string): Promise<string>;
  setPriority(path: string, priority: number): void;
  progress(): AssetProgress;
  onProgress(fn: (p: AssetProgress) => void): () => void;
  /** Resolves when nothing is loading. */
  idle(): Promise<void>;
  stats(): AssetStats;
  setMemoryBudget(mb: number): void;
  /** Drop idle cached assets. */
  trim(targetMB?: number): number;
  /** Spread uploads of caller-made resources over frames. */
  upload(res: THREE.Texture | THREE.BufferGeometry | THREE.Object3D): Promise<void>;
  compile(obj: THREE.Object3D, camera: THREE.Camera, scene?: THREE.Scene): Promise<void>;
}
