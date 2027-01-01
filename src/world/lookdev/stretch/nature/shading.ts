import * as THREE from 'three';
import { SR_GLSL, extendMaterial } from '../../../../render/lighting/shared';
import { FIELD_KEEP, fieldGlsl, nightFieldOn } from '../../../../render/lighting/step/night-field/api';
import { beamGain, leafLoop, movingLoop, withLoop } from '../light';
import type { NatureAssets } from './assets';
import type { LightField } from './field';
import { CHINESE, MALAY } from './plan';

export function makeUniforms(a: NatureAssets, f: LightField, plan: THREE.Texture) {
  return {
    nPlan: { value: plan },
    /** x sun gain, y leaf saturation, z headlight gain, w paving gain */
    nTune3: { value: new THREE.Vector4(1, 0.75, 0.1, 1) },
    nLeafA: { value: a.leafA }, nLeafS: { value: a.leafS }, nScanA: { value: a.scanA }, nScanD: { value: a.scanD },
    nField: { value: f.tex as THREE.Texture }, nBox: { value: f.box },
    /** x lamp gain, y sky fill gain, z translucency, w albedo gain */
    nTune: { value: new THREE.Vector4(0.85, 1, 1.0, 1.3) },
    /** rgb dusk fill irradiance, w lamp switch-on */
    nFill: { value: new THREE.Vector4(0, 0, 0, 0) },
    /** x ground lamp gain, y sheen, z glow gain, w wind */
    nTune2: { value: new THREE.Vector4(0.7, 0.7, 1, 1) },
  };
}
export type U = ReturnType<typeof makeUniforms>;

const FIELD = /* glsl */ `
uniform highp sampler2DArray nField;
uniform vec4 nBox; uniform vec4 nTune; uniform vec4 nFill; uniform vec4 nTune2; uniform vec4 nTune3;
vec2 nFuv(vec3 p) { return (p.xz - nBox.xy) * nBox.z; }
`;

const NOISE = /* glsl */ `
float nHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float nNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(nHash(i), nHash(i + vec2(1, 0)), f.x), mix(nHash(i + vec2(0, 1)), nHash(i + vec2(1, 1)), f.x), f.y); }
float nFbm(vec2 p) { return nNoise(p) * 0.55 + nNoise(p * 2.13 + 7.1) * 0.3 + nNoise(p * 4.37 + 3.3) * 0.15; }
`;

const PERTURB = /* glsl */ `
vec3 nPerturb(vec3 N, vec3 vp, vec2 uv, vec2 nx) {
  vec3 q0 = dFdx(vp), q1 = dFdy(vp); vec2 t0 = dFdx(uv), t1 = dFdy(uv);
  vec3 G = cross(q0, q1); G = dot(G, G) > 1e-24 ? normalize(G) : N;
  vec3 p1 = cross(q1, G), p0 = cross(G, q0);
  vec3 T = p1 * t0.x + p0 * t1.x, B = p1 * t0.y + p0 * t1.y;
  float k = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-30));
  return normalize(N + (T * nx.x + B * nx.y) * k);
}
`;

const MOVING = movingLoop('nTune3.z', false), LEAFY = leafLoop('nLeaf > 0.5');
const movingOnly = () => withLoop(MOVING) ?? '#include <lights_fragment_begin>';
// Plants keep their own uplighting.
const OWN_ONLY = (nightFieldOn ? '#define SR_FIELD_OFF\n' : '');
// The garden's exposure is set for its own fittings, so the beam is held back.
const soften = (src: string, own: boolean) => (own ? beamGain(src, '0.3') : src);

