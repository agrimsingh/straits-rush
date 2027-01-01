/** GLSL shared by the static, instanced and impostor foliage materials. */

export const LOD_CLASSES = 8;

export const COMMON = /* glsl */ `
float vegHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 vegRotY(vec3 p, vec2 cs) { return vec3(p.x * cs.x + p.z * cs.y, p.y, -p.x * cs.y + p.z * cs.x); }
vec3 vegUnrotY(vec3 p, vec2 cs) { return vec3(p.x * cs.x - p.z * cs.y, p.y, p.x * cs.y + p.z * cs.x); }
`;

// Gusts travel across the city. Advection speed is constant and storm amplitude saturates,
// so changes in wind never jump or explode.
export const WIND = /* glsl */ `
// Gentle in a breeze (0.35 at 2 m/s), 1.0 at 5 m/s, bounded below 2.0 in storms.
float vegWindK() { float r = max(vegWindSpeed, 0.0) / 5.0; float r2 = r * r * sqrt(r); return 2.0 * r2 / (1.0 + r2); }
vec2 vegWindDir() { return vegWindSpeed > 1e-3 ? vegWind / vegWindSpeed : vec2(1.0, 0.0); }
float vegGustField(vec2 p, float t, vec2 d) {
  // Fixed-axis waves, each running with the wind along its axis.
  vec2 s = vec2(d.x >= 0.0 ? 1.0 : -1.0, d.y >= 0.0 ? 1.0 : -1.0);
  vec2 wt = d * d;
  float warp = sin(p.x * 0.031 + p.y * 0.043 + t * 0.11) * 1.8;
  vec2 u = p * s - t * 7.0;
  vec2 g = sin(u * 0.085 + warp) + 0.6 * sin(u * 0.17 + p.yx * 0.09 + 1.3) + 0.5 * sin(u * 0.037 - p.yx * 0.05);
  return clamp(0.5 + dot(g, wt) * 0.3 / max(0.71, length(wt)), 0.0, 1.0);
}
// root: plant origin (world); rel: vertex offset from root in world axes; w: bend, phase, flutter, osc; amp: sway, branchSway
vec3 vegWindOffset(vec3 root, vec3 rel, vec3 nrm, vec4 w, vec2 amp, float seed, float flutterFade) {
  float k = vegWindK();
  if (k <= 1e-3) return vec3(0.0);
  float t = vegTime;
  vec2 d = vegWindDir(), side = vec2(-d.y, d.x);
  float g = vegGustField(root.xz, t, d);
  float strength = k * (0.65 + 0.7 * g) * mix(1.0, vegGust, 0.4);
  float sp = seed * 6.2831;
  // Trunk bend with a slow primary oscillation.
  float freq = mix(2.4, 1.3, clamp(amp.x * 2.0, 0.0, 1.0));
  float swing = sin(t * freq + sp) * 0.35 + sin(t * freq * 1.73 + sp * 2.1) * 0.12;
  float bend = w.x * w.x * amp.x * strength;
  vec2 h = d * (bend * (0.7 + swing)) + side * (bend * 0.25 * sin(t * freq * 0.81 + sp * 1.3));
  vec3 o = vec3(h.x, 0.0, h.y);
  float H = max(length(rel), 0.5);
  o.y -= sign(rel.y + 1e-4) * min(dot(h, h) / (2.0 * H), H * 0.1);
  #if !defined(VEG_CHEAP)
  // Per-branch oscillation.
  float ph = w.y * 6.2831 + sp;
  float bo = w.w * amp.y * strength;
  float s1 = sin(t * 3.1 + ph), s2 = sin(t * 4.3 + ph * 1.9), s3 = cos(t * 2.3 + ph * 2.7);
  vec2 hb = (d * (0.35 + 0.65 * s1) + side * s3 * 0.8) * bo;
  o += vec3(hb.x, (0.75 * s1 + 0.35 * s2) * bo, hb.y);
  #if !defined(VEG_CASTER) && !defined(VEG_LITE)
  // Leaf flutter.
  float fl = w.z * flutterFade * min(0.03, 0.01 + amp.y * 0.5) * min(0.25 * min(vegWindSpeed, 1.0) + strength, 1.6);
  float fp = t * 9.0 + dot(rel, vec3(2.1, 3.3, 2.7)) + ph;
  o += (nrm * sin(fp) + vec3(d.x, 0.4, d.y) * sin(fp * 1.37 + 1.0)) * fl;
  #endif
  #endif
  return o;
}
vec3 vegInstTint(float seed) {
  float a = fract(seed * 7.31) - 0.5, b = fract(seed * 13.17 + 0.37) - 0.5;
  return (1.0 + b * 0.2) * vec3(1.0 + a * 0.12, 1.0 + a * 0.02, 1.0 - a * 0.12);
}
// Per-instance shape variation: x/z stretch and a slight shear, so repeated models differ in outline.
vec4 vegShape(float seed) {
  vec4 h = fract(seed * vec4(5.13, 11.71, 17.3, 23.9) + vec4(0.11, 0.53, 0.29, 0.77)) - 0.5;
  return h * vec4(0.2, 0.2, 0.07, 0.07);
}
// Rebuilt city plants vary more gently than the older ones.
vec3 vegHeroTint(float seed) { return 1.0 + (vegInstTint(seed) - 1.0) * 1.3; }
// Authored plants keep their layout and differ only slightly in tone.
vec3 vegFixedTint(float seed) { return mix(vec3(1.0), vegInstTint(seed), 0.6); }
vec4 vegHeroShape(float seed) { return vegShape(seed) * 0.6; }
vec3 vegWarp(vec3 p, vec4 k) { return vec3(p.x * (1.0 + k.x) + max(p.y, 0.0) * k.z, p.y, p.z * (1.0 + k.y) + max(p.y, 0.0) * k.w); }
`;

