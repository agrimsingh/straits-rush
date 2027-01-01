// Shared data model for roads, ground and streetscape. Pure data: no three.js, no DOM.
// Conventions: metres, world frame from src/core/geo.ts. heading 0 faces -Z, positive turns left.
// Lateral offsets ("lat") are +LEFT / -right of the direction of travel along stored points, as in the kart sim.
// Singapore drives on the left, so forward traffic sits at lat > split on two-way roads.
// Lane 0 is always the leftmost (kerb) lane in the lane's own travel direction.

/** Flat [x, z, x, z, ...]. Rings are open. Outer rings: shoelace sum in (x, z) is negative (same as geo data). */
export type Flat2 = number[];
/** Flat [x, y, z, x, y, z, ...]. */
export type Flat3 = number[];

export interface Rect { minX: number; minZ: number; maxX: number; maxZ: number }
export interface Poly { ring: Flat2; holes: Flat2[] }

/** Regular grid. heights[iz * nx + ix] at (x0 + ix * step, z0 + iz * step). */
export interface Heightfield { x0: number; z0: number; step: number; nx: number; nz: number; heights: number[] | Float32Array }

export type RoadKind = 'motorway' | 'trunk' | 'primary' | 'secondary' | 'tertiary' | 'minor' | 'service';
/** at-grade follows terrain; ramp = embanked/retained approach; elevated = open deck on piers;
 *  trench = sunken open approach; tunnel = enclosed. */
export type Grade = 'ground' | 'ramp' | 'elevated' | 'trench' | 'tunnel';
export type Turn = 'left' | 'slightLeft' | 'through' | 'slightRight' | 'right' | 'uturn' | 'mergeLeft' | 'mergeRight';

export interface LaneSpec {
  turns: Turn[];
  /** 'none' | 'full' (full-day, red line) | 'part' (normal hours, yellow line) */
  bus: 'none' | 'full' | 'part';
  /** true when turns were inferred rather than read from data */
  inferred?: boolean;
}

export interface RoadNode {
  id: number;
  geo: string;
  x: number; y: number; z: number;
  edges: number[];
  /** index into RoadData.junctions, or -1 for plain joints/dead ends */
  junction: number;
  boundary: boolean;
}

export interface RoadEdge {
  id: number;
  /** geo v0 edge ids merged into this edge, in order. */
  geo: string[];
  ways: string[];
  a: number; // start node
  b: number; // end node
  kind: RoadKind;
  /** raw OSM class */
  cls: string;
  link: boolean;
  name: string | null;
  names?: Record<string, string>;
  ref: string | null;
  /** centreline with carriageway surface height, spacing <= 10 m */
  pts: Flat3;
  /** cumulative distance per point */
  cum: number[];
  length: number;
  /** carriageway width (kerb to kerb) */
  width: number;
  laneWidth: number;
  /** lat of the boundary between directions. Forward lanes lie left of it (lat > split). For oneway edges split = -(width / 2) plus margin, i.e. the right edge. */
  split: number;
  oneway: boolean;
  fwd: LaneSpec[]; // travelling a->b, index 0 leftmost
  bwd: LaneSpec[]; // travelling b->a, index 0 leftmost in that direction
  speed: number; // km/h
  grade: Grade;
  layer: number;
  /** distance from each end handed over to the junction surface */
  trimA: number;
  trimB: number;
  /** sidewalk width on each side of travel a->b (0 = none) */
  walkL: number;
  walkR: number;
  /** opposite carriageway of a dual road, if known (usually on the right) */
  twin: number;
  /** gap between this and the twin's carriageway edges (median width), 0 if none */
  median: number;
  surface: 'asphalt' | 'concrete' | 'paving' | 'cobble';
  restricted: boolean;
  inBuilding: boolean;
  roundabout: boolean;
  district: string;
  /** optional raw destination tags for signs */
  destination?: string;
  destinationRef?: string;
  exitRef?: string;
  /** index into RoadData.structures or -1 */
  structure: number;
  /** per entry of `geo`: +1 if that geo edge runs a->b, -1 if reversed (omitted when all +1) */
  geoDir?: (1 | -1)[];
  /** true when this edge is a left-turn slip road bypassing a junction */
  slip?: boolean;
  /** estimated peak vehicles per hour (both directions), when known */
  flow?: number;
  /** 'school' | 'silver' traffic calming zone */
  zone?: string;
  /** measured kerb-to-kerb width was used */
  measured?: boolean;
  /** kerbside parking on this edge; once `meta.parking` is set, edges without it have no known parking */
  parking?: ParkingStretch[];
  /** surveyed stretches of double yellow line, [side, s0, s1]; when present, kerb lines keep to them */
  noParking?: [1 | -1, number, number][];
}

