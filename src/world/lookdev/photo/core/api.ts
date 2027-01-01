// Shared interface of the photographic layers runtime. Types and registries only; the runtime loads on demand.
import type * as THREE from 'three';
import type { FrameInfo, RaceSession, WorldContext } from '../../../../core/world-types';
import type { Track } from '../../../../sim/track';

export type V3 = [number, number, number];
export type XZ = [number, number];
/** [u0, v0, u1, v1] in image space: (0, 0) is the top-left corner of the image. */
export type Rect = [number, number, number, number];

export const LAYERS = ['light', 'road', 'verge', 'edge', 'fronts', 'trees', 'crowd'] as const;
export type LayerId = (typeof LAYERS)[number];
/** `albedo` is lit by the engine; `lit` already holds the final look. */
export type Encoding = 'albedo' | 'lit';

export interface Stretch {
  id: string; track: string; s0: number; s1: number;
  /** Hour the content was made for. */
  hour: number;
  /** Hours either side of `hour` over which `lit` content shows. Default 0.75. */
  tolerance?: number;
}

export const STRETCHES: Stretch[] = [
  { id: 'marina-0990', track: 'marina-night', s0: 990, s1: 1290, hour: 20 },
  { id: 'chinatown-1200', track: 'chinatown-sprint', s0: 1200, s1: 1500, hour: 19.3 },
];

// ---------------------------------------------------------------- layer.json

/** Tiling grain laid over a surface at real-world scale. */
export interface Detail {
  /** Seamless linear grey, mean 0.5 and standard deviation 0.1. */
  tex: string;
  /** Real width of one tile in metres. Default 1. */
  metres?: number;
  /** Default 1. */
  strength?: number;
  /** Distances in metres over which the grain fades out. Default [25, 60]. */
  fade?: [number, number];
}

interface SurfaceBase {
  id?: string;
  tex: string;
  /** Sub-rectangle of `tex`. */
  rect?: Rect;
  normal?: string; rough?: string; alpha?: string;
  detail?: Detail;
  /** `lit`: share of sun baked into the colour, in the same UVs. 1 = sunlit. */
  sunvis?: string;
  /** Older spelling of `sunvis`. */
  sunShade?: { mask?: string; ratio?: V3 };
  /** Id of the object replaced, or a class such as 'barrier'. */
  target?: string | string[];
  /** Overrides the manifest's encoding. */
  encoding?: Encoding;
  /** Multiplier on the colour; irradiance scale for `light`. */
  scale?: number;
  /** Metres the surface stands off the geometry. */
  offset?: number;
  /** Draw both faces. */
  double?: boolean;
  /** Alpha cutoff for cut-outs. */
  cutoff?: number;
  /** Cast into the sun shadow maps. */
  cast?: boolean;
}
/** Image x along s; the top row lies at lateral[0]. */
export interface StripSurface extends SurfaceBase { kind: 'strip'; s: [number, number]; lateral: [number, number]; /** Metres between rows. */ step?: number; /** Fixed heights along s, one per sample, in place of the road. */ y?: number[] }
/** Image x along s; the top row lies at height[1]. Follows the track edge unless `lateral` or `pts` is given. */
export interface WallSurface extends SurfaceBase { kind: 'wall'; s: [number, number]; side: 'left' | 'right'; height: [number, number]; lateral?: number; pts?: V3[]; step?: number }
/** Corners bottom-left, bottom-right, top-right, top-left seen from the front. */
export interface QuadSurface extends SurfaceBase { kind: 'quad'; quad: [V3, V3, V3, V3] }
/** A .glb in world space with glTF UVs. */
export interface MeshSurface extends SurfaceBase { kind: 'mesh'; mesh: string }
export type Surface = StripSurface | WallSurface | QuadSurface | MeshSurface;

