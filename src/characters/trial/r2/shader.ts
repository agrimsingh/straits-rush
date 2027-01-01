/** GLSL for multi-view relief spectators. Limbs move per pixel so they stay crisp on any grid. */

const VARY = /* glsl */ `
varying vec4 vT1; // card cos, sin, mirror, sky visibility
varying vec4 vT2; // zone rgb, indoor
varying vec4 vT3; // local xy, crown, occlusion
varying vec4 vT4; // recolour rgb, brightness
varying vec4 vT5; // shoulder xy, arm swing left, right
varying vec4 vT6; // crop rect
varying vec4 vT7; // ground uv, packed code, window
varying vec4 vT8; // hand xy, hand motion x, head shift
varying vec4 vT9; // other ground uv, blend, other flags
varying vec4 vT10; // other crop rect
varying vec4 vT11; // other shoulder xy, crown, swing
varying vec4 vT12; // shirt base colour, texel density
`;

const COMMON = /* glsl */ `
uniform vec4 tAtlas;  // uv per metre xy, depth min, depth range
uniform vec4 tTime;   // time
uniform vec4 tEye;
vec2 tRot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
vec2 tUv(vec2 o, vec2 p) { return o + vec2(p.x, -p.y) * tAtlas.xy; }
`;

export const VERT = VARY + COMMON + /* glsl */ `
attribute vec4 tPos;  // xyz, card angle
attribute vec4 tA;    // uv of the ground point, signed scale, dither window
attribute vec4 tB;    // crop rect in metres
attribute vec4 tC;    // phase, energy, occlusion, zone + 16 * density
attribute vec4 tD;    // shoulder xy, crown, code
attribute vec4 tE;    // arm swing left and right, upper body shift xy
attribute vec4 tF;    // recolour gain rgb, brightness
attribute vec4 tG;    // hand xy, head shift, turn of the shell away from the eye
attribute vec4 tH;    // other image: ground uv, blend (negative when rising or sitting), flags + 4 * packed shirt colour
attribute vec4 tI;    // other crop rect
attribute vec4 tJ;    // other shoulder xy, crown, swing
uniform sampler2D tRelief;
uniform vec4 tZoneA[16];
uniform vec4 tZoneB[16];
vec3 gP; vec3 gN;

void trialPose() {
  float f2 = mod(tH.w, 4.0), pk = floor(tH.w / 4.0);
  vec3 bc = vec3(mod(pk, 64.0), mod(floor(pk / 64.0), 64.0), floor(pk / 4096.0)) / 63.0;
  float dens = floor(tC.w / 16.0) / 200.0;
  vT12 = vec4(bc * bc, dens);
  float margin = tD.w > 31.5 || f2 > 0.5 ? 0.12 : 0.03;
  vec4 box = tH.z != 0.0 ? vec4(min(tB.xy, tI.xy), max(tB.zw, tI.zw)) : tB;
  vec2 q = mix(box.xy - vec2(margin, 0.0), box.zw + vec2(margin, 0.06), position.xy);
  vT9 = vec4(tH.xyz, f2); vT10 = tI; vT11 = tJ;
  vec2 uv = tUv(tA.xy, clamp(q, tB.xy, tB.zw) * dens);
  float depth = tAtlas.z + textureLod(tRelief, uv, 2.0).b * tAtlas.w;
  if (tH.z != 0.0) depth = mix(depth, tAtlas.z + textureLod(tRelief, tUv(tH.xy, clamp(q, tI.xy, tI.zw) * dens), 2.0).b * tAtlas.w, abs(tH.z));
  float code = mod(tD.w, 16.0), seated = mod(floor(tD.w / 16.0), 2.0);
  float ph = tC.x, en = tC.y;
  float t = tTime.x * (0.85 + 0.3 * fract(ph * 7.13)) + ph * 40.0;
  vec3 p = vec3(q, depth);
  float hip = seated > 0.5 ? 0.5 : 0.92;
  float up = clamp((q.y - hip) / max(0.3, tD.y - hip), 0.0, 1.0);
  up = up * up * (3.0 - 2.0 * up);
  float low = seated > 0.5 ? 0.0 : clamp(q.y / hip, 0.0, 1.0);
  float lively = code < 3.5 ? 1.0 : 0.3;
  float pinned = (code > 5.5 && code < 7.5) ? 0.4 : 1.0;
  float sway = sin(t * 0.8) * 0.6 + sin(t * 1.9 + 2.0) * 0.4;
  p.x += (0.014 + 0.03 * en * lively) * sway * (low * 0.5 + up * 0.7) * pinned;
  p.x += 0.02 * en * lively * sin(t * 3.75) * up;
  float hop = max(0.0, sin(t * 7.5)) * en * (code < 2.5 ? 1.0 : code < 3.5 ? 0.4 : 0.08);
  p.y += (seated > 0.5 ? up * 0.025 : low * 0.035) * hop;
  p.xy += tE.zw * (seated > 0.5 ? up : smoothstep(0.3, tD.y, q.y));
  p.z += up * (0.006 * sin(t * 1.6) + 0.025 * en * lively * sin(t * 3.75 + 1.0));

  float sc = abs(tA.z), mir = sign(tA.z);
  p.x *= mir; p *= sc;
  // tPos.w faces the eye. The shell turns inside that frame with the body,
  // while its outline keeps most of its width so it never thins into a card.
  vec3 toEye = tEye.xyz - tPos.xyz;
  float eye = tPos.w, r = tG.w;
  float cr = cos(r), sr = sin(r);
  float wide = p.x / max(cr, 0.6);
  wide = mix(p.x, wide, 0.75);
  // Seen from above, lean the shell back a little about the feet.
  float elev = atan(toEye.y - 1.0, max(length(toEye.xz), 0.5));
  float tilt = clamp(elev, -0.3, 0.9) * 0.45 * tEye.w;
  vec3 e = vec3(wide * cr + p.z * sr, p.y, -p.x * sr * 0.8 + p.z * cr);
  e = vec3(e.x, e.y * cos(tilt) + e.z * sin(tilt), e.z * cos(tilt) - e.y * sin(tilt));
  float ce = cos(eye), se = sin(eye);
  gP = tPos.xyz + vec3(e.x * ce + e.z * se, e.y, -e.x * se + e.z * ce);
  float c = cos(eye + r), s = sin(eye + r);
  vec3 n = normalize(vec3(q.x * 1.5 * mir, 0.25, 1.0));
  gN = vec3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c);
  int z = int(mod(tC.w, 16.0) + 0.5);
  vT1 = vec4(c, s, mir, tZoneB[z].x);
  vT2 = tZoneA[z];
  vT3 = vec4(q, tD.z, tC.z);
  vT4 = tF;
  vT5 = vec4(tD.xy, tE.xy);
  vT6 = tB;
  vT7 = vec4(tA.xy, tD.w, tA.w);
  float hm = code > 2.5 && code < 3.5 ? sin(t * 15.0) * (0.4 + 0.6 * en) : sin(t * 1.3);
  vT8 = vec4(tG.xy, hm, tG.z);
}
`;

