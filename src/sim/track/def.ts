// Track authoring format. Plain JSON. Only `id`, `name` and `main.points` are required.
//
// Units: metres, seconds, degrees for authored angles. World frame: +X east, +Y up, -Z north.
// Lateral sign everywhere: + = LEFT of the driving direction.

export type TrackSurface = 'road' | 'kerb' | 'grass' | 'dirt' | 'sand' | 'water' | 'boostPad' | 'glidePad';

/**
 * What a stretch of path is.
 * road      race over an existing city street (city road stays visible)
 * deck      purpose-built race surface (temporary deck, plaza, rooftop)
 * bridge    elevated deck on supports
 * water     drivable water corridor
 * glide     airborne glide corridor (no ground); gets a glide pad and landing zone automatically
 * interior  passage through a building or tunnel; the host building is kept
 * gap       jump gap (no ground); gets a take-off ramp automatically
 * rail      rail-only stretch (no ground); a grind rail is generated along the centre line
 * scripted  guided transfer (no ground), e.g. a launcher up to a rooftop
 */
export type TrackKind = 'road' | 'deck' | 'bridge' | 'water' | 'glide' | 'interior' | 'gap' | 'rail' | 'scripted';

export type Side = 'left' | 'right';
export type XYZ = [number, number, number];
export type XZ = [number, number];

/** One value for both sides, or [left, right]. */
export type Sided<T> = T | [T, T];

/**
 * A location along a path.
 *   120                      metres from the path start (compiled distance)
 *   "apex3"                  the control point with that id
 *   [x, z]                   nearest point of the path to that world position
 *   { at, plus: -20 }        offset in metres from another location
 *   { frac: 0.5 }            fraction of the path length
 */
export type Loc = number | string | XZ | { at?: Loc; plus?: number; frac?: number };

/** wall: hard barrier. verge: 6 m of open off-road runoff on street-level city `road`, elsewhere the same as drop. drop: fall-off edge. */
export type EdgeType = 'wall' | 'verge' | 'drop';

/** Attributes that may be set globally, per path, per control point or per range. */
export interface PathAttrs {
  /** Full width of the main driving surface in metres. Interpolated. Default 16. */
  width?: number;
  /** Degrees. + leans into a LEFT turn (right edge higher); - leans into a right turn. Interpolated. Omit for auto banking. */
  bank?: number;
  /** Extra shoulder width per side beyond the main surface. Interpolated. */
  shoulder?: Sided<number>;
  /** Barriers at the outer edge of the shoulder. Sticky on points. */
  walls?: Sided<boolean>;
  /** Explicit edge type per side; overrides `walls`. Sticky on points. */
  edge?: Sided<EdgeType>;
  /** Driving surface of the main lane. Sticky on points. */
  surface?: TrackSurface;
  shoulderSurface?: TrackSurface;
  /** Sticky on points. */
  kind?: TrackKind;
  /** Clear height above the surface in metres (clearance, interiors). */
  headroom?: number;
  /** Free-form style hint for visual builders, e.g. "asphalt-night", "skyway". Sticky on points. */
  style?: string;
}

export interface ControlPointDef extends PathAttrs {
  x: number;
  z: number;
  /** Absolute elevation of the centre line. Interpolated between points that give it. */
  y?: number;
  /** Elevation above the ground (preferred over `y` when terrain may be re-baked).
   *  Surface = ground + lift, where ground comes from CompileOptions.groundHeight, else `baseY`. */
  lift?: number;
  /** Name usable as a `Loc`. */
  id?: string;
  /** Corner radius at this point. */
  radius?: number;
  /** Keep the curve exactly through this point. */
  pin?: boolean;
}

/** Shorthand tuples are [x, z] and [x, y, z]. */
export type ControlPoint = XZ | XYZ | ControlPointDef;

export interface SpanDef {
  id?: string;
  /** Path id. Default "main". */
  path?: string;
  from: Loc;
  to: Loc;
}

export interface AtDef {
  id?: string;
  /** Path id. Default "main". */
  path?: string;
  at: Loc;
  /** Lateral offset in metres, + = left. Default 0. */
  offset?: number;
}

/** Attributes applied over a stretch. Later ranges win. */
export interface RangeDef extends SpanDef, PathAttrs {
  /** Metres over which width/bank/shoulder blend in and out inside the range. Default 15. */
  blend?: number;
}