const LEAF_BRDF = /* glsl */ `
float nSun = 1.0; float nLeaf = 0.0; float nVis = 1.0; float nSelf = 0.0; vec3 nThru = vec3(0.0);
void nDirect(const in IncidentLight L, const in vec3 P, const in vec3 N, const in vec3 V, const in vec3 CN, const in PhysicalMaterial M, inout ReflectedLight R) {
  if (nLeaf < 0.5) { RE_Direct_Physical(L, P, N, V, CN, M, R); return; }
  float nl = dot(N, L.direction);
  float wrap = saturate((nl + 0.45) / 1.45);
  float occ = mix(1.0, mix(0.25, 1.0, smoothstep(-0.3, 0.8, nl) * smoothstep(0.2, 0.9, nVis)), nSelf);
  R.directDiffuse += L.color * nSun * wrap * occ * M.diffuseContribution * RECIPROCAL_PI;
  float vl = saturate(dot(-V, L.direction));
  float fwd = pow(vl, 4.0) * 2.6 + vl * 0.5;
  float back = saturate(0.35 - nl * 0.9);
  R.directDiffuse += nThru * L.color * nSun * (RECIPROCAL_PI * (back * 0.9 + fwd * (0.4 + back)) * mix(1.0, 0.6, nSelf));
  float nh = saturate(dot(N, normalize(L.direction + V)));
  R.directSpecular += L.color * (pow(nh, 16.0) * 0.02 * saturate(nl));
}
#undef RE_Direct
#define RE_Direct nDirect
`;

const PLANT_V = /* glsl */ `
${SR_GLSL}
${FIELD}
attribute vec2 aUv; attribute vec3 aTint; attribute vec4 aInfo; attribute vec4 aInst; attribute vec2 aFace;
varying vec3 vUvL; varying vec3 vTint; varying vec4 vInfo; varying vec3 vLamp; varying vec4 vAmb;
`;

const PLANT_BODY = /* glsl */ `
vec3 nRoot = instanceMatrix[3].xyz;
float nSeed = aInst.w;
{
  float w = aInfo.z * nTune2.w;
  float ph = aInfo.w * 6.283 + nSeed * 6.283;
  float gust = 0.6 + 0.4 * sin(srTime * 0.7 + nRoot.x * 0.05 + nRoot.z * 0.04);
  vec3 o = vec3(sin(srTime * 1.7 + ph), 0.5 * sin(srTime * 2.3 + ph * 1.3), cos(srTime * 1.4 + ph * 0.7)) * w * gust;
  o += objectNormal * sin(srTime * 7.0 + dot(position, vec3(3.1, 2.3, 4.1))) * 0.012 * min(w * 10.0, 1.0);
  transformed += o;
  if (aFace.x != 0.0 || aFace.y != 0.0) {
    vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), upv = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    transformed += (rt * aFace.x + upv * aFace.y) * mat3(instanceMatrix) / length(instanceMatrix[0].xyz);
  }
}
`;

