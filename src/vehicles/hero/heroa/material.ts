/**
 * Uber material for baked hero karts. It reads livery and lamp levels from the kit skeleton's data
 * bones, so one material serves every instance.
 *   uHCol  sRGB albedo (a modulation around 0.5 linear on livery parts; on lamps r = shade, g = emission), a = livery weight
 *   uHDat  tangent normal xy, roughness, ambient occlusion
 *   aSplit signed distance; positive takes the secondary livery
 *   aSurf  livery slot / 4, metalness, clearcoat, class / 8
 */
import * as THREE from 'three';
import type { MaterialService } from '../../../core/world-types';
import { adoptMaterial, capLights, injectChunk, patchMaterial } from '../../core/renderBridge';
import { shadeAware } from '../../core/inShade';
import { PHYSICAL_PARS, physical } from '../../core/physical';
import { DATA_BONE, DETAIL_BONE } from '../../karts/kit/material';

const VPARS = /* glsl */ `
attribute vec4 aSurf; attribute vec4 aTan; attribute float aSplit; varying float vHSplit;
varying vec2 vHUv; varying vec4 vHTan; varying vec4 vHPos; varying vec3 vHTint; varying vec3 vHAlt;
flat varying vec4 vHSrf; flat varying vec4 vHLit; flat varying vec2 vHState;
`;
const VERT = /* glsl */ `
mat4 hD = getBoneMatrix(${DATA_BONE}.0);
mat4 hE = getBoneMatrix(${DETAIL_BONE}.0);
float hSlot = floor(aSurf.x * 4.0 + 0.5);
vHTint = hSlot < 0.5 ? vec3(1.0) : hSlot < 1.5 ? hD[0].rgb : hSlot < 2.5 ? hD[1].rgb : hD[2].rgb;
vHAlt = hD[1].rgb;
vHSrf = vec4(hSlot, aSurf.y, aSurf.z, floor(aSurf.w * 8.0 + 0.5));
vHLit = vec4(hD[1].w, hD[2].w, hD[3].x, hD[3].y);
vHState = hE[0].yz;
vHUv = uv; vHSplit = aSplit;
mat4 hSkin = skinWeight.x * boneMatX + skinWeight.y * boneMatY + skinWeight.z * boneMatZ + skinWeight.w * boneMatW;
vHTan = vec4(mat3(modelViewMatrix) * (mat3(hSkin) * aTan.xyz), aTan.w);
vHPos = vec4(position, (hSkin * vec4(position, 1.0)).y);
`;
const FPARS = /* glsl */ `
uniform sampler2D uHCol; uniform sampler2D uHDat; varying float vHSplit;
varying vec2 vHUv; varying vec4 vHTan; varying vec4 vHPos; varying vec3 vHTint; varying vec3 vHAlt;
flat varying vec4 vHSrf; flat varying vec4 vHLit; flat varying vec2 vHState;
${PHYSICAL_PARS}
`;
const SURF = /* glsl */ `
vec4 hA = texture2D(uHCol, vHUv);
vec3 hC = hA.rgb;
vec4 hT = texture2D(uHDat, vHUv);
float hSw = max(fwidth(vHSplit), 1e-4);
int hKind = int(vHSrf.w + 0.5);
float hNight = vHState.x;
float hR = hT.b, hM = step(0.5, vHSrf.y), hAO = hT.a, hCoat = vHSrf.z;
vec3 hEm = vec3(0.0);
if (vHSrf.x > 0.5) {
  vec3 pig = mix(rlPigment(vHTint, 1.0, 0.62), rlPigment(vHAlt, 1.0, 0.62), smoothstep(-hSw, hSw, vHSplit));
  hCoat *= hA.a * smoothstep(0.1, 0.4, hC.r);
  hC = mix(vec3(0.13, 0.115, 0.1) * (0.6 + 0.8 * hC.r), hC * 2.0 * pig, hA.a);
}
if (hKind == 1) hR = max(hR, 0.35);
else if (hKind == 2) { hAO = mix(hAO, 1.0, 0.8); hCoat = 0.0; }
else if (hKind == 0 && hM < 0.5 && vHSrf.x < 0.5) { rlRaw = rlLum(hC); hC = rlPigment(hC, 0.9, 0.36); }
else if (hKind == 3) { hEm = vec3(1.0, 0.9, 0.75) * vHLit.x * hA.g * hNight; hC = vec3(0.08 + 0.6 * hA.r); }
else if (hKind == 4) {
  float on = max(hNight, vHState.y), core = smoothstep(0.55, 1.0, hA.g);
  hEm = mix(vec3(1.0, 0.03, 0.015), vec3(1.0, 0.55, 0.4), core * on * 0.5) * vHLit.y * (hA.g * 1.8 + core * 1.2) * on;
  rlLens = 0.3 + hA.g;
  hC = vec3(0.16, 0.005, 0.004) * hA.r;
} else if (hKind == 5) hEm = vec3(1.0, 0.45, 0.15) * vHLit.w * 0.6;
else if (hKind == 7) { hC = vec3(0.5, 0.505, 0.5); hR = max(hR, 0.3); }
#ifndef USE_CLEARCOAT
hR = mix(hR, min(hR, 0.3), hCoat * 0.5);
#endif
diffuseColor.rgb = clamp(hC, 0.02, 0.9);
roughnessFactor = clamp(hR, 0.05, 1.0);
metalnessFactor = hM;
totalEmissiveRadiance = hEm;
`;
const NORMAL = /* glsl */ `
vec3 hN0 = normal;
{
  vec3 T = vHTan.xyz - normal * dot(normal, vHTan.xyz);
  float tl = length(T);
  if (tl > 1e-4) {
    T /= tl;
    vec3 B = cross(normal, T) * (vHTan.w < 0.0 ? -1.0 : 1.0);
    vec2 nt = (hT.rg * 2.0 - 1.0) * (hKind == 2 ? 0.08 : hKind == 7 ? 0.5 : 1.0);
    normal = normalize(T * nt.x + B * nt.y + normal * sqrt(max(1.0 - dot(nt, nt), 0.05)));
  }
}
`;
const CC = /* glsl */ `
#ifdef USE_CLEARCOAT
clearcoatNormal = normal;
#endif
`;
const MAT = /* glsl */ `
#ifdef USE_CLEARCOAT
material.clearcoat = saturate(hCoat);
material.clearcoatRoughness = min(1.0, 0.08 + geometryRoughness * 0.5);
#endif
#ifdef SR_LIT
srPuddleMask = 0.0; srPorosity = 1.0 - hCoat * 0.8;
#endif
`;