export interface SmoothDef {
  /**
   * "fillet" (default): straights joined by arcs of `radius`. Best for sparse junction points.
   * "spline": curve through every point. Best for hand-placed flowing points.
   * "follow": stays close to a dense polyline (e.g. from a road graph), easing only kinks.
   */
  mode?: 'fillet' | 'spline' | 'follow';
  /** Preferred corner radius for fillet mode. Default 35. */
  radius?: number;
  /** Minimum centre-line radius aimed for. Default 25. */
  minRadius?: number;
  /** How far the smoothing pass may move the curve from authored points. Default 3. */
  maxDeviation?: number;
  /** Maximum auto bank in degrees; 0 disables. Default 6. */
  autoBank?: number;
  /** Length over which elevation is smoothed. Default 30. */
  verticalSmooth?: number;
}

export interface PathDef {
  points: ControlPoint[];
  /** Defaults for this path. */
  defaults?: PathAttrs;
  smooth?: SmoothDef;
  ranges?: Omit<RangeDef, 'path'>[];
}

export type BranchKind = 'split' | 'skill' | 'boost' | 'secret';
export type TraversalMode = 'road' | 'water' | 'air' | 'glide' | 'rail' | 'wall' | 'scripted';

export interface BranchAiDef {
  /** Estimated seconds saved versus the main line (with boost, for needsBoost). Auto when omitted. */
  timeGain?: number;
  /** 0..1 chance-weighted danger. Auto when omitted. */
  risk?: number;
  /** Boosts required (0 = none). `true` means 1. */
  needsBoost?: number | boolean;
  /** Where to fire the boost, on the parent path or the branch. Default just before entry. */
  boostAt?: Loc;
  /** Expected seconds lost on failure. */
  failCost?: number;
  minSpeed?: number;
  /** Max simultaneous AI racers. */
  capacity?: number;
  /** Exclude from AI routing. Default true for "secret". */
  aiExclude?: boolean;
  /** Speed-class ids allowed. */
  classes?: string[];
  /** Finer traversal flavour for AI. */
  traversal?: TraversalMode;
}

export interface BranchDef extends Omit<PathDef, 'points'> {
  id: string;
  kind: BranchKind;
  name?: string;
  /** Where the branch leaves the parent path (on the parent). For `parent` other than main, `parent` must be listed earlier. */
  from: Loc;
  /** Where it rejoins (on `toPath ?? parent`). */
  to: Loc;
  parent?: string;
  toPath?: string;
  /** Intermediate points. The ends snap onto the parent automatically. */
  points?: ControlPoint[];
  /** Lateral offset of the split / merge point on the parent. Default: inside the parent edge on the branch side. */
  fromOffset?: number;
  toOffset?: number;
  /** Branch may drop off onto the parent at its end instead of blending heights. */
  dropMerge?: boolean;
  /** Extra half-width in metres added on each side at the mouth (60% of it at the exit), easing out over 12–35 m.
   *  0 disables. Default 2.5, or 3 for "split". Values outside 0..8 draw a warning. */
  funnel?: number;
  ai?: BranchAiDef;
  /** Hide from the minimap. Default true for "secret". */
  hidden?: boolean;
  /** Even out off-road braking and boost reach across speed classes on this branch. Default true for boost branches and those needing a boost. */
  classBalance?: boolean;
  /** Lap (1-based) from which the branch is open. Informational for the race layer. */
  openFromLap?: number;
}

export interface RampDef extends AtDef {
  /** `at` is the LIP (take-off edge). */
  width?: number;
  /** Length of the wedge before the lip. Default 8. */
  length?: number;
  /** Lip height above the road. Default 1.2. Use 0 for a flush trick edge. */
  height?: number;
  /** Upward launch speed m/s (0 = ballistic). Default 8, or computed to clear a following gap. */
  launch?: number;
  /** Width of the eased skirts outside the sides of a partial-width ramp. Default 2.5 × height (at least 1.5); 0 keeps sheer sides. */
  bevel?: number;
  glide?: boolean;
  /** Give a boost on the approach. */
  boost?: boolean;
}

export interface GapDef extends SpanDef {
  /** false = no automatic take-off ramp. */
  ramp?: false | Partial<Omit<RampDef, 'at' | 'path'>>;
}

export interface CrestDef extends AtDef {
  /** Smooth hump centred at `at`. */
  height?: number;
  length?: number;
  /** Allow a trick leaving the crest. */
  trick?: boolean;
}

export interface BoostPadDef extends AtDef {
  /** `at` is the pad centre. */
  width?: number;
  length?: number;
  /** Seconds. */
  duration?: number;
  /** Speed multiplier. Default: the kart's pad boost. */
  mult?: number;
}

