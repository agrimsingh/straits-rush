/** Slots of the bake range. 0: origin xz, 1/extent, gain. 1: ambient scale, karts, highlight gain, on. 2..: karts. */
export const FIELD_SLOT = 35;
export const FIELD_KARTS = 8;

/** Lookups shared by every stage. Lives inside the city declarations, so it holds no preprocessor blocks. */
export const FIELD_PARS = /* glsl */ `
#define SR_FIELD
#define SRF0 srEnv[${FIELD_SLOT}]
#define SRF1 srEnv[${FIELD_SLOT + 1}]
// x circuit, y dimming, z garden, w share of light on foliage.
#define SRF2 srEnv[${FIELD_SLOT + 2 + FIELD_KARTS}]
// E: irradiance at normal incidence and the field's weight. L: dominant direction, its length the coherence.
void srFieldAt(vec3 p, out vec4 E, out vec3 L, out float h) {
  E = vec4(0.0); L = vec3(0.0, 1.0, 0.0); h = 0.0;
  if (SRF0.w <= 0.0) return;
  vec2 uv = (p.xz - SRF0.xy) * SRF0.z;
  vec2 e = min(uv, 1.0 - uv);
  float edge = saturate(min(e.x, e.y) * 12.0);
  if (edge <= 0.0) return;
  uv = clamp(uv, vec2(0.001), vec2(0.999));
  vec4 a = textureLod(srCityPools, vec2(uv.x * 0.5, 0.5 + uv.y * 0.5), 0.0);
  if (a.a <= 0.002) return;
  vec4 b = textureLod(srCityPools, vec2(0.5 + uv.x * 0.5, 0.5 + uv.y * 0.5), 0.0);
  h = p.y - (b.w - 64.0);
  float v = (1.0 - smoothstep(9.0, 16.0, h)) * (1.0 - smoothstep(2.5, 5.0, -h));
  E = vec4(a.rgb * (SRF0.w * edge * v), a.a * edge * v);
  L = b.xyz;
}
// Share of the field a surface with normal n receives. Level ground gets exactly the cosine.
float srFieldRecv(vec3 n, vec3 L) {
  float c = length(L);
  vec3 d = L / max(c, 1e-3);
  float nl = dot(n, d);
  float spread = 1.0 - min(c, 1.0);
  // Upright faces turned to the lamps take a fuller share, so the direction reads on walls and bodies.
  float up = 1.0 - abs(n.y);
  float k = max(nl, 0.0) * (1.0 - spread) * (1.0 + 0.25 * up) + spread * (0.4 + 0.3 * n.y);
  // Light thrown back by the lit ground reaches the shaded side of upright surfaces.
  // Bounce off the lit circuit keeps the form of faces turned away from the rig.
  return k + mix(0.05, 0.2, SRF2.x) * up + 0.08 * max(-n.y, 0.0);
}
// Foliage in gardens takes only the core of a pool, so single plants stand out.
vec3 srFieldFoliage(vec3 e, vec3 p) {
  if (SRF2.z < 0.5) return e * (SRF2.x > 0.5 ? 1.0 : 0.6);
  // Hidden uplights pick out one tree in a few.
  vec2 c = floor(p.xz / 16.0);
  float h = fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453);
  vec2 o = (c + 0.5) * 16.0 - p.xz;
  float spot = step(0.62, h) * (1.0 - smoothstep(3.0, 7.5, length(o)));
  float l = dot(e, vec3(0.2126, 0.7152, 0.0722));
  return e * SRF2.w * smoothstep(1.0, 3.5, l) + vec3(1.2, 1.0, 0.7) * (spot * 1.6 * SRF0.w);
}
vec3 srFieldDiffuse(vec3 p, vec3 n) {
  vec4 E; vec3 L; float h;
  srFieldAt(p, E, L, h);
  return E.rgb * srFieldRecv(n, L);
}
`;

