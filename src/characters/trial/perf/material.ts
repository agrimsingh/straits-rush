/**
 * One lit program for every tier of the r2 spectators. Fewer distinct programs per frame matter on
 * GPUs that stall past about 90, and one shading model also removes the step between tiers.
 */
import * as THREE from 'three';
import { extendMaterial, inject } from '../../../render/lighting/shared';
import { FAR_LIGHT_PARS, farLightPars } from '../../../world/crowds/people/farlight';
import { DPARS, FLIGHT, FMAIN, FNORMAL, FPARS, FPOST, VERT } from '../r2/shader';
import { VSHADOW } from '../shader';

function swap(src: string, a: string, b: string) {
  if (!src.includes(a)) throw new Error(`spectator shader changed: ${a}`);
  return src.replace(a, () => b);
}

/** BC1 cut-outs decode premultiplied. */
export function unpremultiply(src: string) {
  return swap(src, 'return textureGrad(tAlbedo, uv, gx, gy);', 'vec4 c = textureGrad(tAlbedo, uv, gx, gy); c.rgb = min(c.rgb / max(c.a, 0.05), vec3(1.0)); return c;');
}

/** Marks the near tier in the per-instance code. */
export const NEAR_CODE = 128;

export interface FanShaders { key: string; vert: string; fpars: string; fmain: string; dpars: string }

export function fanShaders(cutout: boolean, reliefBias = 0): FanShaders {
  let vert = VERT, fpars = FPARS, fmain = FMAIN;
  if (cutout) {
    fpars = unpremultiply(fpars);
    // Coverage is already preserved in the mips.
    fmain = swap(fmain, 'float cut = 0.5 - 0.06 * lod;', 'float cut = 0.5;');
  }
  // A smaller relief texture needs a matching mip for displacement.
  if (reliefBias) vert = vert.replaceAll('2.0).b * tAtlas.w', `${Math.max(0, 2 - reliefBias).toFixed(2)}).b * tAtlas.w`);
  return { key: `${cutout ? 'c' : 'a'}${reliefBias.toFixed(2)}`, vert, fpars, fmain, dpars: DPARS };
}

/** Diffuse material shared by all tiers. Instances flagged with NEAR_CODE also self-shadow. */
export function sharedMaterial(U: Record<string, THREE.IUniform>, S: FanShaders): THREE.Material {
  const city = farLightPars() ?? 'varying vec3 vCityD; varying vec3 vCityF;\nvoid crowdCity(vec3 p, vec3 N, float indoor) { vCityD = vec3(0.0); vCityF = vec3(0.0); }';
  const fpars = swap(S.fpars, 'float packed_ = floor(vT7.z + 0.5), code = mod(packed_, 16.0);', 'float packed_ = mod(floor(vT7.z + 0.5), 128.0), code = mod(packed_, 16.0);');
  const post = swap(FPOST, 'if (day > 0.05) {', 'if (day > 0.05 && vT7.z > 127.5) {');
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  m.name = 'trial-fans';
  return extendMaterial(m, {
    id: 'trial-fans-shared-v1' + S.key, uniforms: U,
    apply(s) {
      let v = inject(s.vertexShader, 'common', S.vert + city);
      v = inject(v, 'beginnormal_vertex', 'trialPose(); objectNormal = gN; crowdCity(gP, gN, vT2.w);');
      v = inject(v, 'begin_vertex', 'transformed = gP;');
      s.vertexShader = inject(v, 'shadowmap_vertex', VSHADOW);
      let f = inject(s.fragmentShader, 'common', FAR_LIGHT_PARS + '\n#define TRIAL_SELF\n' + fpars);
      f = inject(f, 'map_fragment', S.fmain);
      f = inject(f, 'normal_fragment_maps', FNORMAL);
      f = inject(f, 'lights_fragment_begin', FLIGHT, 'before');
      s.fragmentShader = inject(f, 'aomap_fragment', FPOST_SHARED + post);
    },
  });
}

const FPOST_SHARED = /* glsl */ `
#ifdef SR_LIT
reflectedLight.directDiffuse += vCityD * material.diffuseColor * RECIPROCAL_PI;
reflectedLight.indirectDiffuse += vCityF * material.diffuseColor * RECIPROCAL_PI;
#endif
`;

/** The wrapped renderer's contact-shadow material, so both share one program. */
export function sharedContact(root: THREE.Object3D): THREE.ShaderMaterial | null {
  const m = (root.getObjectByName('people-contact') as THREE.Mesh | undefined)?.material as THREE.ShaderMaterial | undefined;
  return m?.isShaderMaterial && m.vertexShader.includes('bAux') ? m : null;
}
