import { Vector2, Vector3, Vector4 } from 'three';
import type { Texture } from 'three';
import { setSlot, slotIndex } from '../../shared';
import type { EnvState } from '../../shared';

/**
 * Daylight atmosphere and sky only: clearer air, a layered overcast deck and a paler
 * clear sky. Exposure, fill light and tone are left to the daylight lighting; only the optional late-day white balance below touches the grade. The sky shaping
 * runs where the dome is drawn, so the light it casts is unchanged. `?step=0` turns it off.
 */

const S_AIR = slotIndex('sky', 4); // x optical depth cut, y in-scatter cut, z cool tint, w mid-distance veil
const S_FAR = slotIndex('sky', 5); // x deepening of distant darks, y desaturation of distant surfaces, z veil start m, w colour kept on far towers

export const HAZE = {
  on: typeof location === 'undefined' || (new URLSearchParams(location.search).get('step') !== '0' && new URLSearchParams(location.search).get('hazestep') !== '0'),
  /** Bump after editing values at runtime. */
  rev: 0,
  /** Share of fog optical depth removed in dry daylight, under cloud and in fair weather. */
  thin: 0.8, thinFair: 0.2,
  /** Brightness of light scattered between buildings, relative to the horizon, and its cool tint. */
  air: 0.5, airFair: 0.85, airCool: 0.4,
  /** A light veil that begins past the nearby towers. */
  veil: 0.015, veilFrom: 300,
  /** Deepening of dark tones and desaturation on distant surfaces under overcast. */
  deep: 0.55, mute: 0.6, vivid: 0.5,
  /** Visible overcast deck: gain, contrast, cool tint, layered detail. */
  deck: 0.7, deckContrast: 0.3, deckCool: 0.6, detail: 0.9,
  /** Share of the low-cloud haze kept under overcast. */
  cloudHaze: 0.5,
  /** Visible clear sky: gain and share of colour removed. */
  clear: 2.1, pale: 0.3,
};
if (typeof window !== 'undefined') (window as { __haze?: unknown }).__haze = HAZE;

const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const lum = (c: ArrayLike<number>) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;

/** Weights of dry daylight and of its overcast and fair shares. Rain and the haze preset keep their fog. */
export function hazeWeights(e: Pick<EnvState, 'overcast' | 'rain' | 'haze'>, sunY: number) {
  if (!HAZE.on) return { day: 0, deck: 0, fair: 0 };
  const day = sm(0.0, 0.2, sunY) * (1 - sm(0.05, 0.5, e.rain || 0)) * (1 - sm(1.8, 3.2, e.haze || 1));
  const deck = day * sm(0.2, 0.7, e.overcast || 0);
  return { day, deck, fair: day - deck };
}

/** Optical depth, applied where the fog amount is computed. */
export const AIR_DEPTH = `{
    vec4 A = srEnv[${S_AIR}];
    float v0 = srEnv[${S_FAR}].z;
    od = od * (1.0 - A.x) + A.w * smoothstep(v0, v0 + 400.0, dist) * (1.0 - 0.7 * smoothstep(900.0, 1500.0, dist));
  }`;
/** In-scatter between buildings. Must stay independent of the surface colour: callers sample it as an affine map. */
export const AIR_COLOR = `{
    vec4 A = srEnv[${S_AIR}];
    float k = 1.0 - edge;
    fogCol *= mix(1.0, 1.0 - A.y, k) * mix(vec3(1.0), vec3(0.9, 1.0, 1.14), A.z * k);
  }`;

/** Per-pixel treatment of distant surfaces before fog. The street around the camera is untouched. */
export const FAR_SURFACE = `
vec3 srFogSurface(vec3 c, vec3 p) {
  vec4 F = srEnv[${S_FAR}];
  if (F.x + F.y <= 0.0) return c;
  float dist = distance(p, cameraPosition);
  float open = 1.0 - clamp(srIndoor, 0.0, 1.0);
  float k = smoothstep(220.0, 800.0, dist) * open;
  if (k <= 0.0) return c;
  float l = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-5);
  float x = l * srExposure / 0.5;
  // Dark tones sink; light facades keep their level.
  float g = mix(1.0, clamp(pow(x, 1.4), 0.2, 1.0), F.x * k);
  // Mid-distance facades soften; across the bay they keep their colour.
  float far = smoothstep(800.0, 1400.0, dist);
  float m = F.y * smoothstep(F.z, F.z + 400.0, dist) * (1.0 - far) - F.w * far;
  return max(mix(c, vec3(l), m * open), 0.0) * g;
}`;

export const deckUniforms = {
  uDeck: { value: new Vector4(1, 0, 1, 0) }, // gain, contrast, mean, detail
  uDeckTint: { value: new Vector3(1, 1, 1) },
  uClear: { value: new Vector4(1, 0, 0, 0) }, // gain, desaturation, cyan shift
  uDeckVol: { value: null as Texture | null },
  uDeckMap: { value: null as Texture | null },
  uDeckAt: { value: new Vector2() },
};

