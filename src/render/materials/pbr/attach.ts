import * as THREE from 'three';
import { extendMaterial, inject, installSharedShaders } from '../../lighting/shared/shader';
import { scanIndex } from './catalog';
import { pbrGlsl } from './glsl';
import { loadPbr, pbrUniforms } from './store';

export interface PbrAttach {
  /** Scan for the whole material. Ignored when `select` is given. */
  scan?: string;
  /** GLSL statements that set `int pbrId` (-1 skips) and may adjust pbrM, pbrK, pbrKeep, pbrWearK. */
  select?: string;
  /** GLSL vec2 expression in metres. Default: world projection. */
  uv?: string;
  /** Multiplier on tile size. */
  scale?: number;
  /** Detail strength, 1 = as scanned. */
  strength?: number;
  /** Keep the host's mean colour, roughness and metalness. Default true. */
  keep?: boolean;
  /** 0..1 grime and streaks on walls. */
  wear?: number;
  /** Limit to the configured region. Default false. */
  region?: boolean;
  /** Extra GLSL declarations and a stable key when using `select` or `uv`. */
  pars?: string;
  key?: string;
}

/**
 * Add scanned detail to any MeshStandardMaterial, after its own shader patches.
 * Materials with the same options share one program.
 */
export function attachPbr<M extends THREE.Material>(mat: M, o: PbrAttach): M {
  const id = o.scan === undefined ? -1 : scanIndex(o.scan);
  if (id < 0 && !o.select) return mat;
  installSharedShaders();
  void loadPbr();
  const custom = !!(o.select || o.uv || o.pars);
  const key = custom ? `pbr-x:${o.key ?? `${o.select}|${o.uv}|${o.pars}|${id}`}` : 'pbr-attach';
  mat.userData.pbr = 'own';
  const cfg = { value: new THREE.Vector4(id, 1 / (o.scale ?? 1), o.strength ?? 1, o.keep === false ? 0 : 1) };
  const cfg2 = { value: new THREE.Vector4(o.wear ?? 0, o.region ? 1 : 0, 0, 0) };
  return extendMaterial(mat, {
    id: key, order: 20, uniforms: { ...pbrUniforms, pbrCfg: cfg, pbrCfg2: cfg2 },
    apply(sh) {
      let f = inject(sh.fragmentShader, 'lights_pars_begin', `${pbrGlsl}\nuniform vec4 pbrCfg; uniform vec4 pbrCfg2;\n${o.pars ?? ''}`);
      f = inject(f, 'lights_physical_fragment', `float pbrAO = 1.0;
{
  mat3 pbrV = transpose(mat3(viewMatrix));
  vec3 pbrW = pbrV * (-vViewPosition - viewMatrix[3].xyz), pbrN = normalize(pbrV * nonPerturbedNormal);
  vec3 pbrDx = dFdx(pbrW), pbrDy = dFdy(pbrW), pbrT, pbrB;
  vec2 pbrM = pbrFrame(pbrW, pbrN, pbrT, pbrB);
  ${o.uv ? `pbrM = ${o.uv};` : ''}
  vec2 pbrU = dFdx(pbrM), pbrV2 = dFdy(pbrM);
  int pbrId = int(pbrCfg.x); float pbrK = pbrCfg.z, pbrKeep = pbrCfg.w, pbrWearK = pbrCfg2.x, pbrAbove = -1.0;
  float pbrIn = pbrCfg2.y > 0.5 ? pbrCover(pbrW) : pbrReady();
  if (pbrIn > 0.0 && dot(normal, normal) > 0.25 && dot(pbrN, pbrN) > 0.25) {
    ${o.select ?? ''}
    if (pbrId >= 0) {
      float s = pbrCfg.y;
      PbrSample ps = pbrSample(pbrId, pbrM * s, pbrU * s, pbrV2 * s);
      vec3 a = diffuseColor.rgb; float r = roughnessFactor, mt = metalnessFactor;
      pbrApply(ps, pbrK, pbrKeep, a, r, mt);
      a *= mix(1.0, pbrBroad(pbrM, pbrU, pbrV2), pbrMacroAmount(pbrId) * min(pbrK, 1.5));
      if (pbrWearK > 0.0 && abs(pbrN.y) < 0.7) a *= mix(vec3(1.0), vec3(0.6, 0.58, 0.53), pbrWear(pbrM, pbrU, pbrV2, pbrAbove) * pbrWearK);
      diffuseColor.rgb = mix(diffuseColor.rgb, a, pbrIn);
      roughnessFactor = mix(roughnessFactor, r, pbrIn);
      metalnessFactor = mix(metalnessFactor, mt, pbrIn);
      vec2 b = ps.normal * pbrK * pbrIn;
      vec3 wn = ${o.uv ? 'pbrPerturb(pbrV * normal, pbrDx, pbrDy, pbrU, pbrV2, b)' : 'normalize(pbrV * normal + pbrT * b.x + pbrB * b.y)'};
      normal = normalize(wn * pbrV);
      pbrAO = mix(1.0, ps.ao, pbrIn);
      #ifdef SR_LIT
      srSurfaceHeight = ps.height;
      #endif
    }
  }
}`, 'before');
      sh.fragmentShader = inject(f, 'aomap_fragment', 'reflectedLight.indirectDiffuse *= pbrAO; reflectedLight.indirectSpecular *= pbrAO; reflectedLight.directDiffuse *= mix(1.0, pbrAO, 0.5);');
    },
  });
}
