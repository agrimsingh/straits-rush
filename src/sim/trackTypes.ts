/**
 * Track contracts.
 *  - TrackDef: authored, plain-data description (src/tracks/<id>/track.ts).
 *  - TrackRuntime: query interface built from a TrackDef by src/sim/track.
 * `s` is metres along the MAIN route. Shortcut positions map back onto main-route s.
 */
import type { Vec3 } from '../core/math';
import type { Ring } from '../core/geo';
import type { MaskDef } from '../core/masks';
import type { HitKind, SurfaceType } from './types';

export interface Pose { pos: Vec3; heading: number; pitch?: number }

// ---------------- Authored data ----------------

export interface RoutePoint {
  x: number; y: number; z: number;
  /** Full drivable width in metres. */
  width: number;
  /** Bank in radians, positive raises the right edge. */
  bank?: number;
  surface?: SurfaceType;
  /** Which edges have walls; default both. */
  walls?: 'both' | 'left' | 'right' | 'none';
  /** Extra off-road shoulder width outside each edge. */
  shoulder?: number;
  /** Gap in the surface from this point to the next. */
  gap?: boolean;
  tags?: string[];
}

export interface RouteDef {
  id: string;
  points: RoutePoint[];
}

export interface ShortcutDef extends RouteDef {
  /** Main-route s range it replaces. */
  sStart: number;
  sEnd: number;
  /** What it takes to use it well. */
  requires?: 'none' | 'boost' | 'item' | 'skill' | 'glide' | 'rail';
  /** 0..1 likelihood an AI attempts it. */
  aiWeight?: number;
  kind?: string; boosts?: number; gain?: number; risk?: number; capacity?: number;
}

export interface RacingLineDef {
  id: string;
  points: { x: number; y: number; z: number; /** Target speed m/s, optional. */ speed?: number; drift?: boolean; s?: number }[];
  /** Shortcut this line takes, if any. */
  shortcut?: string;
  weight?: number;
}

export interface Checkpoint { index: number; s: number; pos: Vec3; heading: number; halfWidth: number }

/** Oriented or polygonal region. Provide either an s-range, a box, or a polygon. */
export interface ZoneShape {
  sStart?: number; sEnd?: number;
  lateralMin?: number; lateralMax?: number;
  route?: string;
  box?: { center: Vec3; half: Vec3; heading: number };
  polygon?: Ring;
  minY?: number; maxY?: number;
}

export interface BoostPadDef { id: string; shape: ZoneShape; duration?: number; power?: number }
export interface RampDef { id: string; shape: ZoneShape; /** Upward launch speed. */ launch: number; glide?: boolean; trickable?: boolean }
export interface HazardDef {
  id: string; kind: string; shape: ZoneShape;
  effect: HitKind | 'respawn' | 'slow';
  /** For moving hazards: path in world space and seconds per loop. */
  path?: Vec3[]; period?: number; phase?: number;
  params?: Record<string, any>;
}
export interface RailDef { id: string; points: Vec3[]; /** Capture radius. */ radius?: number; speed?: number; route?: string }
export interface WallRideZoneDef { id: string; shape: ZoneShape; side: 'left' | 'right'; height: number; maxTime?: number }
export interface GlideZoneDef { id: string; shape: ZoneShape; /** Region that launches into glide; the glide may continue outside it. */ launch?: number; updraft?: number }
export interface WaterZoneDef { id: string; shape: ZoneShape; y: number; /** Current velocity m/s. */ flow?: Vec3; drivable?: boolean }
export interface PickupDef { kind: 'itemBox' | 'coin' | (string & {}); pos: Vec3; row?: string; double?: boolean; params?: Record<string, any> }

