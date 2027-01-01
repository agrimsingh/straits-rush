// One lit material for the stone, steel and planting of the verges, lit inside the live dusk stage.
import * as THREE from 'three';
import { extendMaterial, inject } from '../../../../render/lighting/shared';
import { applyRenderHooks } from '../../../../render/materials';
import { pbrGlsl } from '../../../../render/materials/pbr/glsl';
import { pbrUniforms } from '../../../../render/materials/pbr/store';
import type { NatureAssets } from '../../../lookdev/stretch/nature/assets';
import { bakeSteps, type Geo, type Lamp } from '../garden-c/kit';
import type { Steps } from '../itperf/steps';

/** Bakes the fixtures' light into the vertices and lays the geometry out for a lit material. */
export function* vergeGeometry(g: Geo, lamps: Lamp[]): Steps<THREE.BufferGeometry> {
  const G = yield* bakeSteps(g, lamps);
  G.setAttribute('normal', G.attributes.aN!); G.setAttribute('uv', G.attributes.aT!);
  G.deleteAttribute('aT'); G.deleteAttribute('aD');
  return G;
}

const VPARS = 'attribute vec4 aN; attribute vec4 aC; attribute vec3 aL;\nvarying vec2 vDvT; varying vec4 vDvC; varying vec4 vDvL; flat varying float vDvM;';
const VMAIN = 'vDvT = uv; vDvC = vec4(aC.rgb, aN.w); vDvL = vec4(aL, 0.0); vDvM = aC.w;';
const FPARS = /* glsl */ `${pbrGlsl}
uniform highp sampler2DArray dvLeaf; uniform highp sampler2DArray dvScan;
uniform vec4 dvA, dvB, dvC;
varying vec2 vDvT; varying vec4 vDvC; varying vec4 vDvL; flat varying float vDvM;
vec3 dvAlb = vec3(0.0); vec3 dvGlow = vec3(0.0); float dvAO = 1.0; float dvIsLeaf = 0.0; float dvGloss = 0.0; vec2 dvTilt = vec2(0.0);`;

const SURF = /* glsl */ `
vec2 dvDx = dFdx(vDvT), dvDy = dFdy(vDvT);
{
  float m = vDvM; vec3 alb = vDvC.rgb; float rough = 0.8; dvAO = vDvC.a;
  if (m < 10.5) {
    dvIsLeaf = 1.0;
    if (m < 9.5) {
      vec4 t = textureGrad(dvLeaf, vec3(vDvT, m), dvDx, dvDy);
      if (t.a < 0.4) discard;
      alb *= t.rgb;
    } else alb *= 0.85 + 0.3 * vDvT.y;
    alb *= dvA.w;
  } else if (m < 11.5) {
    rough = 0.5;
  } else if (m < 12.5) {
    dvGlow = alb; alb = vec3(0.05);
  } else if (m < 39.5) {
    alb *= textureGrad(dvScan, vec3(vDvT, m - 20.0), dvDx, dvDy).rgb * dvC.z;
    rough = 0.95;
  } else {
    PbrSample s = pbrSample(int(m - 40.0 + 0.5), vDvT, dvDx, dvDy);
    float metal = 0.0; rough = 0.7;
    pbrApply(s, 1.1, 1.0, alb, rough, metal);
    vec4 q = pbrMacro(vDvT * 0.13 + 0.21, dvDx * 0.13, dvDy * 0.13);
    alb *= mix(0.82, 1.12, q.r);
    dvTilt = s.normal; dvAO *= mix(1.0, s.ao, 0.6);
    dvGloss = clamp(0.75 - s.rough, 0.0, 0.6) + metal * 0.3;
    rough = max(rough, 0.35);
  }
  dvAlb = alb; diffuseColor.rgb = alb; roughnessFactor = rough; metalnessFactor = 0.0;
}`;
// Both faces of a card, and mirrored modules, keep the normal they were given.
const NRM = /* glsl */ `
normal = normalize(vNormal); nonPerturbedNormal = normal;
if (dvIsLeaf < 0.5) normal = pbrPerturb(normal, dFdx(-vViewPosition), dFdy(-vViewPosition), dvDx, dvDy, dvTilt);`;
const PRE = /* glsl */ `
#ifdef SR_LIT
srPuddleMask = 0.0; srAO = mix(0.35, 1.0, dvAO);
if (dvIsLeaf > 0.5) srWetMask = 0.3;
#endif`;
const PHYS = 'if (dvIsLeaf > 0.5) { material.specularColor *= 0.3; material.specularColorBlended *= 0.3; material.specularF90 *= 0.3; }';
const ANCHOR = 'mix(Q_groundEmit, 1.0, dCue), dGnd);';
// The traced light of the stretch gives each place its level; the shape of leaves and stone is kept.
const DUSK = /* glsl */ `
  {
    vec3 own = srDuskKnee(vDvL.rgb * dvC.x, 1.3);
    float here = mix(1.0, clamp(dOcc, 0.6, 1.3), dvC.y);
    vec3 lamps = srDuskKnee(srDuskLamps(dP, dN, 0.7, 0.0, 1.2), Q_knee);
    if (dvIsLeaf > 0.5) {
      vec3 a = srDuskSat(dvAlb, dvA.z);
      float occ = mix(dvC.w, 1.12, dvAO);
      vec3 sky = srDuskSat(dS, 0.5) * (0.55 + 0.45 * dN.y) * mix(1.0, dSide, 0.5) * occ * here;
      vec3 e = srDuskSat(lamps, 0.7) * mix(0.4, 1.0, dvAO);
      dNew = a * (sky * dvA.x + e * dvA.y + own * mix(0.3, 1.2, dvAO * dvAO)) * SRD0.z;
    } else {
      vec3 a = srDuskSat(dvAlb * min(pow(max(dot(dvAlb, SRD_W), 1e-3) / 0.3, -0.25), 1.6), 0.9);
      float occ = mix(0.25, 1.0, dvAO);
      vec3 sky = dS * (0.3 + 0.2 * dN.y) * (1.0 + 0.3 * dot(dN.xz, dSun)) * here * dRel * dvB.x;
      vec3 e = srDuskSat(lamps, 0.8) * dvB.y;
      vec3 L = (sky + e) * occ + own * dvB.z * mix(0.5, 1.0, dvAO);
      float fr = pow(1.0 - saturate(dot(dView, dN)), 4.0);
      dNew = (a * L + L * (0.02 + 0.3 * fr) * dvGloss + dvGlow * dvB.w) * SRD0.z;
    }
  }
  `;
