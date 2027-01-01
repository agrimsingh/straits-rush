// Kart simulation types. Pure data, JSON-serialisable, deterministic.
//
// SIGN CONVENTION (everywhere in the handling code):
//   heading 0 faces -Z; positive heading turns LEFT (counter-clockwise from above).
//   steer, driftDir, yawRate and every other lateral sign follow heading:
//   +1 = LEFT, -1 = RIGHT. Use STEER_LEFT / STEER_RIGHT when reading keys or sticks.

export const SIM_HZ = 120;
export const SIM_DT = 1 / SIM_HZ;
export const STEER_LEFT = 1;
export const STEER_RIGHT = -1;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export function forwardOf(heading: number): Vec3 {
  return { x: -Math.sin(heading), y: 0, z: -Math.cos(heading) };
}
/** Unit vector pointing to the kart's left. */
export function leftOf(heading: number): Vec3 {
  return { x: -Math.cos(heading), y: 0, z: Math.sin(heading) };
}
export function headingOf(x: number, z: number): number {
  return Math.atan2(-x, -z);
}
export function wrapAngle(a: number): number {
  a = (a + Math.PI) % (2 * Math.PI);
  if (a < 0) a += 2 * Math.PI;
  return a - Math.PI;
}

/** One tick of driver intent. Bots, replays and humans all produce this. */
export interface KartInput {
  /** 0..1 */
  throttle: number;
  /** 0..1, brake then reverse */
  brake: number;
  /** -1..1, +1 = LEFT */
  steer: number;
  /** -1..1, +1 = stick forward / nose down. Used for gliding. */
  pitch: number;
  /** Held: hop, drift, trick. */
  drift: boolean;
  /** Held: use item (owned by the items team; greybox uses it for a boost). */
  useItem: boolean;
  /** Held: ask to be recovered to the track. */
  recover: boolean;
  /** Optional item aim: -1 back, 0 default, +1 forward. */
  itemAim?: -1 | 0 | 1;
}

export function neutralInput(): KartInput {
  return { throttle: 0, brake: 0, steer: 0, pitch: 0, drift: false, useItem: false, recover: false };
}

// ---------------------------------------------------------------- world

export type SurfaceKind =
  | 'road'
  | 'kerb'
  | 'grass'
  | 'dirt'
  | 'sand'
  | 'water'
  | 'boostPad'
  | 'glidePad';

export interface GroundHit {
  /** Height of the surface at the queried x/z. */
  y: number;
  /** Unit surface normal, y > 0. */
  normal: Vec3;
  surface: SurfaceKind;
  /** True on and just after ramp lips: leaving the ground here allows a trick. */
  ramp: boolean;
  /** Optional fixed launch: upward speed (m/s) given on take-off from this surface. 0 = ballistic. */
  launch: number;
  /** Optional direction of travel of this surface (boost pads). `out` is reused, so callers reset it to undefined before querying. */
  heading?: number;
}

export interface WallHit {
  /** Horizontal unit normal pointing out of the wall, towards the kart. */
  nx: number;
  nz: number;
  /** Penetration depth in metres (> 0). */
  depth: number;
  /** This wall may be ridden. */
  rideable: boolean;
}

export interface Pose {
  x: number;
  y: number;
  z: number;
  heading: number;
}

export interface RailHit {
  id: number;
  /** Distance along the rail in metres. */
  s: number;
  length: number;
  pos: Vec3;
  /** Unit tangent in the +s direction. */
  dir: Vec3;
}

/** Track progress hint for assist, bots and the HUD. */
export interface TrackProbe {
  /** Distance along the centre line in metres, 0..length. */
  s: number;
  length: number;
  /** Signed lateral offset in metres, + = left of centre in the driving direction. */
  offset: number;
  halfWidth: number;
  /** Heading of the centre line at s. */
  heading: number;
  centre: Vec3;
}

export interface CoinSpot {
  id: number;
  x: number;
  y: number;
  z: number;
}

/**
 * Everything the kart needs from the world. Implementations must be deterministic.
 * `src/sim/kart/core-adapter.ts` will bridge the shared src/core collision interface to this.
 */
