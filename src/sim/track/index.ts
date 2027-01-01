// Public, glob-free entry point of the track engine.
export * from './def';
export type * from './types';
export { compileTrack, Track, makeLoc, makeSurfaceHit, rampProfile, rampSide, rampHeight, type GroundOpts, type LocateHint, type SurfaceHit, type Contact, type RailLoc, type SurfaceInfo } from './track';
export type { CompileOptions } from './compile';
export { clearanceMask, ClearanceMask, MultiMask, buildMultiMask, targetsFor, ALL_ZONES, type MaskHit, type MaskQuery } from './clearance';
export { ProgressTracker, type ProgressEvent } from './progress';
export { exportMinimap, minimapTransform, pathPolyline, type Minimap, type MinimapLine } from './minimap';
export { defineTrack, trackOf, specOf, createRuntime, coreMasks, toCore, setTerrainSource, hostCompileOptions, keptIds, type GlideFlight, type DefineTrackOptions, type SpecRuntime } from './adapter';
export { toKartWorld, type KartWorldLike } from './kartworld';
export { deckReader } from './decks';
export type { DeckHeightFn } from './terrain';
export { CLASS_SCALE, DEFAULT_GLIDE_RATIO, REF_SPEED } from './math';
export type { Nose } from './wedge';
export { glideRouteAt, nearestGlideRoute } from './glidefork';
export { glideRouteOf } from './forkfly';