const LOOKUP = /* glsl */ `
uniform sampler2D tAlbedo;
// Source point in one photographed pose after its raised arms have swung.
// The field is continuous, so sleeves and hands bend without tearing.
vec2 tWarp(vec2 p, vec2 sh, float crown, float flags, vec2 swing) {
  if (flags < 0.5) return p;
  vec2 off = vec2(0.0);
  for (int i = 0; i < 2; i++) {
    if ((i == 0 ? mod(flags, 2.0) : step(1.5, flags)) < 0.5) continue;
    float sg = i == 0 ? -1.0 : 1.0, a = (i == 0 ? swing.x : swing.y) * sg;
    float dx = (p.x - sh.x) * sg;
    float w = max(smoothstep(0.1, 0.26, dx), smoothstep(0.0, 0.14, p.y - crown) * smoothstep(-0.12, 0.06, dx));
    w *= smoothstep(-0.04, 0.18, p.y - sh.y);
    vec2 piv = sh + vec2(sg * 0.15, 0.0);
    off += (piv + tRot(p - piv, a) - p) * w;
  }
  return p + off;
}
vec4 tFetch(vec2 o, vec2 p, vec4 r, vec2 gx, vec2 gy, out vec2 uv) {
  uv = tUv(o, clamp(p, r.xy, r.zw) * vT12.w);
  if (p.x < r.x || p.y < r.y || p.x > r.z || p.y > r.w) return vec4(0.0);
  return textureGrad(tAlbedo, uv, gx, gy);
}
vec2 tSrc() {
  float packed_ = floor(vT7.z + 0.5), code = mod(packed_, 16.0);
  vec2 p = tWarp(vT3.xy, vT5.xy, vT3.z, floor(packed_ / 32.0), vT5.zw);
  vec2 d = p - vT8.xy;
  if (code > 2.5 && code < 3.5) p.x += d.x * 0.2 * vT8.z * exp(-dot(d, d) * 30.0);
  else if (code > 3.5 && code < 4.5) p.x -= 0.012 * vT8.z * exp(-dot(d, d) * 25.0);
  // The head leads a little toward what the person watches.
  float hd = smoothstep(vT5.y + 0.04, vT5.y + 0.16, p.y) * (1.0 - smoothstep(0.1, 0.18, abs(p.x - vT5.x))) * (1.0 - smoothstep(vT3.z, vT3.z + 0.06, p.y));
  p.x -= vT8.w * hd;
  return p;
}
`;

