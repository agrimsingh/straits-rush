import { slotIndex } from '../lighting/shared';
import { MAX_COVER, MODEL_GLSL } from './field';
import { MAP_SIZE } from './shelter';

export const TEX = 'srWeatherTex';
export const SLOT_MAP = slotIndex('weather', 0); // xy window centre, z 1 when shelters are inside
export const SLOT_GROUND = slotIndex('weather', 1); // x ground height under the camera

/** Lookups shared by the surface hook and the rain shaders. */
export const COMMON_GLSL = /* glsl */ `
#ifndef SR_WEATHER_COMMON
#define SR_WEATHER_COMMON
#define srWxMap (srEnv[${SLOT_MAP}])
#define srWxCfg (srEnv[${SLOT_GROUND}])
vec4 srWxNoise(vec2 uv) { return textureLod(${TEX}, vec3(uv, 0.0), 0.0); }
vec4 srWxCell(vec2 p) { return textureLod(${TEX}, vec3(p / ${MAP_SIZE.toFixed(1)}, 1.0), 0.0); }
float srWxInMap(vec2 p) {
  vec2 d = abs(p - srWxMap.xy);
  return 1.0 - smoothstep(${(MAP_SIZE * 0.4).toFixed(1)}, ${(MAP_SIZE * 0.46).toFixed(1)}, max(d.x, d.y));
}
// 0 open sky, 1 under a shelter.
float srWxShelter(vec3 p, float jitter) {
  if (srWxMap.z < 0.5) return 0.0;
  float m = srWxInMap(p.xz);
  if (m <= 0.0) return 0.0;
  vec4 c = srWxCell(p.xz);
  float below = 1.0 - smoothstep(c.r - 0.5, c.r - 0.25, p.y);
  float j = jitter * smoothstep(0.0, 0.2, c.g);
  return smoothstep(0.35, 0.85, c.g + j) * below * m;
}
float srWxHash(vec2 p) {
  uvec2 q = uvec2(ivec2(floor(p))) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  n ^= n >> 15u; n *= 2246822519u;
  return float(n >> 8u) / 16777216.0;
}
vec3 srWxHash3(vec3 p) {
  uvec3 q = uvec3(ivec3(floor(p))) * uvec3(1597334673u, 3812015801u, 2798796415u);
  uint n = (q.x ^ q.y ^ q.z) * 1597334673u;
  uvec3 r = uvec3(n, n * 747796405u + 2891336453u, (n ^ 0x68bc21ebu) * 1664525u + 1013904223u);
  r ^= r >> 15u; r *= 2246822519u; r ^= r >> 13u;
  return vec3(r >> 8u) / 16777216.0;
}
#endif
`;

export const SURFACE_PARS = /* glsl */ `
${COMMON_GLSL}
${MODEL_GLSL}
// Capillary rings from one drop per cell and cycle, returning the xz slope of the water.
vec2 srWxRing(vec2 p, float cell, float layer, float density) {
  vec2 g = p / cell;
  vec2 id = floor(g) + layer * 311.0;
  float seed = srWxHash(id);
  float t = srTime * (1.8 + 0.8 * seed) + seed * 7.0;
  float cyc = floor(t), age = t - cyc;
  vec3 h = srWxHash3(vec3(id, cyc));
  if (h.z > density) return vec2(0.0);
  float R = 0.22 + 0.18 * fract(h.z * 17.0);
  vec2 d = fract(g) - (0.5 + (h.xy - 0.5) * (1.0 - 2.0 * R));
  float r = length(d);
  float x = r / R - age * 0.9;
  if (x > 0.2 || x < -0.6) return vec2(0.0);
  float packet = (1.0 - smoothstep(0.0, 0.2, x)) * smoothstep(-0.6, 0.0, x);
  float life = (1.0 - age) * (1.0 - age) * smoothstep(0.0, 0.1, age) * (0.5 + seed);
  return d / max(r, 1e-4) * (cos(x * 18.0) * packet * life);
}
`;

