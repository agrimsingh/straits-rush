/**
 * The one material every creature shares: a patched MeshStandardMaterial.
 * texColor: sRGB albedo, alpha = fuzz (coverage on cards)
 * texData:  tangent normal x, y, roughness, ambient occlusion
 */
import * as THREE from 'three';
import type { MaterialService } from '../../../core/world-types';
import { adoptMaterial, injectChunk, mergeShaders, patchMaterial, shareLightCap } from '../../core/renderBridge';
import { iridescenceGlsl } from '../kip/iridescence';
import { shadeAwareDriver } from '../../core/inShade';
import { PHYSICAL_PARS, physical } from '../../core/physical';
import type { CreatureMaterialParams } from './format';

const VERT_PARS = /* glsl */`
attribute vec4 aSurf;
attribute float aFace;
varying vec2 vCrUv;
varying vec4 vCrSurf;
varying float vCrFace;
`;

const VERT_MAIN = /* glsl */`
vCrUv = uv;
vCrSurf = aSurf;
vCrFace = aFace;
`;

const FRAG_PARS = /* glsl */`${PHYSICAL_PARS}
uniform sampler2D uCrColor;
uniform sampler2D uCrData;
uniform vec4 uCrParams;   // sheen, wrap, catchlight, night fill
varying float vCrFace;
uniform vec3 uCrSheen;
varying vec2 vCrUv;
varying vec4 vCrSurf;
`;

const FRAG_COLOR = /* glsl */`
vec4 crC = texture2D(uCrColor, vCrUv);
vec4 crD = texture2D(uCrData, vCrUv);
vec3 crDp1 = dFdx(-vViewPosition), crDp2 = dFdy(-vViewPosition);
vec2 crDt1 = dFdx(vCrUv), crDt2 = dFdy(vCrUv);
float crCard = step(0.5, vCrSurf.w);
if (crCard > 0.5 && crC.a < 0.45) discard;
diffuseColor.rgb = rlPigment(crC.rgb, 0.9, 0.6);
float crAO = crD.a;
`;

const FRAG_RM = /* glsl */`
roughnessFactor = crD.b < 0.3 ? crD.b : clamp(crD.b, 0.5, 0.9);
metalnessFactor = vCrSurf.x;
`;

const FRAG_NORMAL = /* glsl */`
vec3 crN0 = normal;
{
  float det = sign(crDt1.x * crDt2.y - crDt2.x * crDt1.y);
  vec3 T = (crDp1 * crDt2.y - crDp2 * crDt1.y) * det;
  vec3 B = (crDp2 * crDt1.x - crDp1 * crDt2.x) * det;
  T = T - crN0 * dot(T, crN0);
  float tl = length(T);
  if (tl > 1e-12) {
    T /= tl;
    vec3 B2 = cross(crN0, T);
    B2 *= dot(B2, B) < 0.0 ? -1.0 : 1.0;
    vec2 nt = crD.rg * 2.0 - 1.0;
    float nz = sqrt(max(1.0 - dot(nt, nt), 0.05));
    normal = normalize(T * nt.x + B2 * nt.y + crN0 * nz);
  }
}
`;

const FRAG_SPEC = /* glsl */`
{
  float g = crD.b < 0.3 ? 1.0 : clamp(vCrSurf.y * 2.0, 0.5, 1.0);
  material.specularColor = vec3(0.04 * g);
  material.specularColorBlended = mix(material.specularColor, diffuseColor.rgb, metalnessFactor);
  material.specularF90 = mix(g, 1.0, metalnessFactor);
}
`;

const FRAG_DIRECT = /* glsl */`
float gCrThin = 0.0;
void crDirect(const in IncidentLight light, const in vec3 P, const in vec3 N, const in vec3 V, const in vec3 CN, const in PhysicalMaterial m, inout ReflectedLight rl) {
  RE_Direct(light, P, N, V, CN, m, rl);
  if (gCrThin > 0.01) {
    // Light passing through thin skin such as a gliding membrane.
    float thru = saturate(-dot(N, light.direction)) * 0.35 + 0.25 * pow(saturate(dot(-V, light.direction)), 3.0);
    rl.directDiffuse += light.color * thru * gCrThin * RECIPROCAL_PI * m.diffuseContribution * vec3(1.15, 0.85, 0.68);
  }
}
#undef RE_Direct
#define RE_Direct crDirect
`;

const FRAG_SETUP = /* glsl */`
// Below the card threshold, w carries translucency.
gCrThin = (1.0 - crCard) * saturate(vCrSurf.w * 2.5);
`;


export function createCreatureMaterial(color: THREE.Texture, data: THREE.Texture, p: CreatureMaterialParams, svc?: MaterialService) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  mat.name = 'creature';
  const shared = mergeShaders();
  const uniforms = {
    ...(shared ? { uKipIrid: { value: 0 } } : {}),
    uCrColor: { value: color },
    uCrData: { value: data },
    uCrParams: { value: new THREE.Vector4(p.sheen, p.wrap, p.catchlight, 0) },
    uCrSheen: { value: new THREE.Color(p.sheenColor) },
  };
  mat.userData.creature = uniforms;
  patchMaterial(mat, {
    id: shared ? 'creature-v1s' : 'creature-v1',
    uniforms,
    apply(sh) {
      sh.vertexShader = injectChunk(injectChunk(sh.vertexShader, 'common', VERT_PARS), 'begin_vertex', VERT_MAIN);
      let f = sh.fragmentShader;
      f = injectChunk(f, 'common', FRAG_PARS);
      f = injectChunk(f, 'color_fragment', FRAG_COLOR);
      f = injectChunk(f, 'metalnessmap_fragment', FRAG_RM);
      f = injectChunk(f, 'normal_fragment_maps', FRAG_NORMAL);
      f = injectChunk(f, 'lights_physical_pars_fragment', FRAG_DIRECT);
      f = injectChunk(f, 'lights_physical_fragment', FRAG_SPEC + FRAG_SETUP);
      sh.fragmentShader = shared ? iridescenceGlsl(f, true) : f;
    },
  });
  return shadeAwareDriver(shareLightCap(physical(adoptMaterial(mat, svc, { wettable: 0.6 }), { ao: 'crAO', driver: true, fibre: 'step(0.3, crD.b) * (1.0 - step(0.5, vCrSurf.x))' })));
}

/** Radiance added per unit albedo at full night, in display terms. */
const NIGHT_FILL = 0.36;

/** Night fill for creature materials that read it. This one takes its light from the scene. */
export function setNightFill(mat: THREE.Material, p: CreatureMaterialParams, night: number, exposureComp: number) {
  mat.userData.creature.uCrParams.value.w = night * NIGHT_FILL * (p.nightFill ?? 1) * exposureComp;
}