/** Seconds a per-instance LOD cross-fade takes. */
export const FADE_S = 0.3;
export const STATE_W = 1024;
/** Metres over which cast shadows dissolve. */
export const SHADOW_FADE = 18;

export const LOD_PARS = /* glsl */ `
uniform vec4 vegLod[${LOD_CLASSES}]; // end of LOD0, LOD1, LOD2; impostor far distance
uniform vec4 vegCfg; // x: fade clock, y: forced LOD, z: shadow distance, w: reach of tracked instances
float vegEdge(float dist, float edge) { float b = edge * 0.1 + 0.5; return clamp((dist - (edge - b)) / (2.0 * b), 0.0, 1.0); }
`;

/** Per-instance fade state: x start time, y from*8+to, z shadow bias, w packed tree tone. Untracked instances rest at LOD 3. */
export const STATE_GLSL = /* glsl */ `
uniform highp sampler2D vegState;
vec4 vegStateOf(float id) { int i = int(id + 0.5); return texelFetch(vegState, ivec2(i & ${STATE_W - 1}, i >> 10), 0); }
// Packed tree tone; 55 is neutral.
float vegToneOf(vec4 st) { return st.w > 0.0 ? mod(st.w, 256.0) - 128.0 : 55.0; }
float vegIndoorOf(vec4 st) { return floor(st.w / 256.0); }
vec2 vegFadeRange(vec4 st, int lod) {
  int k = int(st.y + 0.5), src = k / 8, dst = k % 8;
  if (lod != src && lod != dst) return vec2(1.0);
  if (src == dst) return vec2(0.0, 1.0);
  float p = clamp((vegCfg.x - st.x) / ${FADE_S.toFixed(2)}, 0.0, 1.0);
  return lod == dst ? vec2(0.0, p) : vec2(p, 1.0);
}
`;

export const FRAG_STATE = /* glsl */ `
#define SR_BAKE_LEAF
float vegNoise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float vegLeaf = 1.0;
float vegVis = 1.0;
float vegMicro = 1.0;
vec3 vegTrans = vec3(0.0);
float vegTransW = 0.0;
float vegWrap = 0.0;
float vegSkyK = 1.0; // share of skylight reaching this point
float vegGreenK = 0.0; // 1 on green leaves, 0 on petals and bark
float vegDay = 1.0;
float vegHero = 0.0;
vec4 vegLook = vec4(1.0); // hero multipliers: fill, translucency, normal, specular
float vegLookWrap = 1.0;
float vegRoughV = 0.0; // per-leaf roughness offset, -1 smooth .. 1 rough
vec3 vegGradeK = vec3(1.0);
float vegSelf = 0.0; // analytic self-shadowing where no shadow map covers this plant
float vegLow = 0.0; // 1 on hero understory
float vegFar = 0.0; // 0 near, 1 for distant crowns
float vegThin = 0.0; // how much of a hero crown's thin outer shell this is
float vegSunny = 0.0; // clear daylight on hero foliage
float vegAbove = 0.0; // 1 when looking down on the crown
float vegMid = 0.0; // 0 near, 1 from about 90 m
// Distant crowns count as seen from above at a shallower angle.
float vegAboveOf(float y, float far) { return smoothstep(mix(0.08, 0.0, far), mix(0.35, 0.14, far), y); }
float vegVar = 0.5; // slow variation across a plant
float vegUp = 0.0; // world-space normal height
float vegRoom = 0.0; // indoor light level
vec2 vegTree = vec2(0.0); // per-tree hue and chroma offsets
`;

