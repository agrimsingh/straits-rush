/**
 * Contracts between the engine and every rendering / gameplay-presentation module.
 * See docs/ARCHITECTURE.md for examples.
 */
import type * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { EventBus } from './events';
import type { Rect2, Ring, TileId } from './geo';
import type { Exclusion, ExclusionTarget, Exclusions, MaskDef } from './masks';
import type { WorldShared } from '../sim/world';
import type { QualitySettings, QualityTier } from './quality';
import type { Vec3 } from './math';
import type { GameParams } from './params';
import type { RaceConfig, RaceSim, SimApi } from '../sim/sim';
import type { InputFrame, KartState, SimEntity } from '../sim/types';
import type { CollisionProvider, TrackDef, TrackRuntime } from '../sim/trackTypes';
import type { SimEventOf, SimEventType, TimedSimEvent } from '../sim/events';
import type { CityData } from '../generated/cityData';
import type { AssetKind, AssetProgress, AssetRef, TextureOptions } from '../world/engine/assets/types';

type MaybePromise<T> = T | Promise<T>;

// ---------------- Environment ----------------
export type WeatherKind = 'clear' | 'cloudy' | 'overcast' | 'haze' | 'rain' | 'storm';
export interface EnvState {
  /** Local solar hour 0..24. */
  timeOfDay: number;
  /** Game seconds per real second; 0 freezes the clock. */
  timeScale: number;
  weather: WeatherKind;
  /** All 0..1. The weather system animates these; others read them. */
  cloud: number; rain: number; wetness: number; fog: number;
  /** 0 day .. 1 night, derived by the sky/lighting system or the engine default. */
  night: number;
  /** Unit vector pointing toward the sun. */
  sunDir: Vec3;
  /** Wind velocity m/s. */
  wind: Vec3;
  /** 0 outdoors .. 1 enclosed. */
  indoor?: number;
  /** Extra fields owned by the render team. */
  [key: string]: any;
}

// ---------------- Services ----------------
/** Cross-module service lookup. Extend by declaration merging and provide in init(). */
export interface ServiceMap {
  materials: MaterialService;
  pipeline: RenderPipeline;
  cameraRig: CameraRig;
  game: GameControl;
  input: InputSource;
  /** Takes over built-in debug views ('stats', 'collision') for the flags it handles. */
  debugViews: { handles(flag: string): boolean; set(flag: string, on: boolean): void };
}
export interface Services {
  provide<K extends keyof ServiceMap>(name: K, svc: ServiceMap[K]): void;
  // Loose escape hatch that still supplies contextual types for known keys.
  provide<K extends string>(name: K, svc: (K extends keyof ServiceMap ? ServiceMap[K] : unknown) | {}): void;
  get<K extends keyof ServiceMap>(name: K): ServiceMap[K] | undefined;
  get<T = any>(name: string): T | undefined;
}

export interface MaterialOpts {
  color?: number | string;
  roughness?: number;
  metalness?: number;
  emissive?: number | string;
  emissiveIntensity?: number;
  /** World metres per texture tile. */
  scale?: number;
  vertexColors?: boolean;
  instanced?: boolean;
  /** 0..1 response to wetness. */
  wettable?: number;
  side?: THREE.Side;
  transparent?: boolean;
  opacity?: number;
  /** Free-form hints understood by the materials team. */
  [key: string]: any;
}
/**
 * Shared PBR library. Ask by semantic name ('asphalt', 'concrete', 'glass', 'brick', 'metal', 'paint', ...).
 * Unknown names still return a plausible material. Returned materials are shared: do not dispose them.
 */
export interface MaterialService {
  get(name: string, opts?: MaterialOpts): THREE.Material;
  register?(name: string, factory: (opts: MaterialOpts) => THREE.Material): void;
  /** Called on loaded glTF models so they join wetness / lighting. */
  adopt?(root: THREE.Object3D): void;
  list?(): string[];
  /** Chain render hooks (wetness, haze, GI) onto a custom, possibly already patched material. */
  extend?(m: THREE.Material, opts?: MaterialOpts): THREE.Material;
}

