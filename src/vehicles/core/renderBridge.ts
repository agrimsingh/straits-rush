/**
 * Loosely coupled access to the lighting team's shared kernel. Every call has a harmless
 * fallback when that kernel is absent, so vehicles and effects work in isolation.
 */
import * as THREE from 'three';
import { DefaultMaterials } from '../../core/materials';
import type { MaterialOpts, MaterialService } from '../../core/world-types';

type Kernel = Record<string, any>;
const found = import.meta.glob<Kernel>('../../render/lighting/shared/index.ts', { eager: true });
/** Raw kernel module or null. */
export const renderKernel: Kernel | null = Object.values(found)[0] ?? null;

export interface MovingLightHandle {
  position: { x: number; y: number; z: number };
  color?: THREE.ColorRepresentation;
  intensity: number;
  range: number;
  enabled: boolean;
  release(): void;
}
export interface WakeHandle { position: { x: number; y: number; z: number }; width: number; strength: number; enabled: boolean; release(): void }

const post = import.meta.glob<Kernel>('../../render/post/look/index.ts', { eager: true });
/** The post stack's time-of-day grade, or null. */
export const renderLook: Kernel | null = Object.values(post)[0] ?? null;

export const liveEnv = (): Kernel | null => (live ? renderKernel?.env ?? null : null);
export const frameTargets = (): Kernel | null => renderKernel?.frameTargets ?? null;

export function movingLight(position: THREE.Vector3Like, o: { color?: THREE.ColorRepresentation; intensity?: number; range?: number; preset?: 'headlight' | 'fx'; mode?: 'night' | 'always'; direction?: THREE.Vector3Like; cone?: number } = {}): MovingLightHandle | null {
  return renderKernel?.addMovingLight?.({ position, preset: 'fx', mode: 'always', ...o }) ?? null;
}
export function waterWake(position: THREE.Vector3Like, width = 1.4): WakeHandle | null { return renderKernel?.addWake?.(position, width) ?? null; }
export function waterSplash(p: THREE.Vector3Like, strength = 1) { renderKernel?.splash?.(p, strength); }
export function waterRipple(p: THREE.Vector3Like, strength = 0.3) { renderKernel?.ripple?.(p, strength); }

/** Uniforms and GLSL for custom shaders that should take scene fog via `srApplyFog(c, worldPos)`. */
export function fxFog(uniforms: Record<string, THREE.IUniform>): string {
  if (live && renderKernel?.bindSharedUniforms && renderKernel.fogGlsl) {
    renderKernel.bindSharedUniforms(uniforms);
    return renderKernel.fogGlsl();
  }
  return 'vec3 srApplyFog(vec3 c, vec3 p) { return c; }\n';
}

type Ext = { id: string; order?: number; uniforms?: Record<string, THREE.IUniform>; apply(shader: THREE.WebGLProgramParametersWithUniforms, r: THREE.WebGLRenderer): void };

const exts = new WeakMap<THREE.Material, Ext[]>();

/** Chain a shader patch. Keep the standard #include tags. */
export function patchMaterial<M extends THREE.Material>(mat: M, ext: Ext): M {
  // Keep `id` live: shared item programs decide theirs when compiled.
  if (renderKernel?.extendMaterial) return renderKernel.extendMaterial(mat, { ...ext, get id() { return ext.id; }, apply: (sh: THREE.WebGLProgramParametersWithUniforms, r: THREE.WebGLRenderer) => { ext.apply(sh, r); if (!sh.fragmentShader.includes('#define SRD_BODY')) sh.fragmentShader = '#define SRD_BODY\n' + sh.fragmentShader; } });
  let st = exts.get(mat);
  if (!st) exts.set(mat, (st = []));
  const list = st;
  if (!st.length) {
    const own = Object.prototype.hasOwnProperty.call(mat, 'onBeforeCompile') ? mat.onBeforeCompile : null;
    mat.onBeforeCompile = (sh, r) => {
      own?.call(mat, sh, r);
      for (const e of list) { if (e.uniforms) Object.assign(sh.uniforms, e.uniforms); e.apply(sh, r); }
    };
    mat.customProgramCacheKey = () => 'veh:' + list.map((e) => e.id).join('|');
  }
  const i = st.findIndex((e) => e.id === ext.id);
  if (i >= 0) st.splice(i, 1);
  st.push(ext);
  mat.needsUpdate = true;
  return mat;
}

export function injectChunk(src: string, chunk: string, code: string, where: 'before' | 'after' = 'after'): string {
  const tag = `#include <${chunk}>`;
  return src.replace(tag, where === 'after' ? `${tag}\n${code}\n` : `\n${code}\n${tag}`);
}

/** True while the engine's placeholder lighting is active. */
export const isStubLighting = (m?: MaterialService) => !m || m instanceof DefaultMaterials;

let merging: boolean | null = null;
/** Whether near-duplicate vehicle materials share one program. `?vehmerge=0` keeps them apart. */
export function mergeShaders(): boolean {
  merging ??= !(typeof location !== 'undefined' && /[?&]vehmerge=(0|false|off)\b/.test(location.search));
  return merging;
}
/** Override the switch, for tests. */
export function setMergeShaders(on: boolean | null) { merging = on; }