/** A row of parallel kerbside parking bays along one side of an edge. */
export interface ParkingStretch {
  /** kerb side relative to a->b: +1 left, -1 right */
  side: 1 | -1;
  /** direction parked cars face */
  dir: 1 | -1;
  /** extent along the edge; `bays` equal bays divide [s0, s1] */
  s0: number; s1: number;
  bays: number;
  /** signed offset of the bay centres from the centreline (+ left of a->b) */
  lat: number;
  /** width of the bays across the road */
  width: number;
  /** signed offset at which traffic of direction `dir` passes the parked cars */
  drive: number;
  /** colour of the painted bay marks */
  paint: 'yellow' | 'white';
}

export interface JunctionArm {
  edge: number;
  /** true if the arm's point of contact is the edge start (a) */
  atA: boolean;
  /** heading pointing away from the junction along the edge */
  heading: number;
  /** arc position and point where the carriageway strip meets the junction */
  s: number; x: number; y: number; z: number;
  /** signal group controlling traffic entering through this arm, -1 if none */
  group: number;
  /** optional protected right-turn arrow group for this arm */
  arrowGroup?: number;
  /** allowed exits for traffic entering here (indices into the junction's arms); absent in legacy data */
  exits?: number[];
}

export interface Junction {
  id: number;
  nodes: number[];
  /** short edges wholly inside the junction (no separate strip) */
  inner: number[];
  arms: JunctionArm[];
  x: number; y: number; z: number;
  kind: 'cross' | 'tee' | 'merge' | 'roundabout';
  yellowBox: boolean;
  /** SignalController id or -1 */
  signal: number;
  /** optional outline of the junction surface (open ring, same winding as other rings) */
  outline?: Flat2;
}

export type SignalState = 'red' | 'redAmber' | 'green' | 'amber' | 'walk' | 'flash';

export interface SignalGroup {
  id: number;
  kind: 'vehicle' | 'arrow' | 'pedestrian';
  /** seconds within the cycle when green/walk starts and ends */
  start: number;
  end: number;
  label?: string;
  /** groups that must never be green at the same time as this one */
  conflicts?: number[];
  /** custom share of a pedestrian window spent on steady walk (default 0.6) */
  walkShare?: number;
}

export interface SignalController {
  id: number;
  junction: number; // -1 for mid-block crossings
  x: number; y: number; z: number;
  cycle: number;
  offset: number;
  amber: number;
  redAmber: number;
  groups: SignalGroup[];
  /** all-red clearance between phases, seconds */
  allRed?: number;
  /** major road the offset is coordinated along */
  corridor?: string;
}

/** Position along an edge. dir +1 faces a->b, -1 faces b->a, 0 both. */
export interface EdgeRef { edge: number; s: number; dir: 1 | -1 | 0 }

export interface Crossing {
  id: number;
  geo: string;
  at: EdgeRef;
  kind: 'signal' | 'zebra' | 'marked' | 'informal';
  /** width of the crossing along the road */
  width: number;
  signal: number;
  /** pedestrian group */
  group: number;
  /** vehicle group for mid-block signals */
  vehicleGroup: number;
  /** true when generated by rule rather than surveyed */
  inferred?: boolean;
}