/** Long "transfer boost" zone. */
export interface BoostStripDef extends SpanDef {
  offset?: number;
  /** Default: full road width. */
  width?: number;
  /** Speed multiplier while inside. Default 1.7. */
  mult?: number;
  /** Tail boost after leaving, seconds. Default 0.8. */
  duration?: number;
  /** Gently steer karts along the path, 0..1. Default 0.3. */
  guide?: number;
}

export interface CoinLineDef extends AtDef {
  count?: number;
  spacing?: number;
  /** Height above the surface. Default 1. */
  height?: number;
  /** Follow a racing line instead of a fixed offset. */
  line?: string;
  /** Explicit lateral offset per coin. */
  offsets?: number[];
}

export interface ItemRowDef extends AtDef {
  count?: number;
  spacing?: number;
  /** Index of a double box, or true for an auto-chosen one. */
  double?: number | boolean;
  /** Shared id so a row split across branches grants once. */
  group?: string;
  height?: number;
}

export interface RailDef {
  id?: string;
  path?: string;
  from: Loc;
  to: Loc;
  offset?: number;
  /** Lateral offset at the end, if different. */
  offsetEnd?: number;
  /** Height above the surface. Default 0.4. */
  height?: number;
  heightEnd?: number;
  /** Optional explicit world polyline; from/to still give its track span. */
  points?: XYZ[];
}

export interface WallRideDef extends SpanDef {
  side: Side;
  /** Wall height. Default 6. */
  height?: number;
  /** Add a small starter ramp before the zone. Default true. */
  starter?: boolean;
  minSpeed?: number;
}

export interface UpdraftDef extends AtDef {
  radius?: number;
  /** Upward speed m/s. Default 8. */
  lift?: number;
  /** Absolute ceiling. Default a bit above the corridor. */
  top?: number;
}

export interface GlideRingDef extends AtDef {
  /** Height relative to the nominal flight line. */
  dy?: number;
  radius?: number;
  duration?: number;
}

/** A point on a glide route. */
export interface GlideRouteKeyDef {
  /** Metres past the start of the glide. */
  along: number;
  /** Lateral offset from the glide centre line, + = left. */
  offset: number;
  /** Height relative to the nominal flight line. */
  dy?: number;
}
export interface GlideRouteDef {
  id: string;
  name?: string;
  /** "#rrggbb" hint for visuals. */
  color?: string;
  /** Waypoints in order. The route eases in from the fork's start and back to its end. */
  line: GlideRouteKeyDef[];
  /** Half width of the route's lane. Default 10. */
  halfWidth?: number;
  /** Relative weight when AI racers choose. Default 1; 0 keeps AI off it. */
  share?: number;
  /** Speed multiplier while flying this route, 0.8..1.25. Default 1. */
  speed?: number;
  /** Rings on this route. `offset` and `dy` are relative to the route. */
  rings?: GlideRingDef[];
  /** Updrafts on this route. `offset` is relative to the route. */
  updrafts?: UpdraftDef[];
}
/** Alternative routes that split and rejoin inside one glide corridor. */
export interface GlideForkDef {
  /** Where routes split and rejoin, in metres past the start of the glide. Default: 60 m outside the waypoints. */
  from?: number;
  to?: number;
  /** Lateral offset where routes split and where they rejoin. Default 0. */
  fromOffset?: number;
  toOffset?: number;
  /** Where each kart's choice is recorded, metres past the glide start. Default: a third of the way in. */
  commit?: number;
  /** Keep a committed kart on its own side of the fork until the routes rejoin. Default true. */
  divided?: boolean;
  /** 0..1 pull toward the route's centre for players flying hands-off. Default 0. */
  assist?: number;
  /** 0..1 share of AI racers left to their own line. Default 0. */
  aiFree?: number;
  routes: GlideRouteDef[];
}
export interface GlideDef extends SpanDef {
  /** Ramp/pad at the start. false disables. */
  pad?: false | Partial<Omit<RampDef, 'at' | 'path'>>;
  /** Half width of the flyable corridor. */
  halfWidth?: number;
  /** Metres allowed above / below the centre line. */
  above?: number;
  below?: number;
  /** Natural glide ratio assumed for this glide. Default 12. */
  ratio?: number;
  /** Landing zone length after `to`. Default 60. */
  landing?: number;
  updrafts?: UpdraftDef[];
  rings?: GlideRingDef[];
  fork?: GlideForkDef;
}

