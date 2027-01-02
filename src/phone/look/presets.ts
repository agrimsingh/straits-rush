/** Time-of-day and per-track lighting for the phone renderer. Pure data and maths. */
import type { WeatherKind } from '../../core/world-types';
import { sunPosition } from '../../render/sky/astro';
import type { PoolStyle } from './field';
import { SKY_STATS } from './skyStats';
import { lum, shown, type V3 } from './tone';

export type LookPhase = 'day' | 'golden' | 'dusk' | 'night';
export type SkyId = 'day' | 'late' | 'golden' | 'dusk' | 'blue' | 'night';

/** Same day of the year the desktop sky uses, so the sun stands where it does there. */
export const DAY_OF_YEAR = 363;

export interface LookDef {
  /** Direct light on a surface facing it, as a multiplier on albedo. */
  sun: V3;
  /** Ambient light from above and bounce from below, same units. */
  sky: V3;
  ground: V3;
  /** Scene-linear colours of the sky. `horizon` is also the fog colour. */
  zenith: V3;
  horizon: V3;
  /** Extra light in the sky around the sun. */
  glow: V3;
  disc: V3;
  cloudLit: V3;
  cloudShade: V3;
  /** Mean scene-linear luminance of the photographed sky. */
  skyLevel: number;
  skyTint: V3;
  fogNear: number;
  fogFar: number;
  exposure: number;
  /** 0..1 cloud cover. */
  cover: number;
  /** Strength of the reflection environment. */
  env: number;
  /** Colour of lamps seen in reflections and on water after dark. */
  lamps: V3;
  /** 0..1 darkness of the shadow under a kart. */
  shadow: number;
  /** Aerial haze per metre. */
  haze: number;
  /** Strength of the glow around bright lights. */
  bloom: number;
}

/** Glow around bright lights after dark. */
export interface Grade { threshold: number; saturation: number }

/** Lamp light after dark, as multipliers on the key light. */
export interface NightLight extends PoolStyle { warm: V3; cool: V3; dim: V3; floor: number; height: number; baked: number; knee: number; facade: number; leaves: number }

export interface WaterDef {
  /** Albedo of the water body. */
  body: V3;
  /** Wave slope multiplier. */
  chop: number;
  /** Reflection strength multiplier. */
  mirror: number;
  /** 0..1 share of a reflected shoreline band. */
  shore: number;
  /** Flow in m/s. */
  flow: [number, number];
  /** Typical distance to the far bank, for the captured reflection. 0 turns the capture off. */
  reach: number;
  /** Fixed capture point over open water when the track itself stays on land. */
  at?: [number, number];
}

