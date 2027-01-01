import type { CoinSpot, KartWorld, Pose, SurfaceKind, Vec3 } from '../../../sim/kart/types';

/** One cross-section of a road ribbon. Visual and collision geometry derive from the same samples. */
export interface RoadSample {
  s: number;
  /** Centre of the road surface. */
  pos: Vec3;
  /** Unit tangent along travel (3D). */
  tangent: Vec3;
  /** Unit vector across the road to the LEFT, including banking. */
  left: Vec3;
  normal: Vec3;
  /** Half width of the main road surface. */
  halfWidth: number;
  surface: SurfaceKind;
  /** Extra off-road shoulder width beyond halfWidth on each side. */
  shoulderL: number;
  shoulderR: number;
  shoulderSurface: SurfaceKind;
  wallL: boolean;
  wallR: boolean;
  /** False where the ribbon is interrupted (a gap). */
  solid: boolean;
  /**
   * Additive: the segment leaving this sample (i -> i + 1) is a launch surface. Leaving the ground
   * here allows a trick. Used for ledges baked into the ribbon itself.
   */
  ramp?: boolean;
  /** Additive: upward m/s given when taking off from a `ramp` segment. 0 or absent = ballistic. */
  launch?: number;
}

export type FeatureKind = 'start' | 'corner' | 'hairpin' | 'esses' | 'ramp' | 'gap' | 'offroad' | 'shortcut' | 'crest' | 'banked' | 'walls' | 'boostPad' | 'glide' | 'rail' | 'wallRide' | 'water';

export interface TrackFeature {
  id: string;
  kind: FeatureKind;
  label: string;
  s0: number;
  s1: number;
  /** A pose on the approach, useful for tests and teleporting. */
  approach: Pose;
  /** Additive: suggested entry speed in m/s when teleporting to `approach`. 0 = standing start. */
  approachSpeed?: number;
}

export interface RoadRibbon {
  id: string;
  closed: boolean;
  length: number;
  /**
   * Cross-sections. Per-sample flags (`surface`, `shoulderSurface`, `wallL`, `wallR`, `solid`, `ramp`)
   * describe the segment from sample i to sample i + 1. Shoulders continue in the plane of the road,
   * from `halfWidth` to `halfWidth + shoulder` along `left`. A closed ribbon does not repeat its first sample.
   * Distances are measured along the unit `left` vector.
   */
  samples: RoadSample[];
  /** Additive (side routes): main-line s where the route leaves and rejoins. */
  fromS?: number;
  toS?: number;
}

/**
 * Wedge sitting on the road. `heading` points up the ramp; (x,y,z) is the centre of its foot.
 * The top rises linearly from y at the foot to y + height at `length` along heading, then ends in a
 * vertical back face. Collision walls close the back face and the taller part of the sides.
 */
export interface RampDesc {
  id: string;
  x: number;
  y: number;
  z: number;
  heading: number;
  width: number;
  length: number;
  height: number;
  launch: number;
}

/** Flat surface overlay. (x,y,z) is its centre; `length` runs along heading. */
export interface PadDesc {
  id: string;
  kind: 'boostPad' | 'glidePad';
  x: number;
  y: number;
  z: number;
  heading: number;
  width: number;
  length: number;
}

export interface RailDesc {
  id: number;
  points: Vec3[];
  closed: boolean;
}

export interface WallDesc {
  id: string;
  /** Polyline along the wall base. */
  points: Vec3[];
  height: number;
  rideable: boolean;
}

export interface WaterDesc {
  id: string;
  y: number;
  /** Outline in x/z. */
  outline: [number, number][];
}

export interface GreyboxLayout {
  id: 'greybox';
  name: string;
  /** Main loop first; side routes after. */
  ribbons: RoadRibbon[];
  ramps: RampDesc[];
  pads: PadDesc[];
  rails: RailDesc[];
  walls: WallDesc[];
  water: WaterDesc[];
  coins: CoinSpot[];
  features: TrackFeature[];
  /** Grid slots, 12 of them, best first. */
  spawns: Pose[];
  bounds: { minX: number; minZ: number; maxX: number; maxZ: number };
  /** Height of the surrounding scenery ground / sea. */
  baseY: number;
  /** Additive: height in metres of ribbon walls (`wallL` / `wallR`) above the surface edge. */
  wallHeight?: number;
}

export interface GreyboxTrack {
  layout: GreyboxLayout;
  world: KartWorld;
}
