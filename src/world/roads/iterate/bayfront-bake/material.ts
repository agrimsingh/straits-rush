// One shader for the whole streetscape: scanned PBR detail and the generated atlas over baked light.
// Units match the floodlit stretch it stands in.
import * as THREE from 'three';
import { bindSharedUniforms, fogGlsl } from '../../../../render/lighting/shared';
import { pbrGlsl } from '../../../../render/materials/pbr/glsl';
import { pbrUniforms } from '../../../../render/materials/pbr/store';

const VERT = /* glsl */ `
attribute vec4 bCol; attribute vec4 bSurf; attribute vec3 bUv; attribute vec4 bLit; attribute vec3 bOwn; attribute vec3 bDir;
uniform vec4 bK; uniform vec4 bG;
varying vec3 vW; varying vec3 vN; varying vec4 vCol; flat varying vec4 vS; varying vec3 vUv; varying vec3 vL; varying vec3 vD; varying float vE;
void main() {
  vW = position; vN = normal; vCol = bCol; vS = bSurf; vUv = bUv; vD = bDir; vE = bLit.a;
  bool leafy = bSurf.w > 3.5 && bSurf.w < 5.5;
  vL = bLit.rgb * bK.y * (leafy ? bG.x : 1.0) + bOwn * bK.z;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */ `
uniform vec4 bK; uniform vec4 bG; uniform sampler2D bAtlas;
varying vec3 vW; varying vec3 vN; varying vec4 vCol; flat varying vec4 vS; varying vec3 vUv; varying vec3 vL; varying vec3 vD; varying float vE;

void main() {
  int kind = int(vS.w + 0.5);
  vec3 alb = vCol.rgb;
  vec2 m = vUv.xy, ux = dFdx(m), uy = dFdy(m);
  vec3 dx = dFdx(vW), dy = dFdy(vW);
  if (kind == 2) { gl_FragColor = vec4(srApplyFog(min(alb * vE * bK.w, vec3(40.0)) * bK.x, vW), 1.0); return; }
  vec3 N0 = normalize(vN), N = N0, V = normalize(cameraPosition - vW);
  float ao = vCol.a, rough = vS.y, metal = vS.z;
  vec3 emit = vec3(0.0);
  bool leafy = kind == 4 || kind == 5;
  if (kind >= 3 && kind <= 6) {
    vec4 t = textureGrad(bAtlas, m, ux, uy);
    if (kind == 4) {
      // Keep coverage in the distance.
      float lod = max(0.0, 0.5 * log2(max(dot(ux, ux), dot(uy, uy)) * 4194304.0));
      if (t.a * (1.0 + lod * 0.22) < 0.42) discard;
    }
    alb *= leafy ? t.rgb * 2.3 : t.rgb * 0.85;
    if (leafy) alb = mix(vec3(dot(alb, vec3(0.3, 0.59, 0.11))), alb, bG.w);
    if (kind == 3) emit = alb * vE * bG.z;
    if (kind == 6) emit = alb * vE * bK.w;
    if (leafy) rough = 0.55;
  } else if (kind != 7) {
    PbrSample s = pbrSample(int(vS.x + 0.5), m, ux, uy);
    float k = kind == 1 ? 1.1 : 0.7;
    pbrApply(s, k, 1.0, alb, rough, metal);
    vec2 tilt = s.normal * k;
    pbrCalm(vS.y, 0.25, sqrt(length(ux) * length(uy)), 0.7, rough, tilt);
    N = pbrPerturb(N0, dx, dy, ux, uy, tilt);
    ao *= mix(1.0, s.ao, 0.6);
    if (kind == 1) alb *= mix(vec3(1.0), vec3(0.7, 0.68, 0.64), pbrWear(m, ux, uy, vUv.z) * 0.7);
  }
  vec3 Ld = normalize(vD + vec3(0.0, 0.05, 0.0));
  float bump = clamp(1.0 + (dot(N, Ld) - dot(N0, Ld)) * 1.6, 0.6, 1.4);
  vec3 L = vL * bump;
  // Keep pale cladding and paving out of clipping.
  float lm = max(L.r, max(L.g, L.b));
  if (!leafy) L /= 1.0 + lm * 0.3;
  vec3 amb = mix(vec3(0.016, 0.015, 0.014), vec3(0.03, 0.032, 0.04), N.y * 0.5 + 0.5) * bG.y;
  float NoV = max(dot(N, V), 1e-3), fr = pow(1.0 - NoV, 5.0);
  vec3 H = normalize(Ld + V);
  float sh = mix(8.0, 160.0, 1.0 - rough);
  float spec = pow(max(dot(N, H), 0.0), sh) * (sh + 4.0) / 25.0;
  vec3 F0 = mix(vec3(0.04), alb, metal);
  vec3 F = F0 + (max(vec3(1.0 - rough), F0) - F0) * fr;
  // Broad reflection of the lit street and the dark sky.
  vec3 R = reflect(-V, N);
  vec3 envR = mix(amb * 1.5 + vL * 0.12, amb * 0.8, smoothstep(-0.1, 0.5, R.y)) + vL * 0.25 * exp(-abs(R.y - 0.15) * 6.0);
  vec3 diff = alb * (1.0 - metal * 0.85) * (L * mix(1.0, ao, leafy ? 0.85 : 0.75) + amb * ao);
  vec3 refl = (vL * spec * F0 * (1.0 - rough * 0.6) + envR * F * (1.0 - rough * 0.7)) * ao;
  if (leafy) refl *= 0.3;
  if (kind == 7) refl = envR * (0.08 + 0.6 * fr) * 2.0 + vL * spec * 0.05;
  vec3 col = diff + refl + emit;
  gl_FragColor = vec4(srApplyFog(clamp(col, 0.0, 40.0) * bK.x, vW), 1.0);
}`;

export interface Look { street: number; own: number; emit: number; leaf: number; amb: number; sign: number; sat: number }

export function bakedMaterial(atlas: THREE.Texture) {
  const u = {
    bK: { value: new THREE.Vector4(0.3, 0.56, 0.56, 1) },
    bG: { value: new THREE.Vector4(1, 1, 1, 1) },
    bAtlas: { value: atlas },
  };
  const mat = new THREE.ShaderMaterial({ uniforms: bindSharedUniforms({ ...pbrUniforms, ...u }), vertexShader: VERT, fragmentShader: fogGlsl() + pbrGlsl + FRAG });
  mat.name = 'roads-it-bayfront-bake';
  return { mat, u };
}