const tint = (c: V3, l: number): V3 => { const k = l / Math.max(1e-6, lum(c)); return [c[0] * k, c[1] * k, c[2] * k]; };
const mul = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mix3 = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const grey = (c: V3, t: number): V3 => { const l = lum(c); return mix3(c, [l, l, l], t); };
export const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const DAY: LookDef = {
  sun: tint([1.1, 1.0, 0.86], 1.42), sky: tint([0.86, 1.0, 1.22], 0.42), ground: tint([1.1, 1.0, 0.88], 0.28),
  zenith: shown(0x4f7fb8), horizon: shown(0xc3d0dc), glow: [0.25, 0.22, 0.17], disc: [14, 13, 11],
  cloudLit: [1.6, 1.58, 1.55], cloudShade: [0.5, 0.55, 0.63],
  skyLevel: 0.56, skyTint: [1.06, 1.0, 0.95], fogNear: 250, fogFar: 3800, exposure: 1, cover: 0.4, env: 1, lamps: [0, 0, 0], shadow: 0.8, haze: 0.0003, bloom: 0,
};
const LATE: LookDef = {
  ...DAY, sun: tint([1.18, 0.99, 0.78], 1.42), sky: tint([0.9, 1.0, 1.16], 0.43), ground: tint([1.14, 1.0, 0.84], 0.28),
  zenith: shown(0x4a74ad), horizon: shown(0xcdd0d0), glow: [0.45, 0.33, 0.2], disc: [14, 11.5, 8.5],
  cloudLit: [1.7, 1.5, 1.28], cloudShade: [0.45, 0.48, 0.57], skyLevel: 0.54, skyTint: [1.04, 1.0, 0.96], cover: 0.45,
};
const GOLDEN: LookDef = {
  sun: tint([1.6, 0.92, 0.46], 1.25), sky: tint([0.86, 0.98, 1.24], 0.36), ground: tint([1.2, 0.98, 0.78], 0.2),
  zenith: shown(0x4a6a9c), horizon: shown(0xc9b8a8), glow: [1.3, 0.62, 0.22], disc: [16, 8, 3],
  cloudLit: [1.7, 0.95, 0.5], cloudShade: [0.24, 0.25, 0.33],
  skyLevel: 0.36, skyTint: [1, 1, 1], fogNear: 200, fogFar: 3400, exposure: 1.05, cover: 0.42, env: 1, lamps: [0.3, 0.2, 0.1], shadow: 0.75, haze: 0.0006, bloom: 0,
};
const DUSK: LookDef = {
  sun: tint([1.3, 0.95, 0.7], 0.36), sky: tint([0.9, 0.97, 1.2], 0.22), ground: tint([1.3, 0.95, 0.7], 0.14),
  zenith: shown(0x1f3a6e), horizon: shown(0x7d8aa6), glow: [0.7, 0.3, 0.12], disc: [0, 0, 0],
  cloudLit: [0.55, 0.3, 0.26], cloudShade: [0.07, 0.09, 0.16],
  skyLevel: 0.2, skyTint: [1, 1, 1], fogNear: 180, fogFar: 3200, exposure: 1.1, cover: 0.4, env: 1, lamps: [1.6, 0.95, 0.5], shadow: 0.65, haze: 0.0005, bloom: 0.4,
};
const BLUE: LookDef = {
  sun: tint([1.25, 0.98, 0.78], 0.42), sky: tint([0.85, 0.97, 1.3], 0.17), ground: tint([1.2, 0.98, 0.82], 0.1),
  zenith: shown(0x142a52), horizon: shown(0x3f5a84), glow: [0.12, 0.08, 0.08], disc: [0, 0, 0],
  cloudLit: [0.12, 0.15, 0.24], cloudShade: [0.04, 0.055, 0.1],
  skyLevel: 0.085, skyTint: [1, 1, 1], fogNear: 180, fogFar: 3200, exposure: 1.15, cover: 0.35, env: 1, lamps: [2.0, 1.3, 0.75], shadow: 0.65, haze: 0.0005, bloom: 0.55,
};
const NIGHT: LookDef = {
  sun: tint([1.2, 0.99, 0.8], 0.5), sky: tint([0.95, 0.99, 1.1], 0.13), ground: tint([1.2, 0.98, 0.8], 0.09),
  zenith: shown(0x0b0e15), horizon: shown(0x23262e), glow: [0, 0, 0], disc: [0, 0, 0],
  cloudLit: [0.03, 0.03, 0.034], cloudShade: [0.012, 0.013, 0.017],
  skyLevel: 0.013, skyTint: [1.05, 1, 1], fogNear: 220, fogFar: 3600, exposure: 1.15, cover: 0.35, env: 1, lamps: [2.4, 1.7, 1.1], shadow: 0.7, haze: 0.0004, bloom: 0.6,
};

/** Keys over sun elevation in degrees. */
const KEYS: [number, LookDef, SkyId][] = [
  [-12.5, NIGHT, 'night'], [-7.5, BLUE, 'blue'], [-3, DUSK, 'dusk'], [9, GOLDEN, 'golden'], [24, LATE, 'late'], [40, DAY, 'day'],
];

const BAY: WaterDef = { body: [0.025, 0.07, 0.09], chop: 1, mirror: 1, shore: 0.5, flow: [0.1, 0.05], reach: 350 };

interface TrackLook {
  /** The hour the track is authored at. */
  hours: number;
  look?: Partial<LookDef>;
  sky?: SkyId;
  /** Direction toward the key light after dark: compass bearing and elevation in degrees. */
  key?: [number, number];
  water?: Partial<WaterDef>;
  light?: Partial<NightLight>;
  grade?: Partial<Grade>;
}

const STREET: NightLight = { spacing: 42, radius: 20, fill: 0.05, accent: 0, power: 1, warm: [2.0, 1.5, 1.0], cool: [0.8, 1.1, 1.9], dim: [0.28, 0.34, 0.5], floor: 0.6, height: 14, baked: 1.0, knee: 0.3, facade: 1, leaves: 1 };