const FULL_BODY = /* glsl */ `
if (srWetness + srPuddles > 0.002 && srWetMask > 0.001 && srIndoorMix < 0.999) {
  float wxDist = length(vViewPosition);
  vec3 wxG = transpose(mat3(viewMatrix)) * nonPerturbedNormal;
  float wxGrazing = max(abs(dot(vViewPosition, nonPerturbedNormal)) / max(wxDist, 1e-3), 0.06);
  float wxFoot = wxDist * srViewport.w * 1.1 / wxGrazing; // metres per pixel
  float wxNear = 1.0 - smoothstep(0.015, 0.08, wxFoot);
  float wxFar = smoothstep(0.4, 2.5, wxFoot);
  float wxUp = smoothstep(0.5, 0.9, wxG.y);
  float wxRelief = clamp(srSurfaceHeight, 0.0, 1.0) - 0.5;

  float wxFilm = 0.0, wxBasin = 1.0, wxGrain = 0.5;
  float wxOpen = clamp(srWetMask, 0.0, 1.0) * (1.0 - clamp(srIndoorMix, 0.0, 1.0));
  float wxAmt = srPuddles;
  if (wxG.y > 0.5) {
    vec4 wxA = srWxNoise(srWxMacroUv(srWorld.xz));
    vec4 wxB = srWxNoise(srWxWarpUv(srWorld.xz));
    wxBasin = srWxBasin(wxA, wxB);
    float wxDry = srWxDry(wxA, wxBasin);
    wxBasin = mix(wxBasin, 0.5, wxFar * 0.6);
    wxGrain = mix(wxA.b, srWxNoise(srWorld.xz * 0.43).b, wxNear);
    wxFilm = mix(srWxFilm(srWetness, wxAmt, wxBasin + wxRelief * 0.08, wxDry + wxRelief * 0.15 - (wxA.b - 0.5) * 0.1), srWetness, wxFar);
  }
  if (wxG.y < 0.9 && wxG.y > -0.5) {
    // Rain running down walls in vertical streaks, heavier on the windward side.
    vec2 wxT = normalize(wxG.xz + vec2(1e-5, 0.0));
    float wxU = dot(srWorld.xz, vec2(-wxT.y, wxT.x)) + dot(srWorld.xz, wxT) * 0.37;
    float wxFall = srTime * 0.002 * srRain;
    vec4 wxS = srWxNoise(vec2(wxU * 0.1, srWorld.y * 0.012 + wxFall));
    float wxS2 = wxNear > 0.0 ? srWxNoise(vec2(wxU * 0.37 + 0.31, srWorld.y * 0.03 + wxFall * 3.0)).r : 0.5;
    float wxRun = smoothstep(0.3, 0.8, mix(wxS.g * 0.65 + mix(0.5, wxS2, wxNear) * 0.35, 0.55, wxFar));
    float wxFace = 1.0 + clamp(dot(wxT, -srWind) * 0.05, -0.3, 0.4);
    float wxWall = clamp(srWetness * mix(0.25, 0.75, wxRun) * wxFace, 0.0, 1.0) * smoothstep(-0.5, -0.15, wxG.y);
    wxFilm = mix(wxWall, wxFilm, wxUp);
    wxGrain = mix(wxS2, wxGrain, wxUp);
  }

  if (srWxMap.z > 0.5) {
    vec3 wxProbe = srWorld + vec3(wxG.x, 0.0, wxG.z) * 0.75;
    wxOpen *= 1.0 - srWxShelter(wxProbe, (wxGrain - 0.5) * 0.3);
  }
  wxFilm *= wxOpen;

  float wxAllow = clamp(srPuddleMask, 0.0, 1.0) * smoothstep(0.93, 0.98, wxG.y) * wxOpen;
  #if defined(USE_ALPHATEST) || defined(USE_CLEARCOAT)
  wxAllow = 0.0;
  #endif
  float wxPud = 0.0;
  if (wxAllow > 0.01 && wxAmt > 0.002) {
    wxPud = srWxPuddle(wxBasin + wxRelief * 0.12 + (wxGrain - 0.5) * 0.04, wxAmt * wxAllow, wxFoot * 0.15) * smoothstep(0.2, 0.6, wxAllow);
  }

  if (wxFilm + wxPud > 0.001) {
    float wxPor = clamp(srPorosity, 0.0, 1.0) * (1.0 - clamp(metalnessFactor, 0.0, 1.0));
    float wxSoak = max(wxFilm, wxPud);

    // Water held in pores absorbs light and deepens colour; very light paint darkens less.
    vec3 wxAlb = diffuseColor.rgb;
    float wxLum = dot(wxAlb, vec3(0.2126, 0.7152, 0.0722));
    float wxDark = 0.68 * wxPor * mix(1.0, 0.7, smoothstep(0.3, 0.7, wxLum));
    vec3 wxWet = max(mix(vec3(wxLum), wxAlb, 1.0 + 0.3 * wxPor), 0.0) * (1.0 - wxDark);
    diffuseColor.rgb = mix(wxAlb, wxWet, wxSoak) * (1.0 - 0.2 * wxPud);

    // The film is smoothest in hollows; porous surfaces that hold no standing water stay matte.
    float wxHold = mix(0.6, 1.0, smoothstep(0.0, 0.6, srPuddleMask + step(wxG.y, 0.9)));
    float wxLow = 1.0 - smoothstep(0.2, 0.9, wxBasin);
    float wxTarget = mix(0.32 - 0.07 * srRain, 0.16, wxLow) + (wxGrain - 0.5) * 0.1 + wxRelief * 0.15;
    wxTarget += 0.06 * (1.0 - wxNear);
    wxTarget = mix(0.4 + (wxGrain - 0.5) * 0.12, wxTarget, wxUp);
    wxTarget = mix(0.7, clamp(wxTarget, 0.1, 0.7), wxHold);
    float wxR = mix(roughnessFactor, min(roughnessFactor, wxTarget), wxFilm);
    float wxPudR = 0.05 + srRain * mix(0.08, 0.02, wxNear);
    roughnessFactor = mix(wxR, min(wxR, wxPudR), wxPud);

    vec3 wxN = normalize(mix(srWorldN, wxG, clamp(wxFilm * 0.3 * wxUp + wxPud, 0.0, 1.0)));
    float wxRipple = 1.0 - smoothstep(0.01, 0.045, wxFoot);
    if (srRain > 0.01 && wxPud > 0.01 && wxRipple > 0.0 && srSecondary < 0.5 && srQuality > 0.5) {
      float wxD = clamp(srRain * 1.2, 0.0, 1.0) * wxOpen;
      const mat2 wxRot = mat2(0.8, 0.6, -0.6, 0.8);
      vec2 wxQ = wxRot * srWorld.xz;
      vec2 wxSlope = srWxRing(srWorld.xz, 0.55, 0.0, wxD) + srWxRing(srWorld.xz + 0.27, 0.55, 1.0, wxD);
      wxSlope += transpose(wxRot) * (srWxRing(wxQ, 0.71, 2.0, wxD) + srWxRing(wxQ + 0.35, 0.71, 3.0, wxD));
      if (srQuality > 1.5) wxSlope += srWxRing(vec2(-srWorld.x, srWorld.z) + 3.1, 0.43, 4.0, wxD) * vec2(-1.0, 1.0);
      wxN = normalize(wxN + vec3(wxSlope.x, 0.0, wxSlope.y) * (0.4 * wxPud * wxRipple));
    }
    srWorldN = wxN;
    normal = mat3(viewMatrix) * wxN;
  }
}
`;

