import { BIN_ROW, BINS, CELL_CAP, CUTOFF, DATA_W, GRID_N, GRID_ROW, STRIDE } from './layout';
import { THROW_GLSL } from './throw';
import { BEAM_GLSL, BEAM_NL } from '../../fx/lib/beam';
import { POOL_N } from './pools';
import { nightFieldOn } from '../step/night-field/api';
import { FIELD_PARS } from '../step/night-field/glsl';

const f = (v: number) => (Number.isInteger(v) ? `${v}.0` : v.toPrecision(6));

/** Streak lights hand over from the grid between these horizontal distances (m). */
export const STREAK_NEAR: [number, number] = [6, 16];
/** Streaks fade out approaching this distance. */
export const STREAK_FAR = 240;
/** Lateral GGX width of the streak lobe. */
export const STREAK_WIDTH = 0.04;
/** Half-angle in azimuth covered by a streak lobe. */
export const STREAK_SPAN = 0.13;

/**
 * Slots from s0:
 *  0 grid origin xz, 1/cell, enabled
 *  1 fade centre xz, fade start, fade end
 *  2 far origin xz, 1/extent, far gain
 *  3 overflow on, bounce gain, streak gain, halo gain
 */
export function cityPars(s0: number): string {
  const S = (i: number) => `srEnv[${s0 + i}]`;
  return /* glsl */ `
#ifndef SR_CITY
#define SR_CITY
#define SRC_GRID ${S(0)}
#define SRC_FADE ${S(1)}
#define SRC_FAR ${S(2)}
#define SRC_MISC ${S(3)}

vec4 srCityFetch(int i) { return texelFetch(srCityData, ivec2(i & ${DATA_W - 1}, i >> ${Math.log2(DATA_W)}), 0); }

// rgb: irradiance on the ground, a: height of the fittings.
vec4 srCityPool(vec2 uv, float tile) {
  vec2 e = min(uv, 1.0 - uv);
  float edge = saturate(min(e.x, e.y) * 16.0);
  uv = clamp(uv, vec2(${f(0.5 / POOL_N)}), vec2(${f(1 - 0.5 / POOL_N)}));
  vec4 p = textureLod(srCityPools, vec2(uv.x * 0.5 + tile * 0.5, ${nightFieldOn ? 'uv.y * 0.5' : 'uv.y'}), 0.0);
  return vec4(p.rgb * edge, p.a - 64.0);
}
vec4 srCityFar(vec2 xz) {
  vec4 p = srCityPool((xz - SRC_FAR.xy) * SRC_FAR.z, 0.0);
  p.rgb *= SRC_FAR.w;
  return p;
}

// Reception of a ground-plane pool by a surface at p with normal n.
float srCityRecv(float top, float y, vec3 n) {
  float up = y - top;
  float h = (1.0 - smoothstep(-3.0, 8.0, up)) * (1.0 - smoothstep(30.0, 50.0, -up));
  return h * (n.y > 0.0 ? mix(0.5, 1.0, n.y) : mix(0.5, 0.2, -n.y));
}

int srCityCell(vec3 p) {
  ivec2 c = clamp(ivec2(floor((p.xz - SRC_GRID.xy) * SRC_GRID.z)), ivec2(0), ivec2(${GRID_N - 1}));
  return ${GRID_ROW * DATA_W} + (c.y * ${GRID_N} + c.x) * 2;
}

#ifndef FX_BEAM
#define FX_BEAM
${BEAM_GLSL}
#endif
// Emission toward the receiver. C: axis and cone start; K: 1/width, floor, amplitude, profile.
float srCityBeam(vec4 C, vec4 K, vec3 L) {
  float w = -dot(L, C.xyz);
  if (K.y < 0.0) return 0.03 + smoothstep(0.12, 0.5, w) * (0.97 + 0.5 * (1.0 - L.y));
  if (K.w > 4.5) {
    // Low beam for evaluators that know only its direction: a wide, edgeless spread kept low.
    vec3 D = C.xyz;
    vec3 side = normalize(vec3(-D.z, 0.0, D.x) + vec3(1e-5, 0.0, 0.0));
    float v = dot(-L, cross(side, D));
    float u = dot(-L, side) / (max(w, 0.0) * 0.5 + 0.15);
    return exp(-u * u * 1.5) * smoothstep(0.0, 0.6, w) * (1.0 - smoothstep(0.0, 0.35, v));
  }
  float t = saturate((w - C.w) * K.x);
  return K.y + t * t * (3.0 - 2.0 * t) * (K.z + (K.w == 2.0 ? 0.5 * (1.0 - L.y) : 0.0));
}

${THROW_GLSL}
float srCityNear(vec3 p) { return 1.0 - smoothstep(SRC_FADE.z, SRC_FADE.w, distance(p.xz, SRC_FADE.xy)); }

float srCityD(float a2, float NoH) {
  float d = (NoH * a2 - NoH) * NoH + 1.0;
  return a2 / (PI * d * d);
}
${nightFieldOn ? FIELD_PARS : ''}#endif
`;
}

