/** GLSL for posed relief spectators: a displaced grid per figure, rigged in the vertex shader and relit per pixel. */

const VARY = /* glsl */ `
varying vec4 vT0; // atlas uv, height above ground, fade
varying vec4 vT1; // card cos, sin, mirror, crowd occlusion
varying vec4 vT2; // zone rgb, indoor
varying vec4 vT3; // sky visibility, tint, unused, unused
`;

export const VERT = VARY + /* glsl */ `
attribute vec4 tPos;  // xyz, card angle
attribute vec4 tA;    // cell origin uv, signed scale, fade
attribute vec4 tB;    // box in cell uv
attribute vec4 tC;    // anchor, phase, energy, occlusion
attribute vec4 tD;    // shoulder x, shoulder y, body height, action + 8*seated
attribute vec4 tE;    // zone, tint, lean, unused
uniform sampler2D tRelief;
uniform vec4 tCell;   // cell size in metres xy, foot, time
uniform vec4 tAtlas;  // cell size in uv xy, depth min, depth range
uniform vec4 tZoneA[16];
uniform vec4 tZoneB[16];
vec3 gP; vec3 gN;

vec2 tRot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }

void trialPose() {
  vec2 cuv = mix(tB.xy, tB.zw, position.xy);
  vec2 uv = tA.xy + vec2(cuv.x, 1.0 - cuv.y) * tAtlas.xy;
  float depth = tAtlas.z + textureLod(tRelief, uv, 1.0).b * tAtlas.w;
  vec3 p = vec3((cuv.x - tC.x) * tCell.x, cuv.y * tCell.y - tCell.z, depth);
  float h = p.y, ph = tC.y, en = tC.z, T = tCell.w;
  float act = mod(tD.w, 8.0), seated = step(7.5, tD.w);
  float rate = 0.85 + 0.3 * fract(ph * 7.13);
  float t = T * rate + ph * 40.0;
  vec2 sh = tD.xy;

  if (act < 0.5) {
    // Raised arms swing about the shoulders.
    float side = p.x < sh.x ? -1.0 : 1.0;
    vec2 piv = sh + vec2(side * 0.16, 0.0);
    float dx = (p.x - sh.x) * side;
    float w = smoothstep(0.0, 0.24, p.y - piv.y) * max(smoothstep(0.1, 0.18, dx), smoothstep(0.0, 0.1, p.y - tD.z));
    float beat = sin(t * 7.5 + side * 0.8);
    float amp = 0.05 + 0.13 * en;
    p.xy = mix(p.xy, piv + tRot(p.xy - piv, side * (beat * amp - 0.06 * (1.0 - en))), w);
    p.y += w * 0.035 * en * sin(t * 7.5 + 1.0);
  } else if (act < 1.5) {
    // Clapping: the forearms close and open in front of the chest.
    vec2 c = sh + vec2(-0.1, -0.14);
    vec2 q = p.xy - c;
    float w = exp(-dot(q * vec2(5.0, 4.0), q * vec2(5.0, 4.0)));
    float beat = sin(t * 15.0);
    float amp = 0.3 + 0.7 * en;
    p.x -= q.x * w * 0.22 * beat * amp;
    p.z += w * 0.03 * beat * amp;
    p.y += w * 0.015 * sin(t * 7.5) * amp;
  } else if (act < 2.5) {
    // Filming: hands drift as they follow the race.
    vec2 q = p.xy - (sh + vec2(-0.12, 0.08));
    float w = exp(-dot(q * 4.0, q * 4.0));
    p.x += w * 0.025 * sin(t * 1.3);
    p.y += w * 0.012 * sin(t * 2.1);
  }

  // Weight shifts from the hips up; feet stay planted.
  float hip = seated > 0.5 ? 0.5 : 0.9;
  float up = clamp((p.y - hip) / 0.8, 0.0, 1.4);
  float low = seated > 0.5 ? 0.0 : clamp(p.y / hip, 0.0, 1.0);
  float sway = sin(t * 0.9) * 0.6 + sin(t * 1.7 + 2.0) * 0.4;
  float lively = act < 1.5 ? 1.0 : 0.35;
  p.x += (0.012 + 0.03 * en * lively) * sway * (low * 0.6 + up);
  p.x += (0.02 * en * lively) * sin(t * 3.75) * up;
  // Bounce through the knees.
  float hop = max(0.0, sin(t * 7.5)) * en * (act < 0.5 ? 1.0 : act < 1.5 ? 0.35 : 0.1);
  p.y += (seated > 0.5 ? up * 0.025 : low * 0.04) * (hop - 0.5 * en * (act < 0.5 ? 1.0 : 0.0));
  // Breathing and forward lean.
  p.z += up * (tE.z + 0.006 * sin(t * 1.6) + 0.03 * en * sin(t * 3.75 + 1.0));

  float sc = abs(tA.z), mir = sign(tA.z);
  p.x *= mir;
  p *= sc;
  float c = cos(tPos.w), s = sin(tPos.w);
  gP = tPos.xyz + vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
  vec3 n = normalize(vec3((cuv.x - tC.x) * 1.6 * mir, 0.25, 1.0));
  gN = vec3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c);
  int z = int(tE.x + 0.5);
  vT0 = vec4(uv, h, tA.w);
  vT1 = vec4(c, s, mir, tC.w);
  vT2 = tZoneA[z];
  vT3 = vec4(tZoneB[z].x, tE.y, tD.z, seated);
}
`;