export interface KartWorld {
  /**
   * Highest drivable surface under (x, z) whose height is <= y + maxUp.
   * null means void. Implementations may reuse and return `out`.
   */
  ground(x: number, y: number, z: number, maxUp: number, out: GroundHit): GroundHit | null;
  /**
   * Fill `out` with walls overlapping a vertical cylinder (x, z, radius) spanning
   * roughly y .. y + 1.2. Returns the number written.
   */
  walls(x: number, y: number, z: number, radius: number, out: WallHit[]): number;
  /** Below this height the kart is recovered. */
  killY: number;
  /** Safe respawn pose for a kart last seen at (x, y, z). */
  respawn(x: number, y: number, z: number): Pose;
  /** Optional centre-line probe. */
  probe?(x: number, y: number, z: number): TrackProbe | null;
  /** Optional pose on the centre line at distance s, offset laterally (+ = left). */
  poseAt?(s: number, offset: number): Pose;
  /** Optional rails (stage B). */
  nearestRail?(x: number, y: number, z: number, maxDist: number): RailHit | null;
  railAt?(id: number, s: number): RailHit | null;
  /** Static coin placements. y is the coin centre. */
  coins?: CoinSpot[];
}

export function makeGroundHit(): GroundHit {
  return { y: 0, normal: { x: 0, y: 1, z: 0 }, surface: 'road', ramp: false, launch: 0 };
}
export function makeWallHits(n = 8): WallHit[] {
  return Array.from({ length: n }, () => ({ nx: 0, nz: 0, depth: 0, rideable: false }));
}

// ---------------------------------------------------------------- state

export type KartMode =
  | 'countdown' // held on the grid
  | 'ground'
  | 'air'
  | 'recover' // being carried back to the track
  | 'glide'
  | 'rail'
  | 'wall'
  | 'knocked'; // spun out / tumbling after a hit

export type BoostSource = 'none' | 'drift' | 'launch' | 'trick' | 'coin' | 'pad' | 'item' | 'draft' | 'glide' | 'rail' | 'wall';
export type DriftLevel = 0 | 1 | 2 | 3;

export interface KartStats {
  /** Multipliers around 1.0 and a mass in arbitrary units (1 = medium). */
  topSpeed: number;
  accel: number;
  handling: number;
  mass: number;
  traction: number;
  charge: number;
  boostDuration?: number;
}

export function defaultStats(): KartStats {
  return { topSpeed: 1, accel: 1, handling: 1, mass: 1, traction: 1, charge: 1 };
}

export interface ClassMods {
  /** Scales (boostMult - 1). */
  boostGain: number;
  /** Extra scale on ramp launch velocity (1 keeps standard-class jump distance). */
  launchScale: number;
  /** Scales drift yaw rate. */
  yawScale: number;
  /** Overrides drift speed thresholds when > 0 (fraction of class top speed). */
  driftMinFrac: number;
  /** Scales gravity on ramp flights; launch speed compensates so jump distance is unchanged. */
  gravityScale?: number;
  /** Scales the drift charge rate. */
  chargeScale?: number;
  /** > 0 widens the perfect start band by this factor and disables stalling. */
  launchEase?: number;
}

/** One running boost. The strongest sets boostTime, boostTotal, boostMult, boostSource and boostLevel. */
export interface BoostTimer {
  source: BoostSource;
  level: DriftLevel;
  mult: number;
  time: number;
  total: number;
}

export function defaultClassMods(): ClassMods {
  return { boostGain: 1, launchScale: 1, yawScale: 1, driftMinFrac: 0, gravityScale: 1, chargeScale: 1, launchEase: 0 };
}

export interface KartState {
  id: number;
  tick: number;
  mode: KartMode;
  /** Contact point on the ground plane under the kart centre. */
  pos: Vec3;
  /** World velocity m/s. */
  vel: Vec3;
  /** Heading of travel (chassis). */
  heading: number;
  /** Signed speed along heading, m/s. Excludes knockback. */
  speed: number;
  /** Current yaw rate of heading, rad/s, + = left. */
  yawRate: number;
  /** Extra world-space knockback velocity from bumps and walls. */
  knock: Vec3;
  /** Smoothed steer actually applied, + = left. */
  steer: number;
  /** Smoothed ground up-vector for visuals. */
  up: Vec3;
  surface: SurfaceKind;
  onOffroad: boolean;
  /** Height above ground (large number over void). */
  groundDist: number;
  airTime: number;

  // hop and drift
  hopping: boolean;
  hopTime: number;
  /** Hop height above the ground and its vertical speed; hops ride on top of the terrain. */
  hopHeight: number;
  hopVel: number;
  /** 0 = not drifting, +1 = drifting left, -1 = drifting right. */
  driftDir: -1 | 0 | 1;
  driftIntent: -1 | 0 | 1;
  /** Drift button still held after a hop without direction. */
  driftArmed: boolean;
  driftBraking: boolean;
  driftTime: number;
  /** Steer relative to the drift: +1 = fully into the turn, -1 = fully counter. */
  driftBias: number;
  /** Charge in charge-seconds. */
  charge: number;
  /** 0..1 progress towards the next level (1 when maxed). */
  chargeFrac: number;
  driftLevel: DriftLevel;
  /** Visual yaw of the body relative to heading, + = nose left. */
  slipAngle: number;
  /** Visual body roll, + = leaning left, radians. */
  lean: number;

