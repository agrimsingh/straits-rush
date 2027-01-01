// Opt-in relighting of a hero's facades at bake time. The pass traces how much open sky and bounced light each
// face receives, then spreads that over the face's bounce, tint, baked occlusion and glass grade, so relief stays
// readable out of the sun. At night it fills in dark rooms and eases the brightest ones.
import type { Vec3 } from '../../core/types';
import type { HeroSurface, HeroWindow } from '../api';

export interface RelightDay {
  /** Exponent on the traced openness. 0 leaves faces as authored, 1 applies it in full. */
  contrast?: number;
  /** Openness that maps to a multiplier of 1. Default: the typical openness of the visible faces. */
  ref?: number;
  /** How strongly a face's tilt toward the sky or the ground changes its light. */
  form?: number;
  /** Range of the per-face multiplier. */
  range?: [number, number];
  /** Metres over which nearby geometry shades a face. */
  reach?: number;
  /** 0..1 share of light that blocked rays still return, as interreflection. */
  inter?: number;
  /** Brightness of light from below relative to the sky. */
  ground?: number;
  /** Horizontal direction the sky is brightest toward, and how much brighter (0..0.5). */
  side?: [number, number];
  sideK?: number;
  /** Share of the multiplier carried by the tint, which also acts in sunlight. */
  tint?: number;
  /** Share carried by `bounce`. */
  bounce?: number;
  /** Bounce given to surfaces that have none, and a multiplier on all bounce. */
  base?: number;
  lift?: number;
  /** 0..1 pulls authored bounce values toward their mean before relighting. */
  even?: number;
  /** Multiplier on every relit tint, in linear light, and a cool (+) or warm (-) shift. */
  tone?: number;
  cool?: number;
  /** Linear albedo above which tints are compressed. */
  knee?: number;
  /** 0..1 strength of the traced gradients written into per-vertex occlusion. */
  vertex?: number;
  /** Multiplier at street level and the height in metres over which it eases to 1. */
  rise?: [number, number];
  /** Strength of the traced light on glass. */
  glass?: number;
  /** Overall multiplier on glass brightness. */
  glassGain?: number;
}

export interface RelightNight {
  /** Share of dark rooms that get a dim light. */
  fill?: number;
  /** Level of those rooms. */
  dim?: number;
  /** Level above which lit rooms are compressed. */
  peak?: number;
  /** 0..1 pulls colour temperatures toward neutral. */
  neutral?: number;
  /** Multiplier on surface glow above `glowKnee`, and 0..1 desaturation of glow colours. */
  glow?: number;
  glowKnee?: number;
  desat?: number;
  /** Faint glow on exposed facade, scaled by the traced light, so relief reads at night. */
  wash?: number;
  washColor?: string;
  /** Multiplier on baked fixture light. */
  fixtures?: number;
}

export interface Relight {
  day?: RelightDay;
  night?: RelightNight;
  /** Settings for one part of the building; return null to leave that part alone. */
  zone?: (p: Vec3, n: Vec3) => RelightDay | null | undefined;
  /** Surfaces and windows to leave alone. */
  skip?: (s: HeroSurface) => boolean;
  skipWin?: (w: HeroWindow) => boolean;
  /** Coarsest LOD relit. Default 1. */
  lods?: number;
}

declare module '../api' {
  interface HeroBuilding {
    /** Relights the facades from traced sky and bounce light when baked. */
    relight?: Relight;
  }
}
