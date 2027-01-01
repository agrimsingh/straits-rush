import type { Ring } from '../../core/geo';
import type { WorldContext } from '../../core/world-types';
import type { PhoneLandmarks } from '../core/services';
import manifest from './manifest.json';

interface Manifest { tracks: Record<string, string[]>; clear: Record<string, { footprint: number[][][]; replaces: string[] }> }
const M = manifest as Manifest;

type Clear = PhoneLandmarks['clear'][number];
const NONE: { ids: readonly string[]; clear: readonly Clear[] } = { ids: [], clear: [] };
const sets = new Map<string, typeof NONE>();

export const landmarkTracks = (): string[] => Object.keys(M.tracks);

/** The landmarks drawn on one track. */
export function landmarksFor(track: string | null | undefined) {
  if (!track || !M.tracks[track]) return NONE;
  let s = sets.get(track);
  if (!s) {
    const ids = M.tracks[track];
    s = { ids, clear: ids.map((id) => ({ id, footprint: (M.clear[id]?.footprint ?? []) as unknown as Ring[], replaces: M.clear[id]?.replaces ?? [] })) };
    sets.set(track, s);
  }
  return s;
}

export const landmarksOff = (ctx: Pick<WorldContext, 'params'>) => ctx.params.raw.get('phonelm') === '0';

/** Follows the current race, so readers that start before the landmark system see the right set. */
export function provideLandmarks(ctx: WorldContext): PhoneLandmarks {
  const have = ctx.services.get('phoneLandmarks');
  if (have) return have;
  const off = landmarksOff(ctx);
  const now = () => (off ? NONE : landmarksFor(ctx.race?.track.def.id));
  const svc: PhoneLandmarks = { get ids() { return now().ids; }, get clear() { return now().clear; } };
  ctx.services.provide('phoneLandmarks', svc);
  return svc;
}