export function plantMaterials(u: U, ownLight: boolean, lite: boolean) {
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.7, metalness: 0 });
  m.shadowSide = THREE.DoubleSide; m.name = 'nature-plant';
  extendMaterial(m, {
    id: `nature-plant${ownLight ? 'o' : ''}${lite ? 'l' : ''}`, uniforms: u,
    apply(s) {
      s.vertexShader = PLANT_V + s.vertexShader
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${PLANT_BODY}
{
  vec3 wp = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  vec3 wn = normalize(mat3(instanceMatrix) * objectNormal);
  vUvL = vec3(aUv, aInfo.x);
  float hv = fract(nSeed * 13.7) - 0.5;
  vTint = aTint * (aInfo.x >= -0.5 || aInfo.x == -10.0 ? aInst.rgb * vec3(1.0 + hv * 0.16, 1.0, 1.0 - hv * 0.16) : vec3(1.0));
  vInfo = vec4(aInfo.y, wp.y - nRoot.y, nSeed, (aFace.x != 0.0 || aFace.y != 0.0) ? 1.0 : 0.0);
  vec2 fu = nFuv(wp);
  vec4 lo = texture(nField, vec3(fu, 0.0)), hi = texture(nField, vec3(fu, 1.0)), dr = texture(nField, vec3(fu, 2.0));
  float h = max(wp.y - nBox.w - hi.a, 0.0);
  float leaf = (aInfo.x > -0.5 || aInfo.x < -9.5 && aInfo.x > -10.5) ? 1.0 : 0.0;
  float dl = dot(wn, dr.xyz);
  float shapeL = mix(saturate(dl * 0.8 + 0.3), 0.25 + 1.1 * saturate(dl * 0.8 + 0.4), leaf);
  float shapeH = mix(0.8 * saturate(0.5 - wn.y * 0.6), 0.3 + 1.0 * saturate(0.6 - wn.y * 0.6), leaf);
  float fall = exp(-max(h - 1.2, 0.0) * 0.7);
  float up = smoothstep(1.0, 4.5, h) * (1.0 - 0.7 * smoothstep(9.0, 16.0, h));
  vLamp = (lo.rgb * fall * shapeL + hi.rgb * up * shapeH) * nTune.x * nFill.w;
  vAmb = vec4(wn, lo.a);
}`)
        .replace('#include <shadowmap_vertex>', `#if defined(USE_SHADOWMAP)
if (aInfo.x > -0.5) worldPosition.xyz += srLightDir * (vInfo.w > 0.5 ? 7.0 : 0.6 + 2.5 * aInfo.y * saturate(0.5 - dot(vAmb.xyz, srLightDir)));
#endif
#include <shadowmap_vertex>`);
      const begin = ownLight ? movingOnly() : withLoop(LEAFY) ?? '#include <lights_fragment_begin>';
      s.fragmentShader = (ownLight ? OWN_ONLY : '') + soften(s.fragmentShader, ownLight)
        .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${FIELD}${PERTURB}
uniform highp sampler2DArray nLeafA; uniform highp sampler2DArray nLeafS; uniform highp sampler2DArray nScanA; uniform highp sampler2DArray nScanD;
varying vec3 vUvL; varying vec3 vTint; varying vec4 vInfo; varying vec3 vLamp; varying vec4 vAmb;`)
        .replace('#include <map_fragment>', `
float nCode = floor(vUvL.z + 0.5);
vec2 nDx = dFdx(vUvL.xy), nDy = dFdy(vUvL.xy);
vec4 nS = vec4(0.5, 0.5, 1.0, 0.6);
float nIsLeaf = 0.0, nMicro = 1.0, nRough = 0.75;
vec3 nAlb = vTint;
if (nCode > -0.5) {
  vec4 t = textureGrad(nLeafA, vec3(vUvL.xy, nCode), nDx, nDy);
  if (t.a < 0.5) discard;
  ${lite ? '' : 'nS = textureGrad(nLeafS, vec3(vUvL.xy, nCode), nDx, nDy);'}
  nAlb = t.rgb * vTint * nTune.w;
  nAlb = mix(vec3(dot(nAlb, vec3(0.2126, 0.7152, 0.0722))), nAlb, nTune3.y); nIsLeaf = 1.0; nMicro = mix(0.7, 1.1, nS.b); nRough = 0.6;
} else if (nCode > -9.0) {
  vec3 c = vec3(vUvL.xy, -1.0 - nCode);
  nAlb = textureGrad(nScanA, c, nDx, nDy).rgb * vTint;
  nS = textureGrad(nScanD, c, nDx, nDy); nMicro = mix(0.7, 1.1, nS.b); nRough = 0.85;
} else if (nCode > -10.5) { nAlb = mix(vec3(dot(vTint, vec3(0.2126, 0.7152, 0.0722))), vTint, nTune3.y) * nTune.w; nIsLeaf = 1.0; nS.a = 0.8; }
diffuseColor.rgb = nAlb;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = nRough;')
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
if (nIsLeaf > 0.5) { normal = normalize(vNormal); nonPerturbedNormal = vec3(0.0, 1.0, 0.0); }
${lite ? '' : 'if (nCode > -9.0) normal = nPerturb(normal, -vViewPosition, vUvL.xy, (nS.rg * 2.0 - 1.0) * (nIsLeaf > 0.5 ? 0.6 : 1.0));'}`)
        .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n#ifdef RE_Direct\n${LEAF_BRDF}\n#endif`)
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
nSun = nTune3.x; nLeaf = nIsLeaf; nVis = vInfo.x; nSelf = vInfo.w;
if (nIsLeaf > 0.5) {
  nThru = nAlb * vec3(1.2, 1.25, 0.7) * (0.35 + 0.65 * nS.a) * smoothstep(0.25, 0.9, nVis) * nTune.z;
  material.specularColor *= 0.5; material.specularColorBlended *= 0.5; material.specularF90 *= 0.3;
}
#ifdef SR_LIT
srWetMask = 0.0; srPuddleMask = 0.0;
srAO = mix(${ownLight ? '0.6' : '0.45'}, 1.0, nVis) * nMicro;
srSkyVis = mix(0.7, 1.0, vAmb.a);
#endif`)
        .replace('#include <lights_fragment_begin>', () => begin)
        .replace('#include <lights_fragment_end>', `
irradiance *= nTune.y;
if (nIsLeaf > 0.5) irradiance += irradiance * 0.15;
irradiance += nFill.rgb * (0.55 + 0.45 * vAmb.y);
#include <lights_fragment_end>
{
  vec3 lamp = vLamp * mix(0.2, 1.4, nVis) * nMicro * (0.6 + 0.8 * fract(vInfo.z * 7.31));
  lamp /= 1.0 + max(lamp.r, max(lamp.g, lamp.b)) * 0.2;
  reflectedLight.directDiffuse += lamp * (nAlb + nThru * 0.5) * RECIPROCAL_PI;
  if (nCode < -11.5) totalEmissiveRadiance += vTint * nTune2.z * (0.15 + nFill.w);
}`);
    },
  });
  const d = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  extendMaterial(d, {
    id: 'nature-depth', uniforms: u,
    apply(s) {
      s.vertexShader = `${SR_GLSL}\nuniform vec4 nTune2; attribute vec2 aUv; attribute vec4 aInfo; attribute vec4 aInst; attribute vec2 aFace; varying vec3 vUvL;\n` +
        s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvec3 objectNormal = vec3(0.0);\n${PLANT_BODY}\nvUvL = vec3(aUv, aInfo.x);`);
      s.fragmentShader = 'uniform highp sampler2DArray nLeafA; varying vec3 vUvL;\n' + s.fragmentShader.replace('#include <map_fragment>', 'if (vUvL.z > -0.5 && texture(nLeafA, vUvL).a < 0.5) discard;');
    },
  });
  return { m, d };
}

/** Shared tail for ground and track materials. Expects nAlb, nH, nNx, nRough, nUv. */
export function groundMaterial(id: string, u: U, ownLight: boolean, vpars: string, vbody: string, fpars: string, fbody: string, lib = '') {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0 });
  m.name = id;
  return extendMaterial(m, {
    id: id + (ownLight ? 'o' : ''), uniforms: u,
    apply(s) {
      s.vertexShader = `${vpars}\nvarying vec3 vW;\n` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n${vbody}`);
      s.fragmentShader = soften(s.fragmentShader, ownLight)
        .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${FIELD}${NOISE}${PERTURB}${fpars}
uniform highp sampler2DArray nScanA; uniform highp sampler2DArray nScanD; varying vec3 vW;
struct nTap { vec3 a; vec2 n; float h; };
nTap nTapAt(float l, vec2 uv, vec2 dx, vec2 dy) { nTap t; t.a = textureGrad(nScanA, vec3(uv, l), dx, dy).rgb; vec3 d = textureGrad(nScanD, vec3(uv, l), dx, dy).rgb; t.n = d.rg * 2.0 - 1.0; t.h = d.b; return t; }
${lib}`)
        .replace('#include <map_fragment>', `vec3 nAlb; vec2 nNx = vec2(0.0); vec2 nUv = vW.xz; float nH = 0.5; float nRough = 0.85; float nOcc = 1.0; float nLampK = 1.0;
${fbody}
diffuseColor.rgb = nAlb;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = nRough;')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = nPerturb(normal, -vViewPosition, nUv, nNx);')
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
vec2 nFu = nFuv(vW);
vec4 nLo = texture(nField, vec3(nFu, 0.0));
#ifdef SR_LIT
srWetMask = 0.2; srPuddleMask = 0.0; srSurfaceHeight = nH;
srAO = nOcc; srSkyVis = mix(0.65, 1.0, nLo.a);
#endif`)
        .replace('#include <lights_fragment_begin>', () => (ownLight ? movingOnly() : '#include <lights_fragment_begin>'))
        .replace('#include <lights_fragment_end>', `
irradiance = irradiance * nTune.y + nFill.rgb * 0.8;${fieldGlsl('reflectedLight.directDiffuse *= mix(1.0, mix(0.6, 1.15, nH) * nOcc * nLampK, srFieldW);')}
reflectedLight.directDiffuse *= nTune3.x;
#include <lights_fragment_end>
if (nFill.w > 0.0) {
  vec3 dr = texture(nField, vec3(nFu, 2.0)).xyz;
  vec3 wn = transpose(mat3(viewMatrix)) * normal;
  vec3 L = normalize(dr + vec3(0.0, 0.35, 0.0));
  float k = saturate(dot(wn, L) * 1.1 + 0.15) * mix(0.6, 1.15, nH) * nOcc;
  vec3 lamp = nLo.rgb * nTune2.x * nFill.w * nLampK;
  lamp /= 1.0 + max(lamp.r, max(lamp.g, lamp.b)) * 0.12;${fieldGlsl('  lamp *= '+FIELD_KEEP+';')}
  reflectedLight.directDiffuse += lamp * k * nAlb * RECIPROCAL_PI;
  vec3 V = normalize(cameraPosition - vW);
  float sp = pow(saturate(dot(wn, normalize(L + V))), mix(60.0, 8.0, nRough)) * (1.0 - nRough);
  reflectedLight.directSpecular += lamp * sp * 0.12 * nTune2.y;
}`);
    },
  });
}

