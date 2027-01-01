import type { Vec3 } from '../../kart';

/** World point. Without `y` it snaps to the ground and accepts any height. */
/** `height` overrides the vertical tolerance in metres. */
export interface Spot { x: number; y?: number; z: number; radius?: number; height?: number }
export interface StartSpot extends Spot {
  /** Facing when placed. Derived from the first target when absent. */
  heading?: number;
}

export type StuntKind = 'drift' | 'trick' | 'air' | 'rail' | 'wall' | 'glide';

export type ObjectiveDef =
  /** Drive to the goal. `knockPenalty` adds seconds and `maxKnocks` fails the run on hard hits. */
  | { type: 'reach'; goal: Spot; knockPenalty?: number; maxKnocks?: number }
  /** Gather `count` pickups in any order (default all). */
  | { type: 'collect'; points: Spot[]; count?: number }
  /** Pass gates in order. `extend` adds seconds per gate. */
  | { type: 'gates'; gates: Spot[]; extend?: number; requireDrift?: boolean }
  /** Catch a target fleeing along a path at a fixed `speed` in m/s. `profile` gives one speed per path point
   * instead, and the target then pulls away from a rolling start. With `catches` above 1 the target shakes off
   * each earlier catch in a burst covering up to `burst` extra metres, capped near 1.3 times top speed. `share` is
   * the profile's fraction of a reference run and raises that cap on boosted stretches. */
  | { type: 'chase'; path: Spot[]; profile?: number[]; catches?: number; burst?: number; share?: number; speed?: number; lead?: number; radius?: number; racerId?: string; kartId?: string }
  /** Stay within `radius` of a target moving along a path for `hold` seconds, then reach the end of the path
   * before it does. */
  | { type: 'shadow'; path: Spot[]; hold: number; speed?: number; lead?: number; radius?: number; racerId?: string; kartId?: string }
  /** Claim `count` zones by spending `hold` seconds inside each. Every `rival` seconds a rival takes one free zone,
   * or a visible `driver` drives between zones and claims them. */
  | { type: 'claim'; zones: Spot[]; hold: number; count?: number; rival?: number; driver?: ClaimDriver }
  /** Score `target` stunt points, optionally only inside `area`. `line` is a suggested route the HUD follows;
   * `window` is how long a combo survives. */
  | { type: 'stunts'; target: number; area?: Spot; kinds?: StuntKind[]; weights?: Partial<Record<StuntKind, number>>; line?: Spot[]; window?: number };

/** A rival kart in a claim errand. */
export interface ClaimDriver {
  from: Spot;
  /** Cruising speed in m/s. */
  speed: number;
  /** Seconds it needs inside a zone. Defaults to the errand's `hold`. */
  hold?: number;
  /** Waypoints between zones, keyed `"<from>><to>"` with `s` for the starting point. Missing legs are straight. */
  legs?: Record<string, Spot[]>;
  /** Work backward from the last zone toward the first, as on a course. */
  backward?: boolean;
  racerId?: string; kartId?: string;
}

export type ErrandKind = ObjectiveDef['type'];

export interface ErrandDef {
  id: string;
  name: string;
  description?: string;
  district: string;
  /** 1..3 pips. */
  difficulty?: number;
  start: StartSpot;
  /** Seconds allowed (the pass limit). */
  time: number;
  /** Seconds a clean measured run with drift boosts takes. Derives the gold target. */
  par?: number;
  /** Seconds the same run takes without drifting, when known. Keeps gold near it on easy errands. */
  grip?: number;
  /** Gold target: seconds for timed kinds, points for stunts, null to disable. */
  gold?: number | null;
  objective: ObjectiveDef;
  /** Shown on the map before discovery. */
  revealed?: boolean;
  /** Suggested line along the streets, when the targets alone do not describe it. */
  route?: Spot[];
  /** Flavour of the errand, such as 'rail', 'glide', 'water', 'bus' or 'duel'. */
  theme?: string;
  /** Targets were estimated because no measured run exists for this layout. */
  estimated?: boolean;
}

export interface CollectibleDef extends Spot {
  id: string; name: string; district: string;
  /** Where it hides. 'hidden' and 'deck' spots may lie off the carriageway. */
  place?: 'road' | 'hidden' | 'deck';
}

/** A rival cruising a connector road, who accepts a short head-to-head. */
export interface RivalDef {
  id: string;
  name: string;
  district: string;
  /** Loop driven while cruising. */
  patrol: Spot[];
  speed?: number;
  racerId?: string; kartId?: string;
  /** The head-to-head. It has no start marker of its own. */
  duel: ErrandDef;
  /** Harder head-to-head offered once `duel` has been won. */
  rematch?: ErrandDef;
  /** Lay the duel out from where the rival is met. */
  local?: boolean;
}

export interface EntryDef extends Spot {
  trackId: string;
  name: string;
  district?: string;
  /** Where the player is dropped after the race. */
  exit?: StartSpot & { heading?: number };
  aliases?: string[];
}

export interface RoamContent {
  errands?: ErrandDef[];
  collectibles?: CollectibleDef[];
  entries?: EntryDef[];
  rivals?: RivalDef[];
  /** Display names for district ids. */
  districts?: Record<string, string>;
}

export type FullContent = Required<Omit<RoamContent, 'rivals'>> & Pick<RoamContent, 'rivals'>;

export type Grade = 'pass' | 'gold';
export type ErrandStatus = 'countdown' | 'running' | 'passed' | 'failed' | 'quit';
export type FailReason = 'time' | 'escaped' | 'knocks' | 'outclaimed' | 'quit';

export interface ErrandState {
  id: string;
  name: string;
  kind: ErrandKind;
  status: ErrandStatus;
  countdown: number;
  elapsed: number;
  remaining: number;
  limit: number;
  /** Count or points gathered, and what passing needs. */
  progress: number;
  goal: number;
  gold: number | null;
  /** Whether gold is still reachable, or already reached. */
  onGold: boolean;
  knocks: number;
  combo: number;
  /** Next place to drive to. */
  target: Vec3 | null;
  targetDistance: number;
  taken: boolean[];
  /** The opposing kart in a claim errand. */
  rival?: { zone: number; fill: number; claimed: number; pos: Vec3 };
}

export interface ErrandResult { id: string; status: ErrandStatus; grade: Grade | null; reason: FailReason | null; time: number; score: number; first: boolean; improved: boolean; credits: number }

export interface DistrictTotal { id: string; name: string; errands: number; passed: number; gold: number; discovered: number; collectibles: number; collected: number; complete: boolean }

export interface Waypoint { x: number; y?: number; z: number; label?: string; ref?: string }