export interface WaterDef extends SpanDef {
  /** Water level. Default: the track's waterY, unless absolute `y` keys or a key inside the stretch shape the path, in which case it follows them.
   *  If given with CompileOptions.waterLevel and rebase is on, it is shifted like other water. */
  y?: number;
  /** Visual marker style for the boundary. */
  marker?: string;
}

export interface TransferDef extends SpanDef {
  /** e.g. "launcher", "lift", "cannon". */
  kind?: string;
  /** Seconds. Default from length. */
  duration?: number;
  /** Extra arc height at mid-flight. */
  arc?: number;
  /** Optional explicit waypoints between from and to. */
  via?: XYZ[];
  exitSpeed?: number;
  /** Seconds of boost on exit. */
  exitBoost?: number;
  /** "ground" or "air" on exit. Default "ground" (or "air" if the next stretch is airborne). */
  exit?: 'ground' | 'air';
}

export interface HazardDef extends AtDef {
  /** Free-form, e.g. "barrier", "buoy", "bus", "boat". */
  kind?: string;
  radius?: number;
  /** Static blockers become collision posts. Movers knock karts through the track move. */
  motion?: {
    /** Lateral sweep amplitude in metres (total travel = 2 * sweep). */
    sweep?: number;
    /** Longitudinal sweep amplitude. */
    travel?: number;
    period?: number;
    phase?: number;
  };
  /** Seconds of spin-out. Default 1.1. */
  stun?: number;
}

export interface SectionDef extends SpanDef {
  name: string;
  /** "signature" | "opening" | ... free-form. */
  tag?: string;
}

export interface CornerDef extends SpanDef {
  name?: string;
  dir?: Side;
  apex?: Loc;
  driftAllowed?: boolean;
  driftLevel?: 0 | 1 | 2 | 3;
  noOvertake?: boolean;
  trapZone?: boolean;
}

export interface LineOverrideDef extends SpanDef {
  /** Pull lines towards this offset. */
  pin?: number;
  /** Shift lines by this many metres. */
  shift?: number;
  /** Narrow the AI corridor by this many metres per side. */
  squeeze?: Sided<number>;
  speedScale?: number;
  /** Restrict to one line id. */
  line?: string;
}

export interface RespawnDef extends AtDef {}

export interface GridDef {
  slots?: number;
  columns?: number;
  rowGap?: number;
  colGap?: number;
  /** Distance of the first slot behind the start line. */
  setback?: number;
  /** Explicit slots: [x, z] or [x, y, z]. */
  poses?: (XZ | XYZ)[];
}

export interface ShotDef {
  id?: string;
  label?: string;
  /** World position, or a track-relative one via `at`. */
  pos?: XYZ;
  at?: Loc;
  path?: string;
  offset?: number;
  height?: number;
  target?: XYZ;
  lookAt?: Loc;
  fov?: number;
  /** Seconds, for intro fly-throughs. */
  duration?: number;
}

/** What world teams should do inside a clearance zone. */
export interface ClearanceIntentsDef {
  clearProps?: boolean;
  flattenEdges?: boolean;
  /** Remove city ground and road under this kind. Off by default for every kind. */
  cutGround?: boolean;
  /** Hide every building the drivable footprint touches. Off by default; prefer id-based `suppress` overrides. */
  suppressBuildings?: boolean;
  /** true: only while a race on this track is active. */
  raceOnly?: boolean;
  replaceIds?: string[];
  /** Extra mask targets added to this kind's zones. */
  extraTargets?: string[];
}

export interface ClearanceOverrideDef {
  id?: string;
  action: 'keep' | 'suppress';
  /** Stable ids of world objects (geo, landmark, building ids). */
  ids?: string[];
  polygon?: XZ[];
  circle?: { x: number; z: number; r: number };
  yMin?: number;
  yMax?: number;
  /** Restrict to layers such as "buildings", "props", "vegetation", "traffic", "traffic-water", "crowds". Empty = all. */
  layers?: string[];
  reason?: string;
}

export interface ClearanceDef {
  /** Margin beyond the outer edge reserved for barriers. Default 2. */
  barrierMargin?: number;
  /** Margin beyond that reserved for dressing. Default 8. */
  dressingMargin?: number;
  headroom?: number;
  overrides?: ClearanceOverrideDef[];
  /** Intent overrides per path kind. */
  intents?: Partial<Record<TrackKind, ClearanceIntentsDef>>;
}

