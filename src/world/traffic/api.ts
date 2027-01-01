/**
 * Public contract of the 'traffic' service (`ctx.services.get('traffic')`).
 * Type-only: importing this file costs nothing. Consumers must tolerate an absent service.
 */
import type { Object3D } from 'three';
import type { Ring } from '../../core/geo';
import type { Vec3 } from '../../core/math';

export type Release = () => void;
export type TrafficKind = 'car' | 'taxi' | 'bus' | 'van' | 'rider' | 'police' | 'ambulance' | 'boat' | 'ship' | (string & {});

export interface TrafficVehicle {
  id: number;
  kind: TrafficKind;
  /** World position at ground (or water) level under the vehicle centre. */
  pos: Vec3;
  heading: number;
  /** m/s */
  speed: number;
  length: number;
  width: number;
  /** Bus service number, or boat route id. */
  route?: string;
  /** Code of the next bus stop, or id of the next boat stop. */
  nextStop?: string;
  /** Extras beyond the shared minimum. */
  height?: number;
  braking?: boolean;
  variant?: string;
}

/** Receives the pose a vehicle was drawn with this frame. Heading turns about +Y; forward is -Z. */
export type DrawnVisitor = (id: number, x: number, y: number, z: number, heading: number, pitch: number, length: number, width: number, height: number, speed: number) => void;

export interface TrafficZone { ring: Ring; minY?: number; maxY?: number }

export interface BoatStop {
  id: string;
  name: string;
  /** Where the boat lies alongside (y = water surface). */
  pos: Vec3;
  heading: number;
  /** Walkable point on the jetty or quay. */
  landing: Vec3;
}
export interface BoatRoute {
  id: string;
  /** Centreline in travel order. When `loop` is true the last point joins back to points[0] (it is not repeated). */
  points: Vec3[];
  stops: BoatStop[];
  name?: string;
  loop?: boolean;
  /** Typical cruising speed, m/s. */
  speed?: number;
}

/** `pos.y` is the deck under the seat; the seating surface is `seatHeight` above it. */
export interface BoatSeat { pos: Vec3; heading: number; seatHeight?: number }
/** Fields found on `userData` of the object returned by `createBoat`. Coordinates are local to the boat. */
export interface BoatUserData {
  /** Passenger seats; the first is the best one for a rider camera. */
  seats: BoatSeat[];
  /** Local height of the main passenger deck above the waterline. */
  deckY: number;
  length: number;
  width: number;
  height: number;
  draught: number;
  /** Where a passenger steps on or off, port side. */
  boarding: Vec3;
  /** Walkable deck outline in local [x, z]. */
  deck?: Ring;
  /** Advance wake and motion. Optional; t in seconds, speed in m/s. */
  update?(t: number, speed: number): void;
  dispose?(): void;
  [k: string]: unknown;
}

export interface TrafficService {
  /** Live vehicles whose centre lies within r metres. Snapshots, safe to keep. */
  near(x: number, z: number, r: number, kind?: string): TrafficVehicle[];
  /** True when any part of a vehicle touches the strip a-b. */
  occupied(a: Vec3, b: Vec3, halfWidth: number): boolean;
  /** Vehicles stop before the strip while this is held. */
  yieldTo(id: string, a: Vec3, b: Vec3): Release;
  /** Keeps vehicles and boats out of the zone. */
  suppress(id: string, zone: TrafficZone): Release;
  boatRoutes(): BoatRoute[];
  /** Origin at waterline centre, bow toward -Z. Caller owns and disposes the object. */
  createBoat?(opts?: { detail?: 'hero' | 'low' }): Promise<Object3D>;

  // Extensions
  /** Like `occupied`, but also true for vehicles about to enter the strip within `seconds`. */
  approaching?(a: Vec3, b: Vec3, halfWidth: number, seconds: number): boolean;
  /** Visits moving vehicles within r metres at their interpolated, drawn poses. */
  forEachDrawn?(x: number, z: number, r: number, visit: DrawnVisitor): void;
  stats?(): Record<string, number | string>;
}

export interface TrafficEvents {
  'traffic:collide': { pos: Vec3; kind: string; /** 0..1 */ strength: number; id?: number };
  'traffic:honk': { pos: Vec3; kind: string; id?: number };
  'traffic:busStop': { pos: Vec3; route: string; /** bus stop code */ stop: string; name?: string; id?: number };
}

declare module '../../core/world-types' {
  interface ServiceMap { traffic: TrafficService }
}
declare module '../../core/events' {
  interface AppEvents extends TrafficEvents {}
}
