// Runtime shapes of baked geo data. Field meanings follow tools/geo/SCHEMA.md;
// v1 layers may add fields, which are carried through untouched.

import type { Rect2, TileId } from "../../core/geo";

/** World position in metres: [x, z]. +x east, +z south. */
export type Vec2 = [x: number, z: number];
export type { Rect2 as Bounds, TileId };
export type Props = Record<string, unknown>;
export type Names = Partial<Record<"en" | "zh" | "ms" | "ta", string>>;

export type LayerMode = "clip" | "clip-auto" | "own" | "points" | "raster" | "grid" | "attached" | "raster-coarse" | "graph" | "global" | "overview";

export interface LayerInfo {
  mode: LayerMode;
  count: number;
  release?: string | null;
  sources?: unknown[];
  /** Column names of `points` layers. */
  fields?: string[];
  /** Sample spacing of rasters, metres. */
  step?: number;
  meta?: Props;
  /** Edge property filled by `attached` layers. */
  field?: string;
}

export interface PackInfo { file: string; bytes: number; hash: string }

export interface GeoManifest {
  format: "straits-geo";
  version: number;
  frame: "world-xz";
  release: string | null;
  tileSize: number;
  /** Coordinate quantization step in metres. */
  quantum: number;
  coverage: Rect2 & { name: string };
  waterY: number;
  /** Street level on low land (4). */
  groundY: number;
  quayY?: number;
  hasTerrain: boolean;
  /** Pack holding the global height grid. */
  terrain?: PackInfo;
  sources: string[];
  layers: Record<string, LayerInfo>;
  global: PackInfo & { chunks: Record<string, number>; files?: Record<string, PackInfo> };
  packs: PackInfo[];
  /** tile id -> [pack index, chunk index] */
  tiles: Record<TileId, [number, number]>;
}

// ---- generic features

interface FeatureBase { readonly [extra: string]: unknown }

export interface AreaShape {
  form: "area";
  /** Open ring, counter-clockwise seen from above. */
  footprint: Vec2[];
  holes: Vec2[][];
  /**
   * Triangle list over footprint vertices followed by each hole's vertices. Front faces point up.
   * Empty when not baked. Cached and shared: copy before transferring from a worker (see `surfacesToMesh`).
   */
  triangles: Uint32Array;
}
export interface LineShape { form: "line"; points: Vec2[] }
export interface PointShape { form: "point"; x: number; z: number }
export interface NoShape { form: "none"; sourceForm?: string }

export type AreaFeature = FeatureBase & AreaShape & { id: string };
export type LineFeature = FeatureBase & LineShape & { id: string };
export type PointFeature = FeatureBase & PointShape & { id: string };
export type PlainFeature = FeatureBase & NoShape & { id: string };
export type Feature = AreaFeature | LineFeature | PointFeature | PlainFeature;
export type FeatureForm = Feature["form"];

// ---- buildings

/** Leaves room for values added by later releases. */
type Other = string & {};
export type BuildingTypology = "glass-tower" | "brutalist" | "colonial" | "shophouse" | "condo" | "hdb" | "modern-midrise"
  | "mall" | "worship" | "hawker" | "industrial" | "landed" | "canopy" | "station" | "construction" | "utility" | Other;
export type BuildingKit = "glass" | "concrete" | "colonial" | "shophouse" | "condo" | "hdb" | "mall" | "utility" | Other;

export type Appearance = { colour?: string; material?: string; roofColour?: string; roofMaterial?: string; [k: string]: unknown };
export interface Roof { shape: string | null; height: number | null; levels: number | null; orientation: string | null; direction: string | number | null }

export interface BuildingPart extends AreaFeature {
  minHeight: number; height: number; heightSource: string;
  levels: number | null; minLevel: number | null; name: string | null;
  roof: Roof | null; appearance: Appearance; synthetic: boolean;
  /** Only present when different from the building's. */
  typology?: BuildingTypology; kit?: BuildingKit;
}

