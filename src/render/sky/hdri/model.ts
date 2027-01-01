import { lookAt } from '../../post/look';
import { glowPhase, lum, smooth } from '../model';
import type { SkyInput, SkyState, V3 } from '../model';
import { HDRI_STATS } from './stats';

export type HdriId = 'midday' | 'afternoon' | 'sunset' | 'dusk' | 'night';

/** Measurements of one baked sky, relative to a mean sky luminance of 1. */
export interface HdriStats {
  id: HdriId;
  source: string;
  /** Elevation of the photographed sun in degrees, 0 when it is below the horizon. */
  sunElevation: number;
  sky: V3;
  horizon: V3;
  glow: V3;
  /** Colour of the removed sun disc at luminance 1. */
  sun: V3 | null;
  /** Irradiance of the removed sun over the irradiance of the sky. */
  sunRatio: number;
}

/** Overrides for the image-based light, published on the sky dome. */
export interface HdriLighting {
  /** 0 leaves the procedural lighting untouched. */
  weight: number;
  /** Multiplier on the sky radiance that enters the IBL. */
  gain: V3;
  /** Share of colour removed from the IBL sky. */
  desat: number;
  fill: number;
  gloss: number;
  ground: V3;
  urban: V3;
}

export interface HdriFrame {
  a: HdriStats;
  b: HdriStats;
  /** Share of `b`. */
  t: number;
  /** Colour removed midway through the sunset-to-dusk fade. */
  fade: number;
  /** Share of the photographic sky over the procedural one. */
  weight: number;
  /** Radiance scale of the visible sky. */
  level: number;
  tint: V3;
  /** Rotation of the dome in turns, so the photographed sun sits at the game sun's azimuth. */
  turn: number;
  lighting: HdriLighting;
}

const DEG = Math.PI / 180;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const scale = (c: V3, s: number): V3 => [c[0] * s, c[1] * s, c[2] * s];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, b: V3): V3 => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
const mix3 = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const toLum = (c: V3, l: number): V3 => scale(c, l / Math.max(1e-9, lum(c)));
const grey = (c: V3, t: number): V3 => { const l = lum(c); return mix3(c, [l, l, l], t); };

type Keys = [number, number][];
function curve(keys: Keys, x: number, log = false): number {
  if (x <= keys[0]![0]) return keys[0]![1];
  for (let i = 1; i < keys.length; i++) {
    const [x1, y1] = keys[i]!;
    if (x <= x1) {
      const [x0, y0] = keys[i - 1]!;
      const t = (x - x0) / (x1 - x0);
      return log ? Math.exp(mix(Math.log(y0), Math.log(y1), t)) : mix(y0, y1, t);
    }
  }
  return keys[keys.length - 1]![1];
}

/** Tuning over sun elevation in degrees. */
export const LOOK = {
  /** Mean radiance of the visible sky. */
  level: [[-22, 0.001], [-13, 0.0019], [-10, 0.0055], [-7.5, 0.022], [-5, 0.045], [-3, 0.058], [-0.5, 0.065], [0.7, 0.11], [4, 0.15], [8, 0.19], [18, 0.25], [30, 0.35], [50, 0.44], [75, 0.46]] as Keys,
  /** Mean radiance the image-based light is held to, so the visible sky can be set apart from the fill. */
  lit: [[-13, 0.0019], [-10, 0.0045], [-7.5, 0.014], [-5, 0.024], [-2, 0.05], [0, 0.09], [4, 0.14], [8, 0.18], [18, 0.25], [30, 0.35], [50, 0.44], [75, 0.46]] as Keys,
  exposure: [[-10, 5.8], [-7, 5.0], [-5, 4.2], [-3, 3.2], [0, 2.2], [4, 1.9], [8, 1.7], [18, 1.45], [30, 1.25], [55, 1.1]] as Keys,
  sun: [[-1.5, 0.0001], [0, 0.12], [2, 0.7], [5, 1.9], [8, 2.6], [18, 3.1], [30, 3.1], [50, 3.4], [75, 3.6]] as Keys,
  /** Diffuse fill multiplier. */
  fill: [[-12, 1.0], [-7, 0.95], [-2, 0.8], [8, 0.85], [18, 0.95], [30, 1.0], [55, 1.0]] as Keys,
  gloss: [[-12, 0.8], [-5, 0.9], [10, 0.95], [50, 0.9]] as Keys,
  desat: [[-12, 0.5], [-5, 0.6], [-1, 0.8], [5, 0.7], [30, 0.6]] as Keys,
  /** Keeps late fill slightly cool, as clear air is, although the relit clouds are warm. */
  lateFill: [0.92, 1.03, 1.07] as V3,
  /** How much of the post grade's late white balance the sky offsets, so baked colours reach the screen as authored. */
  ungrade: 1.0,
  /** Albedo of the ground and of the surrounding facades that bounce light. */
  ground: 0.3,
  urban: 0.5,
  /** Street bounce after dark. */
  nightGround: [0.0085, 0.0072, 0.006] as V3,
  nightUrban: [0.012, 0.0102, 0.0086] as V3,
};

