/**
 * Kart simulation data contracts. Everything stateful is plain JSON-serializable data.
 *
 * Sign conventions (fixed, rely on them):
 *  - heading: radians, 0 faces -Z, positive turns LEFT (three.js rotation.y).
 *  - steer, drift direction, yawRate, curvature, lateral offset: positive = driver's LEFT everywhere.
 *  - speeds in m/s, distances in metres, times in seconds.
 */
import type { Vec3 } from '../core/math';

export const SIM_HZ = 120;
export const SIM_DT = 1 / SIM_HZ;
export const MAX_KARTS = 12;
export const MAX_COINS = 20;
export const STEER_LEFT = 1;
export const STEER_RIGHT = -1;

/** One tick of driver intent. Humans, AI and replays all produce this. */
export interface InputFrame {
  /** 0..1 */
  throttle: number;
  /** 0..1, brake / reverse. */
  brake: number;
  /** -1 (right) .. +1 (left). */
  steer: number;
  /** -1 (pull back / nose up) .. +1 (push forward / nose down); used in air, gliding and for aiming items. */
  pitch: number;
  /** Hop / drift / trick button held. */
  drift: boolean;
  /** Item button held. */
  item: boolean;
  /** -1 aim backward, 0 default, +1 aim forward. */
  itemAim?: -1 | 0 | 1;
  lookBack: boolean;
  /** Manual respawn request. */
  respawn: boolean;
}
export const emptyInput = (): InputFrame => ({ throttle: 0, brake: 0, steer: 0, pitch: 0, drift: false, item: false, itemAim: 0, lookBack: false, respawn: false });

export type SurfaceType =
  | 'asphalt' | 'concrete' | 'pavement' | 'wood' | 'metal' | 'grass' | 'sand' | 'dirt'
  | 'water' | 'ice' | 'boost' | 'glide' | 'void' | (string & {});

/** How the kart is currently moving. */
export type MoveMode = 'ground' | 'air' | 'glide' | 'rail' | 'wall' | 'water' | 'respawn';

/** 0 none, 1..3 escalating charge tiers. */
export type DriftLevel = 0 | 1 | 2 | 3;

export interface DriftState {
  active: boolean;
  /** True between the hop and the drift engaging. */
  hopping: boolean;
  /** +1 left, -1 right, 0 none. */
  dir: -1 | 0 | 1;
  /** Seconds (or charge units, defined by the handling team) accumulated. */
  charge: number;
  level: DriftLevel;
  /** Visual slip angle in radians, positive = nose left of velocity. */
  angle: number;
}

export type BoostSource = 'drift' | 'pad' | 'item' | 'start' | 'trick' | 'slipstream' | 'coins' | 'other';
export interface BoostState {
  /** Seconds remaining; 0 = not boosting. */
  time: number;
  /** Duration of the current boost when granted. */
  duration: number;
  /** 1 = standard boost. */
  power: number;
  source: BoostSource;
  /** Drift level that produced it, if any. */
  level?: DriftLevel;
}

export interface ItemSlot {
  id: string;
  /** Remaining uses, e.g. 3 for a triple. */
  count: number;
  /** Seconds of roulette remaining before it can be used. */
  rolling: number;
}

export type EffectKind =
  | 'invincible' | 'shield' | 'spinout' | 'tumble' | 'shrink' | 'grow' | 'squashed'
  | 'noControl' | 'slow' | 'autopilot' | (string & {});
/** Timed status applied by items, hazards or hooks. The controller honours the standard kinds. */
export interface KartEffect {
  kind: EffectKind;
  /** Seconds remaining. The sim decrements and removes expired effects after postStep. */
  time: number;
  strength?: number;
  /** Item or hazard id that caused it. */
  source?: string;
  byKart?: number;
}

export type HitKind = 'spinout' | 'tumble' | 'squashed' | 'bump' | 'launch' | (string & {});

/** Multipliers recomputed each tick. Reset to neutral before `preStep`; hooks modify them there. */
export interface KartModifiers {
  topSpeed: number;
  accel: number;
  handling: number;
  grip: number;
  /** Scale on off-road slowdown: 1 normal, 0 ignore. */
  offroad: number;
  gravity: number;
  /** false during countdown. */
  canDrive: boolean;
}
export const neutralModifiers = (): KartModifiers => ({ topSpeed: 1, accel: 1, handling: 1, grip: 1, offroad: 1, gravity: 1, canDrive: true });

/** Combined racer + kart stats, normalized around 1.0 unless noted. */
export interface KartStats {
  topSpeed: number;
  accel: number;
  handling: number;
  grip: number;
  weight: number;
  drift: number;
  offroad: number;
  water: number;
  air: number;
}
export const defaultStats = (): KartStats => ({ topSpeed: 1, accel: 1, handling: 1, grip: 1, weight: 1, drift: 1, offroad: 1, water: 1, air: 1 });