/** Paths are relative to /__cursor/assets/ (e.g. 'landmarks/mbs.glb') or absolute same-origin URLs. */
export interface AssetLoader {
  url(path: string): string;
  /** Returns a fresh instance (clone) of the cached model. */
  model(path: string): Promise<THREE.Object3D>;
  gltf(path: string): Promise<GLTF>;
  texture(path: string, opts?: { srgb?: boolean; repeat?: boolean; flipY?: boolean }): Promise<THREE.Texture>;
  json<T = any>(path: string): Promise<T>;
  binary(path: string): Promise<ArrayBuffer>;
  /** Resolves null when the asset is missing. */
  tryLoad<T>(p: Promise<T>): Promise<T | null>;
  preload(paths: string[]): Promise<void>;
  release(path: string): void;
  readonly pending: number;
  /** Whether an asset exists (no request when the index lists it). */
  has?(path: string): Promise<boolean>;
  /** Ref-counted load with a priority (higher first); call ref.release() when done. */
  acquire?<T = any>(path: string, opts?: TextureOptions & { kind?: AssetKind }): Promise<AssetRef<T>>;
  /** Load progress for loading screens; returns an unsubscribe function. */
  onProgress?(fn: (p: AssetProgress) => void): () => void;
}

// ---------------- Rendering ----------------
/** A camera view to draw. Split screen means several. */
export interface View { camera: THREE.PerspectiveCamera; viewport: { x: number; y: number; w: number; h: number }; kart: number }
export interface RenderPipeline {
  /** `time` is the render clock in seconds (follows the capture clock in manual mode). */
  render(dt: number, views: View[], time: number): void;
  resize(width: number, height: number, pixelRatio: number): void;
  dispose?(): void;
}
/** `up` tilts (rolls) the camera; default +Y. fov is vertical degrees. */
export interface CameraPose { pos: Vec3; target: Vec3; fov?: number; up?: Vec3 }
export interface CameraRig { pose?(): CameraPose; /** Holds the view `u` (0..1) along an upcoming opening sweep; null releases it. False when no sweep is due. */ lookAhead?(u: number | null): boolean; shake?(amount: number): void; setMode?(mode: string): void }

// ---------------- Exclusions ----------------
export type { Exclusion, ExclusionTarget, MaskDef };
export type ExclusionIndex = Exclusions;

// ---------------- Streaming ----------------
export interface TileInfo { id: TileId; tx: number; tz: number; size: number; bounds: Rect2 }

/**
 * Transferable geometry built off the main thread. Positions are relative to the tile's
 * min corner (bounds.minX, 0, bounds.minZ) to keep float precision.
 */
export interface MeshData {
  material: string;
  materialOpts?: MaterialOpts;
  positions: Float32Array;
  normals?: Float32Array;
  uvs?: Float32Array;
  /** Packed extra vec attributes, name -> data. */
  colors?: Float32Array;
  attributes?: Record<string, { data: Float32Array | Uint8Array | Uint16Array; itemSize: number; normalized?: boolean }>;
  indices?: Uint32Array | Uint16Array;
  /** 16 floats per instance -> InstancedMesh. */
  instances?: Float32Array;
  instanceColors?: Float32Array;
  castShadow?: boolean;
  receiveShadow?: boolean;
  /** Hide beyond this many metres from the camera (before quality scaling). */
  maxDistance?: number;
  /** Bounding sphere [x, y, z, r] in tile space, for all instances. Filled by the worker when absent. */
  bounds?: [number, number, number, number];
  /** Bounding box [minX, minY, minZ, maxX, maxY, maxZ]. Filled by the worker when absent. */
  box?: [number, number, number, number, number, number];
}
export interface TileBuildInput<P = any> {
  tile: TileInfo; lod: number; level: QualitySettings['level'];
  exclusions: Exclusion[]; params: P;
  /** Absolute URL prefix for assets, since workers can't resolve relative paths. */
  assetBase: string;
  /** Cooperative cancellation for long async builds. */
  cancelled?: () => boolean;
}
export interface TileBuildOutput<D = any> { meshes: MeshData[]; data?: D; transfer?: Transferable[]
  /** Solid vertical volumes in tile space [cx, cz, halfX, halfZ, minY, maxY, rotationY] used only when occlusion culling is on. */
  occluders?: number[][];
 }
