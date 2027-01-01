import * as THREE from 'three';
import { extendMaterial, inject, installSharedShaders, type MaterialExtension } from '../../lighting/shared/shader';
import { pbrGlsl } from '../pbr/glsl';
import { loadPbr, pbrUniforms } from '../pbr/store';
import { WEAR_AUTO, wearGlsl } from './glsl';
import { wearClass, type WearPresetName } from './presets';
import { wearLite, wearUniforms } from './state';

export interface WearAttach {
  /** Surface class, a material name such as 'granite', or 'auto'. Default 'auto'. */
  preset?: WearPresetName | (string & {});
  /** 1 = well kept. */
  strength?: number;
  /** Multiplier on the gloss limit. Above 1 for honed stone or terrazzo, below 1 for mirror-polished marble. */
  satin?: number;
  /** World Y of up to four floor levels. */
  floors?: number | readonly number[];
  /** Panel size in metres for per-panel variation. */
  panel?: readonly [number, number];
  /** Row offset of the panel layout, 0..1. */
  bond?: number;
  /** 0 outdoors .. 1 indoors. Default: indoors when the material has SR_LOCAL_ENV or a lightmap. */
  indoor?: number;
  /** Default foot traffic on floors, 0..1. */
  walk?: number;
  /** 'object' keeps the pattern fixed to moving meshes. */
  space?: 'world' | 'object';
  /** Bind the shared scan data (one sampler) when the host does not already include pbrGlsl. */
  scans?: boolean;
  /** GLSL statements editing `WearIn w`, with `vec3 wearW` and `vec3 wearN` in scope. */
  select?: string;
  /** GLSL vec2 in metres for the pattern. */
  uv?: string;
  /** GLSL run after the lookup with `WearOut wearO` in scope. */
  after?: string;
  pars?: string;
  /** Stable program key when using custom GLSL. */
  key?: string;
}

const NEEDS = ['common', 'lights_physical_fragment', 'lights_fragment_end'].map((c) => `#include <${c}>`);
export const canWear = (f: string) => NEEDS.every((n) => f.includes(n)) && !f.includes('#define WEAR_API');

/** The chunk for the current tier. */
export const wearChunk = () => (wearLite() ? '#define WEAR_LITE\n' : '') + wearGlsl;

/** Put the wear chunk into a fragment shader, after pbrGlsl when that is present. */
export function withWearGlsl(f: string, pars = '', scans = false): string {
  const chunk = wearChunk() + pars;
  // After every host declaration, including pbrGlsl.
  if (f.includes('#define PBR_API') && f.includes('#include <lights_pars_begin>')) return inject(f, 'lights_pars_begin', chunk);
  return inject(f, 'common', (scans ? `#define PBR_ONE_SAMPLER\n${pbrGlsl}` : '') + chunk);
}

export const wearScanUniforms = { pbrData: pbrUniforms.pbrData, pbrBox: pbrUniforms.pbrBox, pbrState: pbrUniforms.pbrState };

/** Specular compensation where indoor reflections are a flat tone. */
export const WEAR_SPEC = /* glsl */ `
#if defined(SR_LIT) && !defined(SR_LOCAL_ENV)
reflectedLight.indirectSpecular *= mix(1.0, wearO.spec * clamp(1.0 - wearO.dRough * 1.5, 0.6, 1.3), clamp(srIndoorMix, 0.0, 1.0));
#endif`;

export function wearFloors(f?: number | readonly number[]): THREE.Vector4 {
  const l = f === undefined ? [] : typeof f === 'number' ? [f] : f;
  return new THREE.Vector4(l[0] ?? -1e5, l[1] ?? -1e5, l[2] ?? -1e5, l[3] ?? -1e5);
}

