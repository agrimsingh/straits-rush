// One lit material for the whole streetscape, sampling the photographic atlas.
import * as THREE from 'three';
import { extendMaterial, inject } from '../../../../render/lighting/shared';
import { applyRenderHooks } from '../../../../render/materials';
import { ATLAS_H, ATLAS_W, TILES, TILE_IDS, tileIndex } from './atlas';

const N = TILE_IDS.length;

/** Live tuning: x foliage gain, y hard-surface gain, z pivot of foliage light, w bump. */
export const tune = {
  cpA: { value: new THREE.Vector4(1.0, 1.1, 0.45, 1.0) },
  /** x foliage saturation, y contrast, z how much of the light's range foliage keeps, w ambient share. */
  cpB: { value: new THREE.Vector4(1.1, 1.12, 0.62, 1.5) },
  /** Dusk: x foliage sky, y foliage lamps, z foliage saturation, w lift of upright hard faces. */
  cpC: { value: new THREE.Vector4(0.72, 0.38, 0.68, 0.1) },
  /** Dusk: x glow, y ground gain, z foliage occlusion floor, w how far the fitted layer calms foliage. */
  cpD: { value: new THREE.Vector4(0.8, 0.95, 0.24, 0) },
};

const VPARS = 'attribute vec3 cpUv; attribute vec4 cpCol; attribute vec4 cpMat;\nvarying vec3 vCpUv; varying vec4 vCpCol; varying vec4 vCpMat;';
const VMAIN = 'vCpUv = cpUv; vCpCol = cpCol; vCpMat = cpMat;';
const FPARS = /* glsl */ `
uniform sampler2D cpMap; uniform vec4 cpRect[${N}]; uniform vec4 cpMode[${Math.ceil(N / 4)}]; uniform vec4 cpA, cpB, cpC, cpD;
varying vec3 vCpUv; varying vec4 vCpCol; varying vec4 vCpMat;
vec4 cpR; float cpM;
vec2 cpAt(vec2 t) {
  vec2 q = vec2(t.x, 1.0 - t.y);
  q.x = cpM > 0.5 ? fract(q.x) : clamp(q.x, 0.004, 0.996);
  q.y = (cpM > 0.5 && cpM < 1.5) ? fract(q.y) : clamp(q.y, 0.006, 0.994);
  return cpR.xy + q * cpR.zw;
}
float cpLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`;
const MAP = /* glsl */ `
int cpI = int(vCpUv.z + 0.5);
cpR = cpRect[cpI]; cpM = cpMode[cpI >> 2][cpI & 3];
vec2 cpT = vCpUv.xy, cpDx = dFdx(cpT), cpDy = dFdy(cpT);
vec2 cpGx = cpDx * cpR.zw, cpGy = cpDy * cpR.zw;
// Keep far mips inside their tile.
float cpLim = 10.0 / ${ATLAS_W}.0;
cpGx *= min(1.0, cpLim / max(length(cpGx), 1e-6)); cpGy *= min(1.0, cpLim / max(length(cpGy), 1e-6));
vec4 cpS = textureGrad(cpMap, cpAt(cpT), cpGx, cpGy);
float cpLeaf = vCpMat.z;
float cpPx = max(length(cpDx), length(cpDy)) * cpR.z * ${ATLAS_W}.0;
// Hold coverage at distance.
float cpAlpha = cpS.a * (1.0 + clamp(log2(max(cpPx, 1.0)) * 0.12, 0.0, 0.5));
vec3 cpAlb = cpS.rgb * vCpCol.rgb * 2.0;
float cpL = cpLum(cpAlb);
if (cpLeaf > 0.5) {
  cpAlb = mix(vec3(cpL), cpAlb, cpB.x);
  cpAlb *= pow(max(cpL, 0.004) / 0.08, cpB.y - 1.0) * cpA.x;
  // cpD.w calms foliage: the brightest leaf tips roll off while the body of the leaves keeps its contrast.
  if (cpD.w > 0.0) { float l = cpLum(cpAlb); cpAlb *= 1.0 / (1.0 + max(l - 0.11, 0.0) * 2.6 * cpD.w); }
} else cpAlb *= cpA.y;
diffuseColor.rgb = cpAlb;
float cpAO = vCpCol.a;
`;
const SURF = /* glsl */ `
roughnessFactor = clamp(vCpMat.x + (0.5 - cpS.g) * 0.15, 0.08, 1.0);
metalnessFactor = vCpMat.y;
`;
const NRM = /* glsl */ `
{
  // Shells keep their outward normal from either side.
  if (cpLeaf > 0.5) { normal = normalize(vNormal); nonPerturbedNormal = normal; }
  float e = max(1.5 / (cpR.z * ${ATLAS_W}.0), length(cpDx));
  float h0 = cpLum(cpS.rgb);
  float hx = cpLum(textureGrad(cpMap, cpAt(cpT + vec2(e, 0.0)), cpGx, cpGy).rgb) - h0;
  float hy = cpLum(textureGrad(cpMap, cpAt(cpT + vec2(0.0, e)), cpGx, cpGy).rgb) - h0;
  vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
  vec3 r1 = cross(py, normal), r2 = cross(normal, px);
  vec3 T = r1 * cpDx.x + r2 * cpDy.x, B = r1 * cpDx.y + r2 * cpDy.y;
  float k = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
  float s = cpA.w * (cpLeaf > 0.5 ? 5.0 : 2.5) * (1.0 - smoothstep(3.0, 12.0, cpPx));
  normal = normalize(normal - (T * hx + B * hy) * k * s);
}
`;
const EMIT = /* glsl */ `
if (cpAlpha < 0.5) discard;
#ifdef SR_LIT
srPuddleMask = 0.0;
if (cpLeaf > 0.5) srWetMask = 0.3;
#ifdef SR_BAKE_API
srAO = cpAO;
#endif
#endif`;
const PHYS = 'if (cpLeaf > 0.5) { material.specularColor *= 0.35; material.specularColorBlended *= 0.35; material.specularF90 *= 0.3; }';
const AO = /* glsl */ `
#ifndef SR_BAKE_API
reflectedLight.indirectDiffuse *= cpAO; reflectedLight.indirectSpecular *= cpAO;
#endif
if (cpLeaf > 0.5) {
  // Leaves scatter light, so the range between sun and shade is narrower than on stone.
  vec3 cpD = reflectedLight.directDiffuse * mix(1.0, cpAO, 0.7), cpI = reflectedLight.indirectDiffuse * cpB.w;
  float cpE = cpLum(cpD + cpI) / max(cpLum(diffuseColor.rgb), 1e-4);
  float cpK = pow(max(cpE, 0.02) / cpA.z, cpB.z - 1.0);
  cpK = min(cpK, 2.0);
#ifdef SR_LIT
  cpK = mix(cpK, 1.0, srNight);
#endif
  reflectedLight.directDiffuse = cpD * cpK; reflectedLight.indirectDiffuse = cpI * cpK;
} else {
  reflectedLight.directDiffuse *= mix(1.0, cpAO, 0.45);
  reflectedLight.directSpecular *= mix(1.0, cpAO, 0.6);
}`;