export interface Building extends AreaFeature {
  /** Empty: draw and triangulate `parts`. */
  triangles: Uint32Array;
  centroid: Vec2; tile: TileId; areaM2: number;
  height: number; minHeight: number; heightSource: string; heightEstimated: boolean;
  levels: number | null; name: string | null; names: Names; type: string;
  use: string | null; landuse: string | null; site: string | null; underConstruction: boolean;
  address: { houseNumber: string | null; street: string | null; postcode: string | null; houseName: string | null; text: string } | null;
  year: number | null; layer: number; appearance: Appearance; wikidata: string | null;
  parts: BuildingPart[];
  // v1, absent in v0 data
  source?: string; heightRef?: string; heightConfidence?: number; heightV0?: number;
  typology?: BuildingTypology; kit?: BuildingKit; typologyConfidence?: number; typologyReason?: string;
  storeys?: number; storeysEstimated?: boolean;
  hdbBlock?: string; hdb?: { units: number; types: string[] };
  conserved?: boolean; conservationArea?: string; nationalMonument?: string;
  zoning?: string; plotRatio?: number; zoningCode?: string; heightLimit?: string; district?: string;
  era?: "pre-war" | "post-war" | "1970s" | "1990s" | "2000s" | "contemporary" | Other;
  yearSource?: string;
  /** Street-facing footprint edges i -> (i+1) % n. */
  frontEdges?: number[];
  fiveFootWay?: boolean;
  construction?: { progress: number; plannedHeight: number | null; plannedStoreys: number | null; expectedYear: number | null };
  /** Hidden buildings are left out of tiles; only `hidden-buildings` carries them. */
  hidden?: boolean; hiddenReason?: string;
}

// ---- surfaces and structures

export interface Surface extends AreaFeature {
  kind: string;
  /** Area of the whole source polygon, before clipping. */
  areaM2: number;
  name?: string | null; names?: Names; layer?: number; surface?: string | null;
}
/** `surfaceY` already includes the water-levels layer. */
export interface WaterSurface extends Surface { surfaceY: number | null; cutsLand: boolean; navigable: boolean; levelSource?: string; shoreY?: number }
export interface GreenSurface extends Surface {
  sport?: string | null;
  canopyCover?: number; canopyHeight?: number; lowVegCover?: number; source?: string;
  access?: string; accessSource?: string; designation?: string | null; estimated?: boolean;
  manager?: string; altName?: string; zones?: string[];
}
export interface CoastLine extends LineFeature { kind: string; landSide: "left" | "right" }

interface StructureProps { kind: string; name?: string | null; names?: Names; layer?: number; [k: string]: unknown }
/** Mixed layers: bridges, piers, rail. */
export type Structure =
  | (StructureProps & AreaFeature)
  | (StructureProps & LineFeature & { length?: number; width?: number; edge?: string })
  | (StructureProps & PointFeature);

// ---- graphs

export interface GraphNode extends PointFeature { signal: boolean; kind: string | null; degree: number; boundary: boolean }
export interface GraphEdge extends LineFeature {
  way: string; from: string; to: string; length: number; class: string; name: string | null;
  width: number; widthSource: string; layer: number;
  bridge: boolean; tunnel: boolean; passage: boolean; covered: boolean;
  surface?: string | null;
  /** Attached from the road-heights layer. */
  elevation?: EdgeElevation;
  /** Attached from the road-extras layer. */
  extras?: EdgeExtras;
}

export interface EdgeElevation extends Props {
  /** Absolute height of the carriageway centre at each point of the edge. */
  y: number[];
  kind: "ground" | "bridge" | "tunnel" | "trench";
  /** Denser [x, y, z] curve where `y` alone is too coarse. Prefer it when present. */
  profile?: [number, number, number][];
  maxGrade: number;
  /** Ground edge that rises or sinks toward a structure, off the terrain surface. */
  ramp?: boolean;
  /** Largest signed height relative to local ground; structures, trenches and ramps only. */
  offset?: number;
  heightSource: "terrain" | "estimated" | "curated";
  estimated?: boolean;
}

