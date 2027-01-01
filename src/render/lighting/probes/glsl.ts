export const TILE = 512;
export const COLS = 4, ROWS = 2;
export const MAX_PROBES = 8;
/** Stops of range held by the 8-bit atlas. */
export const STOPS = 14;
export const MAX_LOD = 5;
/** Border around each tile, as a fraction of the tile, filled with wrapped content. */
export const PAD = 1 / 16;
export const FAR = 1500;

const f = (v: number) => v.toFixed(6);

export const OCT_GLSL = /* glsl */ `
vec2 srOctSign(vec2 v) { return vec2(v.x >= 0.0 ? 1.0 : -1.0, v.y >= 0.0 ? 1.0 : -1.0); }
vec2 srOctEnc(vec3 d) {
  d /= abs(d.x) + abs(d.y) + abs(d.z);
  vec2 p = d.xz;
  if (d.y < 0.0) p = (1.0 - abs(p.yx)) * srOctSign(p);
  return p * 0.5 + 0.5;
}
vec3 srOctDec(vec2 uv) {
  vec2 p = uv * 2.0 - 1.0;
  vec3 d = vec3(p.x, 1.0 - abs(p.x) - abs(p.y), p.y);
  if (d.y < 0.0) d.xz = (1.0 - abs(d.zx)) * srOctSign(d.xz);
  return normalize(d);
}
// Log encoding lets an 8-bit atlas hold HDR radiance and depth.
vec3 srProbeEnc(vec3 c) { return clamp(log2(1.0 + c * ${(2**14/64).toFixed(1)}) / 14.0, 0.0, 1.0); }
vec3 srProbeDec(vec3 e) { return (exp2(e * 14.0) - 1.0) / ${(2**14/64).toFixed(1)}; }
float srProbeEncD(float d) { return clamp((log2(max(d, 2.0)) - 1.0) / 8.0, 0.0, 1.0); }`;

// Water (W_LAYERS) replaces this term with its own planar reflection.
const gate = (code: string) => `#if defined(USE_ENVMAP) && defined(RE_IndirectSpecular) && defined(STANDARD) && !defined(SR_LOCAL_ENV) && !defined(SR_NO_PROBES) && !defined(SR_NO_INDIRECT) && !defined(W_LAYERS)\n${code}\n#endif`;

/**
 * Slots: S0 = 1 when live, gain, max roughness, refinement steps
 *        S1 = ground height, debug, blend radius, extra glass reflectance
 *        S0+2..9 = probe position xyz, weight
 *        S0+11..12 = radiance scale of each probe's encoding
 */
export const probePars = (s: number) => gate(/* glsl */ `
#define SR_PROBES
#define SR_PR0 srEnv[${s}]
#define SR_PR1 srEnv[${s + 1}]
${OCT_GLSL}
vec4 srProbeTap(float i, vec3 d, float lod) {
  vec2 uv = srOctEnc(d) * ${f(1 - 2 * PAD)} + ${f(PAD)};
  vec2 cell = vec2(mod(i, ${COLS}.0), floor(i / ${COLS}.0 + 0.01));
  return textureLod(srProbeMap, (cell + uv) / vec2(${COLS}.0, ${ROWS}.0), lod);
}
// Stored depth is log2(metres), so coarse mips give a geometric mean.
float srProbeDepth(float i, vec3 d, float lod) { return exp2(srProbeTap(i, d, lod).a * 8.0 + 1.0); }
// Distance along r to leave an upright ellipsoid of horizontal radius R around the probe.
float srProbeShell(vec3 o, vec3 r, float R) {
  const vec3 k = vec3(1.0, 0.6, 1.0);
  vec3 so = o * k, sr = r * k;
  float a = dot(sr, sr), b = dot(so, sr), c = dot(so, so) - R * R;
  return (-b + sqrt(max(b * b - a * c, 0.0))) / a;
}
// Direction from probe i toward the point a ray from p along r is likely to hit.
// The surroundings are treated as a smooth shell sized by the captured depth, which
// keeps reflected towers straight where a per-pixel search would tear.
vec3 srProbeDir(float i, vec3 c, vec3 p, vec3 r) {
  vec3 o = p - c;
  float len = length(o * vec3(1.0, 0.6, 1.0));
  float ground = r.y < -0.01 ? max((p.y - SR_PR1.x) / -r.y, 1.0) : 1e5;
  float lo = len * 1.3 + 10.0, hi = max(lo, 350.0);
  float L = ${MAX_LOD}.0;
  vec3 look = normalize(vec3(r.x, r.y * 0.7, r.z));
  float R = clamp(srProbeDepth(i, look, L), lo, hi);
  float t = min(srProbeShell(o, r, R), ground);
  int steps = int(SR_PR0.w);
  for (int k = 0; k < 3; k++) {
    if (k >= steps) break;
    R = mix(R, clamp(srProbeDepth(i, normalize(o + r * t), L), lo, hi), 0.5);
    t = min(srProbeShell(o, r, R), ground);
  }
  return normalize(o + r * t);
}
vec3 srProbeOne(float i, vec3 p, vec3 r, float lod) {
  vec3 c = srEnv[${s + 2} + int(i)].xyz;
  return srProbeDec(srProbeTap(i, srProbeDir(i, c, p, r), lod).rgb) * srEnv[${s + 11} + int(i) / 4][int(i) % 4];
}
/** rgb radiance of the surroundings, a weight. */
vec4 srProbeSample(vec3 p, vec3 n, vec3 r, float rough) {
  float w = srProbeCover(p) * (1.0 - smoothstep(SR_PR0.z * 0.6, SR_PR0.z, rough));
  if (w <= 0.0 || srSecondary > 0.5) return vec4(0.0);
  float lod = clamp(log2(max(rough * rough * 1.1, 1e-3) * ${f(TILE * 0.4)}), 0.0, ${MAX_LOD}.0);
  vec3 q = p + n * 0.5;
  float wt[${MAX_PROBES}];
  float sum = 0.0, live = 0.0;
  for (int i = 0; i < ${MAX_PROBES}; i++) {
    vec4 P = srEnv[${s + 2} + i];
    wt[i] = 0.0;
    if (P.w <= 0.0) continue;
    vec2 e = (p.xz - P.xz) / SR_PR1.z;
    float k = 1.0 + dot(e, e);
    // Prefer probes standing in front of the surface.
    vec3 d = (P.xyz - p) / max(distance(P.xyz, p), 1e-3);
    wt[i] = P.w / (k * k) * mix(0.15, 1.0, smoothstep(-0.4, 0.2, dot(d, n)));
    sum += wt[i]; live += P.w;
  }
  vec3 c = vec3(0.0);
  float got = 0.0;
  for (int i = 0; i < ${MAX_PROBES}; i++) {
    float k = max(wt[i] / max(sum, 1e-9) - 0.04, 0.0);
    if (k > 0.0) { c += srProbeOne(float(i), q, r, lod) * k; got += k; }
  }
  w *= min(live, 1.0);
  c /= max(got, 1e-4);
  return vec4(c * SR_PR0.y, w);
}
`);