const ANCHOR = 'mix(Q_groundEmit, 1.0, dCue), dGnd);';
/** Inside the live dusk stage: foliage lit as the street's other planting, signs and lamps glowing on their own. */
const DUSK = `
  {
    vec3 cpGlow = diffuseColor.rgb * vCpMat.w * cpD.x;
    if (cpLeaf > 0.5) {
      vec3 cpL2 = srDuskSat(diffuseColor.rgb, cpC.z);
      float cpOcc = mix(cpD.z, 1.1, cpAO);
      vec3 cpSky = srDuskSat(dS, 0.5) * (0.55 + 0.45 * dN.y) * mix(1.0, dSide, 0.5) * cpOcc;
      vec3 cpE2 = srDuskKnee(srDuskLamps(dP, dN, 0.7, 0.0, 1.2), Q_knee) * mix(0.4, 1.0, cpAO);
      dNew = (cpL2 * (cpSky * cpC.x + srDuskSat(cpE2, 0.7) * cpC.y) + cpGlow) * SRD0.z;
      if (cpD.w > 0.0) {
        // Lamp-lit patches and hot greens settle toward the rest of the street's planting.
        vec3 c = dNew / SRD0.z;
        float l = cpLum(c), hot = smoothstep(0.35, 0.8, (c.g - max(c.r, c.b)) / max(c.g, 1e-4));
        c = srDuskSat(c, 1.0 - 0.3 * hot * min(cpD.w, 1.2));
        dNew = c / (1.0 + max(l - 0.07, 0.0) * 4.0 * cpD.w) * SRD0.z;
      }
    } else if (cpD.w > 0.0 && ((cpLeaf > 0.1 && cpLeaf < 0.4) || (cpI >= ${tileIndex.nowalk} && cpI != ${tileIndex.tactile}))) {
      // Sign faces and signal lamps keep their own colour.
      vec3 c = diffuseColor.rgb;
      dNew = (c * (mix(vec3(cpLum(dS)), dS, 0.4) * 0.3 + min(cpLum(dE), 1.0) * 0.2) + c * vCpMat.w * 1.6) * SRD0.z;
    } else {
      dNew *= mix(1.0, cpD.y, dGnd);
      float cpLift = cpC.w * (0.6 + 0.4 * dN.y) * mix(1.0, dSide, 0.6) * (1.0 - dGnd);
      dNew += (cpGlow + dAl * dTint * cpLift * cpAO) * SRD0.z;
    }
  }
  `;
