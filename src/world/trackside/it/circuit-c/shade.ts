// Pre-lit shading for the rebuilt edges. One program for solids, one for mesh and contact shade.
import * as THREE from 'three';
import { bindSharedUniforms, fogGlsl } from '../../../../render/lighting/shared';
import { S } from './mesh';

const VERT = /* glsl */ `
attribute vec2 cUv; attribute vec3 cCol; attribute vec3 cSurf; attribute vec2 cLit;
varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec3 vCol; flat varying vec3 vS; varying vec2 vL;
void main() {
  vW = position; vN = normal; vUv = cUv; vCol = cCol; vS = cSurf; vL = cLit;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;
const PARS = /* glsl */ `
uniform vec4 cK; // x gain, y board gain, z glow, w mesh opacity
uniform highp sampler2DArray cTex;
varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec3 vCol; flat varying vec3 vS; varying vec2 vL;
vec3 lin(vec3 c) { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
`;

const SOLID = /* glsl */ `
void main() {
  int id = int(vS.x + 0.5);
  float ex = 1.0 / max(srExposure, 1e-3);
  vec3 V = cameraPosition - vW; float dist = length(V); V /= dist;
  if (id == ${S.glow}) { gl_FragColor = vec4(srApplyFog(vCol * vS.z * cK.z * mix(1.0, 0.6, smoothstep(40.0, 160.0, dist)) * ex, vW), 1.0); return; }
  vec3 N = normalize(vN);
  vec2 ux = dFdx(vUv), uy = dFdy(vUv);
  vec3 alb = vCol, emit = vec3(0.0); float rough = 0.8, metal = 0.0, L = vL.x * cK.x, ao = vL.y;
  if (id < 6) {
    vec3 t = lin(textureGrad(cTex, vec3(vUv, vS.y), ux, uy).rgb);
    alb = min(alb * t, vec3(0.95));
    if (id < 2) {
      // Broad weathering from a second, larger read of the same photograph.
      float w = textureGrad(cTex, vec3(vUv * vec2(0.23, 0.31) + 0.4, 0.0), ux * 0.23, uy * 0.31).r;
      alb *= clamp(1.0 + (w - 0.66) * 1.4, 0.8, 1.15);
    } else if (id == ${S.galv}) { metal = 0.6; rough = 0.45; }
    else if (id == ${S.foam}) rough = 0.55;
  } else if (id == ${S.unit}) {
    alb = min(alb * lin(textureGrad(cTex, vec3(vUv, vS.y), ux, uy).rgb), vec3(0.95));
  } else if (id == ${S.pic}) {
    vec3 t = lin(textureGrad(cTex, vec3(vUv, vS.y), ux, uy).rgb);
    // Matte vinyl: fold creases and road film from the fabric photograph.
    float cr = textureGrad(cTex, vec3(vUv * vec2(1.0, 0.5), 5.0), ux, uy * 0.5).g;
    alb *= t * (0.86 + 0.24 * cr); L *= cK.y; emit = alb * vS.z; rough = 0.62;
  } else if (id == ${S.grate}) {
    float q = vUv.x / 0.09, fw = max(fwidth(q), 1e-3);
    float bar = mix(step(0.45, fract(q)), 0.55, smoothstep(0.3, 0.8, fw));
    alb *= mix(0.15, 1.0, bar); metal = 0.4;
  } else rough = 0.6;
  vec3 amb = mix(vec3(0.02), vec3(0.035, 0.037, 0.045), N.y * 0.5 + 0.5);
  vec3 light = vec3(1.0, 0.985, 0.96) * L;
  vec3 col = alb * (light * (1.0 - 0.45 * metal) + amb) * ao;
  float fr = pow(1.0 - max(dot(N, V), 0.0), 5.0);
  col += light * (0.025 + 0.3 * fr) * (1.0 - rough) * ao;
  if (metal > 0.0) col += alb * light * 0.35 * (0.6 + 0.4 * fr) * ao;
  col += emit;
  gl_FragColor = vec4(srApplyFog(min(col, vec3(20.0)) * ex, vW), 1.0);
}`;

const VEIL = /* glsl */ `
float wire(float x, float pitch, float w) {
  float q = x / pitch, fw = max(fwidth(q), 1e-4), duty = w / pitch;
  float l = clamp((duty * 0.5 - abs(fract(q) - 0.5)) / fw + 0.5, 0.0, 1.0) * min(1.0, duty / fw);
  return mix(l, duty, smoothstep(0.25, 0.7, fw));
}
void main() {
  if (int(vS.x + 0.5) == ${S.shade}) { float k = 1.0 - vUv.y; gl_FragColor = vec4(0.0, 0.0, 0.0, vS.z * k * k); return; }
  // Welded catch mesh, wider than tall, with a heavier cable every 0.3 m.
  float a = wire(vUv.x, 0.15, 0.006), b = wire(vUv.y, 0.075, 0.006), c = wire(vUv.y, 0.3, 0.012);
  float cov = 1.0 - (1.0 - a) * (1.0 - b) * (1.0 - c);
  float dist = distance(cameraPosition, vW);
  vec3 col = vCol * (vL.x * cK.x + 0.03) / max(srExposure, 1e-3);
  gl_FragColor = vec4(srApplyFog(col, vW), clamp(cov * cK.w, 0.0, 1.0) * mix(1.0, 0.7, smoothstep(30.0, 140.0, dist)));
}`;

export function materials(tex: THREE.Texture) {
  const u = { cK: { value: new THREE.Vector4(1, 1.25, 1, 1.3) }, cTex: { value: tex } };
  const solid = new THREE.ShaderMaterial({ uniforms: bindSharedUniforms({ ...u }), vertexShader: VERT, fragmentShader: fogGlsl() + PARS + SOLID });
  const veil = new THREE.ShaderMaterial({ uniforms: bindSharedUniforms({ ...u }), vertexShader: VERT, fragmentShader: fogGlsl() + PARS + VEIL, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  solid.name = 'circuit-c-solid'; veil.name = 'circuit-c-veil';
  return { u, solid, veil };
}