/** A line of spectators beside the track, or rows of stand seating. */
export interface SpectatorDef extends SpanDef {
  side: Side | 'both';
  /** Metres beyond the outer edge. Default 2.5. */
  gap?: number;
  rows?: number;
  /** "cheer" (standing) or "sit". */
  pose?: string;
}

export interface MarkerDef {
  id: string;
  kind?: string;
  label?: string;
  pos?: XYZ;
  path?: string;
  at?: Loc;
  offset?: number;
  radius?: number;
  data?: Record<string, string | number | boolean>;
}

export interface AutoDef {
  itemRows?: boolean;
  coins?: boolean;
  boostPads?: boolean;
  /** Approx seconds between auto item rows. */
  itemInterval?: number;
  /** Spacing of checkpoints and respawn points in metres. */
  checkpointSpacing?: number;
  respawnSpacing?: number;
}

/**
 * Features: omit `itemRows`, `coins`, `boostPads`, `checkpoints`, `respawns`, `corners` for automatic
 * placement; give a list (even []) to replace it; use `extra` to add on top of automatic placement.
 */
export interface TrackSpec {
  id: string;
  /** Id in the identity roster, e.g. "floodlight_bay". */
  identityId?: string;
  name: string;
  area?: string;
  tagline?: string;
  /** Longer menu text. Defaults to the tagline. */
  description?: string;
  /** Sort order in menus. Known courses get their planned order. */
  order?: number;
  /** Preview image URL or asset path for menus. */
  preview?: string;
  /** Hide from menus (test tracks). */
  hidden?: boolean;
  /** Bump to invalidate ghosts. A content hash is appended. */
  version?: string | number;
  /** Closed loop (default true) or point-to-point. */
  closed?: boolean;
  laps?: number;
  /** Stream the city around this track. Default true. */
  inCity?: boolean;
  music?: string;
  /** Cup id, e.g. "rain_tree". */
  cup?: string;
  /** Sector count (default 3) or the split locations on the main path. */
  sectors?: number | Loc[];
  /** Hours 0..24. Default 15. */
  timeOfDay?: number;
  /** "clear" | "cloudy" | "overcast" | "haze" | "rain" | "storm". */
  weather?: string;
  /** "#rrggbb". */
  accent?: string;
  difficulty?: number;
  shots?: ShotDef[];
  /** Start line on the main path. Default: first point (closed) or 50 m in (point-to-point). */
  start?: Loc;
  /** Finish line for point-to-point. Default 60 m before the end. */
  finish?: Loc;
  /** Ground elevation assumed when no terrain function is supplied. Default 4. */
  baseY?: number;
  /** Water elevation assumed by this track. Default 1. */
  waterY?: number;
  /**
   * When compiled with a groundHeight function, shift absolute `y` values by
   * (groundHeight - baseY) at that point (and water by waterLevel - waterY). Default true.
   */
  rebase?: boolean;

  defaults?: PathAttrs;
  smooth?: SmoothDef;
  main: PathDef | ControlPoint[];
  branches?: BranchDef[];

  ranges?: RangeDef[];
  sections?: SectionDef[];
  ramps?: RampDef[];
  gaps?: GapDef[];
  crests?: CrestDef[];
  boostPads?: BoostPadDef[];
  boostStrips?: BoostStripDef[];
  coins?: CoinLineDef[];
  itemRows?: ItemRowDef[];
  rails?: RailDef[];
  wallRides?: WallRideDef[];
  glides?: GlideDef[];
  water?: WaterDef[];
  transfers?: TransferDef[];
  hazards?: HazardDef[];
  corners?: CornerDef[];
  checkpoints?: Loc[];
  respawns?: (Loc | RespawnDef)[];
  grid?: GridDef;
  lineOverrides?: LineOverrideDef[];
  extra?: { boostPads?: BoostPadDef[]; coins?: CoinLineDef[]; itemRows?: ItemRowDef[]; corners?: CornerDef[] };
  auto?: AutoDef;
  clearance?: ClearanceDef;
  /** Free-roam entry. Default at the start line. */
  entry?: MarkerDef;
  /** Spectator lines for the crowd system. Generated near the start and main corners when omitted. */
  spectators?: SpectatorDef[];
  /** Challenge or other free-form markers. */
  markers?: MarkerDef[];
  /** Free-form data passed through untouched for visuals or tools. */
  meta?: Record<string, unknown>;
}

/** Typed view of an imported JSON spec. Use `defineTrack` from src/sim/track in track.ts. */
export function asTrackSpec(spec: TrackSpec | object): TrackSpec {
  return spec as TrackSpec;
}
