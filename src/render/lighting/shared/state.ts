import { Color, Vector3 } from 'three';
import type { IUniform, PerspectiveCamera, Scene, Texture, WebGLRenderer } from 'three';

/**
 * Shared render state. One instance per page.
 *
 * Radiance scale: scene-linear half float, where a clear high sun has intensity of about 4
 * (three.js units). Use this same reduced scale at every hour; the post exposure compensates.
 * At night keep ambient radiance around 0.005-0.03 and let `baseExposure` lift it.
 */

export type QualityTier = 'low' | 'medium' | 'high' | 'ultra';
export const QUALITY_TIERS: readonly QualityTier[] = ['low', 'medium', 'high', 'ultra'];

export type WeatherPreset = 'clear' | 'partly-cloudy' | 'overcast' | 'rain' | 'storm';

export interface EnvState {
  /** Seconds on the render clock. Follows the capture clock in capture mode. */
  time: number;
  /** Local Singapore time in hours, 0..24. */
  hours: number;
  /** Day of year 1..366 (affects the solar declination). */
  dayOfYear: number;

  // Written by sky.
  /** Unit vector pointing from the scene toward the sun. */
  sunDir: Vector3;
  moonDir: Vector3;
  /** Direction, colour and intensity of the dominant shadow-casting light (sun, or moon at night). */
  lightDir: Vector3;
  lightColor: Color;
  lightIntensity: number;
  /** 0 in full day, 1 in full night. Smooth through civil twilight. Drives every night hook. */
  night: number;
  /** Suggested exposure multiplier for the current hour and weather (1 = midday). */
  baseExposure: number;
  /** Average sky radiance (linear), for fog, water and particles. */
  skyColor: Color;
  horizonColor: Color;

  // Written by weather.
  weather: WeatherPreset;
  /** Rain intensity 0..1. */
  rain: number;
  /** Surface wetness 0..1, lags rain and dries over time. */
  wetness: number;
  /** Standing puddle coverage 0..1, dries slower than wetness. */
  puddles: number;
  cloudCover: number;
  /** 0..1 gloom of heavy cloud. */
  overcast: number;
  /** Multiplier on base aerial-perspective density. */
  haze: number;
  /** Wind in m/s, world xz. */
  wind: [number, number];
  /** Lightning flash 0..1 this frame. */
  lightning: number;

  // Written by whoever hosts the player.
  /** 0 outdoors, 1 in an enclosed interior or underground station. */
  indoor: number;
  /** Exposure multiplier interior owners ask for, blended in by `indoor`. 0 = same as outdoors. */
  indoorExposure: number;
  quality: QualityTier;
  /** True when rendering deterministic captures: snap adaptation, ignore wall clock. */
  capture: boolean;
}

export const env: EnvState = {
  time: 0,
  hours: 16.5,
  dayOfYear: 363,
  sunDir: new Vector3(-0.6, 0.6, 0.4).normalize(),
  moonDir: new Vector3(0.5, 0.7, -0.3).normalize(),
  lightDir: new Vector3(-0.6, 0.6, 0.4).normalize(),
  lightColor: new Color(1, 0.95, 0.88),
  lightIntensity: 3.5,
  night: 0,
  baseExposure: 1,
  skyColor: new Color(0.35, 0.5, 0.75),
  horizonColor: new Color(0.7, 0.78, 0.86),
  weather: 'partly-cloudy',
  rain: 0,
  wetness: 0,
  puddles: 0,
  cloudCover: 0.4,
  overcast: 0.05,
  haze: 1,
  wind: [2.5, -1.5],
  lightning: 0,
  indoor: 0,
  indoorExposure: 0,
  quality: 'high',
  capture: false,
};

export interface RenderContext {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  env: EnvState;
}

/** Lifecycle every render subsystem implements. Calls happen in pipeline order each frame. */
export interface RenderSystem {
  readonly name: string;
  init(ctx: RenderContext): void | Promise<void>;
  update(dt: number, ctx: RenderContext): void;
  /** Called after the main camera is final and before the main scene pass (reflections, probes). */
  preRender?(ctx: RenderContext): void;
  /** Set while loading draws paced frames; systems that capture once hold off. */
  holdCaptures?: boolean;
  setQuality?(tier: QualityTier, ctx: RenderContext): void;
  dispose?(): void;
}

/** Named vec4 slots in the shared uniform array `srEnv[32]`. */
export const ENV_SLOTS = {
  frame: 0, // x time, y night, z baseExposure, w indoor
  lightDir: 1, // xyz toward light, w intensity
  lightColor: 2, // rgb, w lightning
  weather: 3, // x wetness, y puddles, z rain, w overcast
  wind: 4, // xy wind m/s, z cloudCover, w haze
  sky: 5, // rgb skyColor, w quality 0..3
  horizon: 6, // rgb horizonColor, w frame index mod 1024
  view: 7, // xy drawing buffer size, zw 1/size
  camera: 8, // xyz main camera position, w 1 in secondary passes (reflections, probes)
  sun: 9, // xyz true sun direction, w 1 when the shared state is bound
  bakeBox: 32, // xz min, xz max of the shared baked lighting
  probeBox: 33, // xz min, xz max covered by local reflection probes
  cover: 34, // x bake weight, y probe weight, z bake fade metres, w probe fade metres
} as const;

export const ENV_SLOT_COUNT = 64;

const data = new Float32Array(ENV_SLOT_COUNT * 4);
data[ENV_SLOTS.sun * 4 + 3] = 1;