const PLAIN = `
#ifdef SR_LIT
totalEmissiveRadiance += diffuseColor.rgb * vCpMat.w * cpD.x * smoothstep(0.05, 0.5, srNight) / max(srExposure, 0.2) * 0.5;
#endif`;

export function photoMaterial(map: THREE.Texture): THREE.MeshStandardMaterial {
  const rects = TILE_IDS.map((t) => { const r = TILES[t]; return new THREE.Vector4(r[0] / ATLAS_W, r[1] / ATLAS_H, r[2] / ATLAS_W, r[3] / ATLAS_H); });
  const modes = Array.from({ length: Math.ceil(N / 4) }, (_, i) => new THREE.Vector4(...[0, 1, 2, 3].map((k) => (TILE_IDS[i * 4 + k] ? TILES[TILE_IDS[i * 4 + k]!]![4] : 0))));
  const m = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0, side: THREE.DoubleSide });
  m.name = 'roads-it-maxwell-photo';
  m.userData.pbr = 'own';
  m.shadowSide = THREE.DoubleSide;
  extendMaterial(m, {
    id: 'roads-it-maxwell-photo-1', order: 10,
    uniforms: { cpMap: { value: map }, cpRect: { value: rects }, cpMode: { value: modes }, ...tune },
    apply(sh) {
      sh.vertexShader = inject(inject(sh.vertexShader, 'common', VPARS), 'begin_vertex', VMAIN);
      let f = inject(sh.fragmentShader, 'common', FPARS);
      f = inject(f, 'map_fragment', MAP);
      f = inject(f, 'metalnessmap_fragment', SURF);
      f = inject(f, 'normal_fragment_maps', NRM);
      const out = THREE.ShaderChunk.opaque_fragment;
      if (out.includes(ANCHOR) && f.includes('#include <opaque_fragment>')) {
        f = inject(f, 'emissivemap_fragment', EMIT);
        f = f.replace('#include <opaque_fragment>', () => out.replace(ANCHOR, () => ANCHOR + DUSK));
      } else f = inject(f, 'emissivemap_fragment', EMIT + PLAIN);
      f = inject(f, 'lights_physical_fragment', PHYS);
      sh.fragmentShader = inject(f, 'aomap_fragment', AO);
    },
  });
  return applyRenderHooks(m, { macro: 0 });
}

export async function loadAtlas(buf: ArrayBuffer, aniso: number): Promise<THREE.Texture> {
  const bmp = await createImageBitmap(new Blob([buf], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = new THREE.Texture(bmp);
  t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}