export interface TrackDef {
  id: string;
  name: string;
  description?: string;
  /** 'circuit' loops; 'sprint' is point-to-point; 'open' is free roam / arena. */
  layout: 'circuit' | 'sprint' | 'open';
  laps: number;
  /** Bump to invalidate ghosts. */
  version?: string;
  /** Sector split distances for sprints. */
  sectors?: number[];
  main: RouteDef;
  shortcuts?: ShortcutDef[];
  racingLines?: RacingLineDef[];
  spawn?: Pose[];
  /** Number of auto checkpoints, or explicit s positions. */
  checkpoints?: number | number[];
  boostPads?: BoostPadDef[];
  ramps?: RampDef[];
  hazards?: HazardDef[];
  rails?: RailDef[];
  wallRides?: WallRideZoneDef[];
  glideZones?: GlideZoneDef[];
  water?: WaterZoneDef[];
  pickups?: PickupDef[];
  /** Below this height karts respawn. */
  killY?: number;
  /** Suggested environment. hour 0..24. */
  env?: { timeOfDay?: number; weather?: string };
  /** Whether the city world is streamed around this track (false for isolated test tracks). */
  inCity?: boolean;
  music?: string;
  cup?: string;
  /** Footprints where procedural city content must yield to the track. */
  exclusions?: Ring[];
  /** Richer race-only clearance masks. */
  masks?: MaskDef[];
  /** Optional custom runtime, bypassing the shared factory for this track only. */
  createRuntime?: TrackRuntimeFactory;
  /** Stub tracks lose to real ones when picking a default. */
  stub?: boolean;
  params?: Record<string, any>;
}

// ---------------- Runtime queries ----------------

export interface GroundHit {
  y: number;
  normal: Vec3;
  surface: SurfaceType;
  /** 0 on-road .. 1 full off-road. */
  offroad: number;
  route: string;
  /** Optional boost/ramp/glide zone directly tied to this ground. */
  zoneId?: string;
  trickable?: boolean;
  launch?: number;
}

export interface WallHit {
  /** Contact point. */
  point: Vec3;
  /** Normal pointing away from the wall, toward free space. */
  normal: Vec3;
  depth: number;
  /** Wall-ride zone this wall belongs to. */
  rideZone?: string;
  /** Breakable / soft barrier etc. */
  kind?: string;
}

export interface RouteSample {
  route: string;
  /** Main-route-equivalent s. */
  s: number;
  /** Metres along this route. */
  routeS: number;
  /** Lateral offset from centreline, +left. */
  lateral: number;
  center: Vec3;
  /** Unit tangent (3D). */
  tangent: Vec3;
  up: Vec3;
  heading: number;
  halfWidth: number;
  /** Optional per-side detail (+lateral is left). */
  left?: EdgeInfo; right?: EdgeInfo;
  /** Intended traversal: 'road' | 'water' | 'air' | 'glide' | 'rail' | 'wall' | 'scripted'. */
  traversal?: string;
  surface: SurfaceType;
  /** Signed curvature 1/m, positive = turning left. */
  curvature: number;
}

export interface EdgeInfo { kind: 'wall' | 'verge' | 'drop' | (string & {}); halfWidth: number; runoff?: number }
export interface RailHit { rail: RailDef; railS: number; point: Vec3; tangent: Vec3; length: number }
export interface WaterHit { y: number; flow: Vec3; drivable: boolean; zoneId?: string }
export interface HazardHit { hazard: HazardDef; pos: Vec3 }

/**
 * Collision and navigation queries. Implementations must be deterministic and side-effect free.
 * Optional methods may be absent; callers must check.
 */
export interface TrackRuntime {
  readonly def: TrackDef;
  readonly length: number;
  readonly loop: boolean;
  readonly checkpoints: readonly Checkpoint[];
  readonly racingLines: readonly RacingLineDef[];