/** All shared uniforms. Assign these same objects to any custom shader's `uniforms`. */
export const sharedUniforms: Record<string, IUniform> = {
  srEnv: { value: data },
};

type Owner = 'sky' | 'lighting' | 'city' | 'weather' | 'water' | 'post' | 'materials' | 'bake' | 'probes';
const RANGES: Record<Owner, [number, number]> = {
  sky: [10, 16],
  lighting: [16, 19],
  city: [19, 24],
  weather: [24, 27],
  water: [27, 29],
  post: [29, 31],
  materials: [31, 32],
  bake: [35, 51],
  probes: [51, 64],
};

/** Index of an owner's i-th private slot. */
export function slotIndex(owner: Owner, i: number): number {
  const [a, b] = RANGES[owner];
  if (i < 0 || a + i >= b) throw new RangeError(`render slot ${owner}[${i}] out of range`);
  return a + i;
}

export function setSlot(slot: number, x: number, y = 0, z = 0, w = 0): void {
  const o = slot * 4;
  data[o] = x; data[o + 1] = y; data[o + 2] = z; data[o + 3] = w;
}

/** Publish where shared baked lighting or local probes apply, so hosts can fade out their stand-ins. */
export function setCoverage(kind: 'bake' | 'probe', box: readonly [number, number, number, number], weight: number, fade = 20): void {
  setSlot(kind === 'bake' ? ENV_SLOTS.bakeBox : ENV_SLOTS.probeBox, box[0], box[1], box[2], box[3]);
  const o = ENV_SLOTS.cover * 4 + (kind === 'bake' ? 0 : 1);
  data[o] = weight; data[o + 2] = Math.max(fade, 0.01);
}

export function sharedSlotData(): Float32Array {
  return data;
}

const envListeners: ((e: EnvState) => void)[] = [];
let lastNight = -1;
let lastWeather = '';

/** CPU-side listener, called when night changes by >0.01 or the weather preset changes. */
export function onEnvChange(fn: (e: EnvState) => void): () => void {
  envListeners.push(fn);
  fn(env);
  return () => {
    const i = envListeners.indexOf(fn);
    if (i >= 0) envListeners.splice(i, 1);
  };
}

let frame = 0;
let vw = 1;
let vh = 1;

export function setSharedViewport(w: number, h: number): void {
  vw = w; vh = h;
  setSlot(ENV_SLOTS.view, w, h, 1 / w, 1 / h);
}

/** Mark rendering into a reflection or probe target, so shaders skip screen-space lookups. */
export function setSecondaryPass(on: boolean): void {
  data[ENV_SLOTS.camera * 4 + 3] = on ? 1 : 0;
}

/** Copy `env` into the shared uniforms. Call once per frame after systems update. */
export function syncSharedUniforms(camera?: { position: Vector3 }): void {
  const e = env;
  frame = (frame + 1) % 1024;
  setSlot(ENV_SLOTS.frame, e.time % 3600, e.night, e.baseExposure, e.indoor);
  setSlot(ENV_SLOTS.lightDir, e.lightDir.x, e.lightDir.y, e.lightDir.z, e.lightIntensity);
  setSlot(ENV_SLOTS.lightColor, e.lightColor.r, e.lightColor.g, e.lightColor.b, e.lightning);
  setSlot(ENV_SLOTS.weather, e.wetness, e.puddles, e.rain, e.overcast);
  setSlot(ENV_SLOTS.wind, e.wind[0], e.wind[1], e.cloudCover, e.haze);
  setSlot(ENV_SLOTS.sky, e.skyColor.r, e.skyColor.g, e.skyColor.b, QUALITY_TIERS.indexOf(e.quality));
  setSlot(ENV_SLOTS.horizon, e.horizonColor.r, e.horizonColor.g, e.horizonColor.b, frame);
  setSlot(ENV_SLOTS.view, vw, vh, 1 / vw, 1 / vh);
  if (camera) setSlot(ENV_SLOTS.camera, camera.position.x, camera.position.y, camera.position.z, 0);
  setSlot(ENV_SLOTS.sun, e.sunDir.x, e.sunDir.y, e.sunDir.z, 1);

  if (Math.abs(e.night - lastNight) > 0.01 || e.weather !== lastWeather) {
    lastNight = e.night;
    lastWeather = e.weather;
    for (const fn of envListeners) fn(e);
  }
}

export const sharedTextureDecls: string[] = [];
export const textureInstallers: ((name: string, u: IUniform) => void)[] = [];

/**
 * Make a texture readable in every built-in material. Call during subsystem init, before the
 * first render. Apple GPUs expose only 16 samplers per stage, so use at most 4 in total.
 * Update contents in place (DataTexture.needsUpdate, or render into the same target).
 * Never sample the texture in the same pass that renders into it.
 */
export function registerSharedTexture(name: string, texture: Texture, glslType = 'sampler2D'): void {
  if (sharedUniforms[name]) return;
  // three.js clones ShaderLib uniforms per material and refuses render target textures.
  // `undefined` passes the clone check and still stops WebGLTextures from re-uploading.
  const t = texture as unknown as { clone: () => Texture; isRenderTargetTexture?: boolean };
  t.clone = () => texture;
  if (t.isRenderTargetTexture) t.isRenderTargetTexture = undefined;
  sharedUniforms[name] = { value: texture };
  sharedTextureDecls.push(`uniform ${glslType} ${name};`);
  for (const fn of textureInstallers) fn(name, sharedUniforms[name]!);
}
