// Public contract of the item simulation.
import type { KartEvent, KartMove, Vec3 } from '../race/kart';
import type { Race, RacerInput } from '../race/types';

export type ItemFamily =
  | 'kopi_boost'
  | 'takraw_ball'
  | 'homing_kite'
  | 'durian_trap'
  | 'sky_toll'
  | 'chope_lane'
  | 'showtime'
  | 'guli_tin'
  | 'ice_kacang'
  | 'tow_line';

export type ItemId = ItemFamily | 'kopi_x3' | 'takraw_x3' | 'kite_x3' | 'durian_x3';

export type ItemRole =
  | 'boost'
  | 'straight_projectile'
  | 'homing_projectile'
  | 'trap'
  | 'leader_attack'
  | 'invincibility'
  | 'defense'
  | 'economy'
  | 'area_blast'
  | 'tether';

export type HitTier = 'nudge' | 'spin' | 'crash' | 'slam';

/** Static description of an item. */
export interface ItemDef {
  id: ItemId;
  /** Base item for multi-charge variants. */
  family: ItemFamily;
  name: string;
  role: ItemRole;
  set: 'core' | 'extra';
  hitTier: HitTier | null;
  charges: number;
  color: string;
  /** Longest visible dimension in metres. */
  sizeM?: number;
  description: string;
  /** Default fire direction. */
  aim: 1 | -1;
  /** Trails behind the kart and blocks one hit. */
  guards: boolean;
  /** Typical useful range in metres at standard speed, 0 when not relevant. */
  range: number;
  /** Duration of the effect in seconds, 0 when instant. */
  duration: number;
  /** Rough tactical value in seconds of time gained or dealt. */
  value: number;
}

export interface ItemSlot {
  /** Null when empty. While rolling this already holds the predetermined result. */
  id: ItemId | null;
  charges: number;
  /** Seconds of roll left; 0 = ready. */
  roll: number;
  rollTotal: number;
}

export interface PickupState {
  /** Index into course.pickups. */
  id: number;
  row: number;
  pos: Vec3;
  double: boolean;
  visible: boolean;
  /** Seconds until visible again. */
  respawn: number;
}

export type EntityKind =
  /** Straight rolling projectile. */
  | 'shot'
  /** Homing projectile. */
  | 'seeker'
  | 'trap'
  /** Lobbed blast. */
  | 'blast'
  /** Expanding area after a blast or strike. */
  | 'burst'
  /** Leader attack. */
  | 'hunter'
  /** Link from `pos` to `anchor`. */
  | 'tether';

export type EntityPhase =
  /** Travelling freely. */
  | 'fly'
  /** Following the route toward a target. */
  | 'track'
  /** Steering directly at the target. */
  | 'chase'
  /** Airborne lob; `landing` is where it will land. */
  | 'lob'
  /** At rest. */
  | 'rest'
  /** Warning before a strike or burst; `phaseT` runs 0..1. */
  | 'windup'
  /** The strike or burst itself. */
  | 'strike'
  /** Leaving the scene, harmless. */
  | 'fade';

export interface ItemEntity {
  /** Unique within the race. */
  id: number;
  item: ItemFamily;
  kind: EntityKind;
  phase: EntityPhase;
  owner: number;
  /** Target racer or -1. */
  target: number;
  pos: Vec3;
  vel: Vec3;
  heading: number;
  radius: number;
  /** Seconds alive and total planned life. */
  age: number;
  life: number;
  /** 0..1 progress through the current phase. */
  phaseT: number;
  /** Course coordinates. */
  route: number;
  s: number;
  p: number;
  offset: number;
  /** Predicted impact point for lob and windup, else null. */
  landing: Vec3 | null;
  /** Other end of a tether, else null. */
  anchor: Vec3 | null;
  bounces: number;
  /** For `burst` and `blast` windup: radius of the stronger inner zone, 0 when uniform. */
  inner?: number;
  /** For `blast` windup: radius the burst will reach. */
  reach?: number;
}

export type EffectKind =
  /** Item boost is active. */
  | 'boost'
  /** Invincible and faster. */
  | 'invincible'
  /** Reserved lane / shield. */
  | 'guard'
  /** Recovering from a hit. */
  | 'stunned'
  /** Protected after a hit. */
  | 'protected'
  /** Being pulled by a tether. */
  | 'pulling'
  /** Hooked by someone's tether. */
  | 'hooked';

export interface ItemEffect {
  kind: EffectKind;
  item: ItemFamily | null;
  /** Seconds left and original length. */
  time: number;
  total: number;
  tier: HitTier | null;
  /** Remaining absorptions or other count, 0 when not relevant. */
  count: number;
  /** Other racer involved (tether, attacker) or -1. */
  other: number;
  /** Speed multiplier this effect grants, 1 when none. */
  mult?: number;
}

