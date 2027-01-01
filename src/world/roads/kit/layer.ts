import type * as THREE from 'three';
import type { MaterialService } from '../../../core/world-types';
import type { Clearance, ClearKind, PropKind } from './clearance';
import type { City } from './city';
import type { MeshBuilder, MeshData } from './mesh';
import type { Collider, Rect } from './types';

export type Lod = 0 | 1 | 2;
export type Quality = 'low' | 'medium' | 'high' | 'ultra';

/** Read-only environment fed by the host each frame. */
export interface RoadEnv {
  /** shared clock in seconds; drives signal phases */
  time: number;
  /** 0 = day, 1 = full night */
  night: number;
  /** 0 = dry, 1 = soaked */
  wet: number;
  quality: Quality;
}

/** Offline hook (Node only, no three.js). Default export of `<layer>/bake.ts`. */
export interface BakeDef {
  /** Runs after the network is baked. Returned `payload` lands in data.layers[layerId]; must be JSON. */
  bake(city: City, opts: { geoDir: string; extraDir?: string }): unknown | Promise<unknown>;
}

/** Pure collider hook, evaluated once when the free-roam world is created. Default export of `<layer>/collide.ts`. */
export type CollideDef = (city: City) => Collider[];

/** Geometry for one prop, built once. Local frame: origin on the ground, front faces -Z (heading 0). */
export interface PropDef {
  id: string;
  /** Build geometry for a LOD; return false to skip that LOD. */
  build(m: MeshBuilder, lod: Lod): void | false;
  /** Footprint radius used for clearance tests. */
  radius: number;
  height: number;
  /** 'instance' draws globally instanced (one draw call per prop type); 'merge' (default) bakes into the tile mesh. */
  mode?: 'merge' | 'instance';
  /** custom channel for an instanced prop's material */
  channel?: string;
  /** hide beyond this LOD (default 1) */
  maxLod?: Lod;
  castShadow?: boolean;
  /** Small prop: merged into 'solid:near'. Defaults to true for props under 1.4 m tall. */
  near?: boolean;
}

export interface PropInstance {
  prop: string;
  x: number; y: number; z: number;
  heading: number;
  scale?: [number, number, number];
  tint?: number;
  /** generic per-instance value exposed to instance materials as attribute `inst` (vec4) */
  data?: [number, number, number, number];
}

/** A street object that was drawn, as reported to `roadsView.propsNear`. */
export interface RoadObject {
  /** The mask target that removes it. */
  target: PropKind;
  /** Model or family name within its layer. */
  kind: string;
  x: number; y: number; z: number;
  /** Radians; the front faces (-sin, -cos). */
  heading: number;
  height: number;
  /** Far end of a railing span, gantry beam or mast arm. */
  to?: [number, number];
}

/** Night light handed to the renderer. */
export interface LightEmitter {
  x: number; y: number; z: number; color: number; intensity: number; radius: number; kind?: 'street' | 'arcade' | 'interior' | 'flood';
  /** Set on the light of a visible lamp, which is kept from medium up. `gain` scales its output and `trim` its reach. */
  lamp?: { gain: number; trim: number; fixture?: boolean; throw?: LampThrow; range?: number; tint?: number; halo?: number };
}

/** Pool of a road luminaire in metres. (x, z) points across the road; see the renderer's `roadThrow`. */
export interface LampThrow { x: number; z: number; height: number; shift: number; front: number; back: number; along: number }

/** Plants handed to the vegetation renderer (species ids from its catalogue, e.g. 'bougainvillea-drape', 'hedge-low').
 *  Drapes and segments face left of the line direction unless `flip`. */
export interface Planting {
  lines?: { species: string; points: [number, number, number][]; opts?: { flip?: boolean; spacing?: number; seed?: number } }[];
  plants?: { species: string; position: [number, number, number]; height?: number; crown?: number; heading?: number; variant?: number }[];
  /** Keep city vegetation out of these corridors (e.g. under a bus shelter). */
  clearances?: { corridor: [number, number][]; halfWidth: number; affects?: 'all' | 'trees' | 'understory' }[];
  /** Level lawns drawn here, where grass grows over any clearance. */
  lawns?: { polygon: [number, number][]; y: number }[];
}