export const FPARS = VARY + COMMON + LOOKUP + /* glsl */ `
uniform sampler2D tRelief;
uniform vec4 tTune; // albedo gain, grey mode, fill gain
vec3 tN; float tAO; float tSkin; float tDepth; vec2 tUV;
`;

export const FMAIN = /* glsl */ `
{
  float dn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec2 gx = dFdx(vT3.xy) * vec2(1.0, -1.0) * tAtlas.xy * vT12.w, gy = dFdy(vT3.xy) * vec2(1.0, -1.0) * tAtlas.xy * vT12.w;
  // Complementary windows let two images of one person share the pixels.
  float win = vT7.w;
  float lo = floor((win + 0.0005) / 2.0) / 255.0, hi = win - floor((win + 0.0005) / 2.0) * 2.0;
  if (dn < lo || dn >= hi) discard;
  vec4 tx = tFetch(vT7.xy, tSrc(), vT6, gx * 0.7, gy * 0.7, tUV);
  vec4 rl = textureGrad(tRelief, tUV, gx, gy);
  if (vT9.z != 0.0) {
    // Blend two images of one person inside the same pixels, heads lined up.
    vec2 p = vT3.xy;
    float bw = abs(vT9.z), reachB = vT9.z < 0.0 ? 0.6 : 0.3;
    p += clamp(vec2(vT11.x - vT5.x, vT11.z - vT3.z), -reachB, reachB) * smoothstep(vT9.z < 0.0 ? 0.0 : 0.3, vT5.y, p.y);
    vec2 u2;
    vec4 t2 = tFetch(vT9.xy, tWarp(p, vT11.xy, vT11.z, floor(vT9.w + 0.5), vec2(vT11.w)), vT10, gx * 0.7, gy * 0.7, u2);
    // The change travels up the body.
    float w = clamp(bw * 1.5 - 0.5 * clamp(vT3.y / 2.1, 0.0, 1.0), 0.0, 1.0);
    float wc = smoothstep(0.2, 0.8, w);
    float a1 = tx.a * (1.0 - wc), a2 = t2.a * wc, m = a2 / max(a1 + a2, 1e-3);
    float k = clamp((w - 0.5) * 2.5 + 0.5, 0.0, 1.0);
    float solo = max(tx.a * (1.0 - k), t2.a * k);
    tx = vec4(mix(tx.rgb, t2.rgb, m), max(min(tx.a, t2.a), solo));
    rl = mix(rl, textureGrad(tRelief, u2, gx, gy), m);
    if (m > 0.5) tUV = u2;
  }
  vec2 fw = (abs(gx) + abs(gy)) / (tAtlas.xy * vT12.w) * 160.0;
  float lod = clamp(log2(max(max(fw.x, fw.y), 1.0)), 0.0, 4.0);
  float cut = 0.5 - 0.06 * lod;
  if (tx.a < cut + (fract(dn * 7.31) - 0.5) * 0.2) discard;
  vec3 alb = tx.rgb;
  tSkin = smoothstep(0.02, 0.08, alb.r - alb.b) * step(alb.b, alb.g) * step(alb.g, alb.r) * (1.0 - smoothstep(0.55, 0.8, (alb.r - alb.g) / max(alb.r, 1e-3))) * (1.0 - rl.a);
  // Recolour the shirt, keeping its shading.
  float tLum = dot(alb, vec3(0.2126, 0.7152, 0.0722));
  if (vT4.r + vT4.g + vT4.b > 0.001 && rl.a > 0.01) {
    // Trim the coarse mask to pixels that match the shirt.
    float bLum = max(dot(vT12.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.004);
    vec3 c1 = alb / (alb.r + alb.g + alb.b + 0.03), c0 = vT12.rgb / (vT12.r + vT12.g + vT12.b + 0.03);
    float fit = 1.0 - smoothstep(0.07, 0.14, length(c1 - c0));
    fit *= 1.0 - smoothstep(0.9, 1.5, abs(log((tLum + 0.01) / (bLum + 0.01))));
    alb = mix(alb, min(vT4.rgb * tLum, vec3(0.9)), smoothstep(0.15, 0.6, rl.a) * fit);
  }
  alb *= vT4.w * tTune.x;
  if (tTune.y > 0.5) alb = vec3(0.3);
  diffuseColor.rgb = alb;
  vec2 nxy = rl.xy * 2.0 - 1.0;
  vec3 n = vec3(nxy.x * vT1.z, nxy.y, sqrt(max(0.04, 1.0 - dot(nxy, nxy))));
  tN = normalize(vec3(n.x * vT1.x + n.z * vT1.y, n.y, -n.x * vT1.y + n.z * vT1.x));
  tDepth = tAtlas.z + rl.b * tAtlas.w;
  tAO = mix(1.0, mix(0.4, 1.0, smoothstep(0.15, vT3.z * 0.95, vT3.y)), vT3.w);
  tAO *= mix(0.75, 1.0, smoothstep(0.0, 0.5, vT3.y));
}
`;