/** Default-export from a `*.builder.ts` file. Runs inside a worker (no DOM, no three scene). */
export interface TileBuilder<P = any, D = any> {
  init?(assetBase: string): MaybePromise<void>;
  build(input: TileBuildInput<P>): MaybePromise<TileBuildOutput<D> | null>;
}

export interface TileHandle {
  object: THREE.Object3D;
  /** 'tile' = object placed at the tile's min corner; 'world' = world coordinates (default). */
  space?: 'world' | 'tile';
  memoryBytes?: number;
  update?(f: FrameInfo, distance: number): void;
  dispose?(): void;
  /** Optional custom crossfade. 0 hidden .. 1 shown; `entering` distinguishes the complementary halves. */
  setFade?(amount: number, entering: boolean): void;
}
/**
 * One streamed layer of city content (`src/**\/*.layer.ts`, default export).
 * Provide `builder` (worker path, preferred for heavy geometry) and/or `build` (main thread).
 */
export interface WorldLayer {
  id: string;
  stub?: boolean;
  slot?: string;
  /** Outer distance in metres for each LOD, before quality scaling. E.g. [300, 800]. */
  lodDistances: number[];
  /** Tile edge; defaults to 256. Must be a multiple of 256 for coarse far layers. */
  tileSize?: number;
  priority?: number;
  /** Which exclusion category this layer honours. */
  excludedBy?: ExclusionTarget;
  /** Regions covered; default the play area. */
  bounds?: Rect2;
  hasTile?(tile: TileInfo): boolean;
  init?(ctx: WorldContext): MaybePromise<void>;
  worker?: TileWorker;
  /** Main-thread build, or post-process of worker output. `out` is null without a worker. */
  build?(ctx: WorldContext, tile: TileInfo, lod: number, out: TileBuildOutput | null, signal: AbortSignal): MaybePromise<TileHandle | THREE.Object3D | null>;
  /** Optional streaming tuning for this layer. */
  stream?: LayerStreamOpts;
}
export interface TileWorker<P = any> {
  /** Path under src/ of a file default-exporting a TileBuilder, e.g. 'world/buildings/kit.builder.ts'. */
  builder: string;
  params?(ctx: WorldContext, tile: TileInfo, lod: number): P;
}

export interface Streamer {
  /** Rebuild tiles, keeping the old ones visible until the new ones are ready. */
  refresh?(layer?: string): void;
  /** Run sliced main-thread work inside the shared per-frame budget. Each `yield` is a cancellation point. */
  schedule?(steps: Iterator<unknown>, opts?: ScheduleOpts): Promise<boolean>;
  /** Compile shaders and upload geometry of `root` before it is shown. */
  prewarm?(root: THREE.Object3D, opts?: ScheduleOpts): Promise<boolean>;
  addLayer?(l: WorldLayer): Promise<void>;
  removeLayer?(id: string): void;
  configure?(o: Partial<StreamConfig>): void;
  /** Widen the default area of layers that declare no bounds. */
  extendBounds?(r: Rect2): void;
  stats(): { loaded: number; pending: number; memoryMB: number; [k: string]: any };
  /** Resolves once everything near `focus` is loaded. */
  settle(timeoutMs?: number): Promise<void>;
  setLayerEnabled(id: string, on: boolean): void;
  invalidate(layer?: string): void;
}

