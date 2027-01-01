// One material for every surface: photographic colour under light baked into the vertices.
import * as THREE from 'three';
import { bindSharedUniforms, fogGlsl } from '../../../../render/lighting/shared';

export const MODE = { solid: 0, cut: 1, glow: 2, metal: 3, leaf: 4 } as const;

const VERT = /* glsl */ `
attribute vec2 dUv; attribute vec4 dCol; attribute vec4 dSurf; attribute vec4 dLight;
varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec4 vCol; flat varying vec4 vS; varying vec3 vL;
void main() {
  vW = position; vN = normal; vUv = dUv; vCol = dCol; vS = dSurf; vL = dLight.rgb;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */ `
uniform vec4 bK; uniform vec4 bT;
uniform highp sampler2DArray bTiles;
varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec4 vCol; flat varying vec4 vS; varying vec3 vL;
void main() {
  int mode = int(vS.w + 0.5);
  if (mode == ${MODE.glow}) { gl_FragColor = vec4(srApplyFog(min(vCol.rgb * vS.y * bT.z, vec3(40.0)) * bK.x, vW), 1.0); return; }
  vec2 uv = vec2(vUv.x, -vUv.y), ux = dFdx(uv), uy = dFdy(uv);
  vec4 t = textureGrad(bTiles, vec3(uv, vS.x), ux, uy);
  if (mode == ${MODE.cut}) {
    // Hold coverage in the smaller mips so distant leaves keep their body.
    float lod = max(0.0, 0.5 * log2(max(dot(ux, ux), dot(uy, uy)) * 262144.0));
    if (t.a * (1.0 + lod * 0.22) < 0.5) discard;
  }
  bool leaf = mode == ${MODE.cut} || mode == ${MODE.leaf};
  vec3 alb = pow(t.rgb, vec3(2.2)) * vCol.rgb;
  float lum = dot(alb, vec3(0.3, 0.59, 0.11));
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  float ao = vCol.a;
  vec3 L = vL * bK.y;
  if (leaf) {
    alb = max(mix(vec3(lum), alb, bT.y), 0.0);
    // Lift the shadows inside the photograph so leaf detail survives the night.
    alb = pow(alb, vec3(0.85)) * 0.62;
    // Broad patches of growth keep long runs of one photograph from repeating.
    float m = sin(vW.x * 0.83 + sin(vW.z * 0.61) * 2.0) * sin(vW.z * 0.71 + vW.y * 1.7 + sin(vW.x * 0.37) * 2.0);
    alb *= (1.0 + 0.16 * m) * vec3(1.0 + 0.06 * m, 1.0, 1.0 - 0.05 * m);
    L *= bT.x;
  } else {
    // Relief read from the photograph: brighter texels stand proud and catch the overhead light.
    vec3 t2 = textureGrad(bTiles, vec3(uv - vec2(0.0, 0.006), vS.x), ux, uy).rgb;
    L *= clamp(1.0 + (dot(t.rgb, vec3(0.33)) - dot(t2, vec3(0.33))) * 1.6, 0.8, 1.2);
  }
  vec3 col = alb * L * ao;
  // Soft shoulder keeps pale cladding beside the floodlights in range.
  float pk = max(col.r, max(col.g, col.b)), kn = leaf ? bK.z : bK.w;
  if (pk > kn) col *= (kn + (pk - kn) / (1.0 + (pk - kn) / kn)) / pk;
  float gloss = vS.z;
  float NoV = max(dot(N, V), 0.0), fr = pow(1.0 - NoV, 4.0);
  if (mode == ${MODE.metal}) col = alb * L * 0.6 * ao + (min(L, vec3(1.5)) * 0.3 + 0.02) * (0.25 + 0.75 * fr) * gloss * ao * mix(vec3(1.0), alb * 2.0, 0.6);
  else if (gloss > 0.0) col += min(L, vec3(1.5)) * (0.02 + 0.25 * fr) * gloss * ao * (0.6 + lum);
  col += alb * vS.y * bT.z;
  gl_FragColor = vec4(srApplyFog(clamp(col, 0.0, 40.0) * bK.x, vW), 1.0);
}`;

export type Uniforms = Record<string, THREE.IUniform>;

export function makeMaterial(tiles: THREE.Texture) {
  const u: Uniforms = {
    // x output scale, y light gain, z shoulder for foliage, w shoulder for hard surfaces
    bK: { value: new THREE.Vector4(0.32, 1, 0.34, 0.5) },
    // x foliage gain, y saturation, z emission
    bT: { value: new THREE.Vector4(1, 1, 1, 1) },
    bTiles: { value: tiles },
  };
  const m = new THREE.ShaderMaterial({ uniforms: bindSharedUniforms({ ...u }), vertexShader: VERT, fragmentShader: fogGlsl() + FRAG, side: THREE.DoubleSide });
  m.name = 'bayfront-photo';
  return { m, u };
}