/** Standalone evaluator for custom shaders (four strongest lights nearby, pools beyond). */
export const CITY_EVAL = /* glsl */ `
#ifndef SR_CITY_EVAL
#define SR_CITY_EVAL
vec3 srCityIrradiance(vec3 p) {
  if (!srBound || SRC_GRID.w < 0.5) return vec3(0.0);
  float k = srCityNear(p);
  vec3 sum = vec3(0.0);
  if (k > 0.0) {
    vec4 list = srCityFetch(srCityCell(p));
    vec4 hi = floor(list / 4096.0), lo = list - hi * 4096.0;
    vec4 ids = vec4(lo.x, hi.x, lo.y, hi.y) * ${f(STRIDE)};
    for (int i = 0; i < 4; i++) {
      int id = int(ids[i]);
      if (id == 0) break;
      vec4 A = srCityFetch(id), B = srCityFetch(id + 1);
      vec3 d = A.xyz - p;
      float d2 = max(dot(d, d), 1e-4), q = d2 * abs(A.w);
      float win = saturate(1.0 - q * q);
      sum += B.rgb * (win * win / (d2 + B.w) * srCityBeam(srCityFetch(id + 2), srCityFetch(id + 3), d * inversesqrt(d2)));
    }
    sum *= k;
  }
  if (k < 1.0) { vec4 f = srCityFar(p.xz); sum += f.rgb * (1.0 - k) * (1.0 - smoothstep(0.0, 10.0, p.y - f.a)); }
  ${nightFieldOn ? '{ vec4 fe; vec3 fl; float fh; srFieldAt(p, fe, fl, fh); sum += fe.rgb; }' : ''}return sum;
}
#endif
`;

const NEXT = `if (i == 8) list = srCityFetch(base + 1);
      float word = list.x, hi = floor(word * (1.0 / 4096.0)), idf = word - hi * 4096.0;
      if (idf < 0.5) break;
      list = (i & 1) == 0 ? vec4(hi, list.yzw) : vec4(list.yzw, 0.0);`;

/**
 * Vertex-stage gather for dense foliage. vSrcA: irradiance reaching the vertex and its luminance.
 * vSrcB: luminance-weighted direction to the lights.
 */
export const CITY_VERTEX_PARS = /* glsl */ `
varying vec4 vSrcA;
varying vec3 vSrcB;
void srCityGather(vec3 p) {
  vSrcA = vec4(0.0); vSrcB = vec3(0.0);
  if (!srBound || SRC_GRID.w < 0.5 || p.y < -1e4) return;
  if (srCityNear(p) <= 0.0) return;
  int base = srCityCell(p);
  vec4 list = srCityFetch(base);
  vec3 sum = vec3(0.0), dir = vec3(0.0);
  float fill = 0.0;
  for (int i = 0; i < ${CELL_CAP}; i++) {
      ${NEXT}
      int id = int(idf) * ${STRIDE};
      vec4 A = srCityFetch(id);
      vec3 d = A.xyz - p;
      float d2 = max(dot(d, d), 1e-4), q = d2 * abs(A.w);
      if (q >= 1.0) continue;
      vec3 L = d * inversesqrt(d2);
      vec4 B = srCityFetch(id + 1);
      float win = 1.0 - q * q;
      vec3 rad = B.rgb * (win * win * srCityBeam(srCityFetch(id + 2), srCityFetch(id + 3), L) / (d2 + B.w));
      float fade = max(rad.r, max(rad.g, rad.b)) * ${f(1 / CUTOFF)} - 1.0;
      if (fade <= 0.0) continue;
      rad *= min(fade, 1.0);
      float lum = dot(rad, vec3(0.2126, 0.7152, 0.0722));
      sum += rad;
      fill += lum;
      dir += L * lum;
  }
  vSrcA = vec4(sum, fill);
  vSrcB = dir;
}
`;

