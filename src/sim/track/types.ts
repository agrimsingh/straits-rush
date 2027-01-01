// Compiled track. Pure data produced by compileTrack(). Lateral + = LEFT.
import type {
  BranchKind,
  ClearanceOverrideDef,
  EdgeType,
  MarkerDef,
  TrackKind,
  TrackSurface,
  TraversalMode,
  XZ,
} from './def';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}
/** heading: radians, 0 faces -Z, + turns left. */
export interface Pose {
  x: number;
  y: number;
  z: number;
  heading: number;
}
export interface Bounds {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

/**
 * One cross-section. The first fields match the greybox RoadSample exactly.
 * Per-segment flags (solid, wallL/R, kind, mode, surface) describe the segment from this sample to the next.
 * Surface point at horizontal lateral offset d:
 *   (pos.x - cos(heading)*d, pos.y + crossSlope*d, pos.z + sin(heading)*d).
 */
export interface TrackSample {
  /** Metres along this path. Samples are evenly spaced by path.spacing. */
  s: number;
  pos: Vec3;
  /** Unit 3D tangent along travel. */
  tangent: Vec3;
  /** Unit vector to the left including banking. */
  left: Vec3;
  normal: Vec3;
  halfWidth: number;
  surface: TrackSurface;
  shoulderL: number;
  shoulderR: number;
  shoulderSurface: TrackSurface;
  /** Effective barriers, after openings for branch mouths have been cut. */
  wallL: boolean;
  wallR: boolean;
  /** False over gaps, glides, rail-only and scripted stretches. */
  solid: boolean;