  // boost
  boostTime: number;
  boostTotal: number;
  /** Target speed multiplier while boosting (1 = none). */
  boostMult: number;
  boostSource: BoostSource;
  /** Drift level that produced the current boost, else 0. */
  boostLevel: DriftLevel;

  // launch
  /** Seconds until GO while in countdown (set by the session). */
  timeToGo: number;
  /** Hold accumulated by GO if the throttle stays down, -1 while released. */
  launchCharge: number;
  /** Seconds of stall after a failed launch. */
  stallTime: number;

  // tricks
  trickWindow: number;
  trickBuffer: number;
  /** Launch speed of the ramp under the kart (0 = ballistic), -1 when not on a ramp. */
  rampLaunch: number;
  trickActive: boolean;
  trickTime: number;
  /** -1, 0, +1: which way the trick spins (+ = left, 0 = flip). */
  trickDir: -1 | 0 | 1;
  /** 0..1 while a trick animation plays, else 0. */
  trickPhase: number;
  /** Decaying 0..1 impact after landing. */
  landImpact: number;

  coins: number;

  // recovery
  recoverTime: number;
  recoverFrom: Vec3;
  recoverTo: Pose;
  lastSafe: Pose;
  safeTimer: number;
  stuckTime: number;
  /** 0..1 opacity hint for visuals (blink after respawn). */
  ghostTime: number;

  // contacts
  wallTime: number;
  bumpCooldown: number;

  // stage B and items
  draftCharge: number;
  drafting: boolean;
  onWater: boolean;
  /** Optional height the void fall budget is measured from after leaving a ride; outlives a knock. */
  fallFromY?: number;
  knockTime: number;
  /** Speed the current knock decays towards, m/s. */
  knockFloor: number;
  invulnTime: number;
  /** Speed-class multiplier on top speed. */
  speedScale: number;
  /** Per-class compensation, see setClass(). */
  cls: ClassMods;
  assist: boolean;
  /** Free-form numeric state owned by stage B move modules. */
  ext: Record<string, number>;

  // ---- added with the spec v1 retune; all optional for states built elsewhere
  /** Every running boost, strongest first. */
  boosts?: BoostTimer[];
  /** Acceleration (m/s^2) that carries the kart to boost speed, and seconds left of it. */
  boostRamp?: number;
  boostRampLeft?: number;
  /** Deceleration (m/s^2) back down after a boost; 0 = default. */
  boostDecay?: number;
  /** Inside the fast-charge zone (with hysteresis). */
  fastCharge?: boolean;
  /** Accumulated throttle hold during countdown, seconds. Shown through `launchCharge` while held. */
  launchHold?: number;
  /** 1 while flying off an authored ramp, where air tricks are allowed. */
  trickFlight?: number;
  /** Boost seconds the pending trick pays. */
  trickPay?: number;
  /** Heading change (rad) still owed by sideways air tricks. */
  trickKick?: number;
  /** Gravity multiplier of the current flight. */
  flightGravity?: number;
  /** Seconds left to earn the timed recovery boost; `recoverPress` tracks the button. */
  recoverWindow?: number;
  recoverPress?: number;

  prevDrift: boolean;
  prevRecover: boolean;
  stats: KartStats;
}

// ---------------------------------------------------------------- events

export type KartEventType =
  | 'go'
  | 'launch'
  | 'stall'
  | 'hop'
  | 'driftStart'
  | 'chargeLevel'
  | 'driftEnd'
  | 'boostStart'
  | 'boostEnd'
  | 'takeoff'
  | 'land'
  | 'trick'
  | 'coin'
  | 'wall'
  | 'bump'
  | 'surface'
  | 'recoverStart'
  | 'respawn'
  | 'knocked'
  | 'draftStart'
  | 'splash'
  | 'glideStart'
  | 'glideEnd'
  | 'railStart'
  | 'railEnd'
  | 'wallRideStart'
  | 'wallRideEnd';

export interface KartEvent {
  type: KartEventType;
  kart: number;
  tick: number;
  /** Magnitude: impact speed (m/s), boost duration (s), launch quality 0..1, coin count... */
  value: number;
  /** Drift/boost level where relevant, else 0. For `bump`, the other kart id. */
  level: number;
  source: BoostSource;
  pos: Vec3;
}

export interface CoinState {
  id: number;
  x: number;
  y: number;
  z: number;
  /** 0 = available, > 0 seconds until it returns. */
  respawn: number;
}
