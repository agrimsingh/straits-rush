import type { Ctx } from './ctx';
import type { CoverQuad } from './paintmask';
import type * as THREE from 'three';
import type { Bake } from './bake';
import type { Hazard, Loc, Side, Vec3, XYZ } from './contract';

export type ThemeId = 'night-circuit' | 'garden' | 'river' | 'heritage' | 'skyline';

export type BarrierStyle =
  | 'fence' // concrete wall with catch fencing
  | 'wall' // low concrete wall
  | 'hoarding' // branded event hoarding
  | 'foam' // impact-absorbing foam blocks
  | 'tyre' // stacked tyres behind a belt
  | 'glass' // frameless glass balustrade
  | 'balustrade' // low metal balustrade
  | 'timber' // timber posts and rails
  | 'hedge' // low stone wall backed by planting
  | 'quay' // stone quay parapet with mooring bollards
  | 'street' // open railings and slatted panels on a precast kerb; solid boards on low
  | 'railing' // slim tubular metal railing on a low kerb
  | 'hull' // weathered steel coaming of a barge with tyre fenders
  | 'none';

/** `concrete` is smooth cast concrete, `alley` is the asphalt of a pedestrian street. */
export type SurfaceStyle = 'asphalt' | 'worn' | 'deck' | 'steel' | 'timber' | 'paving' | 'brick' | 'stone' | 'resin' | 'concrete' | 'alley' | 'runoff' | 'grass' | 'dirt' | 'sand' | 'markings' | 'none';
export type StructureStyle = 'scaffold' | 'steel' | 'concrete' | 'pontoon' | 'solid' | 'trestle' | 'embankment' | 'hull' | 'none';
/** `lowbollard` stays low on decks too, where `bollard` becomes a short pole. */
export type LightStyle = 'tower' | 'pole' | 'lantern' | 'bollard' | 'lowbollard' | 'none';
export type KerbStyle = 'race' | 'city' | 'none';
export type WaterMarkerStyle = 'buoy' | 'lane' | 'lantern' | 'none';

/** Layers of dressing that can be suppressed over a span. */
export type DressingLayer =
  | 'surface' | 'markings' | 'kerbs' | 'shoulders' | 'structure' | 'barriers' | 'fence' | 'signs'
  | 'lights' | 'markers' | 'stands' | 'crowd' | 'flags' | 'gantries' | 'features' | 'props' | 'all';

export type PropKind =
  | 'gantry' | 'trussBridge' | 'chevron' | 'distance' | 'lightTower' | 'lightPole' | 'lanternPole'
  | 'flag' | 'banner' | 'marshal' | 'closure' | 'tent' | 'screen' | 'cones' | 'tyres' | 'bollard'
  | 'buoy' | 'planter' | 'crate' | 'spectators';

/** Visual choices for a stretch of track. */
export interface StyleHints {
  theme?: ThemeId;
  surface?: SurfaceStyle;
  /** Like `surface`, but sand, grass and dirt ranges of the track keep their own look. */
  defaultSurface?: SurfaceStyle;
  shoulder?: SurfaceStyle;
  barrier?: BarrierStyle;
  barrierLeft?: BarrierStyle;
  barrierRight?: BarrierStyle;
  /** Barrier used on the outside of sharp corners. */
  impact?: BarrierStyle;
  structure?: StructureStyle;
  lights?: LightStyle;
  /** Metres between fittings. */
  lightSpacing?: number;
  /** Multiplier on the light these fittings throw on the road. */
  lightGain?: number;
  /** Extra metres the drawn surface is raised. */
  lift?: number;
  /** Clear the city ground under this stretch. */
  cutGround?: boolean;
  /** Hide city lane paint under this stretch. Default: hidden under anything but tarmac. */
  hidePaint?: boolean;
  kerbs?: KerbStyle;
  water?: WaterMarkerStyle;
  /** Multiplier on crowd and flag density. */
  density?: number;
  suppress?: DressingLayer[];
  /** Suppress layers on one side only, e.g. `['barriers', 'markers']` where a set piece replaces the wall. */
  suppressLeft?: DressingLayer[];
  suppressRight?: DressingLayer[];
}

interface SpanIn { path?: string; from: Loc; to: Loc; side?: Side }
interface AtIn { path?: string; at: Loc; side?: Side }