  index: number;
  /** Index into track.paths. */
  path: number;
  /** Equivalent distance on the main path. */
  mainS: number;
  heading: number;
  kind: TrackKind;
  mode: TraversalMode;
  edgeL: EdgeType;
  edgeR: EdgeType;
  /** Radians, + leans into a left turn. */
  bank: number;
  /** dy per horizontal metre towards the left. */
  crossSlope: number;
  /** Signed horizontal curvature 1/m, + = left turn. */
  curvature: number;
  /** Rise over run along travel. */
  grade: number;
  /** Clear height above the surface. */
  headroom: number;
  /** Speed multiplier of the main surface (1 = road). */
  speedFactor: number;
  /** AI-safe lateral bounds for a kart centre: safeR <= d <= safeL (safeR is normally negative). */
  safeL: number;
  safeR: number;
  /** Metres of open runoff beyond a `verge` edge on street-level city road; 0 elsewhere. */
  runoffL: number;
  runoffR: number;
  /** True where this centre sample lies inside another connected path's surface (junction overlap). */
  overlap: boolean;
  style: string;
  rideL: boolean;
  rideR: boolean;
}

/** s1 >= s0. Spans across the start line are split in two, except rails and corners, whose s1 may exceed the path length. */
export interface Span {
  id: string;
  path: number;
  s0: number;
  s1: number;
}
export interface Spot {
  id: string;
  path: number;
  s: number;
  offset: number;
}

export interface TrackPath {
  index: number;
  id: string;
  closed: boolean;
  length: number;
  spacing: number;
  /** Evenly spaced. Closed paths omit the closing duplicate: the last sample joins samples[0]. */
  samples: TrackSample[];
  /** Resolved s of each authored control point id. */
  anchors: Record<string, number>;
  /** Null for the main path. */
  branch: BranchInfo | null;
}

export interface BranchInfo {
  kind: BranchKind;
  name: string;
  traversal: TraversalMode;
  parent: number;
  toParent: number;
  /** s on the respective parent paths. */
  splitS: number;
  mergeS: number;
  /** Same, on the main path. mainMergeS may exceed track.length when wrapping. */
  mainSplitS: number;
  mainMergeS: number;
  /** Which side of the parent the branch leaves on. */
  side: 1 | -1;
  /** On the parent: where AI should decide, and on the branch: point of no return. */
  decideS: number;
  commitS: number;
  fromOffset: number;
  toOffset: number;
  timeGain: number;
  risk: number;
  needsBoost: number;
  boostAt: { path: number; s: number } | null;
  /** Whether off-road and boost reach here are evened out across speed classes. */
  classBalance: boolean;
  failCost: number;
  minSpeed: number;
  capacity: number;
  aiExclude: boolean;
  classes: string[];
  hidden: boolean;
  dropMerge: boolean;
  openFromLap: number;
}

export interface Ramp extends Spot {
  /** `s` is the lip. (x,y,z) is the centre of the foot, as in greybox. */
  x: number;
  y: number;
  z: number;
  heading: number;
  width: number;
  length: number;
  height: number;
  launch: number;
  glide: boolean;
  boost: boolean;
  lip: Vec3;
  /** Predicted landing at 28 m/s. */
  landing: Vec3;
  auto: boolean;
  /** Width of the eased skirt outside each side of `width`; 0 where that side is closed. See `rampHeight`. */
  bevelL: number;
  bevelR: number;
}

export interface Gap extends Span {
  ramp: string | null;
  drop: number;
}

export interface Pad extends Spot {
  kind: 'boostPad' | 'glidePad';
  /** Centre of the pad. */
  x: number;
  y: number;
  z: number;
  heading: number;
  width: number;
  length: number;
  duration: number;
  /** 0 = kart default. */
  mult: number;
  auto: boolean;
}

export interface BoostStrip extends Span {
  offset: number;
  width: number;
  /** True when the strip spans the whole road. */
  full: boolean;
  mult: number;
  duration: number;
  guide: number;
}

export interface Coin {
  id: number;
  x: number;
  y: number;
  z: number;
  path: number;
  s: number;
  offset: number;
  /** Coin line id. */
  line: string;
}

export interface ItemBox {
  x: number;
  y: number;
  z: number;
  offset: number;
  double: boolean;
}
export interface ItemRow {
  id: string;
  /** Rows sharing a group (e.g. across both sides of a split) grant once per crossing. */
  group: string;
  path: number;
  s: number;
  boxes: ItemBox[];
  auto: boolean;
}

export interface Rail {
  /** Numeric id used by the kart world. */
  id: number;
  name: string;
  path: number;
  s0: number;
  s1: number;
  offset: number;
  points: Vec3[];
  /** Cumulative 3D distance per point. */
  dist: number[];
  length: number;
  closed: boolean;
  entry: Pose;
  exit: Pose;
}

export interface WallRide extends Span {
  side: 1 | -1;
  height: number;
  minSpeed: number;
  /** Recommended approach angle to the wall, radians. */
  entryAngle: number;
  points: Vec3[];
}

export interface Updraft extends Spot {
  x: number;
  z: number;
  radius: number;
  lift: number;
  bottom: number;
  top: number;
  /** Id of the glide route this belongs to. */
  route?: string;
}
export interface GlideRing extends Spot {
  pos: Vec3;
  dir: Vec3;
  radius: number;
  duration: number;
  /** Id of the glide route this belongs to. */
  route?: string;
}
/** One route of a glide fork. Arrays are sampled every `fork.spacing` metres from fork.s0. */
export interface GlideRoute {
  id: string;
  name: string;
  color: string;
  halfWidth: number;
  /** Normalised share of AI racers. */
  share: number;
  speed: number;
  /** Flown length in metres. */
  length: number;
  offsets: number[];
  /** Height relative to the nominal flight line. */
  dys: number[];
  points: Vec3[];
}
export interface GlideFork {
  s0: number;
  s1: number;
  commit: number;
  divided: boolean;
  assist: number;
  aiFree: number;
  spacing: number;
  routes: GlideRoute[];
}
export interface Glide extends Span {
  pad: string | null;
  halfWidth: number;
  above: number;
  below: number;
  /** Landing zone on the same path. */
  landing0: number;
  landing1: number;
  target: Vec3;
  /** Horizontal metres per metre of descent. */
  ratio: number;
  /** Natural (unassisted) glide ratio assumed at compile time. */
  natural: number;
  /** Nominal flight height at s0 and the slope (dy per metre) flown from there to `target`. */
  flightY: number;
  flightSlope: number;
  updrafts: Updraft[];
  rings: GlideRing[];
  fork?: GlideFork;
}

export interface WaterSection extends Span {
  y: number;
  outline: XZ[];
  leftEdge: Vec3[];
  rightEdge: Vec3[];
  marker: string;
}

export interface Transfer extends Span {
  kind: string;
  duration: number;
  /** Centre-line flight path, evenly spaced in 3D. */
  points: Vec3[];
  length: number;
  halfWidth: number;
  exitSpeed: number;
  exitBoost: number;
  exit: 'ground' | 'air';
}

export interface Hazard extends Spot {
  kind: string;
  radius: number;
  pos: Vec3;
  motion: { sweep: number; travel: number; period: number; phase: number } | null;
  stun: number;
}

export interface Wall {
  id: string;
  path: number;
  side: 1 | -1 | 0;
  s0: number;
  s1: number;
  /** Base polyline. */
  points: Vec3[];
  /** Visual height. Collision extends higher. */
  height: number;
  rideable: boolean;
  /** Invisible containment (glide corridors). Visuals should skip these. */
  invisible: boolean;
}

export interface Section extends Span {
  name: string;
  tag: string;
}

export interface Corner extends Span {
  name: string;
  apex: number;
  /** +1 left, -1 right. */
  dir: 1 | -1;
  turnDeg: number;
  radius: number;
  length: number;
  driftAllowed: boolean;
  driftLevel: 0 | 1 | 2 | 3;
  noOvertake: boolean;
  trapZone: boolean;
}

export interface Checkpoint {
  index: number;
  /** Main-path s. */
  s: number;
  /** One gate per path crossing this checkpoint. */
  gates: { path: number; s: number; pos: Vec3; heading: number; halfWidth: number }[];
}

export interface RespawnPoint extends Pose {
  path: number;
  s: number;
  mainS: number;
}

export interface RacingLine {
  id: string;
  style: 'fast' | 'safe' | 'inside' | 'outside' | 'centre' | 'short';
  path: number;
  /** Per path sample. */
  offsets: number[];
  points: Vec3[];
  curvature: number[];
  /** Suggested speed m/s at the standard class. */
  speed: number[];
  length: number;
  estTime: number;
}

export interface Shot {
  id: string;
  label: string;
  pos: Vec3;
  target: Vec3;
  fov: number;
  duration: number;
}

export interface Marker {
  id: string;
  kind: string;
  label: string;
  pos: Vec3;
  heading: number;
  radius: number;
  data: NonNullable<MarkerDef['data']>;
}

export type ZoneKind = 'drive' | 'barrier' | 'dressing' | 'air' | 'interior';

export interface ClearanceIntents {
  clearProps: boolean;
  flattenEdges: boolean;
  cutGround: boolean;
  suppressBuildings: boolean;
  raceOnly: boolean;
  replaceIds: string[];
  extraTargets?: string[];
}

export interface ClearanceZone extends Span {
  zone: ZoneKind;
  kind: TrackKind;
  /** Outline in x/z (counter-clockwise seen from above). */
  polygon: XZ[];
  yMin: number;
  yMax: number;
  intents: ClearanceIntents;
}

export interface Clearance {
  barrierMargin: number;
  dressingMargin: number;
  headroom: number;
  intents: Partial<Record<TrackKind, ClearanceIntents>>;
  overrides: ClearanceOverrideDef[];
}

export interface Spectators {
  id: string;
  path: number;
  /** Points at foot level along each row; rows are separate entries. */
  points: Vec3[];
  /** Facing direction per point (towards the track). */
  headings: number[];
  pose: string;
}

export interface TrackIssue {
  level: 'error' | 'warn';
  code: string;
  message: string;
  path?: number;
  s?: number;
}

export interface TrackInfo {
  id: string;
  identityId: string;
  name: string;
  area: string;
  tagline: string;
  version: string;
  closed: boolean;
  laps: number;
  timeOfDay: number;
  weather: string;
  accent: string;
  difficulty: number;
}

export interface TrackData extends TrackInfo {
  /** Main path length. */
  length: number;
  /** Main-path s of start and finish lines. Closed: start 0, finish = length. */
  startS: number;
  finishS: number;
  /** Race distance per lap (finishS - startS). */
  lapLength: number;
  /** Main-path s where sectors 2..n begin. */
  sectors: number[];
  paths: TrackPath[];
  /** 12 slots, pole first. */
  grid: Pose[];
  checkpoints: Checkpoint[];
  respawns: RespawnPoint[];
  ramps: Ramp[];
  gaps: Gap[];
  pads: Pad[];
  boostStrips: BoostStrip[];
  coins: Coin[];
  itemRows: ItemRow[];
  rails: Rail[];
  wallRides: WallRide[];
  glides: Glide[];
  water: WaterSection[];
  transfers: Transfer[];
  hazards: Hazard[];
  walls: Wall[];
  sections: Section[];
  corners: Corner[];
  lines: RacingLine[];
  shots: Shot[];
  entry: Marker;
  markers: Marker[];
  spectators: Spectators[];
  clearance: Clearance;
  bounds: Bounds;
  killY: number;
  issues: TrackIssue[];
  meta: Record<string, unknown>;
}

/** Result of locating a world point on the track. */
export interface TrackLoc {
  path: number;
  s: number;
  mainS: number;
  offset: number;
  index: number;
  halfWidth: number;
  heading: number;
  /** Height of the surface at this point (centre-line height + cross slope). */
  y: number;
  /** Distance outside the corridor (0 inside). */
  outside: number;
}