export const TRACK_LOOKS: Record<string, TrackLook> = {
  'river-run': {
    hours: 10, sky: 'day',
    look: { fogNear: 220, fogFar: 3400, exposure: 1.05 },
    water: { body: [0.035, 0.075, 0.07], chop: 0.55, mirror: 1.3, shore: 0.75, flow: [0.35, 0.15], reach: 80 },
  },
  'skyline-glide': {
    hours: 16.25, sky: 'late',
    look: { sun: tint([1.14, 1.0, 0.82], 1.42), sky: tint([0.9, 1.0, 1.18], 0.43), fogNear: 400, fogFar: 5000, exposure: 1.05, haze: 0.00028 },
    water: { body: [0.02, 0.07, 0.1], chop: 0.75, mirror: 1.25, shore: 0.45, reach: 400 },
  },
  'chinatown-sprint': {
    hours: 19.3, sky: 'dusk', key: [215, 38],
    look: {
      sun: tint([1.2, 1.0, 0.85], 0.55), sky: tint([0.75, 0.95, 1.4], 0.12), ground: tint([1.2, 0.97, 0.8], 0.08),
      fogNear: 150, fogFar: 3000, lamps: [2.2, 1.0, 0.5], skyLevel: 0.17, skyTint: [0.95, 1.0, 1.1], haze: 0.0003,
    },
    light: { spacing: 30, radius: 16, fill: 0.04, warm: [2.4, 1.5, 0.8], cool: [2.4, 0.7, 0.4], accent: 0.3, dim: [0.32, 0.4, 0.62], floor: 0.5, height: 10, facade: 1.0 },
    water: { reach: 0 },
  },
  'supertree-loop': {
    hours: 19.6, sky: 'blue', key: [150, 50],
    look: {
      sun: tint([0.85, 0.97, 1.25], 0.36), sky: tint([0.65, 0.92, 1.6], 0.1), ground: tint([0.9, 0.97, 1.15], 0.05),
      lamps: [1.6, 1.0, 1.8], fogNear: 200, fogFar: 3400, skyLevel: 0.036, skyTint: [0.8, 0.95, 1.25], bloom: 0.45, haze: 0.0003,
    },
    light: { spacing: 36, radius: 14, fill: 0.02, power: 1.1, accent: 0.1, warm: [1.8, 1.35, 0.85], cool: [1.2, 0.9, 2.2], dim: [0.18, 0.25, 0.45], floor: 0.5, height: 10, knee: 0.6, leaves: 0.65 },
    grade: { threshold: 0.6, saturation: 1.25 },
    water: { body: [0.03, 0.05, 0.05], chop: 0.6, shore: 0.6, reach: 0 },
  },
  'marina-night': {
    hours: 20, sky: 'night', key: [200, 50],
    look: {
      sun: tint([1.05, 1.0, 0.96], 0.7), sky: tint([0.75, 0.95, 1.45], 0.09), ground: tint([1.1, 1.0, 0.92], 0.06),
      lamps: [2.4, 1.8, 1.3], fogNear: 250, fogFar: 4000, bloom: 0.8, haze: 0.0003,
    },
    light: { spacing: 60, radius: 28, fill: 0.05, power: 1.1, accent: 0.1, warm: [2.5, 1.95, 1.4], cool: [1.0, 1.3, 2.2], dim: [0.18, 0.24, 0.42], floor: 0.55, height: 16, facade: 0.9 },
    water: { body: [0.03, 0.04, 0.045], chop: 0.8, mirror: 1.8, shore: 0.7, reach: 400 },
  },
};

export interface Look extends LookDef {
  phase: LookPhase;
  night: number;
  /** Sun elevation in degrees. */
  elevation: number;
  /** Toward the true sun, and toward the key light. */
  sunDir: V3;
  lightDir: V3;
  /** Toward the glow in the sky. */
  glowDir: V3;
  skyId: SkyId;
  /** Turn of the photographed sky, in turns. */
  skyTurn: number;
  /** 0..1 how much the procedural overcast sky covers the photograph. */
  overcast: number;
  rain: number;
  water: WaterDef;
  light: NightLight;
  grade: Partial<Grade>;
  track: string | null;
}

const norm = (v: V3): V3 => mul(v, 1 / (Math.hypot(v[0], v[1], v[2]) || 1));
const fromBearing = (bearing: number, elev: number): V3 => {
  const a = (bearing * Math.PI) / 180, e = (elev * Math.PI) / 180;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
};

function blend(a: LookDef, b: LookDef, t: number): LookDef {
  const o = {} as Record<string, unknown>;
  for (const k of Object.keys(a) as (keyof LookDef)[]) {
    const x = a[k], y = b[k];
    o[k] = typeof x === 'number' ? mix(x, y as number, t) : mix3(x, y as V3, t);
  }
  return o as unknown as LookDef;
}

export function phaseAt(elevation: number): LookPhase {
  return elevation > 20 ? 'day' : elevation > 0.5 ? 'golden' : elevation > -10 ? 'dusk' : 'night';
}

/** The track authored at exactly this hour, for the moment before the race exists. */
export function trackAtHour(hours: number): string | null {
  for (const id in TRACK_LOOKS) if (Math.abs(TRACK_LOOKS[id].hours - hours) < 1e-3) return id;
  return null;
}