export function heroMaterial(maps: THREE.Texture[], rich: boolean, svc?: MaterialService): THREE.MeshStandardMaterial {
  const m = rich ? new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.12 }) : new THREE.MeshStandardMaterial();
  m.name = rich ? 'hero-kart' : 'hero-kart-far';
  m.userData.pbr = 'own';
  patchMaterial(m, {
    id: rich ? 'heroa-kart' : 'heroa-kart-far', order: -10,
    uniforms: { uHCol: { value: maps[0] }, uHDat: { value: maps[1] } },
    apply(sh) {
      sh.vertexShader = injectChunk(injectChunk(sh.vertexShader, 'skinning_pars_vertex', VPARS), 'begin_vertex', VERT);
      let f = injectChunk(sh.fragmentShader, 'common', FPARS);
      f = injectChunk(f, 'normal_fragment_begin', SURF, 'before');
      f = injectChunk(f, 'normal_fragment_maps', NORMAL);
      f = injectChunk(f, 'clearcoat_normal_fragment_maps', CC);
      sh.fragmentShader = injectChunk(f, 'lights_physical_fragment', MAT);
    },
  });
  const out = shadeAware(physical(adoptMaterial(m, svc, { wettable: 1 }), { ao: 'hAO', rubber: 'float(hKind == 2)', wear: 'hKind >= 3 && hKind <= 5 ? 0.0 : 1.0', paint: 'float(hKind == 1)', hints: true }));
  return rich ? out : capLights(out);
}