export interface ScheduleOpts { priority?: number | (() => number); signal?: AbortSignal; label?: string }
export interface LayerStreamOpts {
  /** Fraction past a LOD boundary before switching to the coarser LOD (default 0.1). */
  hysteresis?: number;
  /** Dithered crossfade length in seconds. Off by default. */
  crossfade?: number;
  /** Crossfade when a tile first appears or leaves. Off by default. */
  fadeEdges?: boolean;
  /** Load the coarsest LOD first when a tile is missing, then refine. Default off. */
  coarseFirst?: boolean;
  /** Merge same-material meshes in the worker. Default off. */
  merge?: boolean;
  cull?: CullOpts | false;
  /** Free CPU copies of engine-built vertex arrays after upload. */
  releaseCpu?: boolean;
  /** LRU caching of retired tiles. Off by default; `configure({ cache: true })` enables it for worker-only layers. */
  keepCache?: boolean;
  /** Let refresh() keep old tiles of a build() layer until replacements arrive. */
  softRefresh?: boolean;
  /** Upload all geometry in slices before swapping in. For build() layers this also prewarms shaders and delays the swap after build(). */
  prewarm?: boolean;
}
export interface CullOpts {
  frustum?: boolean;
  /** Metres before quality scaling. */
  maxDistance?: number;
  /** Skip objects whose projected radius is below this many pixels. */
  minPixels?: number;
  /** Stop casting shadows beyond this horizontal distance; scaled up to 4x for large casters (per 10 m of radius). */
  shadowDistance?: number;
  occlusion?: boolean;
}
export interface FarProxyOpts {
  mode?: 'impostor' | 'mesh';
  /** Switch distance in metres from the bounding sphere edge. */
  distance?: number;
  /** Views around (impostor). */
  views?: number;
  /** Elevation rows (1 = horizon ring). */
  rows?: number;
  /** Pixels per view. */
  resolution?: number;
  /** Crossfade band in metres. */
  fadeBand?: number;
  /** 'lit' relights baked albedo/normals; 'capture' shows the bake as rendered. */
  shading?: 'lit' | 'capture';
  /** Scale applied to baked emissive. */
  emissive?: number;
  /** Bake emissive with the night factor forced on and replay it scaled by the live night factor. */
  nightEmissive?: boolean;
  /** mesh mode: triangle ratio kept. */
  ratio?: number;
  /** Cheaper geometry to bake from (landmarks). */
  source?: (ctx: WorldContext) => MaybePromise<THREE.Object3D>;
}
export interface StreamConfig {
  budgetMs: number; memoryMB: number; uploadBytesPerFrame: number;
  lookaheadSec: number; hysteresis: number; crossfade: number;
  cull: CullOpts; prewarm: boolean; cache: boolean;
  /** Join the shared 'streamBudget' pool as 'tiles'. Off by default. */
  shareBudget?: boolean;
}
// ---------------- Race presentation ----------------
export interface RenderPose { pos: THREE.Vector3; heading: number; up: THREE.Vector3; quat: THREE.Quaternion }
export interface RaceSession {
  readonly sim: RaceSim;
  readonly api: SimApi;
  readonly track: TrackRuntime;
  readonly config: RaceConfig;
  /** Index of the local player's kart (or the followed kart). */
  focus: number;
  /** Parent for everything tied to this race; removed on unload. */
  readonly root: THREE.Group;
  /** Interpolated pose for rendering. Do not mutate. */
  pose(kart: number): RenderPose;
  entityPos(e: SimEntity): THREE.Vector3;
  /** Auto-unsubscribed on unload. */
  on(fn: (e: TimedSimEvent) => void): () => void;
  onType<T extends SimEventType>(type: T, fn: (e: SimEventOf<T>) => void): () => void;
}

export interface GameOptions extends RaceConfig { track?: string; timeOfDay?: number; weather?: WeatherKind }
export interface GameControl {
  readonly tracks: TrackDef[];
  readonly paused: boolean;
  start(opts: GameOptions): Promise<RaceSession>;
  restart(): Promise<RaceSession>;
  /** Progress of the running start(), 0..1. */
  readonly startProgress?: number;
  /** Progress of the running `settle(ms, true)`, 0..1. Reaches 1 only when it is done. */
  readonly settleProgress?: number;
  /** Leave the race (back to menu). */
  stop(): void;
  pause(p: boolean): void;
  teleport(kart: number, to: { pos: Vec3; heading?: number } | { s: number }): void;
  setInput(input: Partial<InputFrame> | null, kart?: number): void;
  /** Hand control of the camera/player to another traversal (on foot, MRT, boat). null returns to the kart. */
  setTraversal(t: Traversal | null): void;
  readonly traversal: Traversal | null;
  setDebug(flag: string, on: boolean): void;
}
/** Alternate way of moving through the city in free roam. */
export interface Traversal {
  id: string;
  focus: Vec3;
  update(f: FrameInfo, input: Readonly<RawInput>, camera: THREE.PerspectiveCamera): void;
  /** Camera near plane while active; restored by the engine on exit. */
  near?: number;
  exit?(): void;
}
/** Replace device polling by providing this as 'input'. Mutate and may return the same object. */
export interface InputSource { poll(dt: number, base: RawInput): RawInput }
/** Device-level input snapshot. */
export interface RawInput { kart: InputFrame; keys: ReadonlySet<string>; look: { x: number; y: number }; interact: boolean; pause: boolean; gamepad: boolean; pointer: { dx: number; dy: number } }