export interface FigureView { yaw: number; rect: Rect; /** One rect per animation frame, in place of `rect`. */ frames?: Rect[] }
export interface FigureProto {
  id: string;
  /** Width and height in metres. */
  size: [number, number];
  views: FigureView[];
  frames?: number;
  /** Animation frames per second. */
  fps?: number;
  depth?: string;
  /** People this proto shows. Default 1. */
  count?: number;
  /** Height of the anchor above the bottom edge, as a share of the height. */
  pivot?: number;
}
export interface FigureItem { proto: string; p: V3; yaw?: number; scale?: number; replaces?: string | false }
export interface FigureSet {
  kind: 'figure'; atlas: string; protos: FigureProto[]; items: FigureItem[]; depth?: string;
  normal?: string; alpha?: string; encoding?: Encoding; cutoff?: number; scale?: number; cast?: boolean;
  /** Sway amplitude in metres at the top. */
  sway?: number;
}

export interface BodyProto {
  id: string;
  /** A rigged .glb facing −Z with its feet at the origin, or `stock:<id>` for a game body. */
  mesh: string;
  /** Colour in the mesh's UVs. For stock bodies a map from texture key or part slot to file is also taken. */
  tex?: string | Record<string, string>;
  normal?: string; rough?: string;
  /** Clips to use. Items without `clip` take one of these. */
  clips?: string[];
  /** Cheaper .glb for distant bodies. */
  far?: string;
  /** Radians added to the model's facing, for a .glb that does not face −Z. */
  turn?: number;
  cutoff?: number;
}
export interface BodyItem {
  proto: string; p: V3; yaw?: number; scale?: number;
  clip?: string;
  /** Start within the clip, 0..1. */
  phase?: number;
  /** Playback rate. */
  rate?: number;
  replaces?: string;
}
/** Rigged 3D bodies with skeletal animation. The only instance kind the crowd layer takes. */
export interface BodySet { kind: 'body'; protos: BodyProto[]; items: BodyItem[]; encoding?: Encoding; scale?: number; cast?: boolean }
/** Drawn by a builder, such as vegetation's `tree`. */
export interface CustomSet { kind: 'tree' | (string & {}); protos?: any[]; items: { p: V3; [k: string]: any }[]; [k: string]: any }
export type InstanceSet = FigureSet | BodySet | CustomSet;

/** What a manifest replaces. */
export interface HideSpec {
  layer?: LayerId;
  s?: [number, number];
  side?: 'left' | 'right';
  /** Metres outside the track edge. */
  reach?: number;
  /** Discs [x, z, r]. */
  discs?: [number, number, number][];
  polygon?: XZ[];
  ids?: string[];
  /** Trackside layer names, overriding the defaults. */
  parts?: string[];
}

/** The light `lit` content was generated under. */
export interface BakedLight { hour?: number; sun?: V3; lights?: { p: V3; color?: V3; [k: string]: any }[]; [k: string]: any }

export interface Manifest {
  v: 1; layer: LayerId; name: string; stretch: string;
  branch?: string; commit?: string;
  encoding: Encoding;
  baked?: BakedLight;
  /** Grain for every surface without its own. */
  detail?: Detail;
  fade?: number | [number, number];
  surfaces?: Surface[];
  instances?: InstanceSet[];
  /** Content this layer replaces. Absent or `false`: the builder hides what it replaces itself. */
  hide?: false | HideSpec[];
  /** Needed only for stretches outside `STRETCHES`. */
  track?: string; s0?: number; s1?: number; hour?: number;
  extra?: Record<string, any>;
}

// ---------------------------------------------------------------- shading

export interface MaterialOpts {
  map: THREE.Texture;
  encoding: Encoding;
  layer: LayerId;
  normalMap?: THREE.Texture; roughnessMap?: THREE.Texture; alphaMap?: THREE.Texture;
  /** Alpha cutoff; 0 or absent draws opaque. */
  cutoff?: number;
  double?: boolean;
  /** Multiplier on colour. */
  scale?: number;
  /** For `figure` geometry the core built. The vertex stage must apply `figure.vertex`. */
  figure?: FigureShader;
  /** For skinned `body` geometry. The core adds the skinning; `outN` takes the vertex normal. */
  body?: FigureShader;
  /** Baked sun share in the map's UVs, red channel, 1 = sunlit. */
  sunMask?: THREE.Texture;
  /** Light the content was generated under. Defaults to the manifest's. */
  baked?: BakedLight;
  /** The surface drawn, when the core asks for standard geometry. */
  surface?: Surface;
  /** Not applied by the shipped material. */
  detail?: Detail | DetailShader | null;
  /** Own per-vertex and per-fragment code inside the shared shading. */
  custom?: CustomShader;
  /** True when geometry carries `aFade` (0..1), to be dissolved with `FADE_GLSL`. */
  fade?: boolean;
  light?: PhotoLight | null;
}