const f1 = (v: number) => v.toFixed(1);
/** Paving of the stretch in world space, shared by the track and the walks beside it. */
const PAVING = /* glsl */ `
float nTri(float x) { return abs(fract(x) - 0.5) * 2.0; }
// Stamped irregular slabs: x distance to the joint, y slab id.
vec2 nFlags(vec2 p) {
  p += (vec2(nNoise(p * 0.8), nNoise(p * 0.8 + 9.0)) - 0.5) * 0.35;
  vec2 i = floor(p), f = fract(p), mr = vec2(0.0), mg = vec2(0.0); float md = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y), o = 0.5 + 0.85 * (vec2(nHash(i + g), nHash(i + g + 31.7)) - 0.5), r = g + o - f;
    float d = dot(r, r); if (d < md) { md = d; mr = r; mg = g; }
  }
  md = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = mg + vec2(x, y), o = 0.5 + 0.85 * (vec2(nHash(i + g), nHash(i + g + 31.7)) - 0.5), r = g + o - f;
    if (dot(mr - r, mr - r) > 1e-5) md = min(md, dot(0.5 * (mr + r), normalize(r - mr)));
  }
  return vec2(md, nHash(i + mg + 7.3));
}
nTap nPaving(vec2 w, float edge, vec2 wx, vec2 wy, out float rough) {
  mat2 rot = mat2(0.42, 0.91, -0.91, 0.42);
  vec2 q = rot * (w - vec2(1150.0, 30.0));
  vec2 uv = q * 0.5, dx = rot * wx * 0.5, dy = rot * wy * 0.5;
  float aa = max(length(abs(wx) + abs(wy)), 0.004);
  float mac = nFbm(q * 0.12), mid = nFbm(q * 0.9);
  nTap t = nTapAt(0.0, uv, dx, dy);
  vec3 b2 = textureGrad(nScanA, vec3(uv.yx * 0.27, 0.0), dx.yx * 0.27, dy.yx * 0.27).rgb;
  float patchy = nFbm(q * 0.3 + 11.0);
  vec3 con = 0.9 * mix(t.a, b2, 0.4) * mix(0.86, 1.1, mac) * mix(0.92, 1.06, patchy);
  t.n *= 0.5; t.h = mix(0.5, t.h, 0.6); rough = mix(0.88, 0.72, patchy);
  float dm = distance(w, vec2(${f1(MALAY.x)}, clamp(w.y, ${f1(MALAY.z)}, ${f1(MALAY.z1)}))) - ${f1(MALAY.r)};
  float dc = distance(w, vec2(${f1(CHINESE.x)}, clamp(w.y, ${f1(CHINESE.z)}, ${f1(CHINESE.z1)}))) - ${f1(CHINESE.r)};
  if (dm < 0.0) {
    // Stamped irregular slabs of the Malay Garden, with a dark strip along the edge.
    vec2 fl = nFlags(q / vec2(0.95, 0.7));
    float joint = (1.0 - smoothstep(0.008, 0.014 + aa, fl.x * 0.8)) * min(1.0, 0.03 / (aa + 0.012));
    t.a = con * vec3(0.88, 0.89, 0.9) * (0.9 + 0.2 * fl.y) * (1.0 + 0.18 * joint);
    t.h *= 1.0 - 0.5 * joint;
    t.a = mix(t.a, vec3(0.06), 1.0 - smoothstep(0.15, 0.15 + aa, abs(edge - 0.3)));
  } else if (dc < 0.0) {
    // Dark pavers of the Chinese Garden crossed by pale zigzag pebble bands.
    vec2 pu = q * 0.7;
    nTap b = nTapAt(1.0, pu, dx * 1.4, dy * 1.4);
    nTap pb = nTapAt(2.0, q * 0.45, dx * 0.9, dy * 0.9);
    // Chevrons in lanes of uneven pitch, each with its own phase.
    vec2 zq = mat2(0.8, 0.6, -0.6, 0.8) * q;
    float lane = floor(zq.x / 7.0), lh0 = nHash(vec2(lane, 5.0)), lh1 = nHash(vec2(lane, 9.0));
    float per = 4.0 + 2.5 * lh1, amp = 1.8 + 1.2 * lh0;
    float zz = (nTri(zq.y / per + lh0) - 0.5) * amp + (nTri(zq.y / (per * 2.7) + lh1) - 0.5) * 1.4;
    float band = abs(zq.x - (lane + 0.5) * 7.0 - zz) / sqrt(1.0 + pow(2.0 * amp / per, 2.0));
    float bm = 1.0 - smoothstep(0.2, 0.2 + aa, band);
    float fine = 1.0 - smoothstep(0.02, 0.08, aa);
    float grit = mix(1.0, 0.65 + 0.7 * nNoise(q * 22.0), fine);
    vec3 dark = mix(b.a, pb.a * 0.24, 0.5) * 0.75 * grit * mix(0.75, 1.3, mid);
    t.a = mix(dark, pb.a * 0.62 * grit, bm);
    t.n = mix(b.n, pb.n, bm); t.h = mix(b.h, pb.h, bm); rough = 0.8;
  } else {
    vec2 slab = q / 5.0 + 0.37, jf = (0.5 - abs(fract(slab) - 0.5)) * 5.0;
    float joint = (1.0 - smoothstep(0.008, 0.008 + aa * 1.5, min(jf.x, jf.y))) * min(1.0, 0.03 / (aa + 0.01));
    t.a = con * (0.95 + 0.1 * nHash(floor(slab))) * (1.0 - 0.35 * joint);
    t.h *= 1.0 - 0.6 * joint;
  }
  float seam = 1.0 - smoothstep(0.06, 0.06 + aa, min(abs(dm), abs(dc)));
  t.a *= (1.0 - 0.5 * seam) * (1.0 - 0.15 * (1.0 - smoothstep(0.0, 1.5, edge + (mid - 0.5) * 1.5))) * nTune3.w;
  // A few fallen leaves along the verge.
  vec2 lc = q * 3.0, li = floor(lc);
  float lh = nHash(li + 17.0);
  vec2 lo = fract(lc) - 0.5 - (vec2(nHash(li + 1.0), nHash(li + 2.0)) - 0.5) * 0.5;
  float la = lh * 40.0; lo = mat2(cos(la), sin(la), -sin(la), cos(la)) * lo;
  float leafM = (1.0 - smoothstep(0.8, 1.0, length(lo * vec2(5.0, 11.0)))) * step(lh, 0.2 * (1.0 - smoothstep(0.0, 2.5, edge))) * (1.0 - smoothstep(0.05, 0.15, aa));
  t.a = mix(t.a, mix(vec3(0.11, 0.08, 0.04), vec3(0.09, 0.1, 0.05), fract(lh * 91.0)), leafM);
  return t;
}
`;

