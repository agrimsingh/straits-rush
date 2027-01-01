/** Interfaces between the traffic system's parts. */
import type * as THREE from 'three';
import type { Vec3 } from '../../../core/math';
import type { FrameInfo, RaceSession, WorldContext } from '../../../core/world-types';
import type { BoatRoute, DrawnVisitor, Release, TrafficEvents, TrafficVehicle } from '../api';
import type { Clearance } from './clearance';

export interface Obstacle { pos: Vec3; vel: Vec3; radius: number }

/** What every part of traffic is told each frame. */
export interface LifeFrame {
  /** World clock seconds. */
  time: number;
  /** Timetable seconds since midnight (weekday). */
  clock: number;
  /** 0 day .. 1 night. */
  night: number;
  /** ~0.5 low, 1 medium, 1.4 high, 2 ultra. */
  scale: number;
  /** True during a race: stay near two thirds of the budget. */
  racing: boolean;
  focus: Vec3;
  /** The player's kart or walker, when in free roam. */
  player: Obstacle | null;
  /** Render-only opacity for a road vehicle; the simulation never reads it. */
  veil?: ((x: number, y: number, z: number, length: number) => number) | null;
}

/** Bumboats, offshore ships and distant planes. Implemented in ../marine. */
export interface MarinePart {
  /** Discovered from `marine/*.part.ts`; pure and cheap. y values are the water surface. */
  routes(waterY: number, ground: (x: number, z: number) => number): BoatRoute[];
  create(ctx: WorldContext, root: THREE.Group, host: MarineHost): Promise<MarineInstance> | MarineInstance;
  createBoat(ctx: WorldContext, detail: 'hero' | 'low'): Promise<THREE.Object3D>;
}
export interface MarineHost {
  routes: BoatRoute[];
  waterY: number;
  seed: number;
}
export interface MarineInstance {
  /** Replace the exclusion volumes (already includes suppress zones). Re-plan or hide affected boats. */
  setClearance(c: Clearance): void;
  /** Called in lateUpdate with the final camera. Motion must be a pure-enough function of time so t=0 is populated. */
  update(f: FrameInfo, life: LifeFrame): void;
  /** Live boats ('boat') and ships ('ship') near a point; all when r is Infinity. ids >= MARINE_ID_BASE. */
  near(x: number, z: number, r: number): TrafficVehicle[];
  stats?(): Record<string, number>;
  dispose(): void;
}

/** Per-frame render input for one road vehicle. Objects are reused; don't retain them. */
export interface VehicleView {
  id: number;
  /** Index into CLASSES (./classes). */
  cls: number;
  /** Stable 32-bit seed for model, livery, plate and driver. */
  seed: number;
  /** Ground point under the body centre. */
  x: number; y: number; z: number;
  heading: number;
  /** Radians, positive = nose up. */
  pitch: number;
  /** Body roll in radians; positive = top leans right (three.js rotation.z = -roll). Applies to the body only, except two-wheelers, which lean whole. */
  roll: number;
  /** Suspension pitch, positive = nose down (braking). Applied to the body only. */
  dive: number;
  speed: number;
  /** Accumulated wheel rotation in metres travelled. */
  odometer: number;
  /** Front wheel angle, radians, positive = left. */
  steer: number;
  /** 0..1 */
  brake: number;
  /** +1 left, -1 right, 2 hazard, 0 off. The renderer does the blinking. */
  indicator: number;
  /** 0..1 pop-in/out fade. */
  fade: number;
  /** Stationary at the kerb: lamps off, nobody inside. */
  parked?: boolean;
  /** Bus only. `operator` is the LTA code: SBST, SMRT, TTS or GAS. `destination` is plain display text. */
  route?: string;
  destination?: string;
  operator?: string;
  /** 0..1 doors open (doors are on the left, -X, side). */
  doors?: number;
}

/** Instanced road-vehicle renderer. Default export of `fleet/*.part.ts`. */
export interface FleetPart {
  /** Start work that needs no roads or scene, ahead of `create`. Must return at once. */
  prepare?(ctx: WorldContext): void;
  create(ctx: WorldContext, root: THREE.Group): Promise<FleetRenderer>;
}
export interface FleetRenderer {
  /** Draw exactly these `count` vehicles this frame. Called in lateUpdate. */
  draw(views: readonly VehicleView[], count: number, f: FrameInfo, life: LifeFrame): void;
  /** Every bus route/destination pair that may appear, so displays can be pre-rendered. */
  setDestinations?(list: { route: string; destination: string; operator: string }[]): void;
  stats?(): Record<string, number>;
  dispose(): void;
}

/** Road traffic: network, simulation and kart collision. Default export of `road/*.part.ts`. */
export interface RoadPart {
  create(ctx: WorldContext, root: THREE.Group, host: RoadHost): Promise<RoadInstance | null>;
}
export interface RoadHost {
  seed: number;
  fleet: FleetPart | null;
  emit<K extends keyof TrafficEvents>(type: K, payload: TrafficEvents[K]): void;
}
export interface RoadInstance {
  setClearance(c: Clearance): void;
  /** Attach or detach free-roam collision. */
  setRace(race: RaceSession | null): void;
  /** Advance and draw. Initial calls with f.dt = 0 must already show populated traffic. */
  update(f: FrameInfo, life: LifeFrame): void;
  near(x: number, z: number, r: number, kind?: string): TrafficVehicle[];
  forEachDrawn?(x: number, z: number, r: number, visit: DrawnVisitor): void;
  occupied(a: Vec3, b: Vec3, halfWidth: number, seconds: number): boolean;
  yieldTo(id: string, a: Vec3, b: Vec3): Release;
  stats?(): Record<string, number | string>;
  dispose(): void;
}

export const qualityScale = (level: number) => [0.5, 1, 1.4, 2][level] ?? 1;

/** Boat ids start here so they never clash with road vehicles. */
export const MARINE_ID_BASE = 1_000_000;

/** Distance from (px, pz) to segment a-b. */
export function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az;
  let t = ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}

/** Rough test of an oriented vehicle box against a strip. */
export function boxTouches(x: number, z: number, heading: number, length: number, width: number, a: Vec3, b: Vec3, half: number, ahead = 0): boolean {
  const fx = -Math.sin(heading), fz = -Math.cos(heading), r = width / 2;
  const back = Math.max(0, length / 2 - r), front = back + ahead;
  const n = Math.max(1, Math.ceil((back + front) / Math.max(0.5, r)));
  for (let i = 0; i <= n; i++) {
    const o = -back + ((back + front) * i) / n;
    if (segDist(x + fx * o, z + fz * o, a.x, a.z, b.x, b.z) <= half + r) return true;
  }
  return false;
}