export interface StandOverride extends AtIn {
  /** Length along the track. Default 48. */
  length?: number;
  rows?: number;
  /** Metres behind the barrier. */
  setback?: number;
  roof?: boolean;
}

export interface PropOverride {
  kind: PropKind;
  path?: string;
  at?: Loc;
  /** Absolute lateral offset (+ left). */
  offset?: number;
  /** Place just outside the barrier on this side instead of `offset`. */
  side?: Side;
  setback?: number;
  /** World position alternative to `at`. */
  pos?: XYZ;
  /** Radians, added to the track heading (or absolute with `pos`). */
  yaw?: number;
  scale?: number;
  /** Length for closures and spectator areas, value for distance boards. */
  size?: number;
  /** Turn direction for chevrons. */
  dir?: Side;
  variant?: number;
}

export interface ClosureOverride extends AtIn {
  /** Width of the closed side street. */
  width?: number;
  /** Degrees the real street leaves the track at. Default 90. */
  angle?: number;
}

/** Shape of `def.meta.dressing` (carried through to `track.meta.dressing`). */
export interface DressingMeta {
  theme?: ThemeId;
  accent?: string;
  /** Override colours of the track's theme. */
  palette?: Palette;
  seed?: number;
  /** Named hint sets usable in `style`. */
  styles?: Record<string, StyleHints>;
  spans?: (SpanIn & StyleHints)[];
  stands?: StandOverride[];
  spectators?: (SpanIn & { density?: number; setback?: number })[];
  suppress?: (SpanIn & { layers?: DressingLayer[] })[];
  props?: PropOverride[];
  closures?: ClosureOverride[];
  /** Circles [x, z, r] that dressing props must avoid (e.g. landmarks). */
  exclude?: [number, number, number][];
  /** Disable whole automatic passes. */
  auto?: Partial<Record<'stands' | 'gantries' | 'signs' | 'lights' | 'flags' | 'spectators' | 'closures' | 'props' | 'clutter' | 'cutMarks' | 'places' | 'circuitKit' | 'boats' | 'pontoons', boolean>>;
  sponsors?: Sponsor[];
  /** Lamps of bespoke set pieces for the baked road light. */
  fixtures?: BakeFixture[];
}

type Point3 = Vec3 | [number, number, number];
/** A lamp owned by a set piece that lights the baked road. */
export interface BakeFixture {
  position: Point3;
  /** Point on the ground it lights. Default straight below, 6 m down. */
  target?: Point3;
  /** Alias of `target`. */
  to?: Point3;
  /** Irradiance at the target. Default 1.5, about one kit lamp. */
  lux?: number;
  /** Default 24. */
  range?: number;
  /** Cone half-angle in radians. Default 1.3. */
  cone?: number;
  /** Default the theme's light colour. */
  color?: string | number;
}

type Colour = string | number;
export interface Palette {
  accent?: Colour; asphalt?: Colour; edgeLine?: Colour; concrete?: Colour; metal?: Colour; trim?: Colour; seat?: Colour; roof?: Colour; light?: Colour;
  kerb?: [Colour, Colour]; foam?: [Colour, Colour]; cloth?: Colour[];
  /** Ground and arrow colours of the chevron boards. */
  chevron?: [Colour, Colour];
  /** Per-surface colours on every theme of the track, such as `{ paving: '#77736c' }`. */
  surfaces?: Partial<Record<SurfaceStyle, Colour>>;
}

export interface Sponsor { name: string; bg: string; fg: string; tag?: string }

export interface TracksideLight {
  position: Vec3;
  color: number;
  /** Suggested strength in this kit's own scale; the host adapter defers to presets. */
  intensity: number;
  range: number;
  preset: 'flood' | 'street' | 'neon' | 'interior' | 'fx' | 'window';
  mode: 'night' | 'always';
  /** Aimed spots carry an intensity calibrated in the renderer's units. */
  direction?: Vec3;
  /** Cone half-angle in radians. */
  cone?: number;
}

export type MaterialRole = 'surface' | 'overlay' | 'decal' | 'solid' | 'sign' | 'fence' | 'crowd' | 'fx';