/**
 * Instanced figures and bodies. Attributes: `aPos` vec4 (x, y, z, scale), `aYaw` vec4 (yaw, phase, proto, fade).
 * `vertex` is GLSL defining `vec3 photoFigure(vec3 position, vec2 uv, out vec2 outUv, out vec3 outN)`,
 * which returns the world position of the vertex.
 */
export interface FigureShader { vertex: string; uniforms: Record<string, THREE.IUniform> }

/**
 * `vertex` runs after `transformed` (and `objectNormal`) are set and may edit them.
 * `fragment` runs after the surface maps and may set `diffuseColor`, `photoNormal` (world space, zero keeps the
 * geometry's), `photoAO` and `gl_FragDepth`. `id` must differ between different code.
 */
export interface CustomShader { id: string; vertexPars?: string; vertex?: string; fragmentPars?: string; fragment?: string; uniforms?: Record<string, THREE.IUniform> }

/** `fragment` defines `float photoDetail(vec2 metres, float dist)`, a multiplier around 1. `map` is the raw linear texture. */
export interface DetailShader { map: THREE.Texture; metres: number; strength: number; fragment: string; uniforms: Record<string, THREE.IUniform> }

/** Dissolves a surface by coverage. */
export const FADE_GLSL = /* glsl */ `
float photoDither() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); }
void photoFade(float k) { if (k < 0.999 && k <= photoDither()) discard; }
`;

export interface PhotoLight {
  manifest: Manifest;
  /** Loaded surfaces of the light layer, in manifest order. */
  surfaces: { surface: Surface; map: THREE.Texture; geometry: THREE.BufferGeometry; scale: number }[];
  /** Reads another file of the light candidate, such as probes. */
  bytes?(file: string): Promise<ArrayBuffer>;
  /** Irradiance in route space when the layer has strips: u along s, v along lateral. */
  strip?: { map: THREE.Texture; s: [number, number]; lateral: [number, number]; scale: number; rect?: Rect; sunMask?: THREE.Texture };
  extra: Record<string, any>;
}

export type MaterialFactory = (o: MaterialOpts, c: PhotoContext) => THREE.Material | Promise<THREE.Material>;

// ---------------------------------------------------------------- hiding

export interface HideFilter extends HideSpec {
  /** Extra test on a world point. */
  test?(x: number, y: number, z: number): boolean;
}
export interface Hidden {
  /** Things removed: triangles, plants or people. */
  readonly count: number;
  /** True when the hider covered only its own renderer and the core should still clear authored stretch meshes. */
  partial?: boolean;
  restore(): void;
}
/** Lets another team hide its own content. The first non-null result wins; null falls through to the core. */
export type Hider = (c: PhotoContext, f: HideFilter) => Hidden | null;

// ---------------------------------------------------------------- build context

export interface TextureOpts { data?: boolean; repeat?: boolean; raw?: boolean; detail?: boolean }

