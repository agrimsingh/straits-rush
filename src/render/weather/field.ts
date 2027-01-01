import { sampleNoise } from './noise';

/**
 * Where water sits on flat, open ground. MODEL_GLSL mirrors the functions below so gameplay
 * queries match what is drawn.
 */
export const MACRO_TILE = 22;
export const WARP_TILE = 61;
const C = 0.8, S = 0.6;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Restore a roughly uniform spread after averaging two independent uniform fields. */
const respread = (v: number) => (v < 0.5 ? 2 * v * v : 1 - 2 * (1 - v) * (1 - v));

/** basin: 0 deepest .. 1 highest. dry: order in which patches dry, low dries last. */
export function fields(x: number, z: number): { basin: number; dry: number } {
  const u = x / MACRO_TILE, v = z / MACRO_TILE;
  const ru = (C * x + S * z) / WARP_TILE, rv = (C * z - S * x) / WARP_TILE;
  const basin = respread(0.5 * (sampleNoise(u, v, 0) + sampleNoise(ru, rv, 0)));
  const dry = 0.6 * sampleNoise(u, v, 1) + 0.4 * basin;
  return { basin, dry };
}

export const MAX_COVER = 0.36;
const EDGE = 0.07;
const RIM = 0.14;

export function puddleAt(basin: number, amount: number): number {
  const l = amount * MAX_COVER;
  return (1 - smoothstep(l - EDGE, l, basin)) * smoothstep(0, 0.1, amount);
}

/** Patchy film. Standing water leaves a damp margin around it. */
export function filmAt(wetness: number, amount: number, basin: number, dry: number): number {
  const film = smoothstep(dry - 0.1, dry + 0.1, wetness * 1.2 - 0.1);
  const l = amount * MAX_COVER;
  const rim = (1 - smoothstep(l, l + RIM * amount, basin)) * smoothstep(0, 0.2, amount) * 0.85;
  return Math.max(film, rim);
}

export const MODEL_GLSL = /* glsl */ `
vec2 srWxMacroUv(vec2 p) { return p / ${MACRO_TILE.toFixed(1)}; }
vec2 srWxWarpUv(vec2 p) { return vec2(${C} * p.x + ${S} * p.y, ${C} * p.y - ${S} * p.x) / ${WARP_TILE.toFixed(1)}; }
float srWxBasin(vec4 a, vec4 b) { float v = 0.5 * (a.r + b.r); return v < 0.5 ? 2.0 * v * v : 1.0 - 2.0 * (1.0 - v) * (1.0 - v); }
float srWxDry(vec4 a, float basin) { return 0.6 * a.g + 0.4 * basin; }
float srWxPuddle(float basin, float amount, float soft) {
  float l = amount * ${MAX_COVER};
  return (1.0 - smoothstep(l - max(${EDGE}, soft), l + max(soft - ${EDGE}, 0.0) * 0.5, basin)) * smoothstep(0.0, 0.1, amount);
}
float srWxFilm(float wetness, float amount, float basin, float dry) {
  float film = smoothstep(dry - 0.1, dry + 0.1, wetness * 1.2 - 0.1);
  float l = amount * ${MAX_COVER};
  float rim = (1.0 - smoothstep(l, l + max(${RIM} * amount, 1e-3), basin)) * smoothstep(0.0, 0.2, amount) * 0.85;
  return max(film, rim);
}
`;
