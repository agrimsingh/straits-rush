import { Color } from 'three';
import type { ColorRepresentation } from 'three';
import type { LocalLightDesc } from '../shared';
import { makeThrow, type RoadThrow } from './throw';

export type LightPreset = NonNullable<LocalLightDesc['preset']>;

/** Angular emission profiles understood by the shader. Numbers are part of the packing. */
export const PROFILE = {
  /** Isotropic, small source. */
  point: 0,
  /** Isotropic, broad source (panels, windows, signs). */
  area: 1,
  /** Road luminaire: wide downward throw, little light above the horizon. */
  road: 2,
  /** Downward-biased ceiling fitting with some spill. */
  down: 3,
  /** Soft cone. */
  spot: 4,
  /** Low beam: wide horizontally, shallow vertically. */
  beam: 5,
} as const;
export type Profile = (typeof PROFILE)[keyof typeof PROFILE];

export interface PresetDef {
  /** sRGB hex. */
  color: number;
  /** Nominal colour temperature in kelvin, 0 when not applicable. */
  kelvin: number;
  /** three.js candela-style intensity: irradiance at normal incidence ≈ intensity / d². */
  intensity: number;
  range: number;
  /** Distance at which the preset is meant to light its target (mounting height for downlights). */
  reach: number;
  mode: 'night' | 'always';
  profile: Profile;
  /** Default cone half-angle when a direction is given. */
  cone: number;
  /** Strength of the distant halo sprite, 0 for none. */
  halo: number;
  note: string;
}

/**
 * Calibrated against a clear-noon sun of ~4 and a night exposure of ~4-8.
 * `intensity` puts about 0.7-1 irradiance on the surface each outdoor fitting serves.
 */
export const LIGHT_PRESETS: Record<LightPreset, PresetDef> = {
  street: { color: 0xffe8d2, kelvin: 4000, intensity: 56, range: 26, reach: 9.5, mode: 'night', profile: PROFILE.road, cone: 1.2, halo: 1, note: 'Road LED at 8-12 m, 25-35 m spacing' },
  arcade: { color: 0xffc48c, kelvin: 2900, intensity: 10, range: 12, reach: 3.4, mode: 'night', profile: PROFILE.down, cone: 1.3, halo: 0.35, note: 'Five-foot ways, linkways, void decks, 5-12 m spacing' },
  window: { color: 0xffd9b0, kelvin: 3200, intensity: 10, range: 12, reach: 3.5, mode: 'night', profile: PROFILE.area, cone: 1.4, halo: 0, note: 'Spill from a lit window group' },
  shop: { color: 0xffe4c4, kelvin: 3500, intensity: 18, range: 14, reach: 4, mode: 'night', profile: PROFILE.area, cone: 1.4, halo: 0, note: 'Shopfront or lobby spill, 1 m outside the glass' },
  flood: { color: 0xfff1e4, kelvin: 4200, intensity: 500, range: 70, reach: 25, mode: 'night', profile: PROFILE.point, cone: 0.9, halo: 1.4, note: 'Facade or plaza floodlight, 20-35 m from the target' },
  neon: { color: 0xff4a5a, kelvin: 0, intensity: 14, range: 10, reach: 3, mode: 'night', profile: PROFILE.area, cone: 1.4, halo: 0.2, note: 'Saturated sign spill; pass a colour' },
  interior: { color: 0xffeede, kelvin: 3800, intensity: 40, range: 18, reach: 4.5, mode: 'always', profile: PROFILE.down, cone: 1.3, halo: 0, note: 'Interior fitting at 4-5 m (~2 irradiance, suited to indoor exposure 1.5)' },
  headlight: { color: 0xf4f7ff, kelvin: 5500, intensity: 70, range: 26, reach: 12, mode: 'night', profile: PROFILE.beam, cone: 0.6, halo: 0, note: 'One per vehicle, at the nose; low beam' },
  fx: { color: 0xffffff, kelvin: 0, intensity: 30, range: 12, reach: 4, mode: 'always', profile: PROFILE.point, cone: 1.2, halo: 0, note: 'Effects, boosts, beacons; always on' },
};