export interface TileCtx {
  city: City;
  clear: Clearance;
  lod: Lod;
  quality: Quality;
  tx: number; tz: number;
  rect: Rect;
  /** Payload from this layer's bake, if any. */
  payload<T = unknown>(): T | undefined;
  /** True if (x, z) lies in this tile. Use it to own each point object exactly once. */
  owns(x: number, z: number): boolean;
  /**
   * Mesh builder for a channel. 'solid' is the shared uber material (one draw call for all layers).
   * 'solid:<name>' asks the shared materials for a variant. Other channels need a LayerView.material.
   * Channels ending in ':flat' cast no shadow (use for ground and carriageway).
   * Channels ending in ':near' are small shadowless detail, drawn only within ~140 m of the focus.
   */
  mesh(channel?: string): MeshBuilder;
  /** Place a prop defined by any layer. Dropped automatically when `clear` blocks it. Returns whether placed. */
  prop(p: PropInstance, clearKind?: ClearKind | null): boolean;
  light(l: LightEmitter): void;
  /** Report a drawn object for read-only queries. Only set on LOD0 tiles. */
  note?(o: RoadObject): void;
  plant(p: Planting): void;
  /** Hand structured-cloneable data to this layer's LayerView.onTile on the main thread. */
  emit(data: unknown): void;
}

export interface ChannelMaterial {
  material: THREE.Material;
  castShadow?: boolean;
  receiveShadow?: boolean;
  renderOrder?: number;
  update?(env: RoadEnv): void;
}

/** Result produced by the composer for one tile and LOD. */
export interface TileBuild {
  meshes: Map<string, MeshData>;
  instances: PropInstance[];
  lights: LightEmitter[];
  planting?: Planting[];
  objects?: RoadObject[];
  emitted: { layer: string; data: unknown }[];
  stats: Record<string, { tris: number; ms: number }>;
}

/**
 * Geometry generator. Default export of `<layer>/gen.ts`. Must be safe inside a Web Worker:
 * no DOM, canvas, textures or materials. three.js math helpers are fine.
 */
export interface LayerDef {
  id: string;
  /** layer is skipped beyond this LOD (default 2) */
  maxLod?: Lod;
  props?: PropDef[];
  /** Called once per world and clearance before any build. */
  init?(city: City, clear: Clearance): void;
  build(ctx: TileCtx): void;
}

export interface HostInfo {
  quality: Quality;
  /** Engine material service when running inside the game; null in the standalone preview. */
  materials: MaterialService | null;
  renderer: THREE.WebGLRenderer | null;
}

export interface LayerHost extends HostInfo {
  city: City;
  clear: Clearance;
  shared: SurfaceMaterials;
  /** Persistent parent owned by the roads runtime, for layer-wide objects. */
  root: THREE.Object3D;
}

/** Main-thread side. Default export of `<layer>/index.ts` (may be `{}`). */
export interface LayerView {
  init?(host: LayerHost): void | Promise<void>;
  /** Material for this layer's custom channels (named `<layerId>` or `<layerId>:...`). Once per channel. */
  material?(channel: string, host: LayerHost): ChannelMaterial;
  /** Receive data emitted by gen. Add visuals to `group`; return an optional per-frame update. */
  onTile?(data: any, tile: { tx: number; tz: number; lod: Lod }, group: THREE.Group): void | ((env: RoadEnv) => void);
  update?(env: RoadEnv, focus: THREE.Vector3): void;
}

/** Shared materials, implemented by `createMaterials(host)` in materials/index.ts. */
export interface SurfaceMaterials {
  /** Resolves when textures are in; materials must already render plausibly before that. */
  ready?: Promise<void>;
  solid: ChannelMaterial;
  /** True when the game renderer applies wetness itself; custom layers should then skip their own. */
  hostWet?(): boolean;
  /** Dedicated shared materials requested as 'solid:<name>', e.g. 'solid:ground'. Unknown names fall back to solid. */
  variant?(channel: string): ChannelMaterial | null;
  /** Chain engine render hooks (wetness, haze, GI) onto a custom MeshStandardMaterial. Call this for every custom material. */
  adopt(m: THREE.MeshStandardMaterial, opts?: { wettable?: number }): THREE.Material;
  /** Always contains rdTime, rdNight, rdWet (floats). Bind with Object.assign(shader.uniforms, shared.uniforms)
   *  and declare `uniform float rdTime; uniform float rdNight; uniform float rdWet;`. */
  uniforms: Record<string, { value: unknown }>;
}
