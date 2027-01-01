import * as THREE from 'three';
import type { FrameInfo, GameSystem, WorldContext } from '../../../core/world-types';
import type { LandmarkManager } from '../landmarks';
import type { TileStreamer } from '../streamer';

/** Distances and limits for the wait between starting a race and showing it to a player. */
export const PLAY_SETTLE = {
  /** Tiles and building cells closer than this must be in place. */
  near: 300,
  /** Landmarks closer than this (to their edge) must be in place. */
  landmark: 450,
  /** Time other loading may take once the near scene is ready. */
  graceMs: 500,
  /** Time the track's own materials may take once the near scene is ready. */
  trackMs: 2000,
  /** Gap between update-only frames while waiting. */
  tickMs: 80,
};

/** Opt-in with `?playSettle=1` while the deferred loading still makes the first seconds of play stutter. */
export function wantsPlaySettle(ctx: WorldContext): boolean {
  const P = ctx.params;
  return !!P && !P.manual && !P.raw.has('perf') && !P.raw.has('capture') && P.raw.get('playSettle') === '1' && P.sandbox === undefined;
}

interface BuildingCell { x: number; z: number; lod: number; want: number; busy: boolean; stale: boolean }
interface Buildings { cells?: Map<string, BuildingCell>; stats?: { pending: number } }

/** True once every building cell near `p` shows the detail it asked for. Unknown layouts count as ready. */
export function buildingsNear(rt: Buildings | undefined, p: { x: number; z: number }, r: number): boolean {
  if (!rt?.stats?.pending || !(rt.cells instanceof Map)) return true;
  for (const c of rt.cells.values()) {
    if (c.want < 0 || (c.lod === c.want && !c.busy && !c.stale)) continue;
    const dx = Math.max(c.x - p.x, 0, p.x - c.x - 256), dz = Math.max(c.z - p.z, 0, p.z - c.z - 256);
    if (Math.hypot(dx, dz) < r) return false;
  }
  return true;
}

export interface PlayHost {
  ctx: WorldContext;
  frame: FrameInfo;
  streamer: TileStreamer;
  landmarks: LandmarkManager;
  tracked: ReadonlySet<Promise<unknown>>;
  /** Advance systems without drawing. */
  step(dt: number): void;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Resolves when the scene around the player is ready, or after `timeoutMs`. The rest keeps loading. */
export async function settleForPlay(h: PlayHost, timeoutMs: number, o = PLAY_SETTLE): Promise<void> {
  const { ctx } = h, t0 = performance.now(), race = ctx.race;
  const left = () => timeoutMs - (performance.now() - t0);
  const scale = Math.max(0.7, Math.min(1.2, ctx.quality.distanceScale));
  let tilesDone = false, marksDone = false;
  const tiles = h.streamer.settle(timeoutMs, o.near * scale).catch(() => {}).finally(() => { tilesDone = true; });
  void h.landmarks.settle(ctx.camera.position, o.landmark * scale).catch(() => {}).finally(() => { marksDone = true; });
  const rt = ctx.inCity ? ctx.services.get<Buildings>('buildingsRuntime') : undefined;
  const track = ctx.services.get<{ ready?: Promise<unknown> }>('trackside')?.ready;
  let trackDone = !track;
  if (track) void Promise.resolve(track).catch(() => {}).finally(() => { trackDone = true; });
  let last = performance.now(), readyAt = 0;
  while (left() > 0 && ctx.race === race) {
    const now = performance.now();
    if (now - last >= o.tickMs) { h.step(Math.min(0.1, (now - last) / 1000)); last = performance.now(); }
    const ready = tilesDone && marksDone && buildingsNear(rt, h.frame.focus, o.near * scale);
    if (ready) {
      readyAt ||= performance.now();
      const waited = performance.now() - readyAt;
      if ((!h.tracked.size || waited >= o.graceMs) && (trackDone || waited >= o.trackMs)) break;
    } else readyAt = 0;
    await sleep(16);
  }
  // Stop the tile pump before play resumes; it notices within one turn.
  h.streamer.endNear();
  await Promise.race([tiles, sleep(100)]);
}

/**
 * Begin loading the scene around the spawn while the race is still being built.
 * Only called for live play.
 */
export function startEarly(ctx: WorldContext, frame: FrameInfo, systems: readonly GameSystem[], landmarks: LandmarkManager, moveCamera: boolean) {
  const race = ctx.race;
  if (!race || !ctx.inCity) return;
  const p = race.pose(race.focus)?.pos;
  if (!p) return;
  const at = new THREE.Vector3(p.x, p.y, p.z);
  // Landmark builders pick their first level of detail from the camera.
  if (moveCamera) { ctx.camera.position.set(at.x, at.y + 2.5, at.z); ctx.camera.updateMatrixWorld(); }
  landmarks.prefetch(at, PLAY_SETTLE.landmark, moveCamera);
  const b = systems.find((s) => s.id === 'buildings' && !s.stub);
  if (b?.lateUpdate) try { b.lateUpdate({ ...frame, focus: at, dt: 0 }, ctx); } catch (err) { console.warn('[app] early buildings failed', err); }
}
