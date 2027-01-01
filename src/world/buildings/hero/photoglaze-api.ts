// Opt-in photo-derived glazing for hero buildings. See photoglaze.ts for the runtime side.
import type { Vec3 } from '../core/types';
import type { HeroRect } from './api';

export interface PhotoGlazeStyle {
  /** Linear reflectance head-on. Keeps the colour of coated glass. */
  f0?: Vec3;
  /** Region of a horizontally wrapping panorama of the surroundings. */
  env?: HeroRect;
  /** Share of the panorama over the engine's reflection where no local probe covers the glass. */
  envMix?: number;
  /** 0..1 share taken from the renderer's local reflection probes where they cover the glass. */
  probe?: number;
  /** 0..1 how much of the coating's hue survives at grazing angles. */
  hue?: number;
  /** 0..1 share of panes left dark inside a lit room, for scattered office lights. */
  scatter?: number;
  /** 0..1 share of the stock interior mixed under the strip. */
  roomMix?: number;
  envGain?: number;
  /** Elevation span of the panorama in degrees. */
  envRange?: [number, number];
  /** Metres to the reflected surroundings, for parallax. 0 is infinitely far. */
  envDist?: number;
  /** How many times the panorama repeats around the horizon. */
  envRepeat?: number;
  /** Pane pitch in metres and strength of per-pane distortion. */
  pane?: number;
  warp?: number;
  /** Region of a rectified strip of photographed interiors. */
  interior?: HeroRect;
  /** Metres covered by the strip. */
  interiorSize?: [number, number];
  /** Metres the strip sits behind the glass. */
  interiorDepth?: number;
  /** Daylight visibility and night gain of the strip. */
  see?: number;
  glow?: number;
  /** Linear colour of blinds. */
  blind?: Vec3;
  /** glass-clear: share of the view blocked by the glass body. */
  opacity?: number;
  /** glass-clear: linear colour and opacity of an applied film. */
  film?: Vec3;
  filmOpacity?: number;
  /** glass-clear: multiplier on `opacity` at night. */
  nightOpacity?: number;
  /** Brightness of probe reflections. */
  probeGain?: number;
  /** Turns the panorama around the horizon, in turns. */
  envTurn?: number;
  /** Filtered mullions drawn on each pane edge: half width in metres and linear colour. */
  mullion?: number;
  mullionColor?: Vec3;
  /** 0..1 confines night light to small patches inside each pane. */
  spot?: number;
  /** 0..1 spread of reflectance from pane to pane. */
  vary?: number;
  /** 0..1 dust and smudging: softens the reflection and lays a faint haze, heavier at the foot of each pane. */
  dust?: number;
  /** Opaque surfaces only: metres beyond which thin modelled parts sink out of sight, leaving the filtered mullions. */
  retire?: number;
}
export interface PhotoGlaze {
  /** One sRGB sheet holding every region. Resolved like atlas paths. Leave it out to keep the regions in the hero's atlas albedo. That saves a texture unit and drops baked relief on coarser LODs, which keeps the shader inside 16 units with probes and baked light. */
  image?: string;
  styles: Record<string, PhotoGlazeStyle>;
  maxSize?: number;
  /** Multiplier on the daylight fill of this hero's indoor surfaces. */
  indoorDay?: number;
  /** Treat glowing atlas surfaces as light boxes: they keep the atlas hue, hold their saturation at night, and glow by day at this share. */
  lightBox?: number;
  /** 0..1 world-space weathering over this hero's opaque surfaces: broad tonal drift, rain streaks, ground splash and broken-up roughness. Hides tiling. */
  weather?: number;
  /** Brightest channel of a light box at night. */
  lightBoxPeak?: number;
}

declare module './api' {
  interface HeroAtlas { /** Encode the albedo as UASTC: fewer block artefacts in photographs, at a larger size. */ fine?: boolean }
  interface HeroBuilding { photoGlaze?: PhotoGlaze }
  interface HeroWindow { /** Name of a style in the hero's `photoGlaze`. */ photo?: string }
  interface HeroSurface { /** Name of a style in the hero's `photoGlaze`: glazing for glass-clear, `retire` for opaque surfaces outside the atlas. */ photo?: string }
}
declare module './format' {
  interface HeroEntry { photoGlaze?: { /** Absent when the regions live in the atlas albedo. */ file?: string; bytes: number; styles: number[]; opts?: number[] } }
  interface HeroLodHeader { /** Run-length pairs [style, count] over the slots; style is 1 + its index, 0 none. */ photoGlaze?: number[] }
}

export const GLAZE_TEXELS = 12;
export const GLAZE_MAX = 12;
/** Packs one style into GLAZE_TEXELS vec4s. */
export function packGlaze(s: PhotoGlazeStyle): number[] {
  const z = [0, 0, 0, 0], r = s.envRange ?? [-10, 60], is = s.interiorSize ?? [24, 2.4];
  return [
    ...(s.f0 ?? [0.08, 0.1, 0.12]), s.env ? s.envMix ?? 0.7 : 0,
    ...(s.env ?? z),
    s.envGain ?? 1, (r[0] * Math.PI) / 180, (r[1] * Math.PI) / 180, s.envDist ?? 0,
    s.pane ?? 1.4, s.warp ?? 0.015, s.see ?? 0.3, s.glow ?? 1.5,
    ...(s.interior ?? z),
    is[0], is[1], s.interiorDepth ?? 1.5, s.envRepeat ?? 1,
    ...(s.blind ?? [0.3, 0.31, 0.32]), s.opacity ?? 0.2,
    ...(s.film ?? [0, 0, 0]), s.filmOpacity ?? 0,
    s.probe ?? 1, s.hue ?? 0.5, s.scatter ?? 0, s.roomMix ?? 0,
    s.probeGain ?? 1, s.nightOpacity ?? 1, s.envTurn ?? 0, s.mullion ?? 0,
    ...(s.mullionColor ?? [0.05, 0.06, 0.08]), s.retire !== undefined ? -s.retire : s.spot ?? 0,
    s.vary ?? 0, s.dust ?? 0, 0, 0,
  ];
}
export const packGlazeOpts = (g: PhotoGlaze): number[] => [g.indoorDay ?? 1, g.lightBox === undefined ? 0 : 1, g.lightBox ?? 0, g.lightBoxPeak ?? 0.4, g.weather ?? 0, 0, 0, 0];
