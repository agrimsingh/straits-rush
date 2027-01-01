// The compiled track as this kit consumes it.
import type * as T from '../../sim/track/types';

export type { TrackSurface, TrackKind, Side, XYZ, XZ, Loc, EdgeType } from '../../sim/track/def';
export type {
  Vec3, Pose, TrackSample, Span, Ramp, Pad, BoostStrip, Rail, WallRide, Updraft, GlideRing, Glide, Transfer, Hazard, Wall,
} from '../../sim/track/types';
export type Corner = Omit<T.Corner, 'name' | 'driftAllowed' | 'noOvertake' | 'trapZone' | 'driftLevel'> & { driftLevel?: number };
export type TrackPath = T.TrackPath;
export type TrackData = T.TrackData;
