/** Optional connection to the lighting team's render kernel. Everything here tolerates its absence. */
import type { IUniform, Material, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import type { MatExt } from '../core/env';

interface RGB { r: number; g: number; b: number }
export interface RenderEnv {
  time: number; night: number; wetness: number; overcast: number; lightIntensity: number; capture: boolean;
  lightDir: { x: number; y: number; z: number }; lightColor: RGB; skyColor: RGB; wind: [number, number];
}
export interface UplightDesc { position: { x: number; y: number; z: number }; preset: string; color: number; intensity: number; range: number; direction: { x: number; y: number; z: number }; cone: number; mode: 'night' }
export interface RenderKernel {
  addLights?(l: UplightDesc[]): () => void;
  env?: RenderEnv;
  extendMaterial?<M extends Material>(m: M, ext: MatExt & { order?: number }): M;
  bindSharedUniforms?(u: Record<string, IUniform>): Record<string, IUniform>;
  sharedSlotData?(): Float32Array;
  lookTuning?: { decorators?: ((m: Material, role: string) => void)[]; foliageLight?: ((s: WebGLProgramParametersWithUniforms, leaf: string) => boolean) | null };
  fogGlsl?(): string;
  sunMasks?: { live: unknown[]; version: number };
  sunMaskExcludes?(x: number, y: number, z: number): boolean;
}

const mods = import.meta.glob<RenderKernel>('../../../render/lighting/shared/index.ts', { eager: true });
export const kernel: RenderKernel | null = Object.values(mods)[0] ?? null;

type HostExtend = (m: Material, o: Record<string, unknown>) => Material;
let hostExtend: HostExtend | null = null;
/** Hook `ctx.materials.extend` so vegetation joins the lighting team's hooks. */
export function setHostExtend(fn: HostExtend | null) { hostExtend = fn; }

export function applyHostHooks(m: Material, wettable: number) {
  if (!hostExtend) return;
  try { hostExtend(m, { wettable }); m.userData.srAdopted = true; } catch { /* hooks are optional */ }
}

/** Chain a shader patch onto a material. */
export function extend<M extends Material>(m: M, id: string, uniforms: Record<string, IUniform>, apply: (s: WebGLProgramParametersWithUniforms, r: WebGLRenderer) => void): M {
  if (kernel?.extendMaterial) return kernel.extendMaterial(m, { id, uniforms, apply, order: -10 });
  const prev = Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile') ? m.onBeforeCompile : null;
  const prevKey = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => { prev?.call(m, s, r); Object.assign(s.uniforms, uniforms); apply(s, r); };
  m.customProgramCacheKey = () => `${prevKey}|${id}`;
  m.needsUpdate = true;
  return m;
}
