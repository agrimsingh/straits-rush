// One shader for every garden edge surface. Light from the lamps is baked per vertex; relief, sheen and
// light passing through leaves are worked out per pixel. Levels are in the exposed units of garden-a.
import * as THREE from 'three';
import { bindSharedUniforms, fogGlsl } from '../../../../render/lighting/shared/index';
import { pbrGlsl } from '../../../../render/materials/pbr/glsl';
import { pbrUniforms } from '../../../../render/materials/pbr/store';
import type { NatureAssets } from '../../../lookdev/stretch/nature/assets';

const VERT = /* glsl */ `
attribute vec4 aN; attribute vec2 aUv; attribute vec4 aC; attribute vec2 aI; attribute vec4 aL; attribute vec4 aD;
varying vec3 vW; varying vec4 vN; varying vec3 vUv; varying vec4 vC; varying vec3 vL; varying vec4 vD;
void main() {
  vW = position; vN = aN; vUv = vec3(aUv, aI.x); vC = aC; vL = aL.rgb; vD = vec4(aD.xyz, aI.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */ `
uniform vec4 gaT; uniform vec3 gaSky;
uniform highp sampler2DArray gLeaf; uniform highp sampler2DArray gScan; uniform highp sampler2DArray gScanD; uniform sampler2D gSign;
uniform vec4 gK;  // x lamp gain, y ambient gain, z leaf saturation, w leaf gain
uniform vec4 gK2; // x glow gain, y sign gain, z leaf lamp gain, w sheen
uniform vec3 gAmb;
varying vec3 vW; varying vec4 vN; varying vec3 vUv; varying vec4 vC; varying vec3 vL; varying vec4 vD;
const vec3 LW = vec3(0.2126, 0.7152, 0.0722);
vec3 cap(vec3 E, float top) { float l = dot(E, LW) / top; return l > 0.7 ? E * ((0.7 + 0.6 * (1.0 - exp(-(l - 0.7) / 0.6))) / l) : E; }
void main() {
  float code = floor(vUv.z + 0.5);
  vec2 uv = vUv.xy, dx = dFdx(uv), dy = dFdy(uv);
  vec3 wx = dFdx(vW), wy = dFdy(vW);
  vec3 N = normalize(vN.xyz), V = normalize(cameraPosition - vW);
  float ao = vN.w, h = vD.w;
  vec3 L = vD.xyz; float ll = length(L); L = ll > 0.01 ? L / ll : vec3(0.0, 1.0, 0.0);
  vec3 col;
  if (code < -11.5 && code > -12.5) {
    col = vC.rgb * gK2.x;
  } else if (code < -13.5 && code > -14.5) {
    col = textureGrad(gSign, uv, dx, dy).rgb * vC.rgb * gK2.y;
  } else if (code > -0.5 || (code < -9.5 && code > -10.5)) {
    vec3 alb = vC.rgb;
    if (code > -0.5) {
      vec4 t = textureGrad(gLeaf, vec3(uv, code), dx, dy);
      if (t.a < 0.42) discard;
      alb *= t.rgb;
    } else {
      // A paler midrib along modelled blades.
      alb *= 1.0 + 0.35 * (1.0 - smoothstep(0.0, 0.18, abs(uv.x - 0.5)));
    }
    alb = mix(vec3(dot(alb, LW)), alb, gK.z) * gK.w;
    vec3 E = cap(vL * gK2.z, 2.4);
    float thru = clamp(0.6 - dot(N, L), 0.0, 1.0);
    vec3 lit = E * (alb + alb * vec3(1.2, 1.15, 0.6) * thru * 0.5) * mix(0.15, 1.25, ao * (0.5 + 0.5 * ao));
    vec3 amb = gAmb * gK.y * (0.55 + 0.45 * N.y) * mix(0.2, 1.0, ao);
    float sp = pow(clamp(dot(N, normalize(L + V)), 0.0, 1.0), 12.0) * 0.012 * ao;
    col = lit + alb * amb + E * sp * gK2.w;
  } else {
    vec3 alb = vC.rgb; vec2 nx = vec2(0.0); float cav = 1.0, gloss = vC.w, fp = sqrt(length(dx) * length(dy));
    if (code > -9.0) {
      vec3 c = vec3(uv, -1.0 - code);
      alb *= textureGrad(gScan, c, dx, dy).rgb;
      vec3 d = textureGrad(gScanD, c, dx, dy).rgb;
      nx = (d.rg * 2.0 - 1.0) * 1.3; cav = mix(0.65, 1.15, d.b);
    } else if (code < -19.0) {
      int id = int(-20.0 - code + 0.5);
      PbrSample s = pbrSampleLod(id, uv, dx, dy, 1.0 - smoothstep(0.1, 0.35, fp));
      alb *= max(1.0 + (s.rel - 1.0) * 1.3, vec3(0.05));
      nx = s.normal * 1.2; cav = s.ao * mix(0.85, 1.1, s.height);
      gloss = clamp(gloss - s.dRough, 0.0, 1.0);
      // Weathering: broad mottling and grime toward the foot.
      vec4 m = pbrMacro(uv * 0.11 + 0.37, dx * 0.11, dy * 0.11);
      alb *= mix(0.72, 1.12, m.r) * mix(0.7, 1.0, smoothstep(0.0, 0.35, h + (m.b - 0.5) * 0.3));
    }
    vec3 Nb = pbrPerturb(N, wx, wy, dx, dy, nx);
    float rel = clamp(1.0 + 1.6 * (dot(Nb, L) - dot(N, L)), 0.4, 1.7);
    vec3 E = cap(vL * gK.x, 2.0);
    vec3 amb = gAmb * gK.y * (0.6 + 0.4 * Nb.y + 0.15 * Nb.x);
    col = alb * (E * rel * mix(0.55, 1.0, ao) * cav + amb * ao * cav);
    if (gloss > 0.01) {
      vec3 R = reflect(-V, Nb);
      float fr = 0.04 + 0.96 * pow(1.0 - clamp(dot(Nb, V), 0.0, 1.0), 5.0);
      float sp = pow(clamp(dot(Nb, normalize(L + V)), 0.0, 1.0), mix(8.0, 90.0, gloss));
      vec3 sky = gAmb * gK.y * (0.3 + 1.6 * smoothstep(-0.1, 0.8, R.y));
      col += (E * sp * (0.15 + gloss) + sky * (fr * 0.8 + 0.05) * ao) * gloss * gK2.w;
    }
  }
  gl_FragColor = vec4(srApplyFog(clamp(col, 0.0, 40.0) * gaT.x, vW), 1.0);
}`;

export function edgeMaterial(a: NatureAssets, shared: Record<string, THREE.IUniform>, sign: THREE.Texture) {
  const u = {
    gK: { value: new THREE.Vector4(1.0, 1.1, 0.85, 1.25) },
    gK2: { value: new THREE.Vector4(1.0, 0.75, 1.05, 0.8) },
    gAmb: { value: new THREE.Vector3(0.1, 0.115, 0.15) },
  };
  const m = new THREE.ShaderMaterial({
    uniforms: bindSharedUniforms({ ...u, ...pbrUniforms, gaT: shared.gaT, gaSky: shared.gaSky, gLeaf: { value: a.leafA }, gScan: { value: a.scanA }, gScanD: { value: a.scanD }, gSign: { value: sign } }),
    vertexShader: VERT, fragmentShader: fogGlsl() + pbrGlsl + FRAG, side: THREE.DoubleSide,
  });
  m.name = 'it-garden';
  return { m, u };
}
