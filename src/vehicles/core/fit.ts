/**
 * Shared fit for every kart and racer. Kart-local metres: origin on the ground under the kart
 * centre, +X = driver's right, +Y up, -Z forward. Asset geometry is authored in this one frame,
 * so a racer mesh and a kart mesh placed at the same origin fit each other.
 */
export type V3 = readonly [number, number, number];

export interface Box3Spec { min: V3; max: V3 }

export const FIT = {
  wheelbase: 1.25,
  trackWidth: 1.2,
  /** Nominal tyre. Karts may vary radius by about 0.03 and keep the contact patch near here. */
  wheelRadius: 0.24,
  /** Point where the racer's weight meets the cushion. */
  seat: [0, 0.3, 0.15] as V3,
  /** Centre of the steering wheel and its grip radius. */
  wheelCenter: [0, 0.62, -0.25] as V3,
  wheelGripRadius: 0.17,
  /**
   * Steering column axis (unit), pointing from the wheel back toward the driver.
   * Positive steer (left) rotates the wheel counter-clockwise seen by the driver,
   * i.e. a positive rotation about this axis.
   */
  wheelAxis: [0, 0.5, 0.8660254] as V3,
  /** Maximum steering wheel rotation either way, radians. */
  wheelMaxTurn: 0.85,
  /** Grip centres at neutral steer. */
  gripL: [-0.17, 0.62, -0.25] as V3,
  gripR: [0.17, 0.62, -0.25] as V3,
  /** Nothing on a racer rises above this height. */
  maxRacerY: 1.4,

  /**
   * Volumes kart bodywork must leave empty (seat cushion and steering wheel excepted).
   * Racers stay inside them in the driving pose, tails excepted.
   */
  clearance: {
    /** Hips and thighs. */
    tub: { min: [-0.3, 0.3, -0.36], max: [0.3, 0.52, 0.36] } as Box3Spec,
    /** Shins and feet; may be roofed over above y = 0.42 ahead of z = -0.42. */
    footwell: { min: [-0.22, 0.16, -0.8], max: [0.22, 0.42, -0.36] } as Box3Spec,
    /** Torso, elbows and head. */
    upper: { min: [-0.42, 0.52, -0.45], max: [0.42, 1.45, 0.5] } as Box3Spec,
  },
  /** Seat back: its front face runs roughly from `low` to `high`. */
  seatBack: { low: [0, 0.34, 0.33] as V3, high: [0, 0.8, 0.42] as V3 },
  /**
   * Tails pass over or around the seat back and rest along this path. Kart decks stay below
   * `floorY` within |x| < halfWidth behind z = 0.5. Only a roll hoop may cross above `hoopY`.
   */
  tailChannel: { halfWidth: 0.15, floorY: 0.5, startZ: 0.45, hoopY: 0.85 },
  /** Opening every seat back leaves for tails: |x| < halfWidth, y between low and high. */
  tailPort: { halfWidth: 0.12, low: 0.32, high: 0.56 },
  /** Suggested tail spine from base to tip. */
  tailPath: [[0, 0.39, 0.28], [0, 0.45, 0.44], [0, 0.58, 0.64], [0, 0.58, 0.8], [0, 0.56, 1.0], [0, 0.56, 1.18]] as readonly V3[],

  /** Glider pods sit beside the tail channel. */
  gliderMountL: [-0.28, 0.5, 0.7] as V3,
  gliderMountR: [0.28, 0.5, 0.7] as V3,
  gliderSpan: 3.0,
  gliderDeployS: 0.25,
  /** Defaults used when a kart does not override them. Order: FL, FR, RL, RR. */
  liftPoints: [[-0.45, 0.55, -0.6], [0.45, 0.55, -0.6], [-0.45, 0.6, 0.75], [0.45, 0.6, 0.75]] as readonly V3[],
};

export type BoneName =
  | 'root' | 'hips' | 'spine' | 'chest' | 'neck' | 'head'
  | 'clavicleL' | 'upperArmL' | 'foreArmL' | 'handL'
  | 'clavicleR' | 'upperArmR' | 'foreArmR' | 'handR'
  | 'thighL' | 'shinL' | 'footL'
  | 'thighR' | 'shinR' | 'footR';

export interface BoneSpec { name: BoneName; parent: BoneName | null; pos: V3 }

const side = (s: 'L' | 'R', k: number): BoneSpec[] => {
  const f = (x: number, y: number, z: number): V3 => [x * k, y, z];
  return [
    { name: `clavicle${s}`, parent: 'chest', pos: f(0.05, 0.78, 0.18) },
    { name: `upperArm${s}`, parent: `clavicle${s}`, pos: f(0.185, 0.77, 0.18) },
    { name: `foreArm${s}`, parent: `upperArm${s}`, pos: f(0.263, 0.5567, 0.0534) },
    { name: `hand${s}`, parent: `foreArm${s}`, pos: f(0.192, 0.582, -0.19) },
    { name: `thigh${s}`, parent: 'hips', pos: f(0.1, 0.39, 0.14) },
    { name: `shin${s}`, parent: `thigh${s}`, pos: f(0.1468, 0.4482, -0.253) },
    { name: `foot${s}`, parent: `shin${s}`, pos: f(0.13, 0.25, -0.6) },
  ];
};

/**
 * The shared skeleton in its bind pose, which is the neutral driving pose.
 * Every bind rotation is identity: in the bind pose each bone's axes equal the kart axes.
 * Author racer geometry in these kart-local coordinates. `hand*` bones sit at the wrist;
 * the palm closes around FIT.gripL / FIT.gripR. Toes end near (±0.13, 0.33, -0.76).
 * The skull centre is near (0, 1.0, 0.15).
 */
export const SKELETON: readonly BoneSpec[] = [
  { name: 'root', parent: null, pos: FIT.seat },
  { name: 'hips', parent: 'root', pos: [0, 0.4, 0.16] },
  { name: 'spine', parent: 'hips', pos: [0, 0.53, 0.2] },
  { name: 'chest', parent: 'spine', pos: [0, 0.67, 0.21] },
  { name: 'neck', parent: 'chest', pos: [0, 0.82, 0.19] },
  { name: 'head', parent: 'neck', pos: [0, 0.91, 0.17] },
  ...side('L', -1),
  ...side('R', 1),
];

export const BONE_POS = Object.fromEntries(SKELETON.map((b) => [b.name, b.pos])) as Record<BoneName, V3>;