export const SKY_SHAPE_PARS = /* glsl */ `
uniform vec4 uDeck, uClear;
uniform vec3 uDeckTint;
uniform sampler2D uDeckMap;
uniform highp sampler3D uDeckVol;
uniform vec2 uDeckAt;
// Two stretched layers of billows on the underside of the deck.
float srDeckLayers(vec3 d) {
  float t = 1.0 / (max(d.y, 0.0) + 0.08);
  vec2 p = d.xz * t + uDeckAt * 0.5;
  float lod = log2(max(t * t * 0.2, 1.0));
  vec2 w = vec2(textureLod(uDeckMap, p / 14.0, lod + 2.0).b, textureLod(uDeckMap, p / 14.0 + 0.41, lod + 2.0).b) - 0.5;
  vec2 q = mat2(0.8, 0.6, -0.6, 0.8) * (p + w * 0.5);
  q.x *= 0.7;
  float a = textureLod(uDeckMap, q / 7.0, lod + 1.0).a - 0.5;
  float b = textureLod(uDeckMap, q.yx / 3.1 + 0.17, lod + 2.2).a - 0.5;
  float near = 1.0 - smoothstep(2.5, 7.0, t);
  float c = (textureLod(uDeckVol, vec3(q / 4.0, 0.3), 0.0).g - 0.5) * near;
  return (a * 1.6 + b * 1.0 + c * 0.35) * smoothstep(0.0, 0.1, d.y);
}
vec3 srShapeSky(vec3 col, vec3 d) {
  float l = max(dot(col, vec3(0.2126, 0.7152, 0.0722)), 1e-5);
  if (uDeck.w > 0.0 || uDeck.x != 1.0) {
    float r = clamp(pow(l / uDeck.z, uDeck.y), 0.6, 1.5);
    r *= exp2(clamp(srDeckLayers(d) * uDeck.w, -0.7, 0.5));
    col *= r * uDeck.x * mix(vec3(1.0), uDeckTint, clamp(1.6 - 0.8 * r, 0.0, 1.3));
  }
  if (uClear.y > 0.0) {
    // Pale the blue and leave white cloud close to where it was.
    float blue = clamp((col.b - col.r) / max(col.b, 1e-5) * 1.6, 0.0, 1.0);
    col = mix(col, vec3(l), uClear.y * blue);
    col *= mix(vec3(1.0), vec3(0.94, 1.02, 1.0), uClear.z * blue);
    col *= mix(1.0 + (uClear.x - 1.0) * 0.3, uClear.x, blue);
  }
  float duskW = srEnv[47].w;
  if (duskW > 0.0) {
    vec4 K = srEnv[48];
    float m = dot(col, vec3(0.2126, 0.7152, 0.0722));
    vec3 cool = m * mix(vec3(0.86, 1.01, 1.22), vec3(0.74, 1.0, 1.45), smoothstep(0.0, 0.6, d.y));
    col = mix(col, mix(col, cool, K.y) * K.x, duskW);
  }
  return col;
}`;
export const SKY_SHAPE = 'col = srShapeSky(col, dh);';

interface Sky { sun: { y: number }; cloudTop: number[]; cloudBottom: number[]; cloudSun: number[] }

export function writeHaze(s: Sky, e: EnvState): void {
  const { deck, fair } = hazeWeights(e, s.sun.y);
  const H = HAZE;
  setSlot(S_AIR, H.thin * deck + H.thinFair * fair, (1 - H.air) * deck + (1 - H.airFair) * fair, H.airCool * (deck + 0.5 * fair), H.veil * deck);
  setSlot(S_FAR, H.deep * deck, H.mute * deck, H.veilFrom, H.vivid * deck);
  // Mean of the deck as the cloud march lights it.
  const mean = 0.6 * lum(s.cloudTop) + 0.8 * lum(s.cloudBottom) + 0.1 * lum(s.cloudSun);
  const u = deckUniforms;
  u.uDeck.value.set(mix(1, H.deck, deck), H.deckContrast * deck, Math.max(mean, 1e-4), H.detail * deck);
  const c = H.deckCool * deck;
  u.uDeckTint.value.set(mix(1, 0.88, c), mix(1, 1.02, c), mix(1, 1.1, c));
  // Only a high sun; low evening light keeps its colour.
  const f = fair * sm(0.25, 0.5, s.sun.y);
  u.uClear.value.set(mix(1, H.clear, f), H.pale * f, f, 0);
}

export const clearHaze = () => { setSlot(S_AIR, 0); setSlot(S_FAR, 0); };

export const cloudHazeScale = (e: EnvState, sunY: number) => mix(1, HAZE.cloudHaze, hazeWeights(e, sunY).deck);

/**
 * Optional: under late-day overcast, drop the warm white balance of the golden-hour grade.
 * `?hazeneutral=0` turns this off and leaves the rest of the haze step on.
 */
export const HAZE_NEUTRAL = {
  on: typeof location === 'undefined' || new URLSearchParams(location.search).get('hazeneutral') !== '0',
  /** Share of the warm balance removed. */
  amount: 1,
};
if (typeof window !== 'undefined') (window as { __hazeNeutral?: unknown }).__hazeNeutral = HAZE_NEUTRAL;

/** Adjusts the blended grade in place. */
export function hazeNeutral(L: { warm: number; cool: number }, e: EnvState): void {
  if (!HAZE_NEUTRAL.on) return;
  const n = HAZE_NEUTRAL.amount * hazeWeights(e, e.sunDir?.y ?? 0.8).deck;
  if (n <= 0) return;
  L.warm = mix(L.warm, 1, n); L.cool = mix(L.cool, 1, n);
}