/** Shadow each kart throws along the dominant direction. */
const KARTS = /* glsl */ `
float srFieldBox(vec2 l, vec2 ext, float rad) { vec2 b = abs(l) - ext + rad; return length(max(b, 0.0)) + min(max(b.x, b.y), 0.0) - rad; }
// Shadow of a box swept from height h0 to h1 along the throw.
float srFieldSweep(vec2 r, vec2 thr, vec2 S, vec2 F, float h0, float h1, vec2 ext, float rad, float blur) {
  float t = clamp(dot(r, thr) / max(dot(thr, thr), 1e-3), h0, h1);
  vec2 q = r - thr * t;
  float sd = srFieldBox(vec2(dot(q, S), dot(q, F)), ext, rad), soft = 0.025 + 0.09 * t + blur;
  return 1.0 - smoothstep(-soft, soft, sd);
}
float srFieldKarts(vec3 p, vec3 d) {
  float vis = 1.0;
  // Thrown a little longer than the mean direction, as the nearest bank of lamps does.
  // Many banks overlap on the circuit, so shadows there are short and soft.
  float band = srEnv[${FIELD_SLOT + 2 + FIELD_KARTS}].x, blur = 0.16 * band;
  vec2 thr = -d.xz / max(d.y, 0.45) * mix(1.2, 0.6, band);
  // One defined shadow away from the nearest garden lamp.
  if (SRF2.z > 0.5) thr = -normalize(d.xz + vec2(1e-4, 0.0)) * 1.1;
  for (int i = 0; i < ${FIELD_KARTS}; i++) {
    if (float(i) >= SRF1.y) break;
    vec4 K = srEnv[${FIELD_SLOT + 2} + i];
    vec2 r = p.xz - K.xz;
    // Kept as a guarded block: a continue here made lit shaders several ms dearer on the paravirtual GPU, even by day.
    if (!(dot(r, r) > 16.0 || p.y - K.y > 0.1 || K.y - p.y > 0.6)) {
      vec2 F = vec2(-sin(K.w), -cos(K.w)), S = vec2(-F.y, F.x);
      float s = srFieldSweep(r, thr, S, F, 0.0, 0.45, vec2(0.64, 0.92), 0.2, blur);
      s = max(s, srFieldSweep(r + F * 0.15, thr, S, F, 0.3, 0.85, vec2(0.32, 0.36), 0.2, blur));
      s = max(s, srFieldSweep(r + F * 0.2, thr, S, F, 0.85, 1.15, vec2(0.17, 0.17), 0.17, blur));
      float core = 1.0 - smoothstep(-0.2, 0.25, srFieldBox(vec2(dot(r, S), dot(r, F)), vec2(0.6, 0.9), 0.25));
      vis = min(vis, 1.0 - max(s * mix(0.8, 0.6, band), core * 0.85));
    }
  }
  return vis;
}
`;

export const FIELD_FRAG_PARS = /* glsl */ `
#define SR_FIELD_LIT
float srFieldW = 0.0;
float srFieldDim = 1.0;
float srFieldD(float a2, float NoH) { float d = (NoH * a2 - NoH) * NoH + 1.0; return a2 / (PI * d * d); }
${KARTS}`;

const GATE = `#if defined(SR_FIELD_ADOPT)
#define SRF_TAKE 1.0
#elif defined(SR_FIELD_ADOPT_BAND)
#define SRF_TAKE SRF2.x
#elif !defined(SR_NO_DIRECT)
#define SRF_TAKE 1.0
#endif`;

