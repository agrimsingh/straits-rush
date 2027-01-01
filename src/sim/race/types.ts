// Types shared by race flow, AI and items. This file imports implementations only as types.
import type { ItemLoadout, ItemRules, ItemSystem } from '../items/types';
import type { AiFactory } from '../ai/types';
import type { KartController, SimApi } from '../sim';
import type { InputFrame, KartState as EngineKart } from '../types';
import type { Course, CourseLoc } from './course';
import type { FlowRules } from './flow/flow';
import type { KartInput, KartSession, KartState, Pose, Vec3 } from './kart';

export type SpeedClassId = 'relaxed' | 'casual' | 'standard' | 'expert';
/** AI difficulty. Defaults to the tier named like the speed class. */
export type TierId = SpeedClassId;
export type ModeId = 'open_heat' | 'island_series' | 'clock_run' | 'lepak_cruise' | 'last_train';

export interface SpeedClass {
  id: SpeedClassId;
  name: string;
  /** Multiplier on standard top speed. */
  scale: number;
  /** Multiplier on the excess of boost multipliers (mult - 1). */
  boostGain: number;
  /** 1..4, slowest first. */
  pips?: number;
  /** Expected race length relative to standard. */
  timeScale?: number;
  assistSuggested?: boolean;
}

/** Driver intent for one tick. */
export interface RacerInput extends KartInput {
  /** Item direction: -1 back, +1 forward, 0 or missing = the item's default. Falls back to `pitch` off gliders. */
  itemAim?: -1 | 0 | 1;
  /** Fraction of legal top speed allowed this tick, 0..1. */
  paceCap?: number;
  /** Fraction of boosted top speed allowed while a boost runs, 0..1. Missing means uncapped. */
  boostCap?: number;
}

export type Controller = 'human' | 'ai';

export interface RaceAssists {
  /** Use held items on simple rules after 1.5 s. Manual use takes over. */
  autoItems?: boolean;
  /** Double the launch-boost window and never stall. */
  wideStart?: boolean;
}

export interface Entrant {
  /** Roster racer id. */
  character: string;
  /** Roster kart id. */
  kart: string;
  controller: Controller;
  /** AI skill 0..100. Assigned from the tier when missing. */
  skill?: number;
  /** Slot in the field for persistent pacing roles, opaque to race flow. */
  role?: string;
  /** Starting coins. */
  coins?: number;
  /** Treat an AI-driven kart as human for pacing tests. */
  proxyHuman?: boolean;
  /** Caller-chosen stable id, such as a cup member. */
  member?: string;
  /** Overrides `RaceConfig.assists` for this racer. */
  assists?: RaceAssists;
}

export interface Racer {
  /** Array index and kart id. Index 0 starts on pole. */
  id: number;
  entrant: Entrant;
  name: string;
  /** Gameplay view of the kart. */
  kart: KartState;
  /** Underlying engine kart. */
  body: EngineKart;
  loc: CourseLoc;
  /** Total distance covered since the start line, metres. Negative on the grid. */
  dist: number;
  /** Laps completed. */
  lapsDone: number;
  /** 1-based lap, or sector on point-to-point, for display. */
  lap: number;
  /** 1-based race position. */
  place: number;
  /** Seconds behind the leader. */
  gap: number;
  wrongWay: boolean;
  /** +1 turn left, -1 turn right while wrong way. */
  wrongWayTurn: -1 | 0 | 1;
  finished: boolean;
  /** Eliminated from play. */
  out: boolean;
  /** Seconds after GO. */
  finishTime: number;
  lapTimes: number[];
  input: RacerInput;
  /** Debounced place for the HUD. */
  shownPlace?: number;
  /** Seconds after GO at each checkpoint since the start. */
  splits?: number[];
  /** Progress is being withheld after a skipped checkpoint. */
  missed?: boolean;
}

export type RacePhase = 'countdown' | 'racing' | 'finished' | 'done';

export type RaceEventType =
  | 'countdown' // value 3, 2, 1
  | 'go'
  | 'lap' // value = new lap or sector, 1-based
  | 'finalLap'
  | 'checkpoint' // value = checkpoint index
  | 'overtake' // target = racer passed, value = new place
  | 'wrongWay'
  | 'wrongWayEnd'
  | 'finished' // value = place
  | 'eliminated'
  | 'routeEnter' // value = route index
  | 'routeExit'
  | 'resultsReady'
  | 'gate' // value = index into config.gates, target = 1-based arrival order
  | 'finalCue' // once per race: first racer in `humanIds`, or the leader, reached the final segment
  | 'missedCheckpoint';

export interface RaceEvent {
  type: RaceEventType;
  tick: number;
  /** Racer id, -1 for global events. */
  racer: number;
  value: number;
  target: number;
  pos: Vec3;
}

export interface RaceResultRow {
  place: number;
  racer: number;
  character: string;
  kart: string;
  name: string;
  controller: Controller;
  /** Seconds. Estimated when `estimated`. */
  time: number;
  estimated: boolean;
  bestLap: number;
  lapTimes: number[];
  points: number;
  member?: string;
  out?: boolean;
}