export interface TrafficFlow { vehiclesPerHour: number; source: string; method: string; estimated: boolean; [k: string]: unknown }
export interface EdgeExtras extends Props {
  measuredWidth?: number | null; kerbLeft?: number | null; kerbRight?: number | null; kerbCoverage?: number;
  ltaRoadCode?: string | null; ltaCategory?: string | null;
  busLane?: { type: string; sides: ("left" | "right")[]; source: string } | null;
  trafficFlow?: TrafficFlow | null;
  zone?: "school" | "silver" | null;
  destinationTags?: Record<string, string> | null;
  junction?: { ref?: string; name?: string } | null;
}

export interface WaterLevel extends PlainFeature {
  water: string; kind: string; name: string | null; surfaceY: number; baseSurfaceY: number | null; shoreY?: number;
  levelSource: "connected" | "estimated"; estimated: boolean; edgeDepth?: number; maxDepth?: number;
}
export interface RoadEdge extends GraphEdge {
  link: boolean; service: string | null; names: Names; ref: string | null;
  lanes: number; lanesForward: number; lanesBackward: number; lanesEstimated: boolean;
  /** 1 = only from -> to. */
  oneway: 0 | 1;
  maxspeed: number | null; restricted: boolean; access: string | null; roundabout: boolean;
  lit: boolean | null; sidewalk: string | null;
  busLanes: number; busLanesConditional: string | null; turnLanes: string | null; turnLanesBackward: string | null;
}
export interface WalkEdge extends GraphEdge {
  subtype: string | null; incline?: string | null; conveying?: string | null;
  stepCount?: number | null; crossing?: string | null; level?: string | null;
}
export interface Signal extends PointFeature { onRoad: boolean; kind: "vehicle" | "crossing"; direction: string | null }
/** `from`/`to` are way ids. */
export interface Restriction extends Props { id: string; from: string; via: string; to: string; type: string }

// ---- global layers

/** A global layer: its record lists decoded to features, other keys verbatim. */
export type GlobalLayer = Props & { items?: Feature[] };

export interface LandmarkProps {
  name: string; kind: string; district?: string; tier?: number; group?: string; status?: string;
  /** Geo ids of buildings the landmark replaces. */
  buildings?: string[]; bridges?: string[];
  extraFootprints?: { footprint: Vec2[]; holes: Vec2[][] }[];
  tile?: TileId; anchor?: { x: number; y: number; z: number }; anchorYSource?: string;
  heading?: number; bearingDeg?: number; front?: string;
  obb?: { cx: number; cz: number; length: number; width: number; heading: number };
  dimensions?: Record<string, unknown>; dimensionSources?: Record<string, string>;
  axis?: Vec2[] | null; subsites?: (LandmarkProps & { id: string; footprint: Vec2[]; holes: Vec2[][] })[];
  year?: number | null; architect?: string | null; wikidata?: string | null; interior?: boolean;
  osm?: string[]; confidence?: string; notes?: string;
}
export type Landmark = Feature & LandmarkProps;

export interface Overview {
  land: (AreaFeature & { kind: string })[];
  water: (AreaFeature & { kind: string; name?: string })[];
  green: (AreaFeature & { kind: string; name?: string })[];
  buildings: (AreaShape & { height: number; name?: string })[];
  /** rank 6 motorway .. 1 residential, lowest first. */
  roads: (LineShape & { rank: number; width: number; name?: string; bridge?: true })[];
  rail: ((LineShape | PointShape) & { kind: string; name?: string; ref?: string; colour?: string })[];
  landmarks: (PointFeature & { name?: string; kind?: string })[];
}

/** A feature owned by another tile that reaches into this one. */
export interface FeatureRef { layer: string; id: string; tile: TileId }

/** Approximate outline of flat land at `y`. Check `heightAt` near the edges. */
export interface FlatZone { id: string; footprint: Vec2[]; holes: Vec2[][]; y: number }