export interface FrameInfo {
  /** Real frame delta, seconds (0 when paused). */
  dt: number;
  /** Render clock, seconds. */
  time: number;
  frame: number;
  /** Interpolation factor between the last two sim ticks. */
  alpha: number;
  /** Streaming focus (player or camera). */
  focus: THREE.Vector3;
  input: Readonly<RawInput>;
}

export interface WorldContext {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  /** DOM overlay root for UI. It has pointer-events: none; set auto on children. */
  readonly ui: HTMLElement;
  readonly views: View[];
  readonly params: GameParams;
  readonly quality: QualitySettings;
  readonly env: EnvState;
  readonly materials: MaterialService;
  readonly assets: AssetLoader;
  readonly events: EventBus;
  readonly services: Services;
  readonly exclusions: ExclusionIndex;
  readonly streamer: Streamer;
  readonly game: GameControl;
  readonly city: CityData;
  /** Pure shared city data: groundHeight(), services, meta, clock. */
  readonly world: WorldShared;
  /** Parent for city content. Hidden outside the city (isolated test tracks, sandbox). */
  readonly cityRoot: THREE.Group;
  readonly inCity: boolean;
  /**
   * Hide above-ground city content, e.g. while fully underground. The engine hides its tiles, landmarks
   * and any direct child of cityRoot tagged `userData.surface = true`, and emits 'surface:visibility'.
   * Systems listen and hide their own surface content. Always restored when the race ends.
   */
  setSurfaceVisible(visible: boolean): void;
  readonly surfaceVisible: boolean;
  readonly race: RaceSession | null;
  /** True in ?sandbox= routes. */
  readonly sandbox: boolean;
  setEnv(p: Partial<EnvState>): void;
  setQuality(t: QualityTier): void;
  /** Keeps `ready` pending until p settles. */
  track<T>(p: Promise<T>): Promise<T>;
  /** Collision contributed by world modules; read when a race is created. */
  addCollider(c: CollisionProvider): () => void;
}

// ---------------- Discoverable modules ----------------
/**
 * `src/**\/*.system.ts` (alias `*.module.ts`) default-exports a GameSystem (or a factory `() => GameSystem`).
 * Known slots: lighting, post, sky, water, weather, materials, fx, vehicles, camera, audio, ui, entities.
 */
export interface GameSystem {
  id: string;
  /** Exclusive role. Only one system per slot runs: non-stubs beat stubs, then the highest `priority`. Omit `slot` for additional systems. */
  slot?: string;
  stub?: boolean;
  priority?: number;
  /** Init and update order. Defaults: materials -100, weather -50, sky -40, lighting -30, camera 80, post 100, ui 110. */
  order?: number;
  /** false keeps the system out of sandbox routes unless requested with &with=<slot>. */
  inSandbox?: boolean;
  /** Additional stub slots this system takes over, e.g. ['sky', 'lighting', 'ground', 'water']. */
  replaces?: string[];
  /** Race lifecycle for city visibility changes. */
  onCity?(active: boolean, ctx: WorldContext): void;
  /** ui slot: true if the system shows a start menu and calls game.start itself when params.menu. */
  ownsMenu?: boolean;
  /** ui slot: true if the system handles the pause key itself. */
  ownsPause?: boolean;
  enabled?(ctx: WorldContext): boolean;
  init?(ctx: WorldContext): MaybePromise<void>;
  /** In live play the race starts without waiting after about 30 s; a late result must still be safe. */
  onRaceStart?(race: RaceSession, ctx: WorldContext): MaybePromise<void>;
  update?(f: FrameInfo, ctx: WorldContext): void;
  /** After the camera has moved. */
  lateUpdate?(f: FrameInfo, ctx: WorldContext): void;
  onRaceEnd?(race: RaceSession, ctx: WorldContext): void;
  onQuality?(q: QualitySettings, ctx: WorldContext): void;
  onResize?(w: number, h: number, ctx: WorldContext): void;
  dispose?(ctx: WorldContext): void;
}