export const FNORMAL = /* glsl */ `
normal = normalize((viewMatrix * vec4(tN, 0.0)).xyz);
`;

export const FLIGHT = /* glsl */ `
vec3 tKeyL = normalize(vec3(0.6, 0.8, 0.35) + vec3(vT1.y, 0.0, vT1.x) * 0.35);
float tRoom = (0.22 + 1.3 * clamp(dot(tN, tKeyL) * 0.8 + 0.25, 0.0, 1.0)) * mix(0.55, 1.1, smoothstep(0.0, 1.8, vT3.y)) * tTune.z;
#ifdef SR_LIT
srWetMask = 0.0; srPuddleMask = 0.0;
srIndoorMix = vT2.w; srSkyVis = vT1.w;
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
  float open = (1.0 - vT2.w) * vT1.w;
  float day = (1.0 - srNight) * open;
#ifdef TRIAL_SELF
  if (day > 0.05) {
    vec3 L = srLightDir;
    vec3 l = vec3((L.x * vT1.x - L.z * vT1.y) * vT1.z, L.y, L.x * vT1.y + L.z * vT1.x);
    float occ = 0.0;
    for (int i = 1; i <= 4; i++) {
      float st = 0.03 * float(i);
      vec2 o = l.xy * st * tAtlas.xy * vT12.w;
      float d = tAtlas.z + textureLod(tRelief, tUV + vec2(o.x, -o.y), 0.0).b * tAtlas.w;
      occ = max(occ, smoothstep(0.015, 0.06, d - (tDepth + l.z * st)));
    }
    reflectedLight.directDiffuse *= 1.0 - 0.45 * occ * day;
  }
#endif
#ifdef SR_CITY
  if (srBound && SRC_FAR.w > 0.0 && vT2.w < 1.0) {
    vec4 pool = srCityFar(srWorld.xz);
    reflectedLight.indirectDiffuse += diffuseColor.rgb * 0.318 * pool.rgb * 0.3 * (1.0 - smoothstep(0.0, 10.0, srWorld.y - pool.a)) * (0.8 - 0.3 * tN.y) * (1.0 - vT2.w);
  }
#endif
  float bnc = clamp(0.45 - 0.55 * tN.y, 0.0, 1.0) * mix(1.0, 0.55, smoothstep(0.2, 1.7, vT3.y));
  reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.2, 0.18, 0.155) * srLightColor * srLightIntensity * max(srLightDir.y, 0.0) * 0.318 * bnc * open * 0.6;
  float ndl = dot(tN, srLightDir);
  float wrap = max(0.0, (ndl + 0.4) / 1.4 - max(ndl, 0.0));
  reflectedLight.directDiffuse += diffuseColor.rgb * mix(vec3(0.8), vec3(1.0, 0.6, 0.45), tSkin) * srLightColor * srLightIntensity * 0.318 * wrap * 0.25 * day;
#endif
  float sky = mix(0.55, 1.22, clamp(dot(tN, normalize(vec3(0.5, 0.8, 0.35))) * 0.75 + 0.6, 0.0, 1.0));
  vec3 amb = reflectedLight.indirectDiffuse;
  reflectedLight.indirectDiffuse = amb * sky * tAO + amb * pow(1.0 - nv, 3.0) * 0.25 * tAO;
  reflectedLight.directDiffuse *= mix(1.0, tAO, 0.7);
#ifdef SR_LIT
  // After dark, lamps overhead and to one side model the body; knees and folds keep a little shape low down.
  float dusk = smoothstep(0.05, 0.6, srNight);
  vec3 lamp = normalize(vec3(vT1.x * 0.75 + vT1.y * 0.45, 0.75, -vT1.y * 0.75 + vT1.x * 0.45));
  float nk = mix(0.32, 1.2, smoothstep(-0.2, 0.8, dot(tN, lamp))) * mix(0.55, 1.0, smoothstep(0.35, vT3.z * 0.9, vT3.y));
  reflectedLight.directDiffuse *= mix(1.0, 0.68 * nk, dusk);
  reflectedLight.indirectDiffuse *= mix(1.0, 0.7 * nk, dusk);
  float dark = 1.0 - smoothstep(0.02, 0.12, dot(diffuseColor.rgb, vec3(0.333)));
  reflectedLight.indirectDiffuse += dusk * dark * 0.014 * clamp(dot(tN, lamp), 0.0, 1.0) * tAO;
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

export const DPARS = VARY + COMMON + LOOKUP;
export const DMAIN = '{ vec2 u; if (tFetch(vT7.xy, tSrc(), vT6, vec2(0.0005, 0.0), vec2(0.0, 0.0005), u).a < 0.5) discard; }';