export interface PhotoContext {
  ctx: WorldContext; race: RaceSession; track: Track;
  stretch: Stretch; manifest: Manifest;
  /** URL of a file of this candidate. */
  url(file: string): string;
  bytes(file: string): Promise<ArrayBuffer>;
  json<T = any>(file: string): Promise<T>;
  /** sRGB unless `data`. Textures have flipY false: v = 0 is the top row. `raw` bypasses any compressing loader. */
  texture(file: string, o?: TextureOpts): Promise<THREE.Texture>;
  hide(layer: LayerId, filter?: HideFilter): Hidden;
  material(o: Omit<MaterialOpts, 'layer' | 'encoding'> & Partial<Pick<MaterialOpts, 'layer' | 'encoding'>>): Promise<THREE.Material>;
  /** The active `light` layer, or null. */
  light: PhotoLight | null;
  /** World point at s, lateral (left positive) and height above the road. */
  point(s: number, lateral?: number, h?: number): V3;
  /** Route coordinates of a world point, or null far from the stretch. `edge` is the distance to the track edge on that side. */
  locate(x: number, z: number): { s: number; lateral: number; y: number; edge: number } | null;
  /** Distance from the centreline to the track edge. */
  edge(s: number, side: 1 | -1): number;
  /** 0..1 coverage at s from the manifest's fade. */
  fade(s: number): number;
  /** Kept for builders with an unused fallback. Always rejects. */
  standard(m?: Partial<Manifest>): Promise<THREE.Group>;
  /** People this layer shows, optionally with where they stand. */
  crowd(count: number, at?: V3[]): void;
  /** Stock people now simulated inside the stretch, hidden ones included, and the bodies placed by the chosen crowd layer. */
  spectators(): { p: V3; yaw: number; energy: number }[];
  onDispose(f: () => void): void;
}

export interface PhotoBuilt {
  object?: THREE.Object3D;
  /** For a custom `light` layer. Without it the builder is taken to apply the light itself. */
  light?: PhotoLight;
  update?(frame: FrameInfo): void;
  setEnabled?(on: boolean): void;
  dispose(): void;
}

export interface PhotoLayerDef {
  layer: LayerId;
  /** A candidate name, a prefix ending in `*` such as 'veg-*', or '*' for every candidate of the layer. */
  name: string;
  /** Stretches served when there is no manifest. */
  stretches?: string[];
  /** Used when no layer.json is found. */
  manifest?: Partial<Manifest>;
  build(c: PhotoContext): Promise<PhotoBuilt>;
}

/** Where candidates come from. */
export interface PhotoSource {
  /** Candidates available on a track. */
  list(track: string): Promise<{ stretch: Stretch; layer: LayerId; name: string; pick?: boolean }[]>;
  manifest(stretch: string, layer: LayerId, name: string): Promise<Manifest | null>;
  url(stretch: string, layer: LayerId, name: string, file: string): string;
  bytes(stretch: string, layer: LayerId, name: string, file: string): Promise<ArrayBuffer>;
}

export interface PhotoRegistry {
  layers: Map<string, PhotoLayerDef>;
  material: MaterialFactory | null;
  hiders: Partial<Record<LayerId, Hider[]>>;
  stretches: Stretch[];
}
export const photo: PhotoRegistry = { layers: new Map(), material: null, hiders: {}, stretches: [...STRETCHES] };

/** Register custom drawing. Default-export the result from a `*.photo.ts` file. */
export function photoLayer(def: PhotoLayerDef): PhotoLayerDef { photo.layers.set(`${def.layer}/${def.name}`, def); return def; }
/** The builder for a candidate: exact name, then the longest matching prefix. */
export function layerDef(layer: LayerId, name: string): PhotoLayerDef | undefined {
  const exact = photo.layers.get(`${layer}/${name}`);
  if (exact) return exact;
  let best: PhotoLayerDef | undefined;
  for (const d of photo.layers.values()) if (d.layer === layer && d.name.endsWith('*') && name.startsWith(d.name.slice(0, -1)) && (!best || d.name.length > best.name.length)) best = d;
  return best;
}
export function photoHider(layer: LayerId, h: Hider) { (photo.hiders[layer] ??= []).push(h); return h; }

// ---------------------------------------------------------------- switches

export interface PhotoSwitches { on: boolean; pick: Record<string, string>; src: string | null }

/** `?photo=0` turns every layer off. */
export function photoSwitches(q: URLSearchParams): PhotoSwitches {
  return { on: q.get('photo') !== '0', pick: {}, src: null };
}
