/**
 * Contract between the vehicle runtime and the models that plug into it.
 * Register a kart with `src/vehicles/karts/<id>/kart.model.ts` and a racer with
 * `src/vehicles/racers/<id>/racer.model.ts`, each default-exporting its definition
 * (or an array of them).
 */
import type * as THREE from 'three';
import type { AssetLoader, EnvState, MaterialService, QualitySettings } from '../../core/world-types';
import type { KartState, MoveMode } from '../../sim/types';
import type { TimedSimEvent } from '../../sim/events';
import type { KartInfo, Livery, RacerInfo } from './catalog';
import type { BoneName, V3 } from './fit';

export type Lod = 0 | 1 | 2;

/** Budget guide for kart + racer together. */
export const LOD_BUDGET = {
  triangles: [54000, 13000, 3200],
  drawCalls: [12, 5, 3],
  /** Distance in metres at which LOD 1 and LOD 2 begin. */
  distances: [14, 40],
} as const;

/** What models may use while building. Works in the game and in the private preview studio. */
export interface VehicleEnv {
  renderer: THREE.WebGLRenderer | null;
  assets: AssetLoader;
  materials?: MaterialService;
  quality: QualitySettings;
  env: EnvState;
  /** True inside the private preview studio. */
  studio: boolean;
}

export type RacerEmote = 'none' | 'select' | 'cheer' | 'win' | 'lose' | 'hit' | 'trick' | 'throw' | 'throwBack' | 'boost';

/** Smoothed presentation state for one vehicle. One instance per vehicle, mutated each frame. */
export interface DriveState {
  /** Stable per-vehicle seed for variation. */
  seed: number;
  /** True for the camera-followed vehicle. */
  focus: boolean;
  time: number;
  /** Forward m/s. */
  speed: number;
  /** speed / nominal top speed, may exceed 1. */
  speed01: number;
  /** Forward acceleration m/s², smoothed. */
  accel: number;
  /** -1..1, + = left. */
  steer: number;
  /** Steering wheel rotation in radians, + = left. */
  wheelTurn: number;
  /** -1..1 body lean tendency, + = into a left turn. */
  lean: number;
  /** Accumulated wheel rotation in radians; increases going forward. */
  wheelSpin: number;
  throttle: number;
  brake: number;
  mode: MoveMode;
  airborne: boolean;
  /** 0..1 eased weights. */
  air: number;
  glide: number;
  water: number;
  rail: number;
  drift: number;
  boost: number;
  /** +1 left, -1 right, 0 none. Holds its last value while `drift` fades. */
  driftDir: number;
  driftLevel: number;
  /** Vertical chassis offset from suspension in metres, and chassis pitch/roll in radians. */
  heave: number;
  /** + = nose up (rotation.x). */
  pitch: number;
  /** + = right side up, i.e. leaning left (rotation.z). */
  roll: number;
  /** Downward push 0..1 decaying after a landing. */
  impact: number;
  /** 0..1 while a hit reaction plays. */
  hit: number;
  /** Current emote and seconds since it began. */
  emote: RacerEmote;
  emoteTime: number;
  /** 0..1 idle weight (stationary). */
  idle: number;
  /** 0..1 night. */
  night: number;
  /** True while held in the countdown. */
  waiting: boolean;
  /** Head look hint: yaw in radians, + = left, relative to the kart. */
  look: number;
  /** Current LOD of the vehicle; absent means 0. */
  lod?: Lod;
  /** Underlying sim state when driven by a race. */
  kart: KartState | null;
}

export interface KartAnchors {
  /** Exhaust outlets; flames travel toward +Z. */
  exhausts: V3[];
  /** Tyre contact patches FL, FR, RL, RR. */
  wheels: [V3, V3, V3, V3];
  wheelRadius: number;
  liftPoints: V3[];
  headlights: V3[];
  taillights: V3[];
  /** Wing tips of the deployed glider, L and R. */
  gliderTips?: [V3, V3];
}

export interface BuildOpts {
  livery: Livery;
  number: number;
  /** Best LOD this instance will need. Builders may skip heavier LODs. */
  minLod: Lod;
  /** A background racer on a constrained quality tier: use lighter textures and shading. */
  rival?: boolean;
  /** The kart the camera follows at the start of a race: may spend more on high tiers. */
  hero?: boolean;
  seed: number;
  kart: KartInfo;
  racer: RacerInfo | null;
}

export interface ModelInstance {
  object: THREE.Object3D;
  setLod(lod: Lod): void;
  update?(dt: number, s: DriveState): void;
  /** Release per-instance resources only. Mark shared geometry and materials userData.shared. */
  dispose?(): void;
}