export interface WalkEdge {
  id: number;
  geo: string;
  kind: 'footway' | 'pedestrian' | 'path' | 'steps' | 'cycleway' | 'sidewalk' | 'crossing';
  name: string | null;
  /** walking surface height */
  pts: Flat3;
  width: number;
  grade: Grade;
  covered: boolean;
  layer: number;
  surface: string | null;
  /** 'ground' | 'surface' | 'structures' | 'none': which layer draws it */
  owner: 'ground' | 'surface' | 'structures' | 'none';
  structure: number;
  /** geo graph node ids of the first and last point */
  from?: string; to?: string;
  /** road edge this walk runs alongside (sidewalks) */
  edge?: number;
  /** index into RoadData.crossings for walks of kind 'crossing' */
  crossing?: number;
}

export interface Structure {
  id: number;
  kind: 'bridge' | 'flyover' | 'underpass' | 'tunnel' | 'overhead' | 'footbridge';
  name: string | null;
  /** geo structure type, e.g. arch, beam, viaduct */
  form: string | null;
  edges: number[];
  walks: number[];
  deck: Poly | null;
  geo: string[];
  x: number; z: number;
  /** landmark id that will replace it once that landmark ships */
  landmark: string | null;
  /** surveyed headroom in metres, when known */
  clearance?: number;
  /** has lifts (overhead bridges) */
  lift?: boolean;
}

export interface Cover extends Poly {
  geo: string;
  kind: string; // grass park garden meadow wood scrub pitch playground flowerbed plaza construction parking beach sand ...
  name: string | null;
  surface: string | null;
}

export interface WaterArea extends Poly { geo: string; kind: string; name: string | null; y: number | null; cutsLand: boolean }

/** Open polyline along land/water boundary with land on the LEFT of travel (+lat). */
export interface Shore {
  id: number;
  pts: Flat2;
  kind: 'promenade' | 'quay' | 'wall' | 'revetment' | 'bank' | 'canal';
  water: string;
}

export interface Footprint extends Poly { geo: string; height: number; minHeight: number; name: string | null; type: string; construction: boolean }

/**
 * Generic point/line/area feature from OSM or (later) LTA layers.
 * Features are optionally snapped to an edge through `at` (lat = signed offset from centreline).
 */
export interface Feature {
  geo: string;
  kind: FeatureKind | (string & {});
  x: number; z: number;
  /** heading the object faces, when known */
  heading?: number;
  pts?: Flat2;
  ring?: Flat2;
  at?: EdgeRef & { lat: number };
  name?: string;
  props?: Record<string, string | number | boolean | string[]>;
}
export type FeatureKind =
  | 'busStop' | 'taxiStand' | 'lamp' | 'bollard' | 'guardRail' | 'fence' | 'hoarding' | 'bench' | 'bin'
  | 'hydrant' | 'postBox' | 'bikeParking' | 'hump' | 'lift' | 'mrtEntrance' | 'erp' | 'gantry' | 'sign'
  | 'yellowBox' | 'arrow' | 'kerbLine' | 'laneMark' | 'linkway' | 'tree' | 'pier' | 'exit' | 'cabinet';

export interface RoadData {
  version: 1;
  release: string;
  coverage: Rect;
  waterY: number;
  sources: string[];
  terrain: Heightfield;
  land: Poly[];
  shores: Shore[];
  water: WaterArea[];
  cover: Cover[];
  buildings: Footprint[];
  nodes: RoadNode[];
  edges: RoadEdge[];
  junctions: Junction[];
  signals: SignalController[];
  crossings: Crossing[];
  /** forbidden movements: [fromEdge, toEdge] */
  banned: [number, number][];
  walks: WalkEdge[];
  structures: Structure[];
  features: Feature[];
  /** per-layer payloads produced by BakeDef.bake, keyed by layer id */
  layers: Record<string, unknown>;
  /** baker metadata */
  meta?: { terrain: 'provisional' | 'geo' | (string & {}); deckDepth?: number; v1Layers?: string[]; /** set when edges carry surveyed `parking` */ parking?: boolean; [k: string]: unknown };
}

/** Vertical wall along a polyline (one point = cylinder of radius r) spanning [y0, y1]. */
export interface Collider { pts: Flat2; y0: number; y1: number; r?: number; layer?: string }

export const KERB_HEIGHT = 0.15;
export const DEFAULT_GROUND_Y = 4.0;