export function wearExtension(mat: THREE.Material, opt: WearAttach | string): MaterialExtension | null {
  const o: WearAttach = typeof opt === 'string' ? { preset: opt } : opt;
  const name = o.preset ?? 'auto';
  const cls = name === 'auto' ? WEAR_AUTO : wearClass(name);
  if (cls < 0) return null;
  const std = mat as THREE.MeshStandardMaterial;
  const indoor = o.indoor ?? ((std.defines && 'SR_LOCAL_ENV' in std.defines) || std.lightMap ? 1 : 0);
  const obj = o.space === 'object';
  const custom = !!(o.select || o.uv || o.pars || o.after);
  const id = `wear${wearLite() ? '-l' : ''}${obj ? '-o' : ''}${o.scans ? '-s' : ''}${custom ? `:${o.key ?? [o.select, o.uv, o.pars, o.after].join('|')}` : ''}`;
  if (o.scans) void loadPbr();
  const uniforms: Record<string, THREE.IUniform> = {
    ...wearUniforms,
    wearCfg: { value: new THREE.Vector4(cls, o.strength ?? 1, indoor, o.walk ?? 0) },
    wearPanel: { value: new THREE.Vector4(o.panel?.[0] ?? 0, o.panel?.[1] ?? 0, o.bond ?? 0, o.satin ?? 1) },
    wearFloors: { value: wearFloors(o.floors) },
  };
  return {
    id, order: 30, uniforms,
    apply(sh) {
      let f = sh.fragmentShader;
      if (!canWear(f) || (obj && !sh.vertexShader.includes('#include <begin_vertex>'))) return;
      if (f.includes('#define PBR_API')) Object.assign(sh.uniforms, { ...pbrUniforms, ...sh.uniforms });
      else if (o.scans) Object.assign(sh.uniforms, wearScanUniforms);
      if (obj) sh.vertexShader = inject(inject(sh.vertexShader, 'common', 'varying vec3 vWearP; varying vec3 vWearN;'), 'begin_vertex', 'vWearP = position; vWearN = normal;');
      f = withWearGlsl(f, `uniform vec4 wearCfg; uniform vec4 wearPanel; uniform vec4 wearFloors;\n${obj ? 'varying vec3 vWearP; varying vec3 vWearN;' : ''}\n${o.pars ?? ''}`, o.scans);
      f = inject(f, 'lights_physical_fragment', `WearOut wearO;
{
  mat3 wearV = transpose(mat3(viewMatrix));
  vec3 wearW = wearV * (-vViewPosition - viewMatrix[3].xyz), wearN = normalize(wearV * nonPerturbedNormal);
  WearIn w = wearInput(int(wearCfg.x + 0.5), ${obj ? 'vWearP, normalize(vWearN)' : 'wearW, wearN'});
  ${obj ? 'w.pos = wearW; w.zones = 0.0;' : ''}
  w.k = wearCfg.y; w.indoor = wearCfg.z; w.walk = wearCfg.w; w.panel = wearPanel.xyz; w.satin = wearPanel.w;
  w.above = wearAbove(${obj ? 'vWearP.y' : 'wearW.y'}, wearFloors);
  ${o.uv ? `w.m = ${o.uv}; w.dx = dFdx(w.m); w.dy = dFdy(w.m);` : ''}
  ${o.select ?? ''}
  wearO = wearApply(w, diffuseColor.rgb, roughnessFactor, metalnessFactor);
  ${o.after ?? ''}
  ${obj ? '' : 'normal = normalize(normal + mat3(viewMatrix) * wearO.tilt);'}
}`, 'before');
      f = inject(f, 'lights_fragment_end', WEAR_SPEC);
      if (mat.transparent && f.includes('#include <opaque_fragment>')) {
        f = inject(f, 'opaque_fragment', 'diffuseColor.a = min(1.0, diffuseColor.a + wearO.haze * 0.12); outgoingLight += reflectedLight.indirectDiffuse * wearO.haze * 0.3;', 'before');
      }
      sh.fragmentShader = f;
    },
  };
}

/**
 * Add roughness breakup and wear to a MeshStandardMaterial or MeshPhysicalMaterial, after its own patches.
 * Materials attached without custom GLSL share one program.
 */
export function attachWear<M extends THREE.Material>(mat: M, opt: WearAttach | string = 'auto'): M {
  if (!('isMeshStandardMaterial' in mat) || !mat.isMeshStandardMaterial) return mat;
  const ext = wearExtension(mat, opt);
  if (!ext) return mat;
  installSharedShaders();
  mat.userData.wear = 'own';
  return extendMaterial(mat, ext);
}