/** Bridge to the host renderer; see host.ts. */
export interface TracksideHost {
  addLights?: (lights: TracksideLight[], baked?: boolean) => () => void;
  env?: () => EnvInput;
  extendMaterial?: (m: THREE.Material, role: MaterialRole) => THREE.Material;
  /** True when the host applies wetness itself. */
  ownsWetness?: boolean;
  /** False when registered lights are not drawn yet, so baked fill stays at full strength. Default true. */
  realLights?: boolean;
  /** Renderer's scale on baked fill when real lights are present. */
  fillScale?: number;
  /** Shader fog attenuation for additive effects; `expr` may read `vW`. */
  fxFog?: { glsl: string; expr: string };
  /** Load a runtime asset; resolves null when missing. */
  loadTexture?: (path: string, srgb: boolean, repeat: boolean) => Promise<THREE.Texture | null>;
  loadJson?: <T>(path: string) => Promise<T | null>;
  /** Keep a pre-lit material from receiving the lights registered as `baked` a second time. `all` drops every static light.
   * With `all` and a boolean `on`, materials given true and false share one program and only the true ones drop the lights. */
  bakedLight?: (m: THREE.Material, all?: boolean, on?: boolean) => void;
  /** Lighter per-pixel lighting for props and signs below the high tier. */
  leanLight?: (m: THREE.Material) => void;
  /** Below high: draw the pre-lit road with a leaner form of the light loop that `bakedLight` installed. */
  leanRoadLight?: (m: THREE.Material, all: boolean, spareSampler: boolean) => () => void;
  /** Add a last rewrite to a material's fragment shader, after the extensions of other systems. */
  lateShader?: (m: THREE.Material, id: string, f: (src: string, uniforms: Record<string, THREE.IUniform>) => string) => void;
  /** Lights other systems registered near the route. The bake of non-circuit themes takes in their colour. */
  outsideLights?: () => OutsideLight[];
  /** Lit landmarks whose coloured light falls on the route. */
  spill?: SpillSource[];
  /** Clock of the light show that colours `spill`. */
  spillClock?: { value: number };
  /** The host's shared scanned-material library: a GLSL chunk defining PBR_API and its uniforms. */
  pbr?: { glsl: string; uniforms: Record<string, THREE.IUniform>; /** Resolves true once the scans are usable. */ ready?: () => Promise<boolean> };
  /** Attach shared render uniforms to custom shaders. */
  bindUniforms?: (u: Record<string, THREE.IUniform>) => void;
}

/** A light owned by another system. `intensity` and `range` are in the renderer's units. */
export interface OutsideLight { position: Vec3; color: number; intensity: number; range: number }
/** A tall lit structure. Its colour follows the light show; `index` picks its place in the palette. */
export interface SpillSource { x: number; z: number; height: number; index: number }

export interface EnvInput {
  /** 0 day .. 1 night. */
  night?: number;
  /** Exposure multiplier the host applies after rendering. */
  exposure?: number;
  /** 0..1 dry .. soaked. */
  wetness?: number;
}

/** A real side street leaving the corridor. (dx, dz) points away from the track. */
export interface StreetCut { s: number; side: 1 | -1; x: number; z: number; y: number; dx: number; dz: number; width: number }

/** Surroundings of the track. `tracksideView` fills this from the city data. */
export interface SiteInfo {
  /** Water level at a point, or null on land. */
  waterAt?: (x: number, z: number) => number | null;
  /** True where buildings or water leave no room. */
  blocked?: (x: number, z: number, r: number) => boolean;
  /** True only inside buildings. */
  inBuilding?: (x: number, z: number, r: number) => boolean;
  /** True where a city bridge or ramp carries the road. */
  onCityDeck?: (x: number, z: number) => boolean;
  /** Height of a built city deck (bridge, flyover, ramp) near y, or null. */
  deckAt?: (x: number, z: number, y: number) => number | null;
  /** Height of the building at a point above ground, 0 in the open. */
  roofAt?: (x: number, z: number) => number;
  /** Real side streets used for closures when `auto.closures` is true. */
  cuts?: StreetCut[];
}

