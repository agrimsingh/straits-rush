// Reads the richer data published by the track runtime and expresses it in route distances.
import type { Course, Route } from '../race/course';
import { trackOf } from '../track/adapter';
import { CLASS_SCALE } from '../track/math';
import type { Track } from '../track/track';
import type { BranchInfo, TrackSample } from '../track/types';

export interface TrackSpan { s0: number; s1: number }
export interface TrackPathInfo {
  track: Track;
  path: number;
  branch: BranchInfo | null;
  /** Track distance for a route distance. */
  toTrack(s: number): number;
  at(s: number): TrackSample;
  /** Fast line authored or solved by the track compiler, or null. */
  fast: ((s: number) => number) | null;
  strips: (TrackSpan & { mult: number; offset: number; half: number; full: boolean })[];
  transfers: (TrackSpan & { duration: number })[];
  ramps: { s: number; offset: number; half: number; glide: boolean }[];
  glides: (TrackSpan & { land0: number; land1: number; y0: number; slope: number; ringS: number[]; ringOff: number[]; ringY: number[] })[];
  sweeps: (TrackSpan & { lo: number; hi: number })[];
  noDrift: TrackSpan[];
  gaps: number[];
  walls: (TrackSpan & { side: number })[];
  /** Route distance at which to fire a boost; negative before the split. */
  boostAt: number | null;
  /** Classes allowed on this branch, as speed scales. Empty means all. */
  classes: number[];
}

export function trackInfo(course: Course, route: Route): TrackPathInfo | null {
  const track = course.track ? trackOf(course.track) : undefined;
  if (!track?.data) return null;
  const d = track.data;
  const path = route.index === 0 ? 0 : d.paths.findIndex((p) => p.id === route.id);
  const P = d.paths[path];
  if (!P) return null;
  // Main distances coincide; branch distances stretch evenly between split and merge.
  const k = route.index === 0 ? 1 : P.length / route.length;
  const toRoute = (s: number) => s / k, toTrack = (s: number) => s * k;
  const mine = <T extends { path: number }>(l: T[]) => (l ?? []).filter((x) => x.path === path);
  const span = (x: { s0: number; s1: number }): TrackSpan => {
    const s0 = toRoute(x.s0);
    return { s0, s1: s0 + (x.s1 - x.s0) / k };
  };
  const line = d.lines.find((l) => l.path === path && l.style === 'fast');
  const b = P.branch;
  let boostAt: number | null = null;
  if (b?.boostAt) boostAt = b.boostAt.path === path ? toRoute(b.boostAt.s) : b.boostAt.s - b.splitS;
  return {
    track, path, branch: b, toTrack, boostAt,
    at: (s) => track.sampleAt(path, toTrack(s)),
    fast: line ? (s) => track.lineOffset(path, toTrack(s), line) : null,
    strips: mine(d.boostStrips).map((x) => ({ ...span(x), mult: x.mult, offset: x.offset, half: x.width / 2, full: x.full })),
    transfers: mine(d.transfers).map((x) => ({ ...span(x), duration: x.duration })),
    ramps: mine(d.ramps).map((x) => ({ s: toRoute(x.s), offset: x.offset, half: x.width / 2, glide: x.glide })),
    glides: mine(d.glides).map((x) => ({ ...span(x), land0: toRoute(x.landing0), land1: toRoute(x.landing1), y0: x.flightY, slope: x.flightSlope, ringS: x.rings.map((g) => toRoute(g.s)), ringOff: x.rings.map((g) => g.offset), ringY: x.rings.map((g) => g.pos.y) })),
    sweeps: mine(d.hazards).filter((x) => x.motion).map((x) => ({ s0: toRoute(x.s) - Math.abs(x.motion!.travel), s1: toRoute(x.s) + Math.abs(x.motion!.travel), lo: x.offset - x.radius - Math.abs(x.motion!.sweep), hi: x.offset + x.radius + Math.abs(x.motion!.sweep) })),
    noDrift: mine(d.corners).filter((x) => !x.driftAllowed).map(span),
    gaps: mine(d.gaps).map((x) => toRoute(x.s0)),
    walls: mine(d.wallRides).map((x) => ({ ...span(x), side: x.side })),
    classes: (b?.classes ?? []).map((c) => CLASS_SCALE[c]).filter((v) => v > 0),
  };
}
