// Opt-in extension for photo-calibrated (`traced`) buildings.
// Geometry and textures are produced offline by the Python tools in this folder and loaded from a manifest.
// The manifest's ORM map is read as R occlusion, G roughness, B per-texel light (or coverage on cutout surfaces).
import type { Vec3 } from '../../core/types';
import type { HeroCtx, HeroLight, HeroRect, HeroSurface, HeroWindow } from '../api';

export interface TracedUse {
  /** Atlas region. Needed when `tile` is set. */
  rect?: HeroRect;
  /** Metres covered by one repeat; UVs are then in metres. */
  tile?: [number, number];
  /** B channel is coverage: texels under one half are cut away. */
  cut?: boolean;
  /** B channel drives emission in the albedo's colour at this strength. */
  emit?: number;
  /** B channel is baked irradiance in `glowColor` at this strength, replacing vertex light. */
  lamp?: number;
  /** Share of emission or lamp light kept by day. */
  day?: number;
  /** Strength of contact shading on direct light, 0..1. */
  contact?: number;
  /** Strength of the fine grain added over the atlas. */
  grain?: number;
  /** Strength of per-texel occlusion. */
  ao?: number;
  normal?: number;
  /** Share of per-vertex occlusion, sky and enclosure kept, 0..1. Lower it on large triangulated walls that carry their own baked occlusion. */
  vertex?: number;
  /** Leave out of occlusion and shadow casting. */
  ghost?: boolean;
}
export interface TracedLook {
  /** Neutral daylight bounce near the ground. */
  fill?: number;
  /** How far indirect light is pulled toward neutral, 0..1. */
  neutral?: number;
  /** Multiplier on window brightness by day. */
  glass?: number;
}
export interface TracedLod { mesh: string; windows?: { q: [Vec3, Vec3, Vec3, Vec3]; w: HeroWindow }[]; lights?: HeroLight[] }
export interface TracedManifest {
  albedo: string; normal: string; orm: string; maxSize?: number; fallback?: string;
  look?: TracedLook;
  surfaces: HeroSurface[];
  lods: TracedLod[];
}
export interface TracedHeader { desc: number[][]; look: number[] }

declare module '../api' {
  interface HeroBuilding {
    /** Manifest written by traced/kit.py, resolved like atlas paths. */
    traced?: string;
  }
  interface HeroSurface { traced?: TracedUse }
}

export const tracedImporters: { load?: (c: HeroCtx, manifest: string) => void } = {};

/** Append the manifest's geometry for this LOD. */
export function loadTraced(c: HeroCtx, manifest: string) {
  if (!tracedImporters.load) throw new Error('loadTraced needs the baker');
  tracedImporters.load(c, manifest);
}
