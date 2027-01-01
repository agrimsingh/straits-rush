// Opt-in site reflections and weathering. Set `finish` on a HeroBuilding; `finish: true` is enough.
import type { Hex, Vec2, Vec3 } from '../core/types';

export const MAX_PROBES = 3;
/** Units per metre of the per-vertex face coordinates. */
export const FACE_UNIT = 256;

/** A point from which the live surroundings are captured for reflections. */
export interface HeroProbe {
  pos: Vec3;
  /** World heights between which surfaces use this probe. */
  heights?: [number, number];
  /** Outward horizontal direction. Only surfaces facing within about 100 degrees of it use this probe. */
  facing?: Vec2;
  /** Capture this building too, for colonnades and recesses. Default false. */
  self?: boolean;
  /** Near clipping distance in metres. */
  near?: number;
  /** Typical distance in metres to what the probe sees, used for parallax correction. */
  reach?: number;
  /** Project onto an upright cylinder of radius `reach`, which keeps reflected towers straight on tall facades. Set on probes the baker places. */
  upright?: boolean;
  /** Multiplies `glass.gain` on the glazing this probe serves, to grade one part of a building. */
  gain?: number;
  /** `gain` seen from beyond about 150 m, eased in from 50 m. Lets street-level and skyline grading differ. */
  farGain?: number;
  /** Replaces `glass.contrast` on the glazing this probe serves. */
  contrast?: number;
  /** Box the capture is projected onto, for colonnades and street canyons. Distances in metres from `pos`. */
  box?: {
    /** Horizontal direction counted as forward. */
    axis: Vec2;
    front: number; back: number; side: number; down: number; up: number;
    /** A canopy over the probe: its height above `pos` and how far forward it extends. */
    canopy?: [number, number];
  };
}

export interface HeroGlassFinish {
  /** Brightness of reflections. */
  gain?: number;
  /** 0..1 how strongly the glass tint colours reflections. */
  hue?: number;
  /** Strength of per-pane tilt and bowing. */
  distort?: number;
  /** 0..1 dirt film, streaks and grime along the sills. */
  grime?: number;
  /** 0..1 share of vision panes with blinds drawn to their own height. */
  blinds?: number;
  /** How much of the interior shows through. */
  see?: number;
  /** Saturation of what the glass reflects. 1 keeps the scene's own. */
  sat?: number;
  /** 0..1 panel-to-panel differences in reflectance and haze, and a little softening of the mirror. */
  vary?: number;
  /** Contrast of what the glass reflects. 1 keeps the scene's own; lower values soften dark reflected masses. */
  contrast?: number;
  /** 0..1 coated reflective glazing: the tint holds at grazing angles and blinds read as crisp rectangles behind it. */
  coat?: number;
  /** 0..1 how strongly room light at night falls off below the ceiling fittings and differs from pane to pane. */
  falloff?: number;
}

/** A fine mullion grid around every pane, filtered with distance so it never aliases. */
export interface HeroMullions {
  /** Full width in metres. Default 0.06. */
  width?: number;
  color?: Hex;
  /** Night glow on the grid, like `glow` on a surface. */
  glow?: number;
  glowColor?: Hex;
}

export type HeroFinishPreset = 'new' | 'kept' | 'worn';

export interface HeroFinish {
  /** Starting values for whatever is left unset. Default 'kept'. */
  preset?: HeroFinishPreset;
  /**
   * Up to three probes of this site's own. Where several apply, the last wins. Left out, the baker places one
   * from the glazing; `[]` places none. Elsewhere the city's shared reflection probes serve, or the stock reflection.
   */
  probes?: HeroProbe[];
  glass?: HeroGlassFinish;
  /** Reflection strength of 'glass-clear'. */
  clear?: number;
  /** 0..1 share of daylight 'glass-clear' takes from what stands behind it. */
  clearShade?: number;
  /** Overall strength of grime, streaks and worn edges on opaque surfaces. */
  weather?: number;
  /** Filtered mullions around every pane outside ground-floor rooms. */
  mullions?: true | HeroMullions;
  /** false keeps LOD1 on the stock material. */
  lod1?: boolean;
  /**
   * Lets surface settings that otherwise exclude each other apply together: `joints`, `wash`, `shaft` and `mullion` on
   * surfaces that also take `bounce`, `fill` or `age` from `sculpt`; `wash` beside `joints` or `shaft`; and `wash` on
   * atlas and `sculpt` tile surfaces.
   */
  combine?: boolean;
}

export type HeroFinishInput = boolean | HeroFinishPreset | HeroFinish;

