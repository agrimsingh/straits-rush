// Opt-in extension of the shared per-site atlas for relief baked offline in Blender.
// Adds tiled regions, parallax and sun self-shadowing from a height channel, glow masks, daylight fill and bounce,
// weathering, recess shadows and glass grading.
// A hero opts in with `sculpt: 'sculpt.json'` (written by sculpt/pack.py) and marks surfaces with `sculpt: '<tile>'`.
import type { Vec3 } from '../../core/types';
import type { HeroFrame, HeroMesh, HeroRect, HeroSurface } from '../api';

/**
 * Repeats a tile along the face's own UVs, so courses follow curves and sweeps. On a repeated axis the UVs are metres
 * and one repeat covers the tile's `size`. With 'u' or 'v' the other axis shows the tile once: stretched over each
 * quad, and read as 0..1 from `m.raw`.
 */
export type SculptRepeat = boolean | 'u' | 'v';

export interface SculptTile {
  rect: HeroRect;
  /** Metres covered by the tile. */
  size: [number, number];
  /** Metres between height 0 and 1; enables parallax and self-shadowing on flat faces. */
  depth?: number;
  /** 'uv' stretches over each quad; 'world' repeats in world space across faces. */
  map?: 'uv' | 'world';
  /** 'color' ignores the surface tint. */
  mode?: 'tint' | 'color';
  /** Overrides `map`. */
  repeat?: SculptRepeat;
  /** The G channel masks glow; `rough` is then required. `true` glows flat; 'lit' keeps the tile's texture, like light falling on it. */
  glowMask?: boolean | 'lit';
  rough?: number;
  normal?: number; ao?: number;
  /** Also show this tile at LOD1, for signs and large patterns seen from a distance. */
  far?: boolean;
}
export interface SculptManifest { albedo: string; normal: string; orm: string; tiles: Record<string, SculptTile> }
export interface SculptUse {
  tile: string; normal?: number; ao?: number; relief?: number; scale?: number; far?: boolean;
  /** Metres [sides, head] that walls stand proud of this 'uv' quad's edges. They cast the shadows that the coarse shadow proxy misses. */
  recess?: [number, number];
  /** Overrides the tile's `repeat`. */
  repeat?: SculptRepeat;
}
/** Per-slot descriptors stored in the LOD header. */
export interface SculptHeader { desc: number[][] }

declare module '../api' {
  interface HeroBuilding {
    /** Manifest of baked relief tiles, resolved like atlas paths. Supplies the hero's atlas. Tiles show at LOD0 (and LOD1 with `far`); fill, bounce, age and grade also at LOD1. */
    sculpt?: string;
  }
  interface HeroSurface {
    sculpt?: string | SculptUse;
    /** Extra daylight bounce (0.2 is subtle). Needs `sculpt` on the hero. */
    fill?: number;
    /** 0..1 non-repeating weathering in world space: tonal drift, rain streaks, ground splash and roughness breakup. Needs `sculpt` on the hero. */
    age?: number;
    /** Daylight bounce that reaches only surfaces out of direct sun, in the same units as `fill`. Needs `sculpt` on the hero. */
    bounce?: number;
  }
  interface HeroWindow {
    /** Daylight brightness multiplier and extra saturation 0..1 of the glass. Needs `sculpt` on the hero. */
    grade?: {
      gain?: number; chroma?: number;
      /** 0..1 evens out the reflected horizon and per-pane tilt, so long runs of glass read as one. */
      steady?: number;
      /** Full width in metres of the shader's `bars` (default 0.07), filtered so they stay unbroken at distance. */
      bar?: number;
      /** Metres [sides, head] of the reveal around the pane, casting sun shadows across it. */
      recess?: [number, number];
    };
  }
}

export interface SculptMeshOpts { f?: HeroFrame; s?: number; h?: number; d?: number; scale?: number | Vec3; mirror?: boolean }
export const sculptImporters: { mesh?: (m: HeroMesh, file: string, surf: HeroSurface, o: SculptMeshOpts) => void } = {};

/** Append a low-poly mesh exported by sculpt/blender.py, keeping its UVs. */
export function sculptMesh(m: HeroMesh, file: string, surf: HeroSurface, o: SculptMeshOpts = {}) {
  if (!sculptImporters.mesh) throw new Error('sculptMesh needs the baker');
  sculptImporters.mesh(m, file, surf, o);
}