export const CITY_DIRECT = /* glsl */ `
// Degenerate normals in some meshes would otherwise spread NaN through bloom.
if (srBound && SRC_GRID.w > 0.5 && dot(srWorldN, srWorldN) > 0.25) {
  vec3 N = srWorldN;
  vec3 V = normalize(cameraPosition - srWorld);
  float nearW = srCityNear(srWorld);
  vec3 accD = vec3(0.0), accF = vec3(0.0);

#ifdef STANDARD
  vec3 accS = vec3(0.0);
  float rough = clamp(material.roughness, 0.07, 1.0);
  float NoV = saturate(dot(N, V)) + 1e-4;
  float a = rough * rough;
  vec3 f0 = material.specularColorBlended;
  float f90 = material.specularF90;
  // Long streaks on wet or polished ground come from a separate, longer-reaching set of lights.
  float gloss = 0.0;
#if !defined(SRC_VERTEX) && !defined(SRC_CHEAP)
  if (SRC_MISC.z > 0.0 && N.y > 0.8 && srSecondary < 0.5) {
    float wet = saturate(srWetness * srWetMask) * (1.0 - smoothstep(0.5, 0.85, rough));
    gloss = max(wet, 1.0 - smoothstep(0.2, 0.4, rough)) * smoothstep(0.8, 0.95, N.y) * SRC_MISC.z * (1.0 - srIndoorMix);
  }
#endif
  #ifdef USE_CLEARCOAT
  vec3 accC = vec3(0.0);
  vec3 cN = transpose(mat3(viewMatrix)) * geometryClearcoatNormal;
  float cA = max(material.clearcoatRoughness, 0.1);
  float cA2 = cA * cA * cA * cA;
  #endif
#endif

  if (nearW > 0.0) {
#if defined(SRC_VERTEX) && defined(STANDARD)
    if (vSrcA.w > 0.0) {
      vec3 gd = vSrcB / vSrcA.w;
      float c = dot(N, gd);
      // Leaves keep foliage's wide wrap; bark allows for light arriving from several sides.
      float w = SRC_LEAF > 0.5 ? 0.3 + 0.6 * saturate(c * 0.6 + 0.4) : max(c + 0.5 * (1.0 - min(length(gd), 1.0)), 0.0);
      vec3 E = vSrcA.rgb * w;
      vec3 L = gd * inversesqrt(max(dot(gd, gd), 1e-6));
      float lv = dot(L, V) + 1.0, ih = inversesqrt(2.0 * lv + 1e-5);
      float NoH = saturate((dot(N, L) + NoV) * ih), m = 1.0 - lv * ih, m2 = m * m, fw = m2 * m2 * m;
      float vis = 0.5 / (mix(2.0 * w * NoV, w + NoV, a) + 1e-4);
      accS += E * (f0 + (f90 - f0) * fw) * (min(srCityD(a * a, NoH) * vis, 1.0) * min(dot(gd, gd), 1.0));
      accD += E * (0.96 - fw * f90);
      accF += vSrcA.rgb;
    }
#else
    int base = srCityCell(srWorld);
    vec4 list = srCityFetch(base);
    float outdoor = 1.0 - srIndoorMix;
  #ifdef SRC_CHEAP
    for (int i = 0; i < 4; i++) {
  #elif defined(SRC_CAP)
    for (int i = 0; i < SRC_CAP; i++) {
  #else
    for (int i = 0; i < ${CELL_CAP}; i++) {
  #endif
      ${NEXT}
      int id = int(idf) * ${STRIDE};
      vec4 A = srCityFetch(id);
      vec3 d = A.xyz - srWorld;
      float d2 = max(dot(d, d), 1e-4), q = d2 * abs(A.w);
      if (q >= 1.0) continue;
      vec3 L = d * inversesqrt(d2);
      float NoL = dot(N, L);
      if (NoL < -0.2) continue;
      vec4 B = srCityFetch(id + 1), C = srCityFetch(id + 2), K = srCityFetch(id + 3);
      float win = 1.0 - q * q;
      float att = win * win * srCityBeam(C, K, L) / (d2 + B.w);
      // Kart headlights: the beam shared with the upper tiers, at 1/60 of the light's intensity.
      if (K.w == 5.0) att = win * win * fxBeam(-d, C.xyz) * (1.0 / 60.0);
      // Shaped road lamps. Only added lines here: other shaders match the loop's own text.
      float srLift = 1.0;
      if (K.y < 0.0) { float st = srCityBeam(C, K, L), sh = srCityThrow(C, K, d, N.y, st, win) / max(st, 0.03); att *= sh; srLift = max(sh, 1.0); }
      if (A.w < 0.0) att *= outdoor;
      vec3 rad = B.rgb * att;
      // Authored surfaces scaled the old, harsher beam down; keep half of that correction.
      if (K.w == 5.0) { vec3 full = B.rgb * att; float top = max(full.r, max(full.g, full.b)); if (top > 1e-6) rad = full * sqrt(max(rad.r, max(rad.g, rad.b)) / top); }
      float fade = max(rad.r, max(rad.g, rad.b)) * ${f(1 / CUTOFF)} - 1.0;
      if (fade <= 0.0) continue;
      rad *= min(fade, 1.0);
      // The extra reach is diffuse only.
      rad /= srLift;
      accF += rad;
      // Aggregate and broad sources: a little wrap.
      if (K.w == 5.0) NoL = saturate(NoL * 0.88 + 0.12) * smoothstep(-0.1, 0.05, NoL);
      if (K.w == 5.0) NoL = ${BEAM_NL};
      else if (K.w == 1.0) NoL = (NoL + 0.2) * (1.0 / 1.2);
      {
        rad *= srLift;
        if (NoL <= 0.0) continue;
        vec3 E = rad * NoL;
      #if defined(STANDARD) && !defined(SRC_CHEAP)
        float VoH = sqrt(saturate(0.5 + 0.5 * dot(L, V)) + 1e-6);
        float NoH = saturate((dot(N, L) + NoV) * 0.5 / VoH);
        float m = 1.0 - min(VoH, 1.0), m2 = m * m, fw = m2 * m2 * m;
        float sa = K.w == 1.0 ? min(1.0, a + 0.35 * sqrt(B.w / (d2 + B.w))) : a;
        float vis = 0.5 / (mix(2.0 * NoL * NoV, NoL + NoV, sa) + 1e-4);
        vec3 spec = E * (f0 + (f90 - f0) * fw) * min(srCityD(sa * sa, NoH) * vis, 30.0);
        if (gloss > 0.0 && K.w != 1.0) spec *= 1.0 - gloss * smoothstep(${f(STREAK_NEAR[0])}, ${f(STREAK_NEAR[1])}, distance(A.xz, cameraPosition.xz));
        spec /= srLift; rad /= srLift;
        accS += K.w == 5.0 ? spec * 0.4 : spec;
        accD += E * (0.96 - fw * f90);
        #ifdef USE_CLEARCOAT
        accC += rad * (saturate(dot(cN, L)) * (0.04 + 0.96 * fw) * min(srCityD(cA2, saturate((dot(cN, L) + dot(cN, V)) * 0.5 / VoH)), 60.0) * 0.25 / max(VoH * VoH, 0.1));
        #endif
      #else
        accD += E;
      #endif
      }
    }
#endif
    accF *= SRC_MISC.y;
    if (SRC_MISC.x > 0.5) {
      vec4 o = srCityPool((srWorld.xz - SRC_GRID.xy) * (SRC_GRID.z / ${f(GRID_N)}), 1.0);
      float rc = srCityRecv(o.a, srWorld.y, N);
      accD += o.rgb * rc;
      accF += o.rgb * (rc * SRC_MISC.y);
    }
    accD *= nearW; accF *= nearW;
  #ifdef STANDARD
    accS *= nearW;
    #ifdef USE_CLEARCOAT
    clearcoatSpecularDirect += accC * nearW;
    #endif
  #endif
  }

  if (nearW < 1.0 && SRC_FAR.w > 0.0 && srIndoorMix < 1.0) {
    // Offset sideways off walls so each face reads the ground in front of it.
    vec4 p = srCityFar(srWorld.xz + N.xz * 5.0);
    float rc = srCityRecv(p.a, srWorld.y, N) * (1.0 - nearW) * (1.0 - srIndoorMix);
    accD += p.rgb * rc;
    accF += p.rgb * (rc * SRC_MISC.y * 0.6);
  }

#ifdef STANDARD
  if (gloss > 0.0) {
    vec2 fwd = normalize(-V.xz + vec2(1e-6, 0.0));
    float wetK = saturate(srWetness * srWetMask);
    // Lobe stretched along the view direction; puddles and calm water stay tighter.
    float film = smoothstep(0.07, 0.3, rough);
    float along = mix(0.16, 0.34, film) + rough * 0.2;
    float across = mix(0.03, ${f(STREAK_WIDTH)}, film);
    float az = atan(fwd.y, fwd.x) * (0.5 / PI) + 0.5;
    int bin = int(az * ${f(BINS)}) & ${BINS - 1};
    vec4 list = srCityFetch(${BIN_ROW * DATA_W} + bin);
    vec3 side = vec3(-fwd.y, 0.0, fwd.x);
    vec3 tanv = vec3(fwd.x, 0.0, fwd.y);
    vec3 accG = vec3(0.0);
    float fres = f0.g + (1.0 - f0.g) * pow(1.0 - saturate(NoV), 5.0);
    for (int i = 0; i < 8; i++) {
      float word = list.x, hi = floor(word * (1.0 / 4096.0)), idf = word - hi * 4096.0;
      if (idf < 0.5) break;
      list = (i & 1) == 0 ? vec4(hi, list.yzw) : vec4(list.yzw, 0.0);
      int id = int(idf) * ${STRIDE};
      vec4 A = srCityFetch(id);
      // Stay inside the azimuth span each light was binned over.
      vec2 rel = normalize(A.xz - cameraPosition.xz);
      float daz = abs(rel.x * fwd.y - rel.y * fwd.x);
      float spanW = 1.0 - smoothstep(${f(0.065)}, ${f(0.13)}, daz);
      if (spanW <= 0.0) continue;
      vec4 B = srCityFetch(id + 1);
      vec3 d = A.xyz - srWorld;
      float d2 = dot(d, d) + 4.0;
      vec3 L = d * inversesqrt(d2);
      float NoL = dot(N, L);
      if (NoL <= 0.0) continue;
      vec3 H = normalize(L + V);
      vec3 Hr = H - N * dot(H, N);
      float wT = dot(Hr, tanv) / along, wB = dot(Hr, side) / across;
      float w = 1.0 + wT * wT + wB * wB;
      float D = spanW / (PI * along * across * w * w);
      float vis = 0.5 / (mix(2.0 * NoL * NoV, NoL + NoV, 0.1) + 1e-4);
      vec4 K = srCityFetch(id + 3);
      float g = K.w >= 4.0 ? max(srCityBeam(srCityFetch(id + 2), K, L), K.w == 5.0 ? 0.0 : 0.15) : K.w >= 2.0 ? 0.9 : 0.6;
      float win = saturate(1.0 - d2 * abs(A.w));
      float s = g * win * NoL * D * vis / d2;
      accG += B.rgb * (s / (1.0 + s * 60.0));
    }
    accG *= (f0 + (f90 - f0) * pow(1.0 - saturate(NoV), 5.0)) * gloss * mix(0.6, 0.75, wetK);
    accS += accG;

    if (SRC_FAR.w > 0.0) {
      vec3 R = reflect(-V, N);
      if (R.y > 0.004) {
        float travel = min(9.0 / R.y, 900.0);
        vec2 hit = srWorld.xz + R.xz * travel;
        float farW = smoothstep(${f(STREAK_FAR * 0.5)}, ${f(STREAK_FAR)}, distance(hit, cameraPosition.xz));
        if (farW > 0.0) {
          vec3 s = srCityFar(hit).rgb * 0.5 + srCityFar(mix(srWorld.xz, hit, 0.7)).rgb * 0.3 + srCityFar(srWorld.xz + R.xz * min(travel * 1.4, 1100.0)).rgb * 0.3;
          accS += s * (fres * farW * gloss);
        }
      }
    }
  }
  reflectedLight.directDiffuse += accD * material.diffuseContribution * RECIPROCAL_PI;
  reflectedLight.indirectDiffuse += accF * material.diffuseContribution * RECIPROCAL_PI;
  reflectedLight.directSpecular += accS * material.multiScatteringCompensation;
#else
  reflectedLight.directDiffuse += accD * material.diffuseColor * RECIPROCAL_PI;
  reflectedLight.indirectDiffuse += accF * material.diffuseColor * RECIPROCAL_PI;
#endif
}
`;