export const FPARS = VARY + /* glsl */ `
uniform sampler2D tAlbedo;
uniform sampler2D tRelief;
uniform vec4 tCell;
uniform vec4 tAtlas;
uniform vec4 tTune; // albedo gain, grey mode, fill gain, unused
vec3 tN; float tAO; float tSkin; float tDepth;
`;

export const FMAIN = /* glsl */ `
{
  vec4 tx = texture2D(tAlbedo, vT0.xy);
  // Keep thin limbs from vanishing in the lower mips.
  vec2 fw = fwidth(vT0.xy) / tAtlas.xy * tCell.xy * 160.0;
  float lod = clamp(log2(max(max(fw.x, fw.y), 1.0)), 0.0, 4.0);
  float cut = 0.5 - 0.06 * lod;
  float dn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (tx.a < cut + (dn - 0.5) * 0.25) discard;
  if (vT0.w < 0.999 && dn > vT0.w) discard;
  vec3 alb = tx.rgb;
  tSkin = smoothstep(0.02, 0.08, alb.r - alb.b) * step(alb.b, alb.g) * step(alb.g, alb.r) * (1.0 - smoothstep(0.55, 0.8, (alb.r - alb.g) / max(alb.r, 1e-3)));
  float tint = vT3.y;
  // Vary how strongly coloured cloth reads from wearer to wearer.
  float tLum = dot(alb, vec3(0.2126, 0.7152, 0.0722));
  alb = mix(alb, vec3(tLum), (1.0 - 0.6 * tSkin) * 0.25 * fract(tint * 13.7));
  alb *= (0.86 + 0.26 * tint) * tTune.x;
  if (tTune.y > 0.5) alb = vec3(0.3);
  diffuseColor.rgb = alb;
  vec4 rl = texture2D(tRelief, vT0.xy);
  vec2 nxy = rl.xy * 2.0 - 1.0;
  vec3 n = vec3(nxy.x * vT1.z, nxy.y, sqrt(max(0.04, 1.0 - dot(nxy, nxy))));
  tN = normalize(vec3(n.x * vT1.x + n.z * vT1.y, n.y, -n.x * vT1.y + n.z * vT1.x));
  tDepth = tAtlas.z + rl.b * tAtlas.w;
  // Neighbours hide the lower body from sky and lamps.
  float top = vT3.z;
  tAO = mix(1.0, mix(0.36, 1.0, smoothstep(0.15, top * 0.95, vT0.z)), vT1.w);
  tAO *= mix(0.72, 1.0, smoothstep(0.0, 0.5, vT0.z));
}
`;

export const FNORMAL = /* glsl */ `
normal = normalize((viewMatrix * vec4(tN, 0.0)).xyz);
`;

export const FLIGHT = /* glsl */ `
vec3 tKeyL = normalize(vec3(0.45, 1.0, 0.3) + vec3(vT1.y, 0.0, vT1.x) * 0.5);
float tRoom = (0.3 + 1.15 * clamp(dot(tN, tKeyL) * 0.75 + 0.3, 0.0, 1.0)) * mix(0.65, 1.1, smoothstep(0.0, 1.8, vT0.z)) * tTune.z;
#ifdef SR_LIT
srWetMask = 0.0; srPuddleMask = 0.0;
srIndoorMix = vT2.w; srSkyVis = vT3.x;
srLocalIrradiance = vT2.rgb * tRoom;
#else
totalEmissiveRadiance += diffuseColor.rgb * vT2.rgb * 0.318 * tRoom * tAO;
#endif
`;

export const FLIGHT_STD = /* glsl */ `
material.specularColor = vec3(mix(0.016, 0.026, tSkin));
material.specularColorBlended = material.specularColor;
material.specularF90 = mix(0.25, 0.45, tSkin);
` + FLIGHT;