/**
 * Low and medium tiers. Walls, surfaces that hold no water, distant ground and secondary passes
 * get plain darkening and roughness. Near ground keeps the same basin field as the full path,
 * so puddles stay where gameplay queries find them.
 */
const LITE_BODY = /* glsl */ `
if (srWetness + srPuddles > 0.002 && srWetMask > 0.001 && srIndoorMix < 0.999) {
  float wxY = dot(vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), nonPerturbedNormal);
  float wxUp = clamp((wxY - 0.5) * 2.5, 0.0, 1.0);
  float wxOpen = clamp(srWetMask, 0.0, 1.0) * (1.0 - clamp(srIndoorMix, 0.0, 1.0));
  float wxFilm = srWetness * mix(clamp((wxY + 0.5) * 1.43, 0.0, 0.5), 1.0, wxUp);
  float wxEven = 0.3 - 0.035 * srRain;
  float wxTarget = mix(0.4, wxEven, wxUp);
  float wxPud = 0.0, wxPudR = 0.05 + srRain * 0.08;
  vec2 wxSlope = vec2(0.0);
  float wxZ = vViewPosition.z;
  #if !defined(USE_ALPHATEST) && !defined(USE_CLEARCOAT)
    if (wxY > 0.5 && srPuddleMask > 0.01 && srSecondary < 0.5 && wxZ < 60.0) {
    float wxFoot = wxZ * wxZ * srViewport.w * 1.1 / max(abs(dot(vViewPosition, nonPerturbedNormal)), 0.06 * wxZ);
    float wxFar = clamp(max((wxFoot - 0.4) * 0.7, (wxZ - 40.0) * 0.05), 0.0, 1.0);
    float wxNear = clamp(1.25 - wxFoot * 15.0, 0.0, 1.0);
    vec4 wxA = srWxNoise(srWxMacroUv(srWorld.xz));
    float wxBasin = srWxBasin(wxA, srWxNoise(srWxWarpUv(srWorld.xz)));
    float wxRelief = clamp(srSurfaceHeight, 0.0, 1.0) - 0.5;
    float wxGrain = wxA.b - 0.5;
    // A soaked surface is wet everywhere.
    if (srWetness < 0.999) wxFilm = mix(wxFilm, srWxFilm(srWetness, srPuddles, wxBasin + wxRelief * 0.08, srWxDry(wxA, wxBasin) + wxRelief * 0.15 - wxGrain * 0.1), wxUp * (1.0 - wxFar));
    float wxAllow = min(srPuddleMask, 1.0) * wxOpen;
    float wxL = srPuddles * wxAllow * ${MAX_COVER}, wxE = max(0.07, wxFoot * 0.15);
    wxPud = clamp((wxL + wxE * 0.2 - (wxBasin + wxRelief * 0.12 + wxGrain * 0.04)) / (wxE * 1.2), 0.0, 1.0)
      * clamp((wxAllow - 0.2) * 2.5, 0.0, 1.0) * clamp((wxY - 0.93) * 20.0, 0.0, 1.0) * clamp(srPuddles * 10.0, 0.0, 1.0) * (1.0 - wxFar);
    float wxT = clamp(mix(0.16, 0.32 - 0.07 * srRain, clamp((wxBasin - 0.2) * 1.43, 0.0, 1.0)) + wxGrain * 0.1 + wxRelief * 0.15 + 0.06 * (1.0 - wxNear), 0.1, 0.7);
    wxTarget = mix(0.4, mix(wxT, wxEven, wxFar), wxUp);
    wxPudR = 0.05 + srRain * mix(0.08, 0.02, wxNear);
    if (srRain > 0.01 && wxPud > 0.05 && wxFoot < 0.04 && srQuality > 0.5)
      wxSlope = srWxRing(srWorld.xz, 0.5, 0.0, min(srRain * 1.4, 1.0)) * (0.6 * wxPud * clamp(1.3 - wxFoot * 32.0, 0.0, 1.0));
  }
  #endif
  // The shelter window reaches about 50 m around the camera.
  if (srWxMap.z > 0.5 && dot(vViewPosition, vViewPosition) < 2500.0) {
    vec4 wxC = srWxCell(srWorld.xz);
    float wxS = 1.0 - clamp((wxC.g - 0.35) * 2.0, 0.0, 1.0) * step(srWorld.y, wxC.r - 0.35);
    wxOpen *= wxS; wxPud *= wxS;
  }
  wxFilm *= wxOpen;
  float wxSoak = max(wxFilm, wxPud);
  float wxPor = clamp(srPorosity, 0.0, 1.0) * (1.0 - clamp(metalnessFactor, 0.0, 1.0)) * wxSoak;
  vec3 wxAlb = diffuseColor.rgb;
  float wxLum = dot(wxAlb, vec3(0.2126, 0.7152, 0.0722));
  float wxDark = 0.68 * wxPor * (1.0 - 0.3 * clamp((wxLum - 0.3) * 2.5, 0.0, 1.0));
  diffuseColor.rgb = max(mix(vec3(wxLum), wxAlb, 1.0 + 0.3 * wxPor), 0.0) * ((1.0 - wxDark) * (1.0 - 0.2 * wxPud));
  float wxHold = 0.6 + 0.4 * clamp((srPuddleMask + step(wxY, 0.9)) * 1.67, 0.0, 1.0);
  float wxR = mix(roughnessFactor, min(roughnessFactor, mix(0.7, wxTarget, wxHold)), wxFilm);
  roughnessFactor = mix(wxR, min(wxR, wxPudR), wxPud);
  float wxFlat = min(wxFilm * 0.3 * wxUp + wxPud, 1.0);
  normal = normalize(mix(normal, nonPerturbedNormal, wxFlat));
  srWorldN = transpose(mat3(viewMatrix)) * normal;
  if (wxSlope != vec2(0.0)) {
    srWorldN = normalize(srWorldN + vec3(wxSlope.x, 0.0, wxSlope.y));
    normal = mat3(viewMatrix) * srWorldN;
  }
}
`;

