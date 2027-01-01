/**
 * Public contract of the 'crowds' service. Type-only dependencies, safe to import anywhere.
 *
 *   const crowds = ctx.services.get<CrowdsService>('crowds'); // may be absent
 *
 * Positions are metres at foot level. Headings follow the shared convention:
 * 0 faces -Z, positive turns left (counter-clockwise seen from above).
 * Anything here only grows additively.
 */
import type { Object3D } from 'three';
import type { Vec3 } from '../../core/math';
import type { Ring } from '../../core/geo';
import type { CrowdStandIn, SimPerson } from './shared/standin';

export type CrowdRelease = () => void;

/** Standing poses. */
export const CROWD_STANDING_POSES = [
  'stand', 'queue', 'wait', 'phone', 'photo', 'selfie', 'look', 'lean', 'talk', 'work', 'cheer', 'clap', 'pray', 'browse', 'hold', 'watch',
] as const;
/** Seated poses; `seatHeight` applies. `drink` is seated when `seatHeight` is given, otherwise standing. */
export const CROWD_SEATED_POSES = ['sit', 'eat', 'drink', 'sitphone', 'kneel', 'sitCheer'] as const;
export const CROWD_POSES = [...CROWD_STANDING_POSES, ...CROWD_SEATED_POSES] as const;
export type CrowdPose = (typeof CROWD_POSES)[number] | (string & {});

export const CROWD_STYLES = [
  'mixed', 'commuter', 'office', 'tourist', 'hawker', 'shopper', 'worship', 'spectator', 'nightlife',
  'family', 'seniors', 'jogger', 'staff', 'visitor',
] as const;
export type CrowdStyle = (typeof CROWD_STYLES)[number] | (string & {});

export interface CrowdSpot {
  /** Floor point under the person. For seated poses this is the floor directly below the hips. */
  pos: Vec3;
  heading: number;
  /** Default depends on the group's style. Unknown values become a relaxed stand. */
  pose?: CrowdPose;
  /** Seat surface above `pos.y`, metres. Default 0.45 for seated poses. */
  seatHeight?: number;
  /** Overrides the group's style for this one person (e.g. 'staff' behind a counter). */
  style?: CrowdStyle;
  /** Fill this spot whenever anybody in the group is shown, even at reduced density. */
  pinned?: boolean;
}

export interface CrowdPath {
  /** Centreline at floor level, in travel direction. */
  points: readonly Vec3[];
  /** Walkable width in metres. Default 2 (escalators 1). */
  width?: number;
  /** The last point connects back to the first. */
  loop?: boolean;
  /** People use the path in both directions. Default false. */
  both?: boolean;
  /** m/s. Walking and running: mean pace. Escalators: belt speed (default 0.5). */
  speed?: number;
  kind?: 'walk' | 'stairs' | 'escalator' | 'run';
  /** Relative share of the group's walkers. Default proportional to length. */
  weight?: number;
  /** Open paths recycle and fade people at both ends unless this is false, in which case they turn around. */
  recycle?: boolean;
}

export interface CrowdArea {
  ring: Ring;
  y: number;
  holes?: readonly Ring[];
  /** 0..1 share of people in this area who stroll rather than linger. Default by style. */
  roam?: number;
  /** Pose for those lingering. */
  pose?: CrowdPose;
  /** Facing for those lingering, e.g. toward a stage. */
  heading?: number;
}

/** Lighting for people placed indoors. Same meaning as the render kernel's per-fragment controls. */
export interface CrowdLighting {
  /** 0..1 enclosure. 1 blocks sun and outdoor ambient. */
  indoor?: number;
  /** 0..1 share of outdoor ambient reaching an open-sided hall. */
  skyVis?: number;
  /** Linear RGB diffuse irradiance, about 1–2 for a bright interior. */
  irradiance?: readonly [number, number, number];
}

export interface CrowdGroup {
  /** Unique across the game; prefix with your team. Placing an existing id replaces that group. */
  id: string;
  /** Owning team name. */
  owner: string;
  /** Nominal people at medium quality. Scaled by the quality tier. 0 is allowed. */
  count: number;
  style?: CrowdStyle;
  /** No rain, umbrellas or wetness. */
  indoor?: boolean;
  spots?: readonly CrowdSpot[];
  paths?: readonly CrowdPath[];
  areas?: readonly CrowdArea[];
  seed?: number;
  /** Activation distance in metres from the nearest edge of the group to the focus. Default 120. */
  radius?: number;
  /** When set, all coordinates and headings of the group are local to this (possibly moving) object. */
  parent?: Object3D;
  /** Indoor light. Defaults to a neutral fill when `indoor` is true. */
  lighting?: CrowdLighting;
  /** Keep people reacting to time of day and weather on the way ambient crowds do. Default false. */
  ambient?: boolean;
  /** Ignore quality scaling, for a few essential figures. The global cap still applies. */
  fixedCount?: boolean;
  /** Show this group during races too. By default only outdoor non-commuter groups survive a race, outside the corridor. */
  inRaces?: boolean;
}

export interface CrowdHandle {
  /** Change the nominal count. People fade in or out. */
  setCount(n: number): void;
  /** Idempotent. */
  release(): void;
  /** People currently simulated for this group. */
  readonly active?: number;
  /** Hide and freeze the group without losing it. */
  setVisible?(on: boolean): void;
}

export interface CrowdZone { ring: Ring; minY?: number; maxY?: number }

export interface CrowdPerson { pos: Vec3; heading: number; speed: number; pose: string; group: string | null }

export interface CrowdStats { simulated: number; visible: number; groups: number; draws: number; triangles: number; cpuMs: number }

export interface CrowdsService {
  place(g: CrowdGroup): CrowdHandle;
  /** Keeps ambient street crowds out of a zone. Placed groups are unaffected. Release is idempotent. */
  suppress(id: string, zone: CrowdZone): CrowdRelease;
  /** People per 100 m² within radius `r` of (x, z), across ambient and placed crowds, on all levels. */
  densityAt(x: number, z: number, r: number): number;
  /** Same as densityAt but limited to a height band. */
  densityIn?(x: number, y: number, z: number, r: number, band?: number): number;
  /** Nearest people in world space, closest first. Allocates; call sparingly. */
  near?(x: number, y: number, z: number, r: number, max?: number): CrowdPerson[];
  /** Move global ambient density, 1 = normal. */
  setAmbientScale?(scale: number): void;
  stats?(): CrowdStats;
  /** @internal Lets another system draw people in place of some of these. */
  standIn?(s: CrowdStandIn | null): void;
  /** @internal Everyone simulated now. */
  everyone?(): SimPerson[];
}

/** Emitted on ctx.events. */
export interface CrowdEvents {
  /** Someone stepped aside for the player's kart. At most a few per second. */
  'crowds:avoid': { pos: Vec3; strength: number };
  'crowds:cheer': { pos: Vec3; count: number };
}
