// All-tracks queries for world teams. Uses the engine's discovered registry (vite, vitest or `npm run headless`).
// In glob-free code build the same thing with buildMultiMask(specs) from src/sim/track.
import { tracks } from '../sim/registry';
import { specOf, trackOf } from '../sim/track/adapter';
import { clearanceMask, MultiMask, type ClearanceMask } from '../sim/track/clearance';
import type { TrackSpec } from '../sim/track/def';
import type { Track } from '../sim/track/track';

/** Authored specs of every registered track. Cheap: compiles nothing. */
export function listSpecs(): TrackSpec[] {
  return [...tracks.values()].map(specOf).filter((s): s is TrackSpec => !!s);
}

export function getTrack(id: string): Track | undefined {
  const def = tracks.get(id);
  return def ? trackOf(def) : undefined;
}

/** Combined clearance mask over every in-city track (or the given ids). */
export function allTracksMask(ids?: string[]): MultiMask {
  const masks: ClearanceMask[] = [];
  for (const def of tracks.values()) {
    const s = specOf(def);
    if (!s || (ids ? !ids.includes(s.id) : s.inCity === false)) continue;
    masks.push(clearanceMask(trackOf(def)!));
  }
  return new MultiMask(masks);
}

/** Tile id -> ids of the tracks that touch it. */
export const trackTiles = (margin = 150): Map<string, string[]> => allTracksMask().tiles(margin);