export interface RaceResult {
  courseId: string;
  classId: SpeedClassId;
  mode: ModeId;
  rows: RaceResultRow[];
}

export interface ItemConfig {
  enabled: boolean;
  rules?: Partial<ItemRules>;
  /** Items given at the start to every racer. */
  loadout?: ItemLoadout;
}

/** Hooks a mode can attach to a race. */
export interface RaceHooks {
  /** Called once after the race is built. */
  init?(race: Race): void;
  /** Called after each tick. */
  afterStep?(race: Race): void;
  /** Called after places are recomputed; may reorder finished handling etc. */
  onFinish?(race: Race, racer: Racer): void;
  /** `index` is the checkpoint within the lap, `passed` the count since GO, `at` interpolated seconds. */
  onCheckpoint?(race: Race, racer: Racer, index: number, passed: number, at: number): void;
  /** Entered segment `lap` (1-based). */
  onLap?(race: Race, racer: Racer, lap: number, at: number): void;
  /** Crossed config.gates[gate], called in arrival order (1-based). */
  onGate?(race: Race, racer: Racer, gate: number, arrival: number, at: number): void;
  /** Custom ranking of two live racers; 0 falls through. */
  compare?(race: Race, a: Racer, b: Racer): number;
  /** true ends the race, false holds it open, undefined uses the default. */
  shouldEnd?(race: Race): boolean | undefined;
  respawn?(race: Race, racer: Racer, proposed: Pose): Pose | undefined;
  onResults?(race: Race, result: RaceResult): void;
  /** Control an eliminated kart. Returning true lets it drive this tick. */
  driveOut?(race: Race, racer: Racer, input: InputFrame): boolean;
  /** Keep an eliminated kart visible (`kart.ext.race.out` stays false). */
  showOut?(race: Race, racer: Racer): boolean;
  /** Swallow this racer's item press. */
  holdItem?(race: Race, racer: Racer): boolean;
}

/** Partial switches for modes; see FlowRules in flow/flow.ts. */
export type RaceRules = Partial<FlowRules>;

export interface RaceConfig {
  course: Course;
  seed?: number;
  mode?: ModeId;
  classId?: SpeedClassId;
  tier?: TierId;
  laps?: number;
  /** In grid order, pole first. Default: 12 AI. */
  entrants?: Entrant[];
  /** Seconds. Default 3. */
  countdown?: number;
  items?: Partial<ItemConfig>;
  /** Subtle AI pacing. Default true. */
  pacing?: boolean;
  ai?: AiFactory;
  /** Engine controller override for standalone races. */
  controller?: KartController;
  /** Seconds of extra hold before 3-2-1. */
  settle?: number;
  /** Seconds after the last human finishes before results. Infinity waits for everyone. */
  finishGrace?: number;
  /** Force the end after this many seconds. */
  timeLimit?: number;
  /** Assists for human racers. */
  assists?: RaceAssists;
  coinRespawn?: boolean;
  /** personal (default): each racer has its own coins. shared: first come, first served. */
  coinMode?: 'personal' | 'shared';
  /** Use identical neutral stats for all racers. */
  equalStats?: boolean;
  applyStartCoins?: boolean;
  hooks?: RaceHooks;
  /** Seconds other humans get after the first finishes. Default 30. */
  stragglerLimit?: number;
  rules?: RaceRules;
  /** One-shot gates at race distances. */
  gates?: number[];
}

/** Read-mostly race state. AI and items read it; only race flow mutates race fields. */
export interface Race {
  config: RaceConfig;
  course: Course;
  seed: number;
  mode: ModeId;
  speedClass: SpeedClass;
  tier: TierId;
  /** Top speed of this class for a neutral kart without coins. */
  topSpeed: number;
  session: KartSession;
  /** Engine simulation this race runs in. */
  sim: SimApi;
  racers: Racer[];
  /** Racer ids in place order, leader first. */
  order: number[];
  items: ItemSystem;
  phase: RacePhase;
  tick: number;
  /** Seconds since GO (negative during countdown). */
  time: number;
  laps: number;
  /** Laps, or sectors on point-to-point. */
  segments: number;
  totalDist: number;
  events: RaceEvent[];
  result: RaceResult | null;
  /** True during the settle before 3. */
  settling?: boolean;
  /** Count showing now, 0 outside the count. */
  count?: number;
  finalCueBy?: number;
  /** Seconds left for remaining humans, -1 when inactive. */
  stragglerLeft?: number;
  /** HUD state in knockout races, the same object as `sim.services.hud.knockout`. */
  readonly knockout?: { cutoff: number; leg: number; legs: number; seatsLeft?: number; timeToGate?: number };
  /** Seconds until a mode's nearer deadline for this racer, so AI spend items before it. */
  deadline?: (racer: Racer) => number;
}