export function terrainMaterial(u: U, ownLight: boolean) {
  return groundMaterial('nature-terrain', u, ownLight, 'attribute vec4 aMix; varying vec4 vMix;', 'vMix = aMix;', 'varying vec4 vMix; uniform sampler2D nPlan;', `
vec2 uv = vW.xz * 0.42; nUv = uv;
vec2 dx = dFdx(uv), dy = dFdy(uv);
float mac = nFbm(vW.xz * 0.09), mid = nFbm(vW.xz * 0.6);
vec2 uv2 = mat2(0.8, 0.6, -0.6, 0.8) * uv * 0.37;
nTap g = nTapAt(3.0, uv, dx, dy);
vec3 g2 = textureGrad(nScanA, vec3(uv2, 3.0), dx * 0.37, dy * 0.37).rgb;
vec3 grass = mix(g.a, g2, 0.35) * mix(vec3(0.88, 0.95, 0.9), vec3(1.12, 1.08, 0.92), mac);
nTap mu = nTapAt(7.0, uv * 1.1, dx * 1.1, dy * 1.1);
float wm = smoothstep(0.35, 0.65, vMix.y + (mid - 0.5) * 0.4 + (mu.h - 0.5) * 0.3);
// Beds read as dense low foliage between the plants.
vec3 under = mix(mu.a, grass * 0.6, 0.55 + 0.3 * mid);
nAlb = mix(grass, under, wm);
nNx = mix(g.n, mu.n, wm);
nH = mix(g.h, mu.h, wm);
nOcc = vMix.z * mix(0.75, 1.0, nH);
nRough = 0.9;
float pd = texture(nPlan, nFuv(vW)).r;
float pm = 1.0 - smoothstep(-0.03, 0.03, pd);
if (pm > 0.0) {
  float pr; nTap pv = nPaving(vW.xz, -pd, dx / 0.42, dy / 0.42, pr);
  nAlb = mix(nAlb, pv.a, pm); nNx = mix(nNx, pv.n, pm); nH = mix(nH, pv.h, pm); nRough = mix(nRough, pr, pm); nOcc = mix(nOcc, 1.0, pm);
}
// Gravel bed of the agaves.
float gv = smoothstep(0.4, 0.6, vMix.w) * (1.0 - pm);
if (gv > 0.0) { nTap gb = nTapAt(2.0, uv * 2.0, dx * 2.0, dy * 2.0); nAlb = mix(nAlb, vec3(dot(gb.a, vec3(0.33))) * 0.55, gv); nH = mix(nH, gb.h, gv); }`, PAVING);
}

