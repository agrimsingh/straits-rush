import type { EnvState } from '../shared';

/**
 * Fill rebalance. Everything here is folded into values the renderer already uses: the fill
 * gains, the sun intensity and the rough mips of the environment map. No per-pixel work is added.
 */
export const DAYFILL = {
  /** Diffuse fill gain in clear sunshine; the base gain is 0.5. */
  fill: 0.76,
  /** Rough-reflection gain in clear sunshine; the base gain is 0.675. */
  rough: 0.8,
  /** Direct sun given back for the fill that sunlit surfaces gain. */
  sunTrim: 0.22,
  /** How far diffuse fill is pulled toward neutral grey. Mirror reflections keep their colour. */
  neutral: 0.85,
  /** Extra fill on walls, standing in for light bounced off sunlit ground. */
  bounce: 0.15,
  /** Further fill on walls facing away from the sun, which see sunlit facades opposite. */
  away: 0.18,
  /** Fill taken back from walls facing the sun. */
  toward: 0.2,
  /** Fill taken back from undersides. */
  under: 0.45,
  /** Under the photographic sky: scale on its daylight fill, and how far its low sun is calmed. */
  photoFill: 0.92,
  photoCalm: 0.1,
  /** Extra fill at dusk, before practical lights carry the scene. */
  dusk: 0.3,
};

const smoothstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** 0..1 share of clear daylight. Zero near sunset and under heavy cloud. */
export const dayWeight = (e: EnvState): number =>
  smoothstep(0.03, 0.25, e.sunDir.y) * (1 - smoothstep(0.15, 0.75, Math.max(e.overcast, e.rain)));

/** 0..1 high sun; low afternoon sun keeps more of its colour. */
export const highSun = (e: EnvState): number => smoothstep(0.25, 0.55, e.sunDir.y);

/** 0..1 deep night. */
export const nightWeight = (e: EnvState): number => smoothstep(-0.1, -0.24, e.sunDir.y);
/** Extra fill through dusk, fading out in deep night. */
export const nightFill = (e: EnvState): number => mix(1 + DAYFILL.dusk * smoothstep(-0.02, -0.12, e.sunDir.y), 1, nightWeight(e));

export const sunScale = (w: number): number => 1 - DAYFILL.sunTrim * w;
export const fillGain = (base: number, w: number): number => mix(base, Math.max(base, DAYFILL.fill), w);
export const roughGain = (base: number, w: number): number => mix(base, Math.max(base, DAYFILL.rough), w);

/** Shaping baked into the rough environment mips: neutralise, away, toward, under. */
export function fillShape(e: EnvState, w = dayWeight(e)): [number, number, number, number] {
  const k = DAYFILL;
  return [k.neutral * w * (0.6 + 0.4 * highSun(e)), k.away * w, k.toward * w, k.under * w];
}


/** Share of the photographic sky in the current lighting, for the grade. */
export const photoSky = { weight: 0 };

/** `photo` is the share of the photographic sky, which brings its own fill level. */
export const mixedFill = (base: number, w: number, photo: number): number => mix(fillGain(base, w), base * mix(1, DAYFILL.photoFill, w), photo);
export const mixedSun = (w: number, photo: number): number => mix(sunScale(w), 1, photo);

/** Pulls a strongly coloured low sun part of the way to neutral, in place. */
export function calmSun(c: { r: number; g: number; b: number }, e: EnvState, photo: number): void {
  const k = DAYFILL.photoCalm * photo * smoothstep(0.6, 0.25, e.sunDir.y) * smoothstep(-0.02, 0.05, e.sunDir.y);
  if (k <= 0) return;
  const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  c.r = mix(c.r, l, k); c.g = mix(c.g, l, k); c.b = mix(c.b, l, k);
}
