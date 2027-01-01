// One material for the whole colonnade. By day it is lit like the grove around it; after dark it shows
// the light of its own fittings, baked per vertex.
import * as THREE from 'three';
import { extendMaterial } from '../../../../render/lighting/shared';
import { pbrGlsl } from '../../../../render/materials/pbr/glsl';
import { loadPbr, pbrUniforms } from '../../../../render/materials/pbr/store';
import { fieldGlsl } from '../../../../render/lighting/step/night-field/api';
import { groundMaterial, type U } from '../../stretch/nature/shading';

const VPARS = `attribute vec2 aUv; attribute vec4 aC; attribute vec4 aI; attribute vec3 aL; attribute vec4 aD;
varying vec3 vUv; varying vec4 vC; varying vec4 vI; varying vec3 vL; varying vec4 vD;`;
const VBODY = 'vUv = vec3(aUv, aI.x); vC = aC; vI = vec4(aI.yzw, 0.0); vL = aL; vD = aD;';

const FPARS = `varying vec3 vUv; varying vec4 vC; varying vec4 vI; varying vec3 vL; varying vec4 vD;
uniform highp sampler2DArray nLeafA; uniform highp sampler2DArray cTex; uniform highp sampler2DArray cCast;
uniform vec4 cK; uniform vec4 cK2; uniform vec4 cK3; uniform vec4 cK4; uniform vec3 cAmb; uniform vec4 cCore; uniform float cCoreL;
vec3 cEmit = vec3(0.0); float cWash = 1.0; float cLeaf = 0.0; float cCav = 1.0; float cGloss = 0.0; float cOwn = 0.0;
const vec3 CLW = vec3(0.2126, 0.7152, 0.0722);
// Photographic leaf detail from the shared atlas, mirrored so it tiles.
vec3 cGrain(vec2 p, vec2 dx, vec2 dy) {
  vec2 q = abs(fract(p * 0.5) * 2.0 - 1.0), sz = cCore.zw - cCore.xy;
  return textureGrad(nLeafA, vec3(cCore.xy + q * sz, cCoreL), dx * sz, dy * sz).rgb;
}
vec3 cCap(vec3 E, float top) { float l = dot(E, CLW) / top; return l > 0.7 ? E * ((0.7 + 0.6 * (1.0 - exp(-(l - 0.7) / 0.6))) / l) : E; }`;