/** Shared stage after the direct lights of every lit material, outside the SR_NO_DIRECT guard. */
export const FIELD_BODY = GATE + /* glsl */ `
#if defined(SRF_TAKE) && !defined(SR_FIELD_OFF) && !defined(SR_NO_INDIRECT) && !defined(W_LAYERS)
{
if (srBound && SRF0.w > 0.0 && dot(srWorldN, srWorldN) > 0.25) {
  vec3 fN = srWorldN;
  vec4 fE; vec3 fL; float fH;
  // Read a little in front of upright faces so walls take the light that falls on them.
  srFieldAt(srWorld + vec3(fN.x, 0.0, fN.z) * 0.8, fE, fL, fH);
  float fOpen = (1.0 - srIndoorMix) * SRF_TAKE;
  float fUp = 1.0 - abs(fN.y);
  srFieldW = fE.a * fOpen * SRF1.w;
  vec3 fRad = fE.rgb * fOpen;
  // Surroundings the lamps leave unlit sink into the dark.
  float fLit = dot(fE.rgb, vec3(0.2126, 0.7152, 0.0722)) / max(SRF0.w, 1e-3);
  // Walls beside the track keep enough spill to show their form.
  float fDim = mix(SRF2.y, 1.0, fUp * SRF2.x);
  srFieldDim = mix(1.0, mix(fDim, 1.0, smoothstep(0.15, 1.2, fLit)), fOpen * SRF1.w * smoothstep(0.0, 0.3, fE.a));
#if defined(SRC_VERTEX) && defined(STANDARD)
  if (fE.a > 0.0) {
#else
  if (max(fRad.r, max(fRad.g, fRad.b)) > 0.002) {
#endif
    float fC = length(fL);
    vec3 fD = fL / max(fC, 1e-3);
    float fK = srFieldRecv(fN, fL);
#if defined(SRC_VERTEX) && defined(STANDARD)
    fK = SRC_LEAF > 0.5 ? 0.08 + 0.8 * saturate(dot(fN, fD) * 0.8 + 0.2) : fK * 0.8;
    fRad = srFieldFoliage(fRad, srWorld);
#endif
    float fVis = 1.0;
    if (SRF1.y > 0.0 && fH < 2.5 && fN.y > 0.6) fVis = srFieldKarts(srWorld, fD);
    // On streets lamps light the road and the lowest storey; upper facades keep the skylight.
    if (SRF2.x + SRF2.z < 0.5) fK *= mix(1.0, 0.35, fUp * smoothstep(1.5, 6.0, fH));
#ifdef STANDARD
    float fAlb = dot(material.diffuseContribution, vec3(0.3333));
    // Pale walls on the circuit reach the top of the range.
    if (SRF2.x > 0.5) fK *= 1.0 + 1.6 * smoothstep(0.2, 0.4, fAlb) * fUp;
    // Pale paving would glare under the light that suits asphalt.
    float fGnd = smoothstep(0.7, 0.95, fN.y) * (1.0 - smoothstep(0.15, 0.35, abs(fH))) * (1.0 - SRF2.z);
    float fRef = mix(0.11, 0.09, SRF2.x);
    if (fGnd > 0.0) {
      float fHold = pow(min(1.0, fRef / max(fAlb, 0.01)), mix(0.7, 0.5, SRF2.x));
      // The brightest street ground rolls off; dimmer asphalt keeps its level.
      float fIn = fK * dot(fRad, vec3(0.3333)) / max(SRF0.w, 1e-3);
      if (SRF2.x < 0.5 && fIn > 0.9) fHold *= (0.9 + (fIn - 0.9) * 0.4) / fIn;
      fK *= mix(1.0, fHold, fGnd);
    }
#endif
    vec3 fIrr = fRad * (fK * fVis);
#ifdef STANDARD
    float fR = clamp(material.roughness, 0.12, 1.0);
    float fa = fR * fR;
    vec3 fV = normalize(cameraPosition - srWorld);
    float fNoV = saturate(dot(fN, fV)) + 1e-4, fNoL = saturate(dot(fN, fD));
    vec3 fHv = normalize(fD + fV);
    float fm = 1.0 - saturate(dot(fV, fHv)), fm2 = fm * fm, fw = fm2 * fm2 * fm;
    // Banks of several lamps: a broadened lobe, held down on rough ground so it stays dry.
    float fsa = max(fa, 0.06);
    float fVs = 0.5 / (mix(2.0 * fNoL * fNoV, fNoL + fNoV, fsa) + 1e-4);
    float fGain = mix(SRF1.z, 0.35, smoothstep(0.45, 0.7, fR));
    vec3 f3 = material.specularColorBlended;
    vec3 fS = fRad * (fNoL * fVis * min(fC, 1.0) * fGain) * (f3 + (material.specularF90 - f3) * fw) * min(srFieldD(fsa * fsa, saturate(dot(fN, fHv))) * fVs, 12.0);
    reflectedLight.directSpecular += fS;
    reflectedLight.directDiffuse += fIrr * (0.96 - fw * material.specularF90) * material.diffuseContribution * RECIPROCAL_PI;
#ifdef USE_CLEARCOAT
    vec3 fcN = transpose(mat3(viewMatrix)) * geometryClearcoatNormal;
    float fca = max(material.clearcoatRoughness, 0.16);
    fca *= fca;
    clearcoatSpecularDirect += fRad * (saturate(dot(fcN, fD)) * (0.04 + 0.96 * fw) * min(srFieldD(fca * fca, saturate(dot(fcN, fHv))), 40.0) * 0.25 * SRF1.z);
#endif
#else
    reflectedLight.directDiffuse += fIrr * material.diffuseColor * RECIPROCAL_PI;
#endif
  }
}
}
#endif
`;

/** Before enclosure: owners that adopted the field give up their own baked light. */
export const FIELD_ENCLOSE = `
#if defined(SR_FIELD_ADOPT) || defined(SR_FIELD_ADOPT_BAND)
srLocalIrradiance *= 1.0 - srFieldW;
#endif
#if defined(RE_IndirectDiffuse) && !defined(SR_LOCAL_ENV)
if (srFieldW > 0.0) irradiance *= mix(1.0, SRF1.x, srFieldW);
#endif
`;

/** After every owner's own adjustments: darken the diffuse light of unlit surroundings. */
export const FIELD_LATE = `
#if defined(SR_LIT) && (defined(STANDARD) || defined(LAMBERT) || defined(PHONG)) && !defined(SR_NO_INDIRECT) && !defined(PREMULTIPLIED_ALPHA)
if (srFieldDim < 1.0) outgoingLight = max(outgoingLight - (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) * (1.0 - srFieldDim), vec3(0.0));
#endif
`;