export const PROBE_INDIRECT = gate(/* glsl */ `
if (SR_PR0.x > 0.5 && dot(geometryNormal, geometryNormal) > 0.5) {
  mat3 prW = transpose(mat3(viewMatrix));
  vec3 prN = prW * geometryNormal;
  vec3 prV = prW * geometryViewDir;
  // The kernel next scales radiance by sky visibility and adds flat local light. Probes already hold both outdoors.
  float prVis = 1.0 / max(srSkyVis, 0.1);
  vec3 prFlat = srLocalIrradiance * RECIPROCAL_PI * (1.0 - srIndoorMix);
  #ifdef USE_CLEARCOAT
  vec3 prCN = prW * geometryClearcoatNormal;
  vec4 prC = srProbeSample(srWorld, prCN, reflect(-prV, prCN), material.clearcoatRoughness);
  clearcoatRadiance = mix(clearcoatRadiance, max(prC.rgb - prFlat, 0.0) * prVis, prC.a);
  #endif
  vec3 prR = normalize(mix(reflect(-prV, prN), prN, pow4(material.roughness)));
  vec4 prS = srProbeSample(srWorld, prN, prR, material.roughness);
  if (prS.a > 0.0) {
    // Dark, mirror-smooth upright surfaces read as glazing; give them the reflectance of coated glass.
    const vec3 prL = vec3(0.2126, 0.7152, 0.0722);
    float prF0 = dot(material.specularColorBlended, prL);
    float prGlass = SR_PR1.w * (1.0 - smoothstep(0.2, 0.35, material.roughness)) * (1.0 - smoothstep(0.5, 0.8, abs(prN.y)))
      * (1.0 - smoothstep(0.12, 0.3, dot(diffuseColor.rgb, prL)));
    #ifndef OPAQUE
    prGlass = 0.0; // clear panes keep their authored response
    #endif
    float prLift = mix(1.0, clamp(0.2 / max(prF0, 0.02), 1.15, 3.0), prGlass);
    // Grazing angles already reflect strongly.
    float prNV = clamp(dot(prN, prV), 0.0, 1.0);
    prLift = mix(1.0, prLift, smoothstep(0.0, 0.35, prNV));
    vec3 prKeep = max(prS.rgb * prLift - prFlat, 0.0) * prVis;
    radiance = mix(radiance, prKeep, prS.a);
  }
}`);

export const PROBE_DEBUG = gate(/* glsl */ `
if (SR_PR1.y > 0.5 && SR_PR0.x > 0.5 && srSecondary < 0.5) {
  mat3 prW = transpose(mat3(viewMatrix));
  vec3 prN = prW * geometryNormal;
  vec4 prS = srProbeSample(srWorld, prN, reflect(-(prW * geometryViewDir), prN), 0.05);
  outgoingLight = mix(vec3(0.3, 0.0, 0.3) / srExposure, prS.rgb, prS.a);
}`);