// vI: x occlusion, y metres above the floor, z enclosure. vC.a gloss or per-surface parameter.
const FBODY = `
float c = floor(vUv.z + 0.5);
vec2 uv = vUv.xy, dx = dFdx(uv), dy = dFdy(uv);
float fp = sqrt(length(dx) * length(dy));
nUv = uv; nAlb = vC.rgb; nOcc = vI.x; nRough = 0.85; nLampK = 0.0; cGloss = vC.a;
if (c > -0.5) {
  vec4 t = textureGrad(nLeafA, vec3(uv, c), dx, dy);
  if (t.a < 0.45) discard;
  nAlb *= t.rgb; cLeaf = 1.0; cGloss = 0.0;
} else if (c > -8.5) {
  nTap t = nTapAt(-1.0 - c, uv, dx, dy); nAlb *= t.a; nNx = t.n; nH = t.h; cCav = mix(0.7, 1.12, t.h);
} else if (c > -9.5) {
  vec4 t = textureGrad(cTex, vec3(uv, 4.0), dx, dy);
  if (t.a < 0.4) discard;
  nAlb = t.rgb * 0.5; cEmit = t.rgb * vC.rgb * cK2.x; cOwn = 1.0; cGloss = 0.0;
} else if (c > -10.5) {
  nAlb *= 1.0 + 0.3 * (1.0 - smoothstep(0.0, 0.18, abs(uv.x - 0.5))); cLeaf = 1.0; cGloss = 0.0;
} else if (c < -11.5 && c > -12.5) {
  nAlb = vC.rgb * 0.08; cEmit = vC.rgb * cK2.x; cOwn = 1.0; cGloss = 0.0;
} else if (c < -103.5 && c > -104.5) {
  // Back wall under the deck. uv.x counts bays; each downlight throws its own scallop.
  c = -15.0;
  float bx = fract(uv.x), bay = floor(uv.x), fall = max(3.6 - uv.y, 0.0);
  float w1 = abs(bx - 0.27) * 6.2, w2 = abs(bx - 0.73) * 6.2, spread = 0.6 + fall * 0.4;
  float pool = exp(-w1 * w1 / (spread * spread)) + exp(-w2 * w2 / (spread * spread)) * 1.15;
  float each = 0.7 + 0.6 * nHash(vec2(bay, 11.0));
  cWash = mix(1.0, (0.38 + 1.5 * pool * (1.3 - 0.2 * fall)) * each, cK4.x);
  uv.x *= 6.2; dx.x *= 6.2; dy.x *= 6.2; nUv = uv;
}
if (c < -14.5 && c > -15.5) {
  // Cast relief of stems and rings.
  vec2 k = vec2(1.0, -1.0) / vC.a;
  vec3 r = textureGrad(cCast, vec3(uv * k, 0.0), dx * k, dy * k).rgb;
  PbrSample s = pbrSampleLod(PBR_CONCRETE, uv, dx, dy, 1.0 - smoothstep(0.1, 0.3, fp));
  nNx = (r.rg * 2.0 - 1.0) * vec2(1.0, -1.0) * 1.2 + s.normal * 0.5;
  nH = r.b;
  cCav = mix(0.7, 1.0, smoothstep(0.12, 0.33, r.b)) * (1.0 + 0.15 * smoothstep(0.4, 0.8, r.b));
  nAlb *= clamp(s.rel, 0.7, 1.3) * mix(0.75, 1.0, cCav) * (0.88 + 0.2 * nFbm(uv * 0.7));
  nAlb *= mix(0.7, 1.0, smoothstep(0.0, 0.4, vI.y));
  cGloss = 0.0;
} else if (c < -104.5) {
  // Planted bank behind the deck.
  vec3 gr = cGrain(uv / 2.5, dx / 2.5, dy / 2.5);
  nAlb *= gr * 2.2 * (0.6 + 0.8 * nFbm(uv * 0.4)); cLeaf = 1.0; cGloss = 0.0;
} else if (c < -99.5) {
  if (c > -100.5) {
    // Glazing seen from afar: a lit room behind dark mullions.
    vec2 q = vec2(uv.x / 1.6, uv.y);
    float m = min(abs(fract(q.x) - 0.5), 0.5);
    float bar = max(smoothstep(0.45, 0.48, m), 1.0 - smoothstep(0.04, 0.1, abs(q.y - 2.7)));
    vec3 room = textureGrad(cTex, vec3(uv.x / 14.0, 1.0 - uv.y / 4.3, 3.0), dx / vec2(14.0, 4.3) + 0.004, dy / vec2(14.0, 4.3)).rgb;
    float pane = 0.65 + 0.5 * nHash(vec2(floor(q.x), 3.0));
    cEmit = room * vC.rgb * pane * (1.0 - 0.85 * bar) * cK2.y; nAlb = vec3(0.03); nRough = 0.2; cOwn = 1.0; cGloss = 0.6;
  } else if (c > -101.5) {
    cEmit = vC.rgb * cK2.y; nAlb = vC.rgb * 0.3; cOwn = 1.0; cGloss = 0.0;
  } else if (c < -102.5) {
    // Upper panes: the room's ceiling glow behind glass that mirrors the sky.
    vec3 V = normalize(cameraPosition - vW);
    float fr = pow(1.0 - abs(dot(V, normalize(transpose(mat3(viewMatrix)) * vNormal))), 3.0);
    float pane = nHash(floor(uv / vec2(1.55, 1.4)));
    vec3 glow = vC.rgb * (0.35 + 0.9 * pane) * (0.5 + 0.8 * nNoise(uv * vec2(1.3, 2.0)));
    cEmit = glow * cK2.y * (1.0 - 0.6 * fr) + vec3(0.05, 0.07, 0.13) * (0.3 + 1.5 * fr);
    nAlb = vec3(0.03, 0.035, 0.04); nRough = 0.12; cOwn = 1.0; cGloss = 0.0;
  } else {
    // Pale floor slabs with fine joints.
    PbrSample s = pbrSampleLod(PBR_CONCRETE_FLOOR, uv, dx, dy, 1.0 - smoothstep(0.1, 0.3, fp));
    vec2 g = uv / vec2(1.6, 1.2), j = (0.5 - abs(fract(g) - 0.5)) * vec2(1.6, 1.2);
    float joint = (1.0 - smoothstep(0.006, 0.012 + fp, min(j.x, j.y))) * min(1.0, 0.03 / (fp + 0.01));
    nAlb *= clamp(mix(vec3(1.0), s.rel, 1.2), 0.6, 1.5) * (0.93 + 0.12 * nHash(floor(g))) * (1.0 - 0.4 * joint);
    nAlb *= 0.88 + 0.2 * nFbm(uv * 0.5);
    nNx = s.normal * 0.6; nRough = 0.6; cGloss = 0.35;
  }
} else if (c < -19.5) {
  int id = int(-20.0 - c + 0.5);
  PbrSample s = pbrSampleLod(id, uv, dx, dy, 1.0 - smoothstep(0.1, 0.35, fp));
  nAlb *= max(1.0 + (s.rel - 1.0) * 1.3, vec3(0.05));
  nNx = s.normal * 1.1; nH = s.height; cCav = s.ao * mix(0.85, 1.1, s.height); nRough = clamp(s.rough, 0.3, 1.0);
  vec4 m = pbrMacro(uv * 0.11 + 0.37, dx * 0.11, dy * 0.11);
  nAlb *= mix(0.78, 1.1, m.r) * mix(0.72, 1.0, smoothstep(0.0, 0.4, vI.y + (m.b - 0.5) * 0.3));
} else if (c < -15.5) {
  if (c > -17.5) {
    vec4 t = textureGrad(cTex, vec3(uv, c > -16.5 ? 0.0 : 1.0), dx, dy);
    // Each strand ends at its own length.
    float end = vC.a * (0.55 + 0.45 * nHash(vec2(floor(uv.x * 40.0), 5.0)));
    if (t.a < 0.4 + 0.6 * smoothstep(end - 0.1, end, uv.y)) discard;
    vec3 gr = cGrain(uv * 4.0, dx * 4.0, dy * 4.0);
    nAlb *= t.rgb * clamp(0.55 + 5.0 * dot(gr, CLW), 0.65, 1.45) * (0.75 + 0.5 * nNoise(uv * vec2(9.0, 2.0))); cLeaf = 2.0; cGloss = 0.0;
    // Light from under the deck reaches the hanging ends most.
    cWash = mix(0.55, 1.35, smoothstep(0.15, 0.6, uv.y));
  } else if (c > -18.5) {
    vec4 t = textureGrad(cTex, vec3(uv / 2.2, 2.0), dx / 2.2, dy / 2.2);
    float cover = smoothstep(0.35, 0.6, t.a + (vC.a - 0.5) * 0.8 * (0.6 + 0.8 * nNoise(uv * 1.3)));
    nAlb = mix(nAlb * (0.85 + 0.25 * nNoise(uv * 6.0)), t.rgb * 1.2, cover); cGloss = 0.0;
  } else {
    vec3 t = textureGrad(cTex, vec3(uv, 3.0), dx, dy).rgb;
    nAlb = t * 0.4; cEmit = t * vC.rgb * cK2.y; cOwn = 1.0; cGloss = 0.0;
  }
}
if (cLeaf > 0.5) { nAlb = mix(vec3(dot(nAlb, CLW)), nAlb, cLeaf > 1.5 ? cK3.z * mix(1.3, cK4.z, nFill.w) : cK3.z) * cK.w * (cLeaf > 1.5 ? mix(1.35, 1.0, nFill.w) : 1.0); nRough = 0.7; }
`;