type Preset = { glass: Required<Omit<HeroGlassFinish, 'contrast' | 'coat' | 'falloff'>>; clear: number; weather: number };
export const FINISH_PRESETS: Record<HeroFinishPreset, Preset> = {
  new: { glass: { gain: 1.15, hue: 0.5, distort: 0.7, grime: 0.3, blinds: 0.2, see: 1.1, sat: 0.75, vary: 0.6 }, clear: 1.1, weather: 0.6 },
  kept: { glass: { gain: 1.1, hue: 0.5, distort: 0.8, grime: 0.5, blinds: 0.25, see: 1.1, sat: 0.75, vary: 0.7 }, clear: 1.1, weather: 0.9 },
  worn: { glass: { gain: 1.0, hue: 0.45, distort: 1.1, grime: 0.85, blinds: 0.35, see: 1, sat: 0.7, vary: 0.9 }, clear: 1.0, weather: 1.4 },
};

/** Fill in a finish from its preset. */
export function resolveFinish(f: HeroFinishInput | undefined): HeroFinish | undefined {
  if (!f) return undefined;
  const o: HeroFinish = f === true ? {} : typeof f === 'string' ? { preset: f } : f;
  const p = FINISH_PRESETS[o.preset ?? 'kept'];
  if (!p) throw new Error(`unknown finish preset '${o.preset}'`);
  return { ...o, glass: { ...p.glass, ...o.glass }, clear: o.clear ?? p.clear, weather: o.weather ?? p.weather };
}

declare module './api' {
  interface HeroBuilding {
    /** Site reflections and weathering at LOD0 and LOD1. `true` or a preset name needs nothing else. */
    finish?: HeroFinishInput;
  }
  interface HeroSurface {
    /** With `finish`: 0..1 share of the reflection taken from the probes. Default: smooth metals take all of it. */
    mirror?: number;
    /** With `finish`: multiplier on weathering. */
    weather?: number;
    /** With `finish.mullions`: a modelled mullion, dropped once it is too thin on screen to draw cleanly. */
    mullion?: boolean;
    /** With `finish`, on 'glass-clear': 0..1 opacity of a see-through metal mesh in `tint`, lit by `glow`. */
    screen?: number;
    /** With `finish`: [world height, metres]. `glow` is full at that height and fades over that distance from it. */
    wash?: [number, number];
    /**
     * With `finish`: an upright polished shaft, or a flat sheet of the same rolled metal. [world height of its base, metres from the base up to its joint].
     * Reflections run the full height, the paving shows below the joint, and at night it catches warm light from behind.
     */
    shaft?: [number, number];
    /**
     * With `finish`: filtered panel joints or glass seams in the face's UV metres. [pitch across, pitch up, width, strength].
     * A pitch of 0 draws none on that axis. Width defaults to 0.015, strength to 0.5.
     */
    joints?: [number, number, number?, number?];
    /** With `finish`: daylight bounced onto a covered surface such as a soffit. 1 is about open shade. */
    bounce?: number;
    /** With `finish`, on a 'glass-clear' quad: a soft round contact shadow of this strength, darkest inside `inner` of its radius. */
    contact?: [number, number];
    /**
     * With `finish`, on 'glass-clear': the colour that multiplies whatever stands behind the pane, by day and by night.
     * '#ffffff' changes nothing; '#c4e4d4' is a green cast. Reflections stay on top. Costs one draw call per hero that uses it.
     */
    transmit?: Hex;
  }
  interface HeroSign {
    /** Widens the lettering by this factor, for extended typefaces. */
    stretch?: number;
  }
  interface HeroWindow {
    /** With `finish.mullions`: whether this window draws the filtered grid. */
    mullion?: boolean;
    /** With `finish`: replaces `finish.glass.see` for this window, 0..4. Also scales the daylight interior of ground-floor rooms. */
    see?: number;
  }
}

/** Per-slot `finish` settings kept beside the slot table. */
export interface HeroFinishExtra {
  /** Flat pairs: window slot, `see`. */
  see?: number[];
  /** Flat pairs: 'glass-clear' slot, transmission colour as 0xRRGGBB. */
  transmit?: number[];
  /** Rows of EXTRA_STRIDE floats: slot, the four values of vS5, wash height, wash falloff. */
  surf?: number[];
}
export const EXTRA_STRIDE = 7;

declare module './format' {
  interface HeroLodHeader {
    finish?: HeroFinish;
    /** Window slots that draw `finish.mullions`. */
    mullions?: number[];
    /** Settings the slot table has no room for. */
    finishExtra?: HeroFinishExtra;
  }
  /** Per vertex: x, y, width, height on its quad in 1/FACE_UNIT m. Width 0 marks other faces. */
  interface HeroChunk { faces?: [number, number] }
}