/** Crossfades between skies, as [from, to] sun elevation in degrees. */
const SPANS: [HdriId, HdriId, number, number][] = [
  ['night', 'dusk', -12.5, -7.5],
  ['dusk', 'sunset', -3.4, -0.3],
  ['sunset', 'afternoon', 0.5, 6],
  ['afternoon', 'midday', 12, 32],
];

const byId = (id: HdriId) => HDRI_STATS.find((s) => s.id === id)!;

export function blendAt(e: number): { a: HdriStats; b: HdriStats; t: number } {
  for (const [a, b, e0, e1] of SPANS) {
    if (e < e1) return { a: byId(a), b: byId(b), t: smooth(e0, e1, e) };
  }
  const m = byId('midday');
  return { a: m, b: m, t: 0 };
}

/** The photographs cover fair weather; heavy cloud, rain and thick haze hand back to the procedural sky. */
export function coverage(inp: SkyInput): number {
  return (1 - smooth(0.1, 0.5, Math.max(inp.overcast, inp.rain))) * (1 - smooth(1.6, 3, inp.haze)) * (1 - smooth(0.6, 0.9, inp.cloudCover));
}

// Camera-balanced sunlight. The photographed colour is mixed in below.
const NOON_SUN: V3 = toLum([1.03, 1.0, 0.96], 1);
const GOLD_SUN: V3 = toLum([1.55, 0.91, 0.47], 1);
const LOW_SUN: V3 = toLum([1.95, 0.81, 0.3], 1);

function sunColor(e: number, a: HdriStats, b: HdriStats, t: number): V3 {
  let c = mix3(NOON_SUN, GOLD_SUN, smooth(34, 12, e));
  c = mix3(c, LOW_SUN, smooth(10, 1, e));
  const photo = mix3(a.sun ?? c, b.sun ?? c, t);
  return toLum(mix3(c, photo, 0.3), 1);
}

/** Inverse of the white balance the post pipeline applies at this sun height. */
function ungrade(sunY: number): V3 {
  const L = lookAt(sunY, undefined, 1);
  return toLum(mix3([1, 1, 1], [1 / L.warm, 1, 1 / L.cool], LOOK.ungrade), 1);
}

/** Rewrite `s` in place for the photographic sky and return what the dome pass needs. */
export function applyHdri(s: SkyState, inp: SkyInput): HdriFrame {
  const e = s.sun.elevation / DEG;
  const w = coverage(inp);
  const { a, b, t } = blendAt(e);
  const level = curve(LOOK.level, e, true);
  const tint = ungrade(s.sun.y);
  const fade = a.id === 'dusk' && b.id === 'sunset' ? 0.35 * 4 * t * (1 - t) : 0;
  const pick = (k: 'sky' | 'horizon' | 'glow') => scale(mul(grey(mix3(a[k], b[k], t), fade), tint), level);

  const sky = pick('sky');
  const horizon = pick('horizon');
  let glow = scale(pick('glow'), smooth(-11, -6, e));
  const peak = lum(glow) * glowPhase(1);
  if (peak > level * 4) glow = scale(glow, (level * 4) / peak);

  const exposure = curve(LOOK.exposure, e, true);
  const useSun = e > -3.5;
  const color = useSun ? sunColor(e, a, b, t) : s.lightColor;
  // A little of the photographed sun-to-sky ratio carries into the direct light.
  const ratio = mix(a.sunRatio || 3.3, b.sunRatio || 3.3, t);
  const share = Math.min(1.08, Math.max(0.92, (ratio / 3.3) ** 0.1));
  const cloud = mix(1, 0.88, smooth(0.2, 0.7, inp.cloudCover));
  const intensity = useSun ? curve(LOOK.sun, e, true) * smooth(-1.2, 1.0, e) * share * cloud : s.lightIntensity;

  const desat = curve(LOOK.desat, e);
  const amb = grey(sky, desat);
  const g = curve(LOOK.lit, e, true) / level;
  const gain = scale(toLum(mix3([1, 1, 1], LOOK.lateFill, smooth(30, 14, e) * smooth(-4, 2, e)), 1), g);
  const direct = scale(color, (useSun ? intensity : 0) * Math.max(0, s.lightDir[1]) / Math.PI);
  const cityN = s.night * s.night;
  const ground = add(scale(mul(add(amb, scale(direct, 0.55)), [1.05, 1.0, 0.93]), LOOK.ground), scale(LOOK.nightGround, cityN));
  const urban = add(scale(mul(add(scale(amb, 0.8), scale(direct, 0.4)), [1.03, 1.0, 0.96]), LOOK.urban), scale(LOOK.nightUrban, cityN));

  if (w > 0) {
    s.sky = mix3(s.sky, sky, w);
    s.horizon = mix3(s.horizon, horizon, w);
    s.sunGlow = mix3(s.sunGlow, glow, w);
    s.exposure = mix(s.exposure, exposure, w);
    s.discColor = mix3(s.discColor, scale(color, lum(s.discColor)), w);
    s.lightColor = toLum(mix3(s.lightColor, color, w), 1);
    s.lightIntensity = mix(s.lightIntensity, intensity, w);
  }

  return {
    a, b, t, fade, weight: w, level, tint,
    turn: s.sun.azimuth / (2 * Math.PI),
    lighting: {
      weight: w, gain, desat,
      fill: curve(LOOK.fill, e), gloss: curve(LOOK.gloss, e), ground, urban,
    },
  };
}