export interface TracksideOptions extends EnvInput {
  site?: SiteInfo;
  /** Built inside the city: guessed side-street closures stay off unless `auto.closures` is true. */
  inCity?: boolean;
  theme?: ThemeId;
  quality?: 'low' | 'medium' | 'high' | 'ultra';
  /** Merged over `track.meta.dressing`. */
  dressing?: DressingMeta;
  /** Terrain height, used for supports and to seat props. */
  groundHeight?: (x: number, z: number) => number;
  /** Return false to keep dressing out of an area (buildings, landmarks). */
  canPlace?: (x: number, z: number, radius: number) => boolean;
  /** 'full' opaque race surface on `road` stretches or 'markings' over the city road. Default 'markings' in `tracksideView` once a city roads layer is rendered, except on night-circuit tracks, which are resurfaced. */
  roadOverlay?: 'full' | 'markings';
  /** Record `groundCuts` under the opaque race surface. */
  cutGround?: boolean;
  /** Lift of the overlay above the simulated surface. Default 0.025. */
  surfaceLift?: number;
  /** 0..1 multipliers for crowd and optional props. */
  crowdDensity?: number;
  /** false keeps `spectators` data but draws no people (hand over to the crowds service). */
  drawCrowd?: boolean;
  propDensity?: number;
  /** Scale on the faked floodlighting. Default 1, or 0.75 when the host adds real lights. */
  fillGain?: number;
  /** Scale on emissive brightness. Default 1. */
  glowGain?: number;
  /** Multiplier on culling distances. Default 1. */
  drawDistance?: number;
  castShadows?: boolean;
  /** Supports under `road` stretches above `groundHeight`. Default: unless a city bridge carries them. true forces it, false disables it. */
  supportRaisedRoads?: boolean;
  /** Title on the main gantry. Default track name. */
  title?: string;
  /** Game brand text. Default GAME_TITLE. */
  brand?: string;
  /** World-space pose for a moving hazard at sim time t. Return false to hide it. */
  hazardPose?: (h: Hazard, t: number, out: Vec3) => boolean | void;
  /** Scanned materials, wear decals, baked light and modelled near detail.
   * `true` covers the whole route and its branches in every theme; `{ from, to }` limits a night circuit to the main route between two world x/z points.
   * Off by default here; `tracksideView` turns it on. */
  scanned?: boolean | { from: [number, number]; to: [number, number] };
  /** Override colours of the track's theme; wins over `dressing.palette`. */
  palette?: Palette;
  /** Lamps of bespoke set pieces for the baked road light. */
  fixtures?: BakeFixture[];
  /** Hold the bake until `kit.startBake()` so more fixtures can be added. */
  holdBake?: boolean;
  /** Leave hedge and bed planting to the host through `kit.planting`. */
  hostPlanting?: boolean;
  /** Build streamed detail and the bake without spreading the work over frames, for captures. */
  streamNow?: boolean;
  host?: TracksideHost;
  /** Below high, compile leaner shaders that draw the same image. Default true. */
  lean?: boolean;
  /** Let decals and fences share one shader program. Default true. */
  share?: boolean;
  /** Keep the procedural materials hidden while scans load, so their shaders compile only if they are needed. */
  holdFallback?: boolean;
  /** Route-specific dressing added to the kit's own batches, LOD cells and lights before they are baked. */
  dress?: (ctx: Ctx) => void;
  /** Main-route spans whose walls carry track-owned fencing; the rebuilt street leaves those walls. */
  walledSpans?: [number, number][];
  /** Restyle samples before the surface and before the barriers are built. */
  street?: { before(ctx: Ctx): void; barriers(ctx: Ctx): (() => void) | void };
}

/** A run of seats or standing room. Points are at foot level; `heading` faces the track. */
export interface SpectatorRow { points: Vec3[]; heading: number; count: number; pose: 'sit' | 'stand' | 'work'; seatHeight?: number }
export interface SpectatorArea {
  id: string;
  kind: 'stand' | 'line' | 'marshal';
  path: string; s0: number; s1: number; side: 1 | -1;
  covered: boolean;
  /** Footprint in world x/z. */
  footprint: [number, number][];
  rows: SpectatorRow[];
}

/** A line of planting handed to the vegetation system. */
export interface Planting { species: string; points: [number, number, number][]; flip: boolean }
/** Ground taken by a placed prop. */
export interface Footprint { x: number; z: number; r: number; /** 'sign', 'lamp', 'flag' or 'clutter'; absent for other props and stands. */ kind?: string }

/** A corridor to keep free of city trees. */
export interface Clearing { corridor: [number, number, number][]; halfWidth: number; headroom: number }

export interface GroundCut {
  ring: [number, number][]; minY: number; maxY: number;
  /** Over a city deck: only kerbs, medians and props are cleared and the structure stays. */
  keepStructure?: boolean;
}

