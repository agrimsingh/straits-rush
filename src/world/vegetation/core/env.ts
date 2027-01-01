import { assetIO } from '../../../core/assets-io';
import type { QualityTier } from '../../../core/quality';
import type { IUniform, Material, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';

/**
 * Adapter between vegetation and the host renderer, so vegetation modules never import engine or
 * lighting internals directly. The integration layer fills `vegEnv` and swaps `host` hooks.
 */
export type VegQuality = QualityTier;

export const vegEnv = {
  time: 0,
  /** Wind m/s in world xz. */
  wind: [2.5, -1.5] as [number, number],
  /** Unit vector toward the dominant light. */
  lightDir: [0.4, 0.8, 0.4] as [number, number, number],
  lightColor: [1, 0.95, 0.88] as [number, number, number],
  lightIntensity: 3.5,
  skyColor: [0.35, 0.5, 0.75] as [number, number, number],
  wetness: 0,
  overcast: 0,
  night: 0,
  quality: 'high' as VegQuality,
  capture: false,
};

/**
 * Shared uniforms. GLSL:
 *  vegU[0] = time, wetness, overcast, night
 *  vegU[1] = wind.x, wind.z, wind speed, gust
 *  vegU[2] = lightDir.xyz, intensity
 *  vegU[3] = lightColor.rgb, quality 0..3
 *  vegU[4] = skyColor.rgb, 0
 *  vegU[5] = main camera xyz, 0
 */
const data = new Float32Array(24);
export const vegUniforms: Record<string, IUniform> = { vegU: { value: data } };
export const VEG_GLSL = /* glsl */ `
#ifndef VEG_ENV
#define VEG_ENV
uniform vec4 vegU[6];
#define vegTime vegU[0].x
#define vegWet vegU[0].y
#define vegOvercast vegU[0].z
#define vegNight vegU[0].w
#define vegWind vegU[1].xy
#define vegWindSpeed vegU[1].z
#define vegGust vegU[1].w
#define vegLightDir vegU[2].xyz
#define vegLightI vegU[2].w
#define vegLightCol vegU[3].rgb
#define vegQ vegU[3].w
#define vegSky vegU[4].rgb
#define vegCam vegU[5].xyz
#endif
`;
const QI: Record<VegQuality, number> = { low: 0, medium: 1, high: 2, ultra: 3 };

export function syncVegUniforms(cam: { x: number; y: number; z: number }): void {
  const e = vegEnv, t = e.time % 3600;
  const sp = Math.hypot(e.wind[0], e.wind[1]);
  const gust = 0.75 + 0.25 * Math.sin(t * 0.37) + 0.15 * Math.sin(t * 0.91 + 1.3);
  data.set([t, e.wetness, e.overcast, e.night, e.wind[0], e.wind[1], sp, gust,
    e.lightDir[0], e.lightDir[1], e.lightDir[2], e.lightIntensity,
    e.lightColor[0], e.lightColor[1], e.lightColor[2], QI[e.quality],
    e.skyColor[0], e.skyColor[1], e.skyColor[2], 0, cam.x, cam.y, cam.z, 0]);
}

export interface MatExt { id: string; uniforms?: Record<string, IUniform>; apply: (s: WebGLProgramParametersWithUniforms, r: WebGLRenderer) => void }

export const host = {
  /** Fetch bytes for a path relative to the vegetation asset root. */
  load: (rel: string): Promise<ArrayBuffer> => assetIO.read(`vegetation/${rel}`),
  url: (rel: string): string => `/__cursor/assets/vegetation/${rel}`,
  /** Patch a built-in material. Replaced by the lighting team's composer when available. */
  extend: <M extends Material>(mat: M, ext: MatExt): M => {
    const prev = Object.prototype.hasOwnProperty.call(mat, 'onBeforeCompile') ? mat.onBeforeCompile : null;
    const prevKey = mat.customProgramCacheKey();
    mat.onBeforeCompile = (s, r) => {
      prev?.call(mat, s, r);
      if (ext.uniforms) Object.assign(s.uniforms, ext.uniforms);
      ext.apply(s, r);
    };
    mat.customProgramCacheKey = () => `${prevKey}|${ext.id}`;
    mat.needsUpdate = true;
    return mat;
  },
};