/** Compiled in place of either path for small props that define SR_SIMPLE_WET. */
const SIMPLE_BODY = /* glsl */ `
if (srWetness > 0.002 && srWetMask > 0.001) {
  float wxY = dot(vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), nonPerturbedNormal);
  float wxUp = smoothstep(0.5, 0.9, wxY);
  float wxK = srWetness * clamp(srWetMask, 0.0, 1.0) * (1.0 - clamp(srIndoorMix, 0.0, 1.0)) * mix(0.5 * smoothstep(-0.5, -0.15, wxY), 1.0, wxUp);
  diffuseColor.rgb *= 1.0 - 0.68 * clamp(srPorosity, 0.0, 1.0) * (1.0 - clamp(metalnessFactor, 0.0, 1.0)) * wxK;
  float wxHold = mix(0.6, 1.0, smoothstep(0.0, 0.6, srPuddleMask + step(wxY, 0.9)));
  roughnessFactor = mix(roughnessFactor, min(roughnessFactor, mix(0.7, mix(0.4, 0.28, wxUp), wxHold)), wxK);
}
`;

// Chosen per draw, so a change of quality tier recompiles nothing.
export const SURFACE_BODY = `
#ifdef SR_SIMPLE_WET
${SIMPLE_BODY}
#else
if (srQuality < 1.5) {
${LITE_BODY}
} else {
${FULL_BODY}
}
#endif
`;