export const FPOST = /* glsl */ `
{
  vec3 V = normalize(vViewPosition);
  float nv = clamp(dot(normal, V), 0.0, 1.0);
#ifdef SR_LIT
  float open = (1.0 - vT2.w) * vT3.x;
  float day = (1.0 - srNight) * open;
#ifdef TRIAL_SELF
  if (day > 0.05) {
    // Short march through the relief toward the sun.
    vec3 L = srLightDir;
    vec3 l = vec3((L.x * vT1.x - L.z * vT1.y) * vT1.z, L.y, L.x * vT1.y + L.z * vT1.x);
    float occ = 0.0;
    for (int i = 1; i <= 4; i++) {
      float st = 0.035 * float(i);
      vec2 o = l.xy * st / tCell.xy * tAtlas.xy;
      float d = tAtlas.z + texture2D(tRelief, vT0.xy + vec2(o.x, -o.y)).b * tAtlas.w;
      occ = max(occ, smoothstep(0.008, 0.04, d - (tDepth + l.z * st)));
    }
    reflectedLight.directDiffuse *= 1.0 - 0.7 * occ * day;
  }
#endif
#ifdef SR_CITY
  if (srBound && SRC_FAR.w > 0.0 && vT2.w < 1.0) {
    vec4 pool = srCityFar(srWorld.xz);
    reflectedLight.indirectDiffuse += diffuseColor.rgb * 0.318 * pool.rgb * 0.3 * (1.0 - smoothstep(0.0, 10.0, srWorld.y - pool.a)) * (0.8 - 0.3 * tN.y) * (1.0 - vT2.w);
  }
#endif
  float bnc = clamp(0.45 - 0.55 * tN.y, 0.0, 1.0) * mix(1.0, 0.55, smoothstep(0.2, 1.7, vT0.z));
  reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.2, 0.18, 0.155) * srLightColor * srLightIntensity * max(srLightDir.y, 0.0) * 0.318 * bnc * open * 0.6;
  // Wrapped sunlight softens the terminator on skin and cloth.
  float ndl = dot(tN, srLightDir);
  float wrap = max(0.0, (ndl + 0.4) / 1.4 - max(ndl, 0.0));
  reflectedLight.directDiffuse += diffuseColor.rgb * mix(vec3(0.8), vec3(1.0, 0.6, 0.45), tSkin) * srLightColor * srLightIntensity * 0.318 * wrap * 0.25 * day;
#endif
  // Sky from above with a fixed off-axis bias, so form reads in shade too.
  float sky = mix(0.55, 1.22, clamp(dot(tN, normalize(vec3(0.5, 0.8, 0.35))) * 0.75 + 0.6, 0.0, 1.0));
  vec3 amb = reflectedLight.indirectDiffuse;
  reflectedLight.indirectDiffuse = amb * sky * tAO + amb * pow(1.0 - nv, 3.0) * 0.25 * tAO;
  reflectedLight.directDiffuse *= mix(1.0, tAO, 0.7);
#ifdef SR_LIT
  // After dark, lamps overhead model the body and the lower crowd falls into shadow.
  float nk = mix(0.55, 1.05, clamp(tN.y * 0.9 + 0.6, 0.0, 1.0)) * mix(0.6, 1.0, smoothstep(0.3, vT3.z, vT0.z));
  reflectedLight.directDiffuse *= mix(1.0, 0.75 * nk, srNight);
  reflectedLight.indirectDiffuse *= mix(1.0, 0.85, srNight);
#endif
#ifdef STANDARD
  reflectedLight.indirectSpecular *= tAO * 0.6;
  reflectedLight.directSpecular *= tAO * 0.7;
#endif
}
`;

export const FPOST_FAR = /* glsl */ `
#ifdef SR_LIT
reflectedLight.directDiffuse += vCityD * material.diffuseColor * RECIPROCAL_PI;
reflectedLight.indirectDiffuse += vCityF * material.diffuseColor * RECIPROCAL_PI;
#endif
` + FPOST;

export const VSHADOW = /* glsl */ `
#if defined( USE_SHADOWMAP ) && NUM_SUN_LIGHT_SHADOWS > 0
vSunShadowWorldNormal = normalize(mat3(modelMatrix) * gN);
vSunShadowWorldPosition.xyz += vSunShadowWorldNormal * 0.25;
#endif
`;

export const DPARS = 'varying vec4 vT0; uniform sampler2D tAlbedo;';
export const DMAIN = 'if (texture2D(tAlbedo, vT0.xy).a < 0.5) discard;';