export function trackMaterial(u: U) {
  return groundMaterial('nature-track', u, true, 'attribute vec4 aRoad; varying vec4 vRoad;', 'vRoad = aRoad;', 'varying vec4 vRoad;', `
// vRoad: lateral, along, half width, racing line
float edge = vRoad.z - abs(vRoad.x);
float pd = texture(nPlan, nFuv(vW)).r;
nTap t = nPaving(vW.xz, max(edge, -pd), dFdx(vW.xz), dFdy(vW.xz), nRough);
nAlb = t.a; nNx = t.n; nH = t.h;`, 'uniform sampler2D nPlan;\n' + PAVING);
}

export function solidMaterial(u: U, ownLight: boolean) {
  const m = groundMaterial('nature-solid', u, ownLight, 'attribute vec2 aUv; attribute vec3 aTint; attribute vec4 aInfo; varying vec3 vUvL; varying vec4 vT;', 'vUvL = vec3(aUv, aInfo.x); vT = vec4(aTint, aInfo.y);', 'varying vec3 vUvL; varying vec4 vT; varying float vGlow;', `
float c = floor(vUvL.z + 0.5); nUv = vUvL.xy;
vec2 dx = dFdx(nUv), dy = dFdy(nUv);
nAlb = vT.rgb; nOcc = vT.a; nRough = 0.6;
if (c > -9.0) { nTap t = nTapAt(-1.0 - c, nUv, dx, dy); nAlb = t.a * vT.rgb * mix(0.85, 1.12, nFbm(vW.xz * 0.4 + vW.y)); nNx = t.n; nH = t.h; nRough = mix(0.9, 0.75, t.h); }
else if (c < -12.5) { nRough = 0.12; nNx = (vec2(nNoise(vW.xz * 3.0), nNoise(vW.zx * 3.0)) - 0.5) * 0.06; }
else if (c < -11.5) { nAlb = vT.rgb * 0.1; nLampK = 0.0; }`);
  return extendMaterial(m, {
    id: 'nature-glow', apply(s) {
      s.fragmentShader = s.fragmentShader.replace('varying float vGlow;', '').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (c < -11.5 && c > -12.5) totalEmissiveRadiance = vT.rgb * nTune2.z * nFill.w;');
    },
  });
}