/** Colour grading of foliage albedo. `far` receives the multiplier applied to every leaf. */
export const ALBEDO_GLSL = /* glsl */ `
vec3 vegFarK() { return mix(vec3(1.0), mix(vec3(0.86, 0.82, 0.74), vec3(0.56, 0.61, 0.6), vegHero), vegFar * vegLeaf * vegDay) * mix(vec3(1.0), vec3(0.94, 0.726, 0.198), vegAbove * vegSunny * vegLeaf * (1.0 - vegLow)); }
// Mute daylight foliage; petals in shade lose the most.
float vegMute() { return vegLeaf * vegDay * mix(0.3 * (1.0 - vegVis * 0.6), mix(0.14, 0.07, vegHero), vegGreenK); }
vec3 vegAlbedo(vec3 c) {
  c *= mix(vec3(1.0), vegGradeK, vegGreenK);
  float l0 = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(c, l0 * mix(vec3(1.0), vec3(1.06, 1.0, 0.72), vegGreenK), vegMute());
  c *= 1.0 - vegLeaf * vegDay * (1.0 - vegGreenK) * 0.2 * (1.0 - vegVis);
  // Distant crowns read a little darker and cooler; older ones lean olive.
  return c * vegFarK();
}
`;

/**
 * Tone-dependent grade of lit green foliage, after photographs: colour sits in the midtones, sunlit
 * highlights lose saturation and stay green, and the deepest shade sinks a little.
 * `sun` is the share of `c` that comes straight from the sun. Thresholds are scene-linear luminance.
 */
export const TONE = { H0: 0.04, H1: 0.1, L0: 0.012, L1: 0.03, MIDC: 0.64, MID: 0.6, HI: 0.8, LO: 0.72, K: 0.07, S: 12, SUN: 0.7, HIC: 0.5,
  // Share of red kept, which cools greens without flattening their differences, and how far one tree may stray.
  COOL: 0.72, R0: 0.17, R1: 0.28, CH: 0.01, HUE: 0.17, HUEC: 0.04, SAT: 0.07 };
export const TONE_GLSL = (/* glsl */ `
vec2 vegUnpackTone(float code) { float s = floor(code / 16.0); return vec2((code - s * 16.0) / 7.0 - 1.0, s / 3.0 - 1.0); }
// tree: per-tree offsets from treeTone.ts.
vec3 vegTone(vec3 c, float k, float sun, vec2 tree) {
  if (k <= 0.0) return c;
  const vec3 W = vec3(0.2126, 0.7152, 0.0722);
  float l = max(dot(c, W), 1e-5);
  float hi = max(smoothstep(TONE_H0, TONE_H1, l), sun * TONE_SUN * smoothstep(0.02, 0.06, l));
  float lo = 1.0 - smoothstep(TONE_L0, TONE_L1, l);
  // Chroma here is how far blue sits below green.
  float chroma = clamp((c.g - c.b) / max(c.g, 1e-5), 0.0, 0.95);
  float want = mix(mix(chroma, max(chroma, TONE_MIDC), TONE_MID * (1.0 - lo)), min(chroma, TONE_HIC), hi * TONE_HI);
  want = clamp(want + tree.x * TONE_HUEC + tree.y * TONE_SAT - TONE_CH, 0.0, 0.95);
  vec3 o = c;
  o.b = c.g * (1.0 - want);
  // Keep leaves a true green: red may not crowd green. Each tree leans a little to one side.
  float red = (c.r - o.b) / max(c.g - o.b, 1e-5);
  red = mix(red * TONE_COOL, clamp(red, TONE_R0, TONE_R1), hi * TONE_HI) + tree.x * TONE_HUE;
  o.r = o.b + (c.g - o.b) * max(red, 0.0);
  o *= l / max(dot(o, W), 1e-5);
  o *= mix(vec3(1.0), vec3(1.06, 1.0, 0.97) * TONE_LO, lo);
  // Soft shoulder on brightness.
  float over = max(l - TONE_K, 0.0);
  o *= (min(l, TONE_K) + over / (1.0 + over * TONE_S)) / l;
  return mix(c, max(o, 0.0), k);
}
`).replace(/TONE_(\w+)/g, (_, n: keyof typeof TONE) => TONE[n].toFixed(3));