export interface ModuleInstance {
  object: THREE.Object3D;
  setLod?(lod: number): void;
  /** `distance` is metres from the camera. */
  update?(f: FrameInfo, ctx: WorldContext, distance: number): void;
  dispose?(): void;
  /** Module-specific extras. */
  [k: string]: any;
}

/**
 * `src/world/landmarks/<id>/index.ts` (alias `landmark.ts`; folders starting with `_` are ignored).
 * Put pure data in `meta.ts` to make it Node-readable. Keep this file light; `await import('./build')` inside build().
 * The returned object is placed at `origin` rotated by `heading` unless `space` is 'world'.
 */
export interface LandmarkModule {
  id: string;
  name: string;
  origin: Vec3;
  heading?: number;
  space?: 'local' | 'world';
  /** Approximate bounding radius and height for culling and framing. */
  radius: number;
  height: number;
  /** World-space footprints procedural content must skip. */
  footprint: Ring[];
  excludes?: ExclusionTarget[];
  /** Geo ids replaced by this landmark. */
  replaces?: string[];
  masks?: MaskDef[];
  /** Named camera poses; the first is used by ?view=<id>. */
  views?: Record<string, CameraPose>;
  /** Distances at which setLod(1), setLod(2)... apply. */
  lodDistances?: number[];
  /** Load radius; beyond it the instance is dropped. Default: always resident. */
  loadDistance?: number;
  /** Opt in to a baked far impostor shown beyond `distance` metres. */
  farProxy?: FarProxyOpts;
  collisions?: CollisionProvider[];
  stub?: boolean;
  build(ctx: WorldContext): MaybePromise<ModuleInstance | THREE.Object3D>;
}

/** `src/tracks/<id>/view.ts`: set pieces for a track. */
export interface TrackView {
  /** true when the view draws its own road; otherwise the engine draws a debug ribbon for non-city tracks. */
  drawsRoad?: boolean;
  collisions?(def: TrackDef, ctx: WorldContext): MaybePromise<CollisionProvider[]>;
  build?(race: RaceSession, ctx: WorldContext): MaybePromise<ModuleInstance | THREE.Object3D | void>;
}

/** `src/**\/*.entity.ts`: visuals for SimEntity.type. */
export interface EntityVisual {
  types: string[];
  stub?: boolean;
  create(e: SimEntity, ctx: WorldContext): THREE.Object3D;
  update?(o: THREE.Object3D, e: SimEntity, f: FrameInfo, ctx: WorldContext): void;
  dispose?(o: THREE.Object3D): void;
}

/** `src/**\/*.sandbox.ts` (alias `*.scene.ts`): isolated preview opened with ?sandbox=<id> or ?scene=<id>. Landmarks work automatically as ?sandbox=<landmark id>. */
export interface SandboxModule {
  id: string;
  name?: string;
  kind?: 'landmark' | 'building' | 'vehicle' | 'fx' | 'material' | 'other';
  radius?: number;
  /** Floor under the subject. */
  ground?: boolean;
  view?: CameraPose;
  build(ctx: WorldContext, args: URLSearchParams): MaybePromise<ModuleInstance | THREE.Object3D>;
}

export type { QualitySettings, QualityTier, KartState };

/**
 * `src/**\/*.standalone.ts`: a self-contained experience that takes over the page.
 * Opened with ?standalone=<id>, or on a bare `/` while no real track with visuals exists and `fallbackDefault` is set.
 */
export interface StandaloneModule { id: string; fallbackDefault?: boolean; mount(host: HTMLElement, params: GameParams): MaybePromise<unknown> }