const WEATHER: Record<WeatherKind, { over: number; cover: number; fog: number; rain: number; dim: number }> = {
  clear: { over: 0, cover: 0, fog: 1, rain: 0, dim: 1 },
  cloudy: { over: 0.45, cover: 0.3, fog: 0.85, rain: 0, dim: 1 },
  overcast: { over: 1, cover: 0.6, fog: 0.7, rain: 0, dim: 0.95 },
  haze: { over: 0.7, cover: 0.1, fog: 0.4, rain: 0, dim: 0.95 },
  rain: { over: 1, cover: 0.6, fog: 0.45, rain: 0.6, dim: 0.75 },
  storm: { over: 1, cover: 0.6, fog: 0.35, rain: 1, dim: 0.6 },
};

export function lookFor(hours: number, weather: WeatherKind = 'clear', track: string | null = null): Look {
  const s = sunPosition(hours, DAY_OF_YEAR);
  const e = (s.elevation * 180) / Math.PI;
  let i = 0;
  while (i < KEYS.length - 2 && e > KEYS[i + 1][0]) i++;
  const [e0, a, ida] = KEYS[i], [e1, b, idb] = KEYS[i + 1];
  const t = smooth(e0, e1, e);
  let d = blend(a, b, t);
  let skyId = t < 0.5 ? ida : idb;

  const T = track ? TRACK_LOOKS[track] : undefined;
  // A track's own tuning holds around its authored hour only.
  const own = T ? 1 - smooth(0.4, 1.5, Math.abs(hours - T.hours)) : 0;
  if (T?.look && own > 0) d = blend(d, { ...d, ...T.look }, own);
  if (T?.sky && own > 0.5) skyId = T.sky;

  // Fog takes the colour of the photographed horizon so distant geometry melts into it.
  const st = SKY_STATS[skyId];
  const photo = (c: V3): V3 => [c[0] * d.skyTint[0] * d.skyLevel, c[1] * d.skyTint[1] * d.skyLevel, c[2] * d.skyTint[2] * d.skyLevel];
  d.horizon = photo(st.horizon);
  d.zenith = photo(st.zenith);

  const w = WEATHER[weather] ?? WEATHER.clear;
  const night = smooth(5, -6.5, e);
  if (w.over > 0) {
    const day = 1 - night, k = w.over;
    const deck = tint(mix3([1.0, 0.92, 0.86], [0.95, 1.0, 1.06], day), lum(d.horizon) * mix(1.3, 0.95, day) * w.dim);
    const total = lum(d.sun) * 0.6 + lum(d.sky);
    d.sun = mix3(d.sun, mul(grey(d.sun, 0.7), mix(0.85, 0.22, day)), k);
    d.sky = mix3(d.sky, tint(grey(d.sky, 0.6), mix(lum(d.sky), total * 0.62 * w.dim, day)), k);
    d.ground = mul(d.ground, mix(1, 0.9 * w.dim, k));
    d.horizon = mix3(d.horizon, deck, k);
    d.zenith = mix3(d.zenith, mul(deck, mix(0.6, 1.15, day)), k);
    d.glow = mul(d.glow, 1 - 0.85 * k);
    d.disc = mul(d.disc, 1 - k);
    d.cloudLit = mix3(d.cloudLit, mul(deck, 1.25), k);
    d.cloudShade = mix3(d.cloudShade, mul(deck, 0.6), k);
    d.cover = Math.min(1, d.cover + w.cover);
    d.shadow *= mix(1, 0.8, k);
  }
  d.haze *= 1 + (1 - w.fog) * 4;
  d.fogNear *= w.fog; d.fogFar *= mix(1, w.fog, 0.9);

  const az = (s.azimuth * 180) / Math.PI;
  const sunDir: V3 = [s.x, s.y, s.z];
  // After sunset the key light stands for street and flood lighting, high and slightly off the sun's side.
  const key = T?.key && own > 0.5 ? fromBearing(T.key[0], T.key[1]) : fromBearing(az - 40, 52);
  const lightDir = e > 0.5 ? fromBearing(az, Math.max(e, 14)) : key;
  return {
    ...d, phase: phaseAt(e), night, elevation: e, sunDir, lightDir,
    glowDir: norm([s.x, Math.max(0.03, s.y), s.z]),
    skyId, skyTurn: s.azimuth / (2 * Math.PI), overcast: w.over, rain: w.rain,
    water: { ...BAY, ...T?.water }, light: { ...STREET, ...T?.light }, grade: own > 0.5 && T?.grade ? T.grade : {}, track: T ? track : null,
  };
}