export const LIGHTING = /* glsl */ `
void vegDirect(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  float nl = dot(geometryNormal, directLight.direction);
  float sat = saturate(nl);
  // Beyond shadow range, shade the far side of the crown and its interior analytically.
  float occ = 1.0 - vegSelf * (1.0 - smoothstep(-0.6, 0.8, nl) * mix(0.3, 1.0, vegVis)) * 0.8;
  float tocc = mix(1.0, occ, 0.8);
  if (vegHero > 0.5) {
    // Stands in for the shadow map on hero crowns: most of a crown's visible leaves sit in some shade.
    float lit = smoothstep(mix(-0.15, 0.0, vegMid), 0.9, nl) * mix(0.1, 1.0, smoothstep(0.25, 1.0, vegVis));
    float thruLit = mix(0.05, 0.6, vegThin);
    occ = 1.0 - vegSelf * (1.0 - mix(mix(mix(0.08, 0.04, vegMid), mix(0.95, 0.8, vegMid), lit), mix(0.45, 1.0, lit), vegLow));
    tocc = 1.0 - vegSelf * (1.0 - mix(thruLit, 0.8, vegLow));
  }
  vec3 lc = directLight.color * occ;
  // A wide wrap spreads the turn from lit to shaded across the crown.
  vec3 irr = lc * (sat + max(saturate((nl + 0.55) / 1.55) * 0.92 - sat, 0.0) * vegWrap);
  // Gentle waxy highlight with a capped peak so distant leaves don't glitter.
  float nh = saturate(dot(geometryNormal, normalize(directLight.direction + geometryViewDir)));
  float a2 = material.roughness * material.roughness; a2 *= a2;
  float dd = nh * nh * (a2 - 1.0) + 1.0;
  float spec = min(a2 / (dd * dd) * 0.25, 1.0) * material.specularColor.g;
  // Sheen stays faint and uneven: only some sprays catch it.
  spec *= mix(1.0, mix(0.35, 1.15, vegVar), vegLeaf);
  reflectedLight.directSpecular += lc * (sat * spec * RECIPROCAL_PI * 1.8);
  // Sunlit leaves lean slightly olive.
  vec3 alb = material.diffuseContribution * mix(vec3(1.0), mix(vec3(1.14, 1.1, 1.06), vec3(1.08), vegHero), vegGreenK * vegDay);
  // Under a clear sun exposed hero leaves catch more light; the hue shift toward yellow stays small.
  if (vegSunny > 0.0) {
    float l = dot(alb, vec3(0.2126, 0.7152, 0.0722));
    vec3 rich = max(mix(vec3(l), alb, 1.1), 0.0) * mix(vec3(1.0, 1.0, 0.95), vec3(1.12, 0.96, 0.55), vegAbove);
    float gain = mix(mix(mix(0.8, 1.3, smoothstep(0.2, 0.9, vegVis)), mix(0.6, 1.1, vegVis), max(vegAbove, vegMid * 0.85)), mix(0.95, 1.1, vegVis), vegLow);
    alb = mix(alb, rich, vegSunny * vegGreenK * (1.0 - 0.5 * vegLow)) * mix(1.0, gain, vegSunny * vegLeaf);
  }
  reflectedLight.directDiffuse += irr * alb * (RECIPROCAL_PI * vegMicro);
  // Transmission through thin outer leaves, strongest looking toward the light.
  float vl = saturate(dot(-geometryViewDir, directLight.direction));
  float fwd = vl * vl; fwd = fwd * fwd * 1.7 + vl * 0.25;
  float thru = saturate(0.4 - nl * 0.8);
  float glow = mix(thru * (0.45 + fwd * 1.5) + fwd * 0.3, saturate(0.3 - nl) * (0.8 + fwd * 2.0 + vl * 0.5) + fwd * 0.3, vegHero);
  #ifdef VEG_RICH
  // Upper tiers: light also filters through leaves deeper in the crown.
  glow += (0.2 + 0.4 * vl) * saturate(0.6 - nl) * vegLeaf;
  #endif
  reflectedLight.directDiffuse += vegTrans * mix(vec3(1.0), mix(vec3(1.15, 1.2, 1.1), vec3(1.0), max(max(vegLow, vegAbove), vegMid * 0.7)), vegSunny) * directLight.color * (RECIPROCAL_PI * glow * vegTransW) * tocc;
}
#undef RE_Direct
#define RE_Direct vegDirect
`;

/** Cheaper indirect response for distant foliage: rough reflections approximated from irradiance. */
export const LIGHTING_LITE = /* glsl */ `
void vegIndirect(const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  reflectedLight.indirectDiffuse += irradiance * material.diffuseContribution * (RECIPROCAL_PI * 0.93);
  reflectedLight.indirectSpecular += irradiance * material.specularColor * (RECIPROCAL_PI * 1.1);
}
void vegIndirectSpec(const in vec3 radiance, const in vec3 clearcoatRadiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {}
#undef RE_IndirectDiffuse
#define RE_IndirectDiffuse vegIndirect
#undef RE_IndirectSpecular
#define RE_IndirectSpecular vegIndirectSpec
`;