/** Race progress, owned by the race hook. */
export interface KartProgress {
  /** Index of the current lap, 0-based. */
  lap: number;
  /** Last checkpoint index passed. */
  checkpoint: number;
  /** Total progress in metres since the start; monotonic metric for ranking. */
  distance: number;
  /** 1-based race position. */
  place: number;
  finished: boolean;
  finishTime: number | null;
  lapTimes: number[];
  wrongWay: boolean;
}

export type ControllerKind = 'player' | 'ai' | 'ghost' | 'replay';

export interface KartState {
  /** Index in sim.karts, 0..11. */
  id: number;
  name: string;
  racerId: string;
  kartId: string;
  kind: ControllerKind;
  /** Collision radius (m). */
  radius: number;
  stats: KartStats;

  /** Contact point under the kart centre. */
  pos: Vec3;
  vel: Vec3;
  /** Body heading. */
  heading: number;
  /** Up vector of the kart body (follows ground, walls). */
  up: Vec3;
  /** Signed forward speed along heading, m/s. */
  speed: number;
  /** Current visual steering, -1..1 (+left). */
  steer: number;
  yawRate: number;

  mode: MoveMode;
  airborne: boolean;
  airTime: number;
  surface: SurfaceType;
  /** Off-road factor under the kart, 0..1. */
  offroad: number;
  groundY: number;
  groundNormal: Vec3;

  drift: DriftState;
  boost: BoostState;
  /** Trick performed during this air time. */
  trick: boolean;
  /** Slipstream charge 0..1. */
  slipstream: number;
  /** Id of the rail / wall zone / glide zone in use. */
  attachment: string | null;
  /** Metres along the rail when mode === 'rail'. */
  railS: number;
  /** Seconds remaining in respawn. */
  respawnTime: number;
  stuckTime: number;

  /** Track progress. */
  s: number;
  lateral: number;
  /** Route id: 'main' or a shortcut id. */
  route: string;

  coins: number;
  /** Two item slots; [0] is active. */
  items: [ItemSlot | null, ItemSlot | null];
  /** Item currently held out (dragged / orbiting). */
  heldItem: string | null;
  effects: KartEffect[];
  mods: KartModifiers;
  progress: KartProgress;

  /** Input from the previous tick, for edge detection. */
  prevInput: InputFrame;
  assist: boolean;
  /** Free-form per-team scratch, keyed by team id. Must stay serializable. */
  ext: Record<string, any>;
}

export const hasEffect = (k: KartState, kind: EffectKind) => k.effects.some((e) => e.kind === kind);
export const getEffect = (k: KartState, kind: EffectKind) => k.effects.find((e) => e.kind === kind);

/** Default ids only; owners of the roster may pass any id. */
export const DEFAULT_RACERS = ['mika', 'vela', 'nadia', 'dev', 'lumi', 'kip', 'shufen', 'boro', 'brine', 'kilo'];
export function createKartState(id: number, init: Partial<KartState> = {}): KartState {
  return {
    id, name: `Racer ${id + 1}`, racerId: DEFAULT_RACERS[id % DEFAULT_RACERS.length], kartId: 'quayside', kind: 'ai', radius: 1.0,
    stats: defaultStats(),
    pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, heading: 0, up: { x: 0, y: 1, z: 0 },
    speed: 0, steer: 0, yawRate: 0,
    mode: 'ground', airborne: false, airTime: 0, surface: 'asphalt', offroad: 0, groundY: 0,
    groundNormal: { x: 0, y: 1, z: 0 },
    drift: { active: false, hopping: false, dir: 0, charge: 0, level: 0, angle: 0 },
    boost: { time: 0, duration: 0, power: 1, source: 'other' },
    trick: false, slipstream: 0, attachment: null, railS: 0, respawnTime: 0, stuckTime: 0,
    s: 0, lateral: 0, route: 'main',
    coins: 0, items: [null, null], heldItem: null, effects: [], mods: neutralModifiers(),
    progress: { lap: 0, checkpoint: -1, distance: 0, place: id + 1, finished: false, finishTime: null, lapTimes: [], wrongWay: false },
    prevInput: emptyInput(), assist: false, ext: {},
    ...init,
  };
}

/**
 * Generic thing in the world owned by a hook (item box, projectile, trap, coin, gate...).
 * Renderers find a visual by `type` (see EntityVisual registry); unknown types get a placeholder.
 */
export interface SimEntity {
  id: number;
  type: string;
  pos: Vec3;
  vel: Vec3;
  heading: number;
  radius: number;
  /** Owning kart id or -1. */
  owner: number;
  alive: boolean;
  active: boolean;
  age: number;
  data: Record<string, any>;
}