  /**
   * Highest drivable surface at or below pos.y + maxStep (default ~1.5 m), so overpasses work.
   * Returns null over the void.
   */
  groundAt(pos: Vec3, maxStep?: number, hint?: RouteSample): GroundHit | null;
  /** Deepest wall penetration for a vertical cylinder at pos, or null. */
  wallAt(pos: Vec3, radius: number): WallHit | null;
  /** All simultaneous wall contacts (corners). Falls back to wallAt. */
  wallsAt?(pos: Vec3, radius: number): WallHit[];
  /**
   * Nearest point on any route. `hintS` biases toward continuity near crossings.
   */
  project(pos: Vec3, hintS?: number, hintRoute?: string): RouteSample;
  /** Sample the main route (or another route mapped by main s) at s. Wraps on loops. */
  sampleAt(s: number, route?: string): RouteSample;
  /** World position at s and lateral offset. */
  pointAt(s: number, lateral?: number, route?: string): Vec3;
  /** Signed shortest distance from s0 to s1. */
  deltaS(s0: number, s1: number): number;

  spawnPose(index: number): Pose;
  respawnPose(s: number): Pose;
  /** Nearest safe pose in open worlds. */
  respawnNear?(pos: Vec3): Pose | null;
  /** Providers composited into this runtime. */
  readonly colliders?: readonly CollisionProvider[];

  boostPadAt?(pos: Vec3, at?: RouteSample): BoostPadDef | null;
  rampAt?(pos: Vec3, at?: RouteSample): RampDef | null;
  hazardsAt?(pos: Vec3, radius: number, time: number): HazardHit[];
  railNear?(pos: Vec3, radius: number): RailHit | null;
  railSample?(railId: string, railS: number): RailHit | null;
  wallRideAt?(pos: Vec3, at?: RouteSample): WallRideZoneDef | null;
  glideZoneAt?(pos: Vec3, at?: RouteSample): GlideZoneDef | null;
  waterAt?(pos: Vec3): WaterHit | null;

  /** Advance any moving track geometry. Called once per tick before physics. */
  update?(dt: number, time: number): void;
}

/** Sampled centreline and edges for maps, heatmaps and tools. `s` for each sample. */
export function trackOutline(t: TrackRuntime, step = 5) {
  const line = (route: string, a: number, b: number) => {
    const center: Vec3[] = [], left: Vec3[] = [], right: Vec3[] = [], s: number[] = [];
    const n = Math.max(1, Math.ceil((b - a) / step));
    for (let i = 0; i <= n; i++) {
      const m = t.sampleAt(a + ((b - a) * i) / n, route);
      center.push(m.center); left.push(t.pointAt(m.s, m.halfWidth, route)); right.push(t.pointAt(m.s, -m.halfWidth, route)); s.push(m.s);
    }
    return { route, center, left, right, s };
  };
  return [line(t.def.main.id, 0, t.length), ...(t.def.shortcuts ?? []).map((c) => line(c.id, c.sStart, c.sEnd))];
}

/** Extra colliders contributed at runtime (e.g. an interior or set piece). Consulted by compositing runtimes. */
// groundAt must return the highest surface at or below pos.y + maxStep (maxStep may be 0 or thousands), or null.
export interface CollisionProvider {
  id: string;
  groundAt?(pos: Vec3, maxStep: number): GroundHit | null;
  wallAt?(pos: Vec3, radius: number): WallHit | null;
  respawnNear?(pos: Vec3): Pose | null;
  /**
   * Exclusive volume, e.g. stairs or an underpass descending below terrain. Where this returns true
   * only this provider is consulted. Compositing runtimes must honour it.
   */
  exclusiveAt?(pos: Vec3): boolean;
  /**
   * true: this provider supplies the city's ground layer (roads/terrain), so the open-world runtime
   * adds no floor of its own. When unset the engine detects city-wide coverage by sampling.
   */
  base?: boolean;
  /** true: also applies on raced in-city tracks. Default: free roam / open layouts only. */
  inRaces?: boolean;
}

export type TrackRuntimeFactory = (def: TrackDef, extra?: CollisionProvider[]) => TrackRuntime;