export function makeMaterial(u: U, tex: THREE.Texture, cast: THREE.Texture, core: { rect: number[]; layer: number }) {
  void loadPbr();
  const own = {
    cTex: { value: tex }, cCast: { value: cast },
    /** x lamp gain, y ambient gain, z scene units per exposed unit, w leaf albedo gain */
    cK: { value: new THREE.Vector4(1, 1, 0.37, 1.25) },
    /** x glow gain, y interior gain, z leaf lamp gain, w share of the shared night light kept outside */
    cK2: { value: new THREE.Vector4(1, 1.25, 1.35, 0.25) },
    /** x shoulder on hard surfaces, y on leaves, z leaf saturation, w light on outside surfaces */
    cK3: { value: new THREE.Vector4(3.4, 3.6, 0.72, 1.2) },
    /** x strength of the scallops on the back wall, y lamp gain on vines, z vine saturation at night */
    cK4: { value: new THREE.Vector4(0.9, 0.7, 0.75, 0) },
    cAmb: { value: new THREE.Vector3(0.08, 0.09, 0.12) },
    cCore: { value: new THREE.Vector4(...(core.rect as [number, number, number, number])) }, cCoreL: { value: core.layer },
  };
  const m = groundMaterial('grove1-colonnade', u, true, VPARS, VBODY, FPARS, FBODY);
  m.side = THREE.DoubleSide; m.shadowSide = THREE.DoubleSide;
  m.userData.pbr = 'own';
  extendMaterial(m, {
    id: 'grove1-colonnade-x', uniforms: { ...pbrUniforms, ...own },
    apply(s) {
      s.fragmentShader = s.fragmentShader
        .replace('vec3 cEmit = vec3(0.0);', `${pbrGlsl}\nvec3 cEmit = vec3(0.0);`)
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nvec3 cN0 = normalize(vNormal);\nif (cLeaf > 0.5) normal = cN0;')
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
if (cLeaf > 0.5) { material.specularColor *= 0.4; material.specularColorBlended *= 0.4; material.specularF90 *= 0.3; }`)
        .replace('srAO = nOcc; srSkyVis = mix(0.65, 1.0, nLo.a);', `srAO = nOcc; srSkyVis = mix(1.0, 0.6, vI.z) * mix(1.0, 0.5, nFill.w);
srIndoorMix = max(mix(vI.z * 0.5, max(smoothstep(0.2, 0.4, vI.z), 1.0 - cK2.w), nFill.w), cOwn);
if (cLeaf > 0.5) srWetMask = 0.0;`)
        .replace('reflectedLight.directDiffuse *= mix(1.0, mix(0.6, 1.15, nH) * nOcc * nLampK, srFieldW);', 'reflectedLight.directDiffuse *= mix(1.0, cCav * nOcc * (cLeaf > 0.5 ? 0.5 : 1.0), srFieldW);')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += cEmit * cK.z * mix(0.5, 1.0, nFill.w);`)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
${fieldGlsl('srFieldDim = 1.0;')}
if (cOwn > 0.5) { reflectedLight.directDiffuse *= 0.3; reflectedLight.indirectDiffuse *= 0.3; }
else if (nFill.w > 0.0) reflectedLight.indirectSpecular *= mix(1.0, 0.4, nFill.w);
if (nFill.w > 0.0 && cOwn < 0.5) {
  vec3 wn = transpose(mat3(viewMatrix)) * normal, w0 = transpose(mat3(viewMatrix)) * cN0;
  vec3 L = vD.xyz; float ll = length(L); L = ll > 0.01 ? L / ll : vec3(0.0, 1.0, 0.0);
  float ao = vI.x;
  vec3 col, lit = vL * cWash * mix(cK3.w, 1.0, smoothstep(0.2, 0.4, vI.z));
  if (cLeaf > 0.5) {
    vec3 E = cCap(lit * cK2.z * (cLeaf > 1.5 ? cK4.y : 1.0), cK3.y);
    float thru = clamp(0.6 - dot(wn, L), 0.0, 1.0);
    col = E * (nAlb + nAlb * vec3(1.1, 1.1, 0.8) * thru * 0.5) * mix(0.2, 1.2, ao * (0.5 + 0.5 * ao)) + nAlb * cAmb * cK.y * (0.55 + 0.45 * wn.y) * mix(0.2, 1.0, ao);
  } else {
    float rel = clamp(1.0 + 1.8 * (dot(wn, L) - dot(w0, L)), 0.35, 1.8);
    vec3 E = cCap(lit * cK.x, cK3.x);
    col = nAlb * (E * rel * mix(0.5, 1.0, ao) * cCav + cAmb * cK.y * (0.6 + 0.4 * wn.y) * ao * cCav);
    if (cGloss > 0.01) {
      vec3 V = normalize(cameraPosition - vW);
      col += E * pow(clamp(dot(wn, normalize(L + V)), 0.0, 1.0), mix(8.0, 80.0, cGloss)) * cGloss * 0.4;
    }
  }
  reflectedLight.directDiffuse += col * cK.z * nFill.w;
}`);
    },
  });
  return { m, u: own };
}