export interface KartInstance extends ModelInstance {
  /** Repaint in place. */
  setLivery?(l: Livery): void;
  anchors: KartAnchors;
  /**
   * Node the racer is parented to. Its origin coincides with the kart origin at rest and it
   * follows chassis heave, pitch and roll. If omitted the racer rides on `object`.
   */
  seat?: THREE.Object3D;
}

export interface KartModelDef {
  id: string;
  build(env: VehicleEnv, opts: BuildOpts): KartInstance | Promise<KartInstance>;
  /** A low-detail build that also carries the full-detail materials. */
  sample?(env: VehicleEnv, opts: BuildOpts): Promise<KartInstance>;
}

/** A live shared skeleton. */
export interface Rig {
  /** Add this to the racer's object. Positioned in the kart frame. */
  root: THREE.Bone;
  bones: Record<BoneName, THREE.Bone>;
  /** Standard bones first in SKELETON order, then extras. */
  list: THREE.Bone[];
  extra: Record<string, THREE.Bone>;
  /** Bind positions in kart space, keyed by bone name. */
  bind: Record<string, THREE.Vector3>;
  skeleton: THREE.Skeleton;
}

/** Per-racer tuning of the shared animation. */
export interface MotionStyle {
  /** Multiplier on overall amplitude. */
  energy?: number;
  /** Multiplier on reaction speed; heavy characters below 1. */
  tempo?: number;
  /** Extra forward torso pitch in radians. */
  hunch?: number;
  /** How far the head turns. */
  headTurn?: number;
  /** Named gesture variants understood by the animator, e.g. { cheer: 'fistPump' }. */
  gestures?: Partial<Record<RacerEmote, string>>;
  /** 'wide-mount': chassis-like torso with limited spine motion. */
  kind?: 'biped' | 'rigid' | 'wide';
}

export interface RacerInstance extends ModelInstance {
  rig: Rig;
  style?: MotionStyle;
  /** Called after the shared animator has posed the standard bones. Drive extra bones here
   *  and optionally layer offsets on standard bones. */
  postAnimate?(dt: number, s: DriveState): void;
  /** Set true to bypass the shared animator entirely. */
  customAnimation?: boolean;
  /** Portrait framing hint in kart space. */
  portrait?: { target: V3; distance?: number };
}

export interface RacerModelDef {
  id: string;
  build(env: VehicleEnv, opts: BuildOpts): RacerInstance | Promise<RacerInstance>;
}

export interface Animator {
  update(dt: number, s: DriveState): void;
}

/** One assembled kart + racer in the world. */
export interface VehicleView {
  id: number;
  racerId: string;
  kartId: string;
  /** World-placed root at the contact point, including drift yaw and reaction motion. */
  root: THREE.Group;
  state: DriveState;
  anchors: KartAnchors;
  livery: Livery;
  lod: Lod;
  /** Extra offset other systems (recovery) may apply. Owned by whoever sets `carried`. */
  carry: { active: boolean; lift: number; sway: number };
  /** World position of a kart-local point. */
  toWorld(p: V3 | THREE.Vector3Like, out: THREE.Vector3): THREE.Vector3;
  trigger(emote: RacerEmote, duration?: number): void;
  setLod(lod: Lod | null): void;
  dispose(): void;
}

export interface CreateVehicleOpts {
  racerId?: string | null;
  kartId?: string;
  livery?: Partial<Livery>;
  /** Use the kart's own paint. */
  stockPaint?: boolean;
  minLod?: Lod;
  rival?: boolean;
  hero?: boolean;
  seed?: number;
}

/** `ctx.services.get('vehicles')` */
export interface VehicleService {
  /** Views indexed by sim kart id. */
  readonly views: readonly VehicleView[];
  get(kart: number): VehicleView | undefined;
  /** Build a free-standing vehicle, e.g. for a menu. */
  create(opts: CreateVehicleOpts): Promise<VehicleView>;
  /** Step a free-standing vehicle. */
  tick(v: VehicleView, dt: number): void;
  available(): { racers: string[]; karts: string[] };
  /** Group of racers that mostly share shaders. */
  family?(racerId: string): string;
  /** A cheaper build whose meshes also carry the materials of the full-detail kart, for compiling shaders. */
  sample?(opts: CreateVehicleOpts): Promise<VehicleView>;
}

export type VehicleEvent = TimedSimEvent;

declare module '../../core/world-types' {
  interface ServiceMap { vehicles: VehicleService }
}
