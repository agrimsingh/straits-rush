/**
 * Public contract of the 'explore' service: the shared on-foot controller and traversal switching in free roam.
 * Type-only plus a few constants; safe to import from Node. Look the service up lazily and cope with its absence:
 *   const explore = ctx.services.get<ExploreService>('explore');
 *
 * World frame: metres, +Y up. `pos` is always at foot level. Heading is radians, 0 faces -Z, positive turns left.
 */
import type { PerspectiveCamera } from 'three';
import type { Vec3 } from '../core/math';
import type { Ring } from '../core/geo';
import type { Traversal } from '../core/world-types';

export type { Vec3, Ring, Traversal };

/** Idempotent undo for a registration. */
export type Release = () => void;

export type ExploreMode = 'kart' | 'foot' | 'ride' | 'aerial';

/** Body the walker uses. Design doorways, stairs and headroom around these. */
export const WALKER = {
  /** Horizontal collision radius. Doorways should be at least 0.8 m wide. */
  radius: 0.28,
  /** Body height passed to wallAt. */
  height: 1.75,
  /** Camera height above the floor. */
  eye: 1.62,
  /** Highest step climbed without a jump (the `maxStep` given to groundAt). */
  step: 0.45,
  /** Larger drops than this block movement like a low rail unless the space allows more. */
  maxDrop: 1.6,
  walkSpeed: 2.1,
  /** Default pace in the open street. */
  briskSpeed: 3,
  runSpeed: 5.2,
  /** Brisk travel pace outdoors after holding run. */
  sprintSpeed: 8.5,
} as const;

/** A moving frame, such as a train car or a lift cabin. `out` may alias the input vector. */
export interface Carrier {
  id: string;
  toWorld(local: Vec3, out: Vec3): Vec3;
  toLocal(world: Vec3, out: Vec3): Vec3;
  /** World heading of the frame's -Z axis. The view turns with changes in this value. */
  heading: number;
  /** Optional world velocity in m/s. Reported in player().vel. Computed from motion when absent. */
  vel?: Vec3;
}

export interface Floor {
  /** World height of the walking surface. */
  y: number;
  /** Frame that carries anyone standing here. */
  carrier?: Carrier;
  /** World-space velocity (m/s) added to the walker: escalators and travellators. Its y component is ignored. */
  flow?: Vec3;
  /** Surface name for footstep audio, e.g. 'concrete', 'tile', 'marble', 'wood', 'metal', 'carpet', 'grass'. */
  surface?: string;
}

/** Push-out for a cylinder. (nx, nz) is a unit normal from the wall toward free space; depth is metres of overlap. */
export interface WalkWall { nx: number; nz: number; depth: number }

/**
 * Walkable content contributed by another system. All queries take and return WORLD coordinates,
 * including for carriers. Queries are called several times per frame and must be cheap.
 */
export interface WalkSpace {
  id: string;
  /** Volume in which this space is consulted. Re-read every frame, so owners may move it. */
  ring: Ring;
  minY: number;
  maxY: number;
  /**
   * Inside this volume the city's floors and walls are ignored (stairs cut into the ground, rooms inside
   * solid footprints). Other WalkSpaces still apply where they overlap.
   */
  exclusive?: boolean;
  /** Highest floor at or below pos.y + maxStep, or null. */
  groundAt(pos: Vec3, maxStep: number): Floor | null;
  /** Deepest wall contact for a vertical cylinder standing at pos. May change over time (gates, doors). */
  wallAt?(pos: Vec3, radius: number, height: number): WalkWall | null;
  /**
   * Carriers belonging to this space. While the player stands on one of them (matched by id) the space is
   * consulted anywhere, even outside `ring`, and city collision is ignored outside the ring.
   */
  carriers?: Carrier[];
  /** Enclosure 0..1, written to env.indoorBy.explore. */
  indoor?: number | ((pos: Vec3) => number);