/** Names other teams use for emitters. Accepted at runtime in place of a preset. */
const ALIASES: Record<string, LightPreset> = {
  lobby: 'shop', 'void-deck': 'arcade', voiddeck: 'arcade', linkway: 'arcade', sign: 'neon', lamp: 'street',
};

export function presetName(d: LocalLightDesc, fallback: LightPreset = 'street'): LightPreset {
  if (d.preset === undefined) return fallback;
  if (d.preset in LIGHT_PRESETS) return d.preset;
  return ALIASES[d.preset as string] ?? fallback;
}

export const MAX_RANGE = 96;

const tmp = new Color();
export function toLinear(c: ColorRepresentation, out: { r: number; g: number; b: number }): void {
  tmp.set(c);
  out.r = tmp.r; out.g = tmp.g; out.b = tmp.b;
}

export interface ResolvedLight {
  x: number; y: number; z: number;
  r: number; g: number; b: number;
  intensity: number;
  range: number;
  /** Assumed distance to the receiving surface, used for the baked pools. */
  reach: number;
  always: boolean;
  outdoor: boolean;
  profile: Profile;
  dx: number; dy: number; dz: number;
  /** Cosine of the outer cone half-angle. */
  cosOuter: number;
  halo: number;
  preset: LightPreset;
  /** Shaped pool of a road luminaire. */
  roadThrow?: RoadThrow;
  /** Colour and intensity combined into one ordering key. */
  power: number;
}

export function cosCone(cone: number): number {
  return Math.min(0.97, Math.max(-0.4, Math.cos(Math.min(2.0, Math.max(0.1, cone)))));
}

export function resolveLight(d: LocalLightDesc, fallback: LightPreset = 'street'): ResolvedLight {
  const preset = presetName(d, fallback);
  const p = LIGHT_PRESETS[preset];
  let scale = 1;
  // A caller that only resizes the range keeps the same look at the new scale.
  if (d.intensity === undefined && d.range !== undefined && d.range > 0) {
    scale = Math.min(2, Math.max(0.5, d.range / p.range));
  }
  const range = Math.min(MAX_RANGE, Math.max(0.5, d.range ?? p.range));
  const intensity = Math.max(0, (d.intensity ?? p.intensity * scale * scale) * (d.gain ?? 1));
  const reach = d.intensity === undefined ? p.reach * scale : Math.min(range * 0.6, Math.max(0.5, Math.sqrt(intensity / (p.intensity / (p.reach * p.reach)))));
  const l: ResolvedLight = {
    x: d.position.x, y: d.position.y, z: d.position.z, r: 1, g: 1, b: 1,
    intensity, range, reach,
    always: (d.mode ?? p.mode) === 'always',
    outdoor: (d.mode ?? p.mode) === 'night' && preset !== 'headlight' && preset !== 'fx' && preset !== 'interior',
    profile: p.profile, dx: 0, dy: -1, dz: 0, cosOuter: cosCone(d.cone ?? p.cone),
    halo: p.halo * Math.max(0, d.halo ?? 1), preset, power: 0,
  };
  toLinear(d.color ?? p.color, l);
  if (d.direction) {
    const len = Math.hypot(d.direction.x, d.direction.y, d.direction.z);
    if (len > 1e-6) {
      l.dx = d.direction.x / len; l.dy = d.direction.y / len; l.dz = d.direction.z / len;
      if (p.profile !== PROFILE.beam) l.profile = PROFILE.spot;
    }
  } else if (p.profile === PROFILE.beam) {
    l.dx = 0; l.dy = 0; l.dz = -1;
  } else if (d.cone !== undefined) {
    l.profile = PROFILE.spot;
  }
  if (d.roadThrow && l.profile === PROFILE.road) l.roadThrow = makeThrow(d.roadThrow);
  l.power = intensity * (0.2126 * l.r + 0.7152 * l.g + 0.0722 * l.b);
  return l;
}