export interface TracksideStats {
  chunks: number;
  meshes: number;
  triangles: number;
  crowd: number;
  lights: number;
  visibleMeshes: number;
  visibleTriangles: number;
  placed: Record<string, number>;
  /** Present when scanned detail is requested. `nearTriangles` counts the near cells resident now. */
  scan?: { state: 'loading' | 'on' | 'missing'; s0: number; length: number; bakeMs: number; decals: number; nearTriangles: number; downloadBytes: number; gpuBytes: number };
}

/** What the kit actually put on and beside the corridor edge. */
export interface EdgeCover {
  /** Base polylines of drawn barriers, with the style drawn. */
  barriers: { points: [number, number, number][]; kind: BarrierStyle }[];
  /** Side streets the kit closed off. */
  closures: { x: number; z: number; r: number }[];
  /** Signs, lamps and other small fixtures, with their height. */
  posts?: { x: number; y: number; z: number; r: number; /** Part of a chevron board. */ sign?: boolean }[];
  /** Ground taken by stands and props. */
  taken: readonly { x: number; z: number; r: number }[];
}

/** Triangles to remove from kit layers. `hit` gets each centroid and its first vertex. */
export interface TracksideCut {
  layers: string[];
  box: THREE.Box3;
  hit(x: number, y: number, z: number, v: number, g: THREE.BufferGeometry): boolean;
  /** Receives the indices removed from each fixed mesh. */
  taken?(g: THREE.BufferGeometry, gone: number[]): void;
}

export interface Trackside {
  group: THREE.Group;
  theme: ThemeId;
  stats: TracksideStats;
  /** Registered or candidate light positions. */
  lights: TracksideLight[];
  /** Stand seats and spectator lines as data. */
  spectators: SpectatorArea[];
  /** Height of ground a track built up beside its route, for onlookers to stand on. -Infinity where there is none. */
  madeGround?: (x: number, z: number) => number;
  /** Areas under resurfaced stretches where the city road should give way. */
  groundCuts: GroundCut[];
  /** Strips along fences and around stands where city trees should give way. */
  clearings?: Clearing[];
  edgeCover?: EdgeCover;
  /** Hedges left for the host to plant when `hostPlanting` is set. */
  planting?: Planting[];
  /** The site the kit was built against. */
  site?: SiteInfo;
  /** Whether the host allows a prop here. */
  canPlace?: (x: number, z: number, r: number) => boolean;
  /** Circles occupied by placed props, signs, lamps, stands and kept areas. */
  footprints?: readonly Footprint[];
  /** True when no kit prop, sign, lamp, exclusion or road occupies the circle. */
  isFree?: (x: number, y: number, z: number, r: number) => boolean;
  /** Add lamps to the baked road light. Works until the bake starts; returns false afterwards. */
  addFixtures?: (list: BakeFixture[]) => boolean;
  /** Release a bake held by `holdBake`. */
  startBake?: () => void;
  /** Show the procedural materials held back by `holdFallback`. */
  showFallback?: () => void;
  /** Footprint of tarmac over kept city decks, where city paint must stay hidden. */
  deckCover?: CoverQuad[];
  /** Remove triangles, including streamed near detail, until the returned function runs. */
  cut?(c: TracksideCut): () => void;
  /** Withdraw handed-over spectators for the rest of the race. */
  dropSpectators?(match: (a: SpectatorArea) => boolean): void;
  /** layer name -> meshes, for toggling. */
  layers: Record<string, THREE.Object3D[]>;
  /**
   * Advance animation and culling. Pass absolute seconds in `time` (FrameInfo.time);
   * otherwise `dt` accumulates. `simTime` drives moving hazards.
   */
  update(dt: number, camera?: THREE.Camera | Vec3, time?: number, simTime?: number): void;
  setEnvironment(env: EnvInput): void;
  /** Start lights: number of red lamps lit (0..5), 'go' for green, 'off'. */
  setStartLights(state: number | 'go' | 'off'): void;
  /** Crowd excitement 0..1. */
  setCheer(level: number): void;
  /** Show or hide race-only layers (e.g. for free roam). */
  setLayerVisible(layer: string, visible: boolean): void;
  /** Switch the kit's own figures on or off, e.g. when another system takes over the crowd. */
  setOwnCrowd(on: boolean): void;
  isLayerVisible(layer: string): boolean;
  /** Resolves once requested scans are applied or found missing. */
  ready?: Promise<void>;
  /** Baked maps of the scanned route. A whole route has them once `ready` resolves with scans on. */
  bake?: Bake;
  dispose(): void;
}