  // ---- optional extensions ----
  /** Also consult this space within `roam` metres of any carrier's origin, alongside city collision. */
  roam?: number;
  /** Ceiling height in world Y above pos, for jumps and headroom. */
  ceilingAt?(pos: Vec3): number | null;
  /** Overrides WALKER.maxDrop inside the volume. Infinity lets the player fall freely. */
  maxDrop?: number;
  /** Multiplier on walking speed while standing on this space's floors. */
  speedScale?: number;
  /** Cap on running speed in m/s, e.g. in a place of worship. */
  maxSpeed?: number;
  /** Forbid jumping. */
  noJump?: boolean;
  /** Forbid summoning the kart here; drive() then goes to `exit` or the nearest outdoor spot. */
  noKart?: boolean;
  /** Where drive() or recovery places the player when leaving this space. */
  exit?: WalkPose;
  /** Like `exit` but chosen from the player's position, e.g. the nearest of several doors. */
  exitAt?(pos: Vec3): WalkPose | null;
  /** Where unsticking puts the player. With this or `exitAt` set, `exit` is kept for driving and last resort. */
  refugeAt?(pos: Vec3): WalkPose | null;
  /** City walls of these kinds (such as 'seawall') do not stop walkers inside this space. */
  passWalls?: readonly string[];
  /** Shifts floor priority: a floor from a higher-priority space wins over one within 5 cm. Default 0. */
  priority?: number;
}

export interface WalkPose { pos: Vec3; heading?: number }

export interface Interaction {
  id: string;
  /** World position, or a getter for moving targets. */
  pos: Vec3 | (() => Vec3);
  /** Activation distance in metres on the horizontal plane. */
  radius: number;
  label: string | (() => string);
  /** Modes in which the prompt shows. Default ['foot']. */
  modes?: ExploreMode[];
  enabled?(): boolean;
  activate(): void;
  // ---- optional extensions ----
  /** Higher priority wins when several are in range. Default 0. */
  priority?: number;
  /** Allowed vertical difference in metres. Default 2.5. */
  heightTolerance?: number;
}

export interface PlayerState {
  /** Feet in walk mode; kart origin in kart mode; traversal focus in ride and aerial modes. */
  pos: Vec3;
  heading: number;
  /** World velocity, including carrier and flow motion. */
  vel: Vec3;
  /** Id of the carrier underfoot. */
  carrier: string | null;
  /** Camera position (or the walker's eye). */
  eye: Vec3;
  /** View pitch in radians, positive looks up. */
  pitch: number;
  grounded: boolean;
  surface: string | null;
  /** Id of the WalkSpace owning the floor underfoot. */
  space: string | null;
  /** 0 outdoors .. 1 enclosed. */
  indoor: number;
  /** On foot: velocity relative to the carrier, excluding escalator flow. */
  localVel?: Vec3;
}

export type ViewMode = 'first' | 'third';

/**
 * Called every frame on foot after the camera is placed. `cam` may be adjusted. `distance` is metres from the
 * walker's head to the camera (0 in first person), useful for hiding the body when walls push the camera in.
 */
export type ViewRig = (p: PlayerState, cam: PerspectiveCamera, dt: number, info: { view: ViewMode; distance: number }) => void;

export interface ViewRigOptions {
  /** Walking pace in m/s while in third person. Running is unchanged. */
  walkSpeed?: number;
  /** Per-frame cap in m/s on walking and running in third person, e.g. to slow down in crowds. */
  maxSpeed?(): number;
  /** Set false to place the third-person camera yourself; `cam` then arrives at the walker's eye. */
  follow?: boolean;
}

export interface WalkOptions {
  /** Transition through black. Default: true for long moves, false when stepping out of the kart. */
  fade?: boolean;
  /** Initial view pitch in radians. */
  pitch?: number;
  /** Called at the midpoint, before loaders run, e.g. to register a space. */
  before?: () => void | Promise<void>;
}

export interface RideOptions {
  /** Called when the player asks to leave. Without it the leave key does nothing during the ride. */
  leave?: () => void;
  /** Label for the leave hint. */
  leaveLabel?: string;
  indoor?: number | (() => number);
}

/** Interpreted exploration input for the current frame. Rides may read it instead of mapping devices. */
export interface ExploreInput {
  /** -1 back .. 1 forward. */
  forward: number;
  /** -1 right .. 1 left. */
  left: number;
  /** -1 down .. 1 up (aerial). */
  up: number;
  /** View change this frame in radians: yaw positive turns left, pitch positive looks up. */
  yaw: number;
  pitch: number;
  /** Zoom change this frame, positive zooms in. */
  zoom: number;
  run: boolean;
  jump: boolean;
  gamepad: boolean;
  /** True on the frame interact was pressed, only when no interaction consumed it. */
  interact: boolean;
}

