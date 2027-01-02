/** Lighting contract for phone content. */
import * as THREE from 'three';
import type { WorldContext } from '../../core/world-types';
import type { PhoneLook } from '../core/services';
import type { LookPhase } from './presets';

export type { LookPhase } from './presets';

/** Optional extras understood by `phoneMaterial`. */
export interface PhoneMaterialExtras {
  /** Scale emission by the night factor, so lamps and windows are dark by day. */
  nightEmissive?: boolean;
  /** 0..1 strength of a soft sun highlight and sky sheen (glass, wet or polished surfaces). */
  gloss?: number;
  /** 0..1 how much direct sunlight reaches the surface. Default 1. */
  sunShare?: number;
  /** Set false to leave fog out. */
  fog?: boolean;
  alphaMap?: THREE.Texture | null;
  depthWrite?: boolean;
  polygonOffset?: number;
}

export type PhoneMaterialOpts = Parameters<PhoneLook['material']>[0] & PhoneMaterialExtras;

/**
 * What the `phoneLook` service offers beyond the shared contract. Read it with `getPhoneLook`.
 *
 * Conventions of the shared uniforms, all in linear scene light:
 * - `uSunDir` points toward the key light (the sun by day, floodlighting after dark).
 * - `uSunColor`, `uSkyColor`, `uGroundColor` multiply albedo directly:
 *   `lit = albedo * (mix(uGroundColor, uSkyColor, n.y * 0.5 + 0.5) + uSunColor * max(dot(n, uSunDir), 0.0))`.
 * - `uFogColor` is mixed in before tone mapping with `smoothstep(uFogRange.x, uFogRange.y, viewDepth)`.
 * End custom fragment shaders with `#include <tonemapping_fragment>` and `#include <colorspace_fragment>`.
 */
export interface PhoneLookService extends PhoneLook {
  readonly phase: LookPhase;
  /** Track whose tuning is applied, or null. */
  readonly track: string | null;
  readonly exposure: number;
  /** Increments whenever the lighting changes. */
  readonly version: number;
  /** Small prefiltered reflection map, the same one as `scene.environment`. */
  readonly envMap: THREE.Texture | null;
  material(o: PhoneMaterialOpts): THREE.Material;
  /** The animated water material, for water surfaces drawn by other content. Shared: do not dispose. */
  waterMaterial(): THREE.Material;
  /** Show or hide the default water plane at the city's water level. */
  setWater(on: boolean): void;
  /** Called after the lighting changes. Returns an unsubscribe function. */
  onChange(fn: (look: PhoneLookService) => void): () => void;
}

/**
 * GLSL for custom fragment shaders. Pass `phoneLook.uniforms` in the material's uniforms.
 * Declares the shared uniforms and adds `phoneLight(n)`, `phoneFog(c, depth)`.
 */
export const PHONE_LIGHT_GLSL = /* glsl */ `
uniform float uNight;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform vec3 uFogColor;
uniform vec2 uFogRange;
uniform float uTime;
vec3 phoneLight(vec3 n) {
  return mix(uGroundColor, uSkyColor, n.y * 0.5 + 0.5) + uSunColor * max(dot(n, uSunDir), 0.0);
}
vec3 phoneFog(vec3 c, float depth) {
  return mix(c, uFogColor, smoothstep(uFogRange.x, uFogRange.y, depth));
}
`;

/** Plain lit material used until the look system is up. */
export function basicMaterial(o: PhoneMaterialOpts): THREE.Material {
  const base = { map: o.map ?? null, color: o.color ?? 0xffffff, vertexColors: !!o.vertexColors, alphaTest: o.alphaTest ?? 0, transparent: !!o.transparent, opacity: o.opacity ?? 1, side: o.side ?? THREE.FrontSide };
  if (o.unlit) return new THREE.MeshBasicMaterial(base);
  return new THREE.MeshLambertMaterial({ ...base, emissiveMap: o.emissiveMap ?? null, emissive: o.emissive ?? (o.emissiveMap ? 0xffffff : 0x000000), emissiveIntensity: o.emissiveIntensity ?? 1 });
}

/** The full look service, or undefined when it is absent. */
export function getPhoneLook(ctx: Pick<WorldContext, 'services'>): PhoneLookService | undefined {
  const s = ctx.services.get('phoneLook') as Partial<PhoneLookService> | undefined;
  return s && typeof s.onChange === 'function' ? (s as PhoneLookService) : undefined;
}

/** A lit material that follows the phone scene's light and fog. */
export function phoneMaterial(ctx: WorldContext, o: PhoneMaterialOpts): THREE.Material {
  return ctx.services.get('phoneLook')?.material(o) ?? basicMaterial(o);
}