/** Something threatening this racer, for warnings and defensive play. */
export interface Threat {
  entity: number;
  item: ItemFamily;
  kind: EntityKind | 'kart';
  from: number;
  /** Seconds until expected impact. */
  eta: number;
  distance: number;
  /** Bearing relative to the victim's heading, radians, 0 = ahead, + = left, +/-PI = behind. */
  bearing: number;
}

export interface RacerItems {
  racer: number;
  /** [front, reserve]. */
  slots: [ItemSlot, ItemSlot];
  effects: ItemEffect[];
  /** Item currently trailing behind the kart as a guard. */
  held: ItemFamily | null;
  heldCount: number;
  /** Most urgent first. */
  threats: Threat[];
}

export type ItemEventType =
  | 'pickup' // entity = pickup id, value = number of items granted
  | 'rollStart' // value = slot index
  | 'granted' // roll finished; value = slot index
  | 'slotMoved' // reserve moved to front
  | 'used' // value: +1 forward, -1 backward; target when known
  | 'spawned'
  | 'phase' // entity phase changed; `phase` set
  | 'bounced' // value = bounce count
  | 'hit' // racer = victim, target = attacker, tier set, value = coins lost
  | 'blocked' // racer = defender, target = attacker; item = what was blocked; by = what blocked it
  | 'destroyed' // an entity was broken by another entity or hazard; reason set
  | 'expired'
  | 'lost' // racer lost a held or trailed item
  | 'effectStart'
  | 'effectEnding' // warning that an effect is about to end
  | 'effectEnd'
  | 'threat' // a new threat was raised for racer; target = attacker
  | 'coins'; // value = coins gained from an item

export interface ItemEvent {
  type: ItemEventType;
  tick: number;
  racer: number;
  /** Other racer involved or -1. */
  target: number;
  item: ItemId | null;
  /** Entity id (or pickup id for `pickup`), -1 when none. */
  entity: number;
  pos: Vec3;
  value: number;
  tier?: HitTier;
  effect?: EffectKind;
  phase?: EntityPhase;
  /** For `blocked`: the defending item or 'protected'. */
  by?: ItemFamily | 'protected';
  /** For `destroyed` and `expired`. */
  reason?: 'clash' | 'wall' | 'void' | 'time' | 'cap' | 'targetGone' | 'broken' | 'arrived' | 'absorbed';
}

export interface ItemRules {
  /** Which items may be rolled. */
  allow: ItemId[];
  /** Include extra items. */
  extras: boolean;
  /** Spawn pickups on the course. */
  pickups: boolean;
  /** Use a flat, position-independent table (solo or roam). */
  movementOnly: boolean;
  /** 0 = pure position weighting; 1 = default gap adjustment. */
  gapGain: number;
  /** Multiplies all hit durations. */
  hitScale: number;
  rollTime: number;
  /** Partial overrides of the tuning table (src/sim/items/tuning/tuning.json). */
  tuning?: Record<string, unknown>;
}

export type ItemLoadout = ItemId[];

export interface ItemSystem {
  readonly enabled: boolean;
  readonly pickups: readonly PickupState[];
  readonly entities: readonly ItemEntity[];
  /** Indexed by racer id. */
  readonly racers: readonly RacerItems[];
  /** Events from the latest tick. */
  readonly events: readonly ItemEvent[];
  /** Kart hooks the race adds to every kart step (speed scaling, input filtering). */
  readonly moves: readonly KartMove[];
  /** Odds in place order for one 1..12 column, for tools and debugging. */
  odds(column: number): Partial<Record<ItemId, number>>;
  /** Advance one tick after karts moved. `kartEvents` is this tick's kart event list. */
  step(race: Race, inputs: readonly RacerInput[], kartEvents: KartEvent[]): void;
  /** Put an item in the first free slot without rolling. Returns false when full. */
  give(racer: number, id: ItemId): boolean;
  /** Remove every item and effect from a racer. */
  clear(racer: number): void;
  /** Look up an active effect. */
  effect(racer: number, kind: EffectKind): ItemEffect | undefined;
  /** Whether the front item can be used now. */
  canUse(racer: number): boolean;
  /** Resolved rules in force. */
  readonly rules?: Readonly<ItemRules>;
  /** Odds column 1..12 this racer would roll from now. */
  columnOf?(racer: number): number;
  /** Effective odds this racer would roll from now, after gates, caps and pair rules. */
  oddsFor?(racer: number): Partial<Record<ItemId, number>>;
  /** Racer the front item would target if used now, -1 when none. */
  targetFor?(racer: number, aim?: 1 | -1): number;
}

export type ItemSystemFactory = (race: Race, rules: Partial<ItemRules>) => ItemSystem;
