// Types for the v1 places, greenery and transit layers. Meanings follow the geo release SCHEMA.md.
import type { AreaFeature, LineFeature, Names, PointFeature, Props, TileId, Vec2 } from "./types";

type Other = string & {};
type Side = "left" | "right";

// ---- places

export interface PlaceFrontage {
  /** Centre on the facade. */
  x: number; z: number;
  /** Left and right ends seen from the street. */
  a: Vec2; b: Vec2;
  /** Edge of the building footprint and fraction along it. */
  edge: number; t: number;
  width: number;
  /** Faces out to the street. */
  heading: number;
  street: string | null;
}

export interface Place extends PointFeature {
  name: string; nameSource: "osm" | "overture" | "official" | Other; names: Names;
  /** Short signage text. */
  sign: string;
  /** ISO 15924 codes. */
  scripts: string[];
  category: string; subcategory: string | null; brand: string | null;
  tile: TileId; building: string | null; frontage: PlaceFrontage | null;
  /** 0 = ground floor (#01). */
  level: number; levelEstimated: boolean; storefront: boolean;
  unit: string | null; hours: string | null;
  /** Monday first, [open, close] hours. */
  week?: [number, number][][];
  confidence: number; prominence: number; sources: string[]; inside?: string; wikidata?: string;
}

export interface Hotspot extends PointFeature {
  kind: "hawker" | "mall" | "attraction" | "museum" | "worship" | "park" | "venue" | "nightlife" | "dining" | "shopping" | "office" | "station" | Other;
  name: string; tile: TileId; radius: number; intensity: number; peakPeople: number; profile: string;
  /** 24 hourly activity values 0..1; multiply by `intensity`. */
  weekday: number[]; weekend: number[];
  estimated: boolean; activitySource: string; places: string[]; sources: string[];
}

// ---- greenery

export type TreeKind = "rain-tree" | "angsana" | "broadleaf" | "palm" | "frangipani" | "shrub-tree" | "mangrove" | Other;
/** One expanded tree: `tile.trees.get<Tree>(i)`. Columns null across a tile are absent. */
export interface Tree {
  id: string; height: number; crown: number; sizeEstimated: boolean; source: string;
  species?: string | null; commonName?: string | null; leafType?: string | null; denotation?: string | null; name?: string | null;
  kind?: TreeKind; kindEstimated?: boolean | null; estimated?: boolean;
  context?: "street" | "median" | "park" | "waterfront" | "courtyard" | "forest" | Other;
  road?: string | null; heritage?: boolean | null; heritageRef?: string | null;
  trunkDiameter?: number; trunkEstimated?: boolean;
}
export interface TreesMeta extends Props { kinds: TreeKind[]; contexts: string[]; species: Record<string, { commonName: string; kind: TreeKind }> }

interface PlantProps { kind: "strip" | "hedge" | "planter" | "shrub-bed" | Other; palette: string; species: string; height: number;
  context: string; source: string; estimated: boolean; road?: string; building?: string; green?: string }
export type Planting = (LineFeature & PlantProps & { length: number; width: number }) | (AreaFeature & PlantProps & { areaM2: number });
export interface PlantingMeta extends Props { palettes: Record<string, { title: string; plants: { species: string; height: number }[] }> }
export interface GreenMeta extends Props {
  zones: (AreaFeature & { areaM2: number; kind: string; name: string | null; canopyCover: number; source: string; access: string })[];
  routes: (LineFeature & { kind: "park-connector" | "nature-way" | Other; name: string; group: string | null; length: number; canopyCover: number; source: string; access: string })[];
}
export interface CanopyMeta extends Props { stats: Record<string, number>; items: { id: TileId; minX: number; minZ: number; canopyCover: number; canopyHeight: number }[] }

// ---- transit

export type DayType = "weekday" | "saturday" | "sunday";
export type ByDay<T> = Record<DayType, T>;
/** "HH:MM" Singapore time; past 24:00 after midnight. */
export type Clock = string;
export interface ServicePeriod<P extends string = string> { id: P; start: Clock; end: Clock }

export interface MrtDirection {
  id: string; direction: 0 | 1; pattern: string; name: string; names: Names; circular: boolean;
  headsign: string; headsignStation: string | null;
  /** `s` is metres along `points`. */
  stops: { station: string; code: string; s: number }[];
  points: Vec2[]; y: number[]; length: number;
  /** [first, last] indices of `points` inside coverage. */
  inAreaSpans: [number, number][];
  depthEstimated: boolean; source: string; osm: string | null;
}
export interface MrtLine {
  id: string; code: string; name: string; names: Names; colour: string; mode: "mrt" | "lrt"; operator: string;
  cars: number; doors: number | null; trainLength: number; loop: boolean; source?: string;
  stations: { id: string; code: string; x: number; z: number; inArea: boolean }[];
  patterns: { id: string; kind: "main" | "branch" | "loop" | "lasso"; loop: boolean; stations: string[]; codes: string[]; directions: string[] }[];
  directions: MrtDirection[];
  history?: Props;
}
export interface MrtExit {
  id: string; code: string; x: number; y: number; z: number;
  /** Direction of travel when leaving. */
  heading: number; headingSource: string;
  accessible: boolean | null; accessibleSource: string | null;
  kind: "street" | "underground-link" | "building-link" | Other;
  source: string; osm: string | null; inArea: boolean; official?: Vec2;
}
export interface MrtPlatform {
  id: string; line: string; stationCode: string;
  /** Shared by cross-platform entries; draw each deck once. */
  deck: string; crossPlatform: boolean;
  points: Vec2[]; footprint: Vec2[]; holes: Vec2[][]; x: number; z: number; length: number; width: number;
  layout: "island" | "side" | "stacked"; deckForm: "island" | "side"; layoutSource: string; geometryEstimated: boolean;
  level: string; levelIndex: number; levelEstimated: boolean;
  /** Absolute platform height. */
  depthY: number; depth: number; groundY: number; depthEstimated: boolean; depthSource: string; depthRef: string | null;
  faces: { code: string; codeSource: string; direction: string; next: string | null; heading: number; side: Side; stop: Vec2 }[];
}
export interface MrtTransfer { id: string; from: string; to: string; fromCode: string; toCode: string; station: string;
  kind: "cross-platform" | "paid" | "unpaid-link" | "walk" | Other; seconds: number; estimated: boolean; source: string }