const sharedCaps = new WeakMap<THREE.Material, THREE.IUniform<number>>();
/** Lights per cell in the uncapped loop of the city lighting. */
export function uncappedLights(glsl?: string): number {
  const c = THREE.ShaderChunk as unknown as Record<string, string>;
  const m = /#elif defined\(SRC_CAP\)\s*for \(int i = 0; i < SRC_CAP; i\+\+\) \{\s*#else\s*for \(int i = 0; i < (\d+); i\+\+\)/.exec(glsl ?? `${c.clipping_planes_pars_fragment}\n${c.lights_fragment_begin}`);
  return m ? Number(m[1]) : 0;
}
/** Carry `capLights` in a uniform, so capped and uncapped copies of this material share a program. */
export function shareLightCap<M extends THREE.Material>(m: M): M {
  if (!renderKernel || !mergeShaders() || sharedCaps.has(m)) return m;
  const cap = { value: 0 };
  sharedCaps.set(m, cap);
  return patchMaterial(m, { id: 'veh-lights-u', order: 100, uniforms: { uVehCap: cap }, apply: (sh) => {
    const all = uncappedLights();
    if (!all) return;
    if (!cap.value) cap.value = all;
    sh.fragmentShader = `uniform int uVehCap;\n#define SRC_CAP uVehCap\n${sh.fragmentShader}`;
  } });
}

/** Limit local lights per pixel, keeping specular. For rivals and distant LODs. */
export function capLights<M extends THREE.Material>(m: M, n = 3): M {
  const cap = sharedCaps.get(m);
  if (cap) { cap.value = n; return m; }
  return renderKernel ? patchMaterial(m, { id: `veh-lights-${n}`, order: 100, apply: (sh) => { sh.fragmentShader = `#define SRC_CAP ${n}\n${sh.fragmentShader}`; } }) : m;
}

/** Mark a material shared and let the lighting team adopt it. `shared` reads wetness from a uniform so materials with different wetness share a program. */
export function adoptMaterial<M extends THREE.Material>(m: M, svc?: MaterialService, opts: MaterialOpts = { wettable: 1 }, shared = false): M {
  if (!m.userData.__adopted) {
    m.userData.__adopted = true;
    if (svc?.extend && !isStubLighting(svc)) m = svc.extend(m, opts) as M;
    if (renderKernel && (m as any).isMeshStandardMaterial) {
      const wet = Number(opts.wettable ?? 1).toFixed(2);
      if (shared) patchMaterial(m, { id: 'veh-surface-u', order: 100, uniforms: { uVehWet: { value: Number(wet) } }, apply: (sh) => {
        sh.fragmentShader = 'uniform float uVehWet;\n' + injectChunk(sh.fragmentShader, 'lights_fragment_begin', '#ifdef SR_LIT\nsrPuddleMask = 0.0; srWetMask *= uVehWet;\n#endif', 'before');
      } });
      else patchMaterial(m, { id: `veh-surface-${wet}`, order: 100, apply: (sh) => {
        sh.fragmentShader = injectChunk(sh.fragmentShader, 'lights_fragment_begin', `#ifdef SR_LIT\nsrPuddleMask = 0.0; srWetMask *= ${wet};\n#endif`, 'before');
      } });
    }
  }
  m.userData.shared = true;
  return m;
}

const subs = import.meta.glob<Kernel>(['../../render/sky/index.ts', '../../render/lighting/sun/index.ts', '../../render/water/index.ts'], { eager: true });
let live = false;
/** Called by the vehicle and fx systems when the engine's render system is running. */
export function setRenderLive(on: boolean) { live = on && !!renderKernel; }
export const hasRenderSky = () => live && Object.keys(subs).some((k) => k.includes('/sky/') || k.includes('/sun/'));
/** The engine render system already drives kart wakes on water. */
export const hasRenderWater = () => live && Object.keys(subs).some((k) => k.includes('/water/'));

export interface LightInfo {
  /** Multiply display-referred emissive values by this to keep them steady as exposure adapts. */
  exposureComp: number;
  /** Scene-referred light colour * intensity and ambient sky radiance, for lighting smoke. */
  sun: THREE.Color; sky: THREE.Color; sunDir: THREE.Vector3;
  night: number;
}
export const makeLightInfo = (): LightInfo => ({ exposureComp: 1, sun: new THREE.Color(), sky: new THREE.Color(), sunDir: new THREE.Vector3(0, 1, 0), night: 0 });

export function readLightInfo(env: { night: number; sunDir: THREE.Vector3Like }, o: LightInfo): LightInfo {
  o.night = env.night;
  const k = hasRenderSky() ? renderKernel!.env : null;
  if (k) {
    const ft = renderKernel!.frameTargets;
    const ex = ft && ft.exposure && ft.exposure !== 1 ? ft.exposure : k.baseExposure || 1;
    o.exposureComp = 1 / Math.max(0.2, ex);
    o.sun.copy(k.lightColor).multiplyScalar(k.lightIntensity);
    o.sky.copy(k.skyColor);
    o.sunDir.copy(k.lightDir);
    o.night = k.night;
    return o;
  }
  o.exposureComp = 1;
  o.sun.setRGB(3.2, 3.0, 2.7).lerp(NIGHT_SUN, env.night);
  o.sky.setRGB(0.5, 0.6, 0.75).lerp(NIGHT_SKY, env.night);
  o.sunDir.set(env.sunDir.x, Math.max(0.25, env.sunDir.y), env.sunDir.z).normalize();
  return o;
}
const NIGHT_SUN = new THREE.Color(0.3, 0.38, 0.6), NIGHT_SKY = new THREE.Color(0.06, 0.07, 0.1);