export interface Destination {
  id: string;
  name: string;
  /** 'venue' | 'station' | 'viewpoint' | 'ride' | ... */
  kind: string;
  pos: Vec3;
  heading?: number;
  /** Custom arrival. Default is walk({pos, heading}, {fade: true}). */
  go?: () => void | Promise<void>;
}

export interface ExploreService {
  readonly mode: ExploreMode;
  /** Snapshot of the player. A fresh object per call. */
  player(): PlayerState;
  /** Enter on-foot mode, or move the walker. Without `at`, steps out beside the kart. */
  walk(at?: WalkPose, opts?: WalkOptions): Promise<void>;
  /** Return to the kart at `at`, or at a safe spot near the player. */
  drive(at?: WalkPose, opts?: { fade?: boolean }): Promise<void>;
  /** Hand the camera to a custom traversal. Its exit() runs when control leaves it. Call walk() or drive() to return. */
  ride(t: Traversal, opts?: RideOptions): void;
  addSpace(s: WalkSpace): Release;
  addInteraction(i: Interaction): Release;
  /** Fade to black, run `mid`, fade back in. */
  fade(mid: () => void | Promise<void>): Promise<void>;

  // ---- extensions ----
  /** True while exploration is available (free roam in the city). Calls that switch mode resolve without effect otherwise. */
  readonly active: boolean;
  /** Run before the walker is placed by walk(at) or drive(), so lazy content can register its spaces. */
  addLoader(fn: (pos: Vec3, mode: ExploreMode) => void | Promise<void>): Release;
  /** Take off into the aerial camera. Without a pose it rises from the current view. */
  fly(at?: { pos: Vec3; heading?: number; pitch?: number }): Promise<void>;
  /** Interpreted input. Inside a ride's update() it already reflects this frame. */
  input(): Readonly<ExploreInput>;
  /** Combined ground query (spaces and city) as the walker sees it. */
  floorAt(pos: Vec3, maxStep?: number): Floor | null;
  /** Combined wall query (spaces and city) for a walker standing at `pos`. */
  wallAt?(pos: Vec3, radius?: number, height?: number): WalkWall | null;
  /** Lowest ceiling (world Y) above a walker standing at `pos`, or null. */
  ceilingAt?(pos: Vec3): number | null;
  /** Enables the third-person toggle and adds a per-frame camera hook. One rig at a time; the latest wins. */
  setViewRig?(fn: ViewRig, opts?: ViewRigOptions): Release;
  /** Effective view. 'first' whenever no rig is registered. */
  readonly view?: ViewMode;
  setView?(view: ViewMode): void;
  /** Loads city collision around `pos` so the queries above are reliable there. */
  prepare?(pos: Vec3): Promise<void>;
  /** Hold the walker still (dialogue, transitions). Look stays free unless `look` is false. */
  hold(opts?: { look?: boolean }): Release;
  /** Smoothly turn the view. */
  lookAt(target: Vec3, seconds?: number): void;
  /** Brief message in the exploration HUD. */
  notify(text: string, seconds?: number): void;
  /** The interaction currently offered to the player. */
  prompt(): { id: string; label: string } | null;
  /** Fast-travel targets for the map and `?walk=<id>`. */
  addDestination(d: Destination): Release;
  destinations(): Destination[];
  goTo(id: string): Promise<boolean>;
}

declare module '../core/world-types' {
  interface ServiceMap { explore: ExploreService }
}
declare module '../core/events' {
  interface AppEvents {
    'explore:mode': { mode: ExploreMode; prev: ExploreMode };
    /** One footfall, for audio. speed in m/s. */
    'explore:step': { pos: Vec3; surface: string; speed: number; indoor: number };
    'explore:land': { pos: Vec3; surface: string; impact: number };
    'explore:interact': { id: string; pos: Vec3 };
    /** Sent before collision is queried to place the player in `mode`, and again if that move is abandoned. */
    'explore:prepare': { mode: ExploreMode };
    'explore:view': { view: ViewMode };
    'explore:space': { id: string | null; prev: string | null };
  }
}