const PLAIN = `
#ifdef SR_LIT
totalEmissiveRadiance += (dvGlow * dvB.w + dvAlb * vDvL.rgb * dvC.x) * smoothstep(0.05, 0.5, srNight) / max(srExposure, 0.2) * 0.5;
#endif`;

export function vergeMaterial(a: NatureAssets) {
  const u = {
    /** Foliage: sky, lamps, saturation, albedo. */
    dvA: { value: new THREE.Vector4(0.9, 0.3, 0.85, 1.2) },
    /** Stone and steel: sky, lamps, own fixtures, glow. */
    dvB: { value: new THREE.Vector4(1.15, 0.35, 0.8, 0.5) },
    /** Own fixtures, share of the traced level, ground scans, floor of leaf occlusion. */
    dvC: { value: new THREE.Vector4(0.55, 0.5, 1.0, 0.4) },
  };
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, side: THREE.DoubleSide });
  m.name = 'it-duskverges'; m.userData.pbr = 'own';
  extendMaterial(m, {
    id: 'it-duskverges-1', order: 10,
    uniforms: { ...u, ...pbrUniforms, dvLeaf: { value: a.leafA }, dvScan: { value: a.scanA } },
    apply(sh) {
      sh.vertexShader = inject(inject(sh.vertexShader, 'common', VPARS), 'begin_vertex', VMAIN);
      let f = '#define SR_SIMPLE_WET\n' + inject(sh.fragmentShader, 'common', FPARS);
      f = inject(f, 'metalnessmap_fragment', SURF);
      f = inject(f, 'normal_fragment_maps', NRM);
      const out = THREE.ShaderChunk.opaque_fragment;
      if (out.includes(ANCHOR) && f.includes('#include <opaque_fragment>')) {
        f = inject(f, 'emissivemap_fragment', PRE);
        f = f.replace('#include <opaque_fragment>', () => out.replace(ANCHOR, () => ANCHOR + DUSK));
      } else f = inject(f, 'emissivemap_fragment', PRE + PLAIN);
      sh.fragmentShader = inject(f, 'lights_physical_fragment', PHYS);
    },
  });
  return { m: applyRenderHooks(m, { macro: 0 }), u };
}