export interface MrtStation {
  id: string; codes: string[]; formerCodes: string[]; abbr: string | null; name: string; names: Names;
  x: number; z: number; groundY: number; tile: TileId; inArea: boolean;
  lines: string[]; interchange: boolean; structure: "underground" | "elevated" | "at_grade" | "in_building" | Other;
  opened: string | null; featured: boolean;
  footprint?: Vec2[]; holes?: Vec2[][]; areaM2?: number; footprintSource?: string;
  moreFootprints?: { footprint: Vec2[]; holes: Vec2[][] }[];
  concourseLevel?: string; levels?: { level: string; use: string }[]; layoutNote?: string;
  exits: MrtExit[]; platforms: MrtPlatform[]; transfers: MrtTransfer[]; source: string;
}
export interface MrtLayer extends Props {
  vertical: { datum: "absolute"; groundY: number; groundSource: "terrain" | "flat" };
  lines: MrtLine[]; stations: MrtStation[];
}

export type RailPeriod = "early" | "amPeak" | "midday" | "pmPeak" | "evening" | "late";
type Headways = ByDay<Record<RailPeriod, number | null>>;
/** Durations and headways in seconds. */
export interface RailSchedule {
  id: string; line: string; pattern: string; direction: 0 | 1; name: string; referenceStation: string;
  headways: Headways; trips: ByDay<number>;
  workings: { from: string; to: string; headsign: string; trips: ByDay<number>; headways: Headways }[];
  dwellSeconds: number; totalSeconds: number;
  segments: { from: string; to: string; fromCode: string; toCode: string; distance: number; runSeconds: number; dwellSeconds: number; estimated: boolean; dwellEstimated: boolean }[];
  stops: { station: string; code: string; offsetSeconds: number; firstLast: ByDay<{ first: Clock; last: Clock; lastToTerminus: Clock | null;
    estimated: boolean; source: string; headway: Record<"amPeak" | "midday" | "pmPeak", number | null> } | null> }[];
  estimated: boolean; source: string;
}
export interface SchedulesLayer extends Props {
  dayTypes: DayType[]; serviceDates: ByDay<string>; periods: ServicePeriod<RailPeriod>[]; feedVersion: string; directions: RailSchedule[];
}

export type BusPeriod = "amPeak" | "amOffpeak" | "pmPeak" | "pmOffpeak";
export interface BusStop extends PointFeature {
  code: string; name: string; road: string; positionSource: string; heading: number;
  edge: string | null; kerb: Vec2 | null; shelter: boolean | null; shelterSource: string | null; shelterBays: number | null;
  services: string[]; source: string;
}
export interface BusRoute extends LineFeature {
  service: string; direction: 1 | 2; part: number; partCount: number; operator: string; category: string | null;
  loop: boolean; loopDesc: string | null; origin: string; destination: string;
  stops: string[];
  /** `t` is estimated seconds since the first call. */
  calls: { stop: string; seq: number; s: number; t: number }[];
  length: number; edges: string[];
  /** Minutes. */
  frequency: ByDay<Record<BusPeriod, { min: number; max: number; headway: number; estimated: boolean } | null>>;
  firstLast: ByDay<{ first: Clock; last: Clock } | null>;
  source: string; pathSource: string; osm: string | null;
}
export interface BusesLayer extends Props { dayTypes: DayType[]; periods: ServicePeriod<BusPeriod>[]; stops: BusStop[]; routes: BusRoute[] }

export interface RidershipDay { tapIn: number[]; tapOut: number[]; crowd: number[]; daily: number }
export interface RidershipRecord { id: string; weekday: RidershipDay; weekend: RidershipDay; estimated: boolean; source: string }
export interface RidershipLayer extends Props {
  dayTypes: ("weekday" | "weekend")[];
  months: Record<"rail" | "bus", { month: string; days: { weekday: number; weekend: number }; holidaysKnown: boolean } | null>;
  normalisation: { method: string; railReference: number; busReference: number };
  stations: (RidershipRecord & { codes: string[]; inArea: boolean })[]; busStops: RidershipRecord[];
}

type Hours = [Clock, Clock];
export interface Jetty extends PointFeature {
  name: string; names: Names; kind: "river-jetty" | "ferry-terminal" | Other; operator: string | null;
  berth: Vec2; heading: number; pier: string | null; hours: Hours | null; estimated: boolean; osm: string | null; source: string;
}
export interface BoatRoute extends LineFeature {
  name: string | null; kind: "bumboat" | "ferry" | Other; loop: boolean; length: number; stops: string[];
  calls: { stop: string; s: number; at: Vec2 }[]; durationMinutes: number | null; headwayMinutes: number | null; hours: Hours | null;
  estimated: boolean; source: string;
}
export interface BoatsLayer extends Props { jetties: Jetty[]; routes: BoatRoute[] }
