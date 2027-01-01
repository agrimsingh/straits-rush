import type { Course } from '../race/course';
import type { Race, Racer, RacerInput } from '../race/types';
import type { HazardSource } from './tactics/hazards';

export interface AiDriver {
  /** Produce this tick's input. The driver may reuse the returned object. */
  drive(race: Race, me: Racer): RacerInput;
  /** Small JSON-friendly snapshot for debug overlays. */
  debug?(): Record<string, unknown>;
}

/** One per race. Owns shared baked data and the pacing director. */
export interface AiTeam {
  /** Create the driver for a racer. Also used when a human finishes or hands over control. */
  driver(race: Race, me: Racer): AiDriver;
  /** Called once per tick before drivers run. */
  update?(race: Race): void;
}

/** Fills in `skill` and `role` on AI entrants that have none. */
export type AiFactory = (race: Race) => AiTeam;

export interface Persona {
  aggression: number;
  risk: number;
  flair: number;
  greed: number;
  patience: number;
  /** Preferred side, -1..1, + = left. */
  bias: number;
}

/** Skill knobs, all 0..1 unless noted. Produced by the driving side from skill and tier. */
export interface SkillProfile {
  /** 0..100. */
  skill: number;
  /** 0 = safe line, 1 = fast line. */
  lineBlend: number;
  /** Lateral noise in metres. */
  noise: number;
  launch: number;
  drift: number;
  maxDrift: 0 | 1 | 2 | 3;
  /** Seconds of drift timing jitter. */
  jitter: number;
  trick: number;
  slipstream: number;
  awareness: number;
  /** Seconds. */
  reaction: number;
  /** Mistakes per 50 s. */
  mistakes: number;
  shortcut: number;
  boostShortcut: number;
  traversal: number;
  minSuccess: number;
  accuracy: number;
  counter: number;
  itemSense: number;
  /** Seconds. */
  maxHold: number;
  /** Seconds of grace per target after a hit. */
  grace: number;
  /** Fraction of legal top speed, never above 1. */
  pace: number;
}

/** What the driving layer tells tactics, and the read-only baked data tactics can query. */
export interface AiNav {
  course: Course;
  /** Preferred offset of the baked fast line on a route. */
  lineOffset(route: number, s: number): number;
  /** Seconds-worth of near-straight road ahead, in metres. */
  straightAhead(route: number, s: number): number;
  /** Expected seconds saved by a branch for this race, or -Infinity if unusable. */
  routeGain(route: number, boosts: number): number;
  /** Probability 0..1 that a driver of this skill completes the branch cleanly. */
  routeSuccess(route: number, skill: number): number;
  /** Next corner apex on the route within `range` metres, or null. */
  nextApex(route: number, s: number, range: number): { s: number; dir: 1 | -1; turn: number } | null;
  /** Baked safe corridor on a route at s: the range of offsets (+ = left) the driver will follow. */
  corridor?(route: number, s: number): { lo: number; hi: number };
  /** Route distance s at which to fire the first boost for a branch; negative means before the split. */
  boostAt?(route: number): number;
  /** Optional obstacles outside the item system (traffic, boats, blockers) for tactics to avoid. */
  hazards?: HazardSource;
}

export interface DriveView {
  /** Route the driver is following. */
  route: number;
  /** Offset the driver wants before tactical adjustment, at the kart's current s. Includes persona spread. */
  preferred: number;
  /** True while the driver must not be disturbed (recovery, jumps, rails, glides, tight entries). */
  busy: boolean;
  boosting: boolean;
  /** Branch chosen by tactics that is still pending or in progress, 0 for main. */
  committed: number;
}

export interface TacticalPlan {
  /**
   * Desired lateral offset on DriveView.route, given at the kart's current s. The driver carries
   * its shift from the baked line along that line: at a point `a` metres ahead it aims for
   * offset + line(s + a) - line(s), clamped to the corridor ahead.
   */
  offset: number;
  /** 0..1: 0 follow preferred, up to 0.5 blends toward `offset`, 0.5 and above follow it fully. Higher urgency moves across faster. */
  urgency: number;
  /** Cap on speed in m/s, Infinity for none. */
  maxSpeed: number;
  /** Branch to take at or before the next split, 0 to stay on main. */
  route: number;
  useItem: boolean;
  itemAim: -1 | 0 | 1;
}

/** Per-racer tactics. `decide` runs every tick; implementations throttle internally. */
export interface Tactics {
  decide(race: Race, me: Racer, view: DriveView, skill: SkillProfile): TacticalPlan;
  debug?(): Record<string, unknown>;
}

/** Pacing adjustment in skill points (about 0.25% pace each is the intended scale). */
export interface TacticsTeam {
  update(race: Race): void;
  create(race: Race, me: Racer, persona: Persona): Tactics;
  /** Change to the racer's pace the director wants, in percent (-4..+1.5). */
  paceAdjust(racer: number): number;
}
