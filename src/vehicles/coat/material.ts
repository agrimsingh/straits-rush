/**
 * One material for every creature covering. Untagged surfaces shade like the standard creature
 * material; tagged fur, feathers, keratin and skin get fibre highlights, sheen and subsurface light.
 *
 * aC0 kind/15, across, along, seed      aC1 flow direction, coverage
 * aC2 sRGB colour, occlusion (grown)    aC3 roughness, specular, extra, atlas cell/15
 */
import * as THREE from 'three';
import type { MaterialService } from '../../core/world-types';
import { shadeAwareDriver } from '../core/inShade';
import { adoptMaterial, injectChunk, patchMaterial, shareLightCap } from '../core/renderBridge';
import type { CreatureMaterialParams } from '../racers/_creature/format';

export interface CoatParams {
  /** Strength of the fibre highlight, the grazing sheen, wrapped subsurface light and forward scatter. */
  spec: number; sheen: number; sss: number; back: number;
  /** Highlight width 0..1, contrast of the detail atlas, tip tint amount, ambient sheen. */
  width: number; detail: number; tip: number; ambient: number;
  sheenColor: string; tipColor: string; sssColor: string;
  /** Structural colour strength and its two hues. */
  irid?: number; iridA?: string; iridB?: string;
  /** Cut-off for card coverage, shell strand scale, root darkening. */
  cut?: number; shellScale?: number; root?: number;
  /** Cull back faces of the original body, as the standard material does. */
  cull?: number;
  /** Use the emerald-to-violet ramp of junglefowl plumage for structural colour. */
  ramp?: number;
  /** Wet film over hard cuticle. */
  wet?: number;
  /** Share of the night fill that reaches the whole covering. */
  fill?: number;
  /** Plush coat: x broad satin sheen, y form shading, z velvet rim, w tint of the sheen. */
  plush?: [number, number, number, number];
}

const VERT_PARS = /* glsl */`
attribute vec4 aSurf;
attribute float aFace;
attribute vec4 aC0; attribute vec4 aC1; attribute vec4 aC2; attribute vec4 aC3;
varying vec2 vCrUv;
varying vec4 vCrSurf;
varying float vCrFace;
varying vec4 vC0; varying vec4 vC1; varying vec4 vC2; varying vec4 vC3;
varying vec3 vCPos; varying vec3 vCN;
flat varying vec2 vCKind;
`;

const VERT_MAIN = /* glsl */`
vCrUv = uv; vCrSurf = aSurf; vCrFace = aFace;
vC0 = aC0; vC1 = aC1; vC2 = aC2; vC3 = aC3;
vCKind = floor(vec2(aC0.x, aC3.w) * 15.0 + 0.5);
vCPos = position; vCN = normal;
{
  vec3 fl = aC1.xyz * 2.0 - 1.0;
  #ifdef USE_SKINNING
  fl = mat3(skinMatrix) * fl;
  #endif
  vC1.xyz = mat3(modelViewMatrix) * fl;
}
`;

const FRAG_PARS = /* glsl */`
uniform sampler2D uCrColor;
uniform sampler2D uCrData;
uniform vec4 uCrParams;
uniform vec3 uCrSheen;
uniform vec4 uK0; uniform vec4 uK1; uniform vec4 uK2; uniform vec4 uK3; uniform vec4 uKPlush;
uniform vec3 uKSheen; uniform vec3 uKTip; uniform vec3 uKSss; uniform vec3 uKIridA; uniform vec3 uKIridB;
varying float vCrFace;
varying vec2 vCrUv;
varying vec4 vCrSurf;
varying vec4 vC0; varying vec4 vC1; varying vec4 vC2; varying vec4 vC3;
varying vec3 vCPos; varying vec3 vCN;
flat varying vec2 vCKind;
vec3 kLin(vec3 c) { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
// The data map carries eight detail cells in a strip below the square atlas.
const vec2 KMAP = vec2(1.0, 8.0 / 9.0);
vec4 kCell(float c, vec2 uv, vec2 dx, vec2 dy) {
  vec2 q = vec2((c + clamp(uv.x, 0.015, 0.985)) / 8.0, 1.0 + clamp(uv.y, 0.015, 0.985) / 8.0);
  vec2 k = KMAP / 8.0;
  return textureGrad(uCrData, q * KMAP, clamp(dx, -0.1, 0.1) * k, clamp(dy, -0.1, 0.1) * k);
}
`;

const FRAG_COLOR = /* glsl */`
float kKind = vCKind.x;
bool kGrown = kKind > 4.5 && kKind < 7.5;
bool kShell = kKind > 7.5;
if (uK3.x > 0.5 && !gl_FrontFacing && kKind < 4.5) discard;
vec4 crC = texture2D(uCrColor, vCrUv);
vec4 crD = texture2D(uCrData, vCrUv * KMAP);
vec3 crDp1 = dFdx(-vViewPosition), crDp2 = dFdy(-vViewPosition);
vec2 kUv = kGrown ? vC0.yz : vCrUv;
vec2 crDt1 = dFdx(kUv), crDt2 = dFdy(kUv);
float crCard = step(0.5, vCrSurf.w);
float kAmt = kKind > 0.5 ? vC1.w : 0.0;
float kFibre = (kKind == 1.0 || kKind == 2.0 || kKind == 5.0 || kKind == 6.0 || kShell) ? 1.0 : 0.0;
float kHard = (kKind == 3.0 || kKind == 7.0) ? 1.0 : 0.0;
float kSkin = kKind == 4.0 ? 1.0 : 0.0;
vec4 kD = vec4(0.5, 0.5, 0.0, 1.0);
float kTip = 0.0;
float crFuzz = mix(crC.a, vCrSurf.z, crCard);
float crAO = crD.a;
float kRough = crD.b;
if (kGrown) {
  kD = kCell(vCKind.y, vC0.yz, crDt1, crDt2);
  // Keep coverage as mips average thin strands away.
  float lod = 0.5 * log2(max(max(dot(crDt1, crDt1), dot(crDt2, crDt2)) * 16384.0, 1e-6));
  float cov = kD.a * (1.0 + max(lod, 0.0) * 0.22);
  if (kKind < 6.5 && cov < uK2.x) discard;
  vec3 c = kLin(vC2.rgb);
  float t = vC0.z;
  c *= max(1.0 + (kD.r - 0.5) * 2.0 * uK1.y, 0.2);
  kTip = kD.b;
  if (kKind > 6.5) {
    c *= mix(uK2.w, 1.0, smoothstep(0.35, 0.8, t));
    c = mix(c, uKTip * (0.6 + 0.8 * kD.r), kD.b * uK1.z * (0.5 + vC0.w));
    float edge = min(1.0 - abs(vC0.y * 2.0 - 1.0), (1.0 - t) * 2.5);
    c *= mix(0.45, 1.0, smoothstep(0.0, 0.18, edge));
  } else {
    c *= mix(uK2.w, 1.08, smoothstep(0.0, 0.8, t));
    c = mix(c, c * uKTip * 2.0 + uKTip * 0.02, kD.b * uK1.z);
  }
  crC = vec4(c, 0.0);
  crCard = 0.0;
  crFuzz = 0.0;
  crAO = vC2.a;
  kRough = clamp(vC3.x + (0.5 - kD.r) * 0.6, 0.08, 1.0);
} else {
  if (crCard > 0.5 && crC.a < 0.45) discard;
  if (kShell) {
    vec3 an = abs(vCN);
    vec2 suv = an.x > an.y && an.x > an.z ? vCPos.zy : (an.y > an.z ? vCPos.xz : vCPos.xy);
    suv *= uK2.y;
    vec2 dx = dFdx(suv), dy = dFdy(suv);
    vec4 s = kCell(vCKind.y, fract(suv), dx, dy);
    float lod = 0.5 * log2(max(max(dot(dx, dx), dot(dy, dy)) * 16384.0, 1e-6));
    float h = vC0.z;
    float thr = h * 0.85;
    float dith = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float keep = mix(step(thr, s.a), step(dith, (1.0 - h) * 0.9), saturate(lod * 0.5 - 0.5));
    if (keep < 0.5 || vC0.y < 0.05) discard;
    kD = s;
    kTip = h;
    crC.rgb *= mix(uK2.w, 1.1, h) * (1.0 + (s.r - 0.5) * uK1.y);
    crC.rgb = mix(crC.rgb, crC.rgb * uKTip * 2.0 + uKTip * 0.02, h * h * uK1.z);
    crAO = mix(crAO * 0.8, min(crAO * 1.1, 1.0), h);
  }
  if (kAmt > 0.0) kRough = mix(crD.b, clamp(vC3.x + (crD.b - 0.5) * 0.5, 0.08, 1.0), kAmt);
}
diffuseColor.rgb = crC.rgb;
float crNear = 1.0 - smoothstep(5.0, 14.0, length(vViewPosition));
`;

const FRAG_RM = /* glsl */`
roughnessFactor = kRough;
metalnessFactor = vCrSurf.x * (1.0 - crCard);
`;

const FRAG_NORMAL = /* glsl */`
#ifdef DOUBLE_SIDED
if (kGrown || kShell) { normal = normalize(vNormal); nonPerturbedNormal = normal; }
#endif
vec3 crN0 = normal;
vec3 kSide = vec3(0.0);
{
  float det = sign(crDt1.x * crDt2.y - crDt2.x * crDt1.y);
  vec3 T = (crDp1 * crDt2.y - crDp2 * crDt1.y) * det;
  vec3 B = (crDp2 * crDt1.x - crDp1 * crDt2.x) * det;
  T = T - crN0 * dot(T, crN0);
  float tl = length(T);
  if (tl > 1e-12) {
    T /= tl;
    kSide = T;
    vec3 B2 = cross(crN0, T);
    B2 *= dot(B2, B) < 0.0 ? -1.0 : 1.0;
    vec2 nt = kGrown ? vec2((kD.g - 0.5) * 1.2, (kD.r - 0.5) * 0.5) * uK1.y : crD.rg * 2.0 - 1.0;
    if (kShell) nt *= 0.5;
    float nz = sqrt(max(1.0 - dot(nt, nt), 0.05));
    normal = normalize(T * nt.x + B2 * nt.y + crN0 * nz);
  }
}
`;

const FRAG_SPEC = /* glsl */`
{
  float g = vCrSurf.y * 2.0;
  material.specularColor = vec3(0.04 * min(g, 1.6));
  material.specularF90 = min(g * 1.2, 1.0);
  if (kAmt > 0.0) {
    // Fibres take their highlight from the strand lobe below.
    float s = vC3.y * mix(1.0, 0.3 + 0.4 * smoothstep(0.6, 0.35, kRough), kFibre);
    material.specularColor = mix(material.specularColor, vec3(0.08 * s), kAmt);
    material.specularF90 = mix(material.specularF90, saturate(s * 1.6) * mix(1.0, 0.6, kFibre), kAmt);
  }
  material.specularColorBlended = mix(material.specularColor, diffuseColor.rgb, metalnessFactor);
  material.specularF90 = mix(material.specularF90, 1.0, metalnessFactor);
}
`;

const FRAG_DIRECT = /* glsl */`
float gCrWrap = 0.0, gCrFuzz = 0.0, gCrThin = 0.0;
float gK = 0.0, gKFib = 0.0, gKHard = 0.0, gKSkin = 0.0, gKSpec = 0.0, gKExp = 20.0, gKIrid = 0.0, gKThru = 0.0;
vec3 gKPlush = vec3(0.0);
vec3 gKT = vec3(0.0, 1.0, 0.0), gKN = vec3(0.0, 0.0, 1.0), gKTint = vec3(1.0);
vec3 kIrid(float c) {
  if (uK3.y < 0.5) return mix(uKIridB, uKIridA, smoothstep(0.2, 0.9, c));
  vec3 green = vec3(0.10, 0.62, 0.30), teal = vec3(0.06, 0.48, 0.55), blue = vec3(0.14, 0.22, 0.75), violet = vec3(0.38, 0.14, 0.55);
  float t = clamp(1.0 - c, 0.0, 1.0) * 3.0;
  return t < 1.0 ? mix(green, teal, t) : t < 2.0 ? mix(teal, blue, t - 1.0) : mix(blue, violet, t - 2.0);
}
float kStrand(vec3 T, vec3 H, float e) {
  float th = dot(T, H);
  return pow(max(1.0 - th * th, 0.0), e * 0.5) * sqrt(e) * 0.12;
}
void crDirect(const in IncidentLight light, const in vec3 P, const in vec3 N, const in vec3 V, const in vec3 CN, const in PhysicalMaterial m, inout ReflectedLight rl) {
  RE_Direct(light, P, N, V, CN, m, rl);
  vec3 L = light.direction;
  float nl = dot(N, L);
  if (gCrWrap > 0.01) {
    float extra = max((nl + gCrWrap) / ((1.0 + gCrWrap) * (1.0 + gCrWrap)) - max(nl, 0.0) * 0.85, 0.0);
    rl.directDiffuse += light.color * extra * RECIPROCAL_PI * m.diffuseContribution * vec3(1.0, 0.88, 0.8);
    float back = pow(saturate(dot(-V, L)), 4.0) * pow(1.0 - saturate(dot(N, V)), 2.0);
    rl.directDiffuse += light.color * back * gCrFuzz * (m.diffuseContribution * 0.6 + 0.02);
  }
  if (gCrThin > 0.01) {
    float thru = saturate(-nl) * 0.35 + 0.25 * pow(saturate(dot(-V, L)), 3.0);
    rl.directDiffuse += light.color * thru * gCrThin * RECIPROCAL_PI * m.diffuseContribution * vec3(1.15, 0.85, 0.68);
  }
  if (gK > 0.01) {
    vec3 lc = light.color * gK;
    float gn = dot(gKN, L);
    float nv = saturate(dot(gKN, V));
    // Subsurface: light bleeds past the terminator, reddened by the tissue beneath.
    float w = uK0.z * (gKSkin > 0.5 ? 0.4 : gKHard > 0.5 ? 0.2 : 0.4);
    vec3 wrap = max(vec3(gn) + w * uKSss * 1.4, 0.0) / (1.0 + w) - max(gn, 0.0);
    rl.directDiffuse += lc * max(wrap, 0.0) * RECIPROCAL_PI * m.diffuseContribution * 0.9;
    // Forward scatter through thin tips, vanes and worn rims.
    float fwd = pow(saturate(dot(-V, L) * 0.5 + 0.5), 5.0);
    float rim = (1.0 - nv) * (1.0 - nv);
    rl.directDiffuse += lc * (fwd * (0.25 + rim) * gKThru * uK0.w) * (m.diffuseContribution * 0.4 + 0.004) * mix(vec3(1.0), uKSss, 0.5);
    vec3 H = normalize(L + V);
    float vis = saturate(gn * 2.0 + 0.1);
    if (gKFib > 0.5) {
      // Two shifted strand lobes: a neutral primary and a broader tinted secondary.
      float s1 = kStrand(normalize(gKT + N * 0.12), H, gKExp);
      float s2 = kStrand(normalize(gKT - N * 0.18), H, gKExp * 0.35);
      float fres = 0.5 + 0.5 * pow(1.0 - saturate(dot(V, H)), 3.0);
      vec3 sp = (s1 * 0.022 * fres) * uKSheen + s2 * 0.012 * gKTint;
      if (gKIrid > 0.0 && uK3.y > 0.5) {
        float nh = saturate(dot(N, H));
        rl.directSpecular += lc * kIrid(dot(V, H) * 0.6 + nh * 0.4) * (pow(nh, 14.0) * 0.4 + pow(nh, 60.0) * 0.7) * gKIrid * 0.13 * saturate(nl * 2.0 + 0.3);
      } else if (gKIrid > 0.0) sp += kIrid(saturate(dot(N, H)) * 0.7 + nv * 0.4) * (s1 + s2 * 0.5) * 0.03 * gKIrid;
      rl.directSpecular += lc * sp * vis * gKSpec;
      if (uKPlush.x > 0.0) {
        // Dense, flat-lying guard hairs reflect as one broad band.
        vec3 Ns = normalize(mix(gKN, N, 0.35));
        float band = pow(saturate(dot(Ns, H)), 6.0);
        rl.directSpecular += lc * band * vis * uKPlush.x * 0.012 * gKPlush;
      }
      // Grazing sheen from loose fibres.
      float sh = rim * saturate(gn * 0.7 + 0.3);
      rl.directDiffuse += lc * sh * uK0.y * 0.12 * uKSheen * (0.08 + m.diffuseContribution * 1.5);
    } else if (gKHard > 0.5) {
      // Broad satin lobe over the sharper keratin highlight.
      float nh = saturate(dot(N, H));
      rl.directSpecular += lc * pow(nh, 10.0) * 0.02 * vis * gKSpec * uKSheen;
      if (uK3.z > 0.0) rl.directSpecular += lc * (pow(nh, 90.0) * 0.5 + pow(nh, 24.0) * 0.04) * vis * gKSpec * uK3.z * uKSheen;
    }
  }
}
#undef RE_Direct
#define RE_Direct crDirect
`;

const FRAG_SETUP = /* glsl */`
gCrWrap = crFuzz * uCrParams.y * (1.0 - kAmt);
gCrFuzz = crFuzz * uCrParams.x * (1.0 - kAmt);
gCrThin = (1.0 - crCard) * saturate(vCrSurf.w * 2.5);
if (kAmt > 0.0) {
  gK = kAmt; gKFib = kFibre; gKHard = kHard; gKSkin = kSkin;
  gKN = crN0;
  vec3 fl = vC1.xyz + normal * (vC0.w - 0.5) * 0.15 + kSide * (kD.g - 0.5) * 0.3;
  fl -= normal * dot(fl, normal) * 0.8;
  gKT = normalize(fl + vec3(1e-5));
  gKSpec = uK0.x * vC3.y * 2.0 * mix(0.4, 1.0, crAO) * (0.6 + 0.8 * kD.r);
  gKExp = mix(160.0, 16.0, saturate(uK1.x * 0.5 + kRough * 0.6));
  vec3 a = max(diffuseColor.rgb, vec3(0.01));
  gKTint = mix(vec3(0.5), a / max(max(a.r, a.g), a.b), 0.7) * (0.4 + 2.0 * sqrt(a.g));
  if (uKPlush.x > 0.0) {
    // The sheen follows the strands: lighter hairs catch more of it.
    float strand = clamp(0.5 + (0.6 - kRough) * 4.0, 0.0, 1.0);
    gKPlush = mix(uKSheen, a / max(max(a.r, a.g), a.b), uKPlush.w) * (0.55 + 0.9 * strand) * vC3.y * 1.6;
  }
  gKIrid = kFibre * vC3.z * uK2.z;
  if (uK3.y > 0.5 && gKIrid > 0.0) {
    float km = vC3.z;
    gKIrid *= clamp(0.6 + diffuseColor.g * 40.0, 0.0, 1.2) * (0.4 + 0.6 * crAO);
    material.specularColorBlended = mix(material.specularColorBlended, kIrid(saturate(dot(normal, normalize(vViewPosition)))) * 0.1, km * 0.8);
    material.specularF90 = mix(material.specularF90, 0.15, km);
  }
  gKThru = kFibre * (kGrown || kShell ? 0.4 + 0.8 * vC0.z : 0.5) + kHard * (0.15 + 0.6 * kTip) * (kGrown ? 1.0 : vC3.z) + kSkin * (0.2 + vC3.z);
}
`;

const FRAG_LIGHT = /* glsl */`
{
  vec3 V = geometryViewDir;
  float nv = saturate(dot(crN0, V));
  vec3 alb = max(diffuseColor.rgb, vec3(0.02));
  vec3 inDiff = reflectedLight.indirectDiffuse / alb;
  vec3 dirDiff = reflectedLight.directDiffuse / alb;
  float nvf = saturate(dot(normalize(mix(crN0, normal, 0.35)), V));
  float rim = pow(1.0 - nvf, 2.0);
  vec3 tint = mix(alb / max(max(alb.r, alb.g), alb.b), vec3(1.0), 0.5) * uCrSheen;
  float fuzzL = crFuzz * uCrParams.x * (0.35 + 0.65 * crNear) * (1.0 - kAmt);
  vec3 sheenL = (inDiff * 0.45 + dirDiff * 0.4) * rim * tint * fuzzL * (0.12 + alb * 1.2);
  sheenL += gCrThin * inDiff * 0.3 * alb * vec3(1.2, 0.9, 0.72) * (0.6 + 0.8 * rim);
  vec3 occ = vec3(crAO);
  if (kAmt > 0.0) {
    // Light bouncing between fibres keeps crevices coloured.
    vec3 multi = max(vec3(crAO), ((crAO * (2.0404 * alb - 0.3324) + (-4.7951 * alb + 0.6417)) * crAO + (2.7552 * alb + 0.6903)) * crAO);
    occ = mix(occ, multi, kAmt);
    float soft = pow(1.0 - nvf, 2.5);
    vec3 amb = inDiff * (0.6 + 0.4 * saturate(dot(crN0, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz) * 0.5 + 0.5));
    sheenL += kAmt * kFibre * amb * soft * uK1.w * uKSheen * (0.05 + alb * 1.2) * (0.5 + kD.r);
    if (uKPlush.x > 0.0 && kFibre > 0.5) {
      vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
      vec3 Ns = normalize(mix(crN0, normal, 0.35));
      vec3 key = normalize(up + vec3(-0.3, 0.0, 0.35));
      // vC3.z marks the crown of a flattened part, where the pile faces the sky.
      float band = max(pow(saturate(dot(Ns, normalize(key + V))), 6.0) * 0.6, vC3.z * (0.6 + 0.4 * saturate(dot(Ns, up))));
      vec3 lit = min(inDiff + dirDiff * 0.5, vec3(6.0));
      // Deep pile absorbs light toward the turning of the form.
      float form = mix(1.0, 0.72 + 0.4 * smoothstep(0.1, 0.9, dot(crN0, V)), uKPlush.y * kAmt);
      reflectedLight.indirectDiffuse *= form;
      reflectedLight.directDiffuse *= mix(1.0, form, 0.6);
      sheenL += kAmt * lit * gKPlush * (band * 0.045 * uKPlush.x + pow(1.0 - nvf, 3.0) * 0.05 * uKPlush.z);
    }
    sheenL += kAmt * (kSkin + 0.5 * kFibre) * inDiff * alb * uKSss * uK0.z * 0.06;
    if (uK3.z > 0.0 && kHard > 0.5) {
      // A wet film mirrors the sky in broad patches.
      vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
      float sky = saturate(dot(reflect(-V, normal), up));
      float fr = 0.04 + 0.96 * pow(1.0 - saturate(dot(normal, V)), 5.0);
      reflectedLight.indirectSpecular += inDiff * kAmt * uK3.z * gKSpec * (fr * 0.5 + 0.03) * sky * sky * saturate(1.3 - 2.5 * kRough) * crAO * uKSheen;
    }
    if (gKIrid > 0.0 && uK3.y > 0.5) {
      vec3 ka = reflectedLight.indirectDiffuse / max(material.diffuseContribution, vec3(0.004));
      reflectedLight.indirectSpecular += min(ka, vec3(4.0)) * kIrid(saturate(dot(normal, V))) * gKIrid * (0.006 + 0.022 * nvf * nvf) * crAO;
      sheenL += kIrid(nvf) * uCrParams.w * 0.1 * gKIrid;
    } else if (gKIrid > 0.0) {
      float band = saturate(dot(normal, V));
      reflectedLight.indirectSpecular += min(inDiff, vec3(6.0)) * kIrid(band) * gKIrid * (0.004 + 0.02 * band * band) * (0.5 + kD.r) * crAO;
    }
  }
  reflectedLight.indirectDiffuse = (reflectedLight.indirectDiffuse + sheenL) * occ;
  reflectedLight.directDiffuse *= mix(vec3(1.0), occ, mix(0.5, 0.7, kAmt));
  float so = saturate(pow(max(nv + crAO, 0.0), exp2(-16.0 * roughnessFactor - 1.0)) - 1.0 + crAO);
  reflectedLight.indirectSpecular *= so * mix(mix(1.0, 0.5, crFuzz), mix(1.0, 0.8, kFibre) * (0.6 + 0.8 * kD.r), kAmt);
  reflectedLight.directSpecular *= mix(1.0, crAO, 0.6) * mix(mix(1.0, 0.7, crFuzz), 1.0, kAmt);
  float eye = smoothstep(0.9, 0.98, vCrSurf.y);
  if (uCrParams.w > 0.0) {
    float fk = saturate(dot(geometryNormal, normalize(vec3(-0.35, 0.55, 0.75))) * 0.7 + 0.35);
    vec3 lit = reflectedLight.directDiffuse / (alb * uCrParams.w);
    float room = 1.0 - saturate(max(lit.r, max(lit.g, lit.b)) * 0.5);
    float fill = uCrParams.w * room * mix(mix(0.3, 1.0, uK3.w * kAmt), 1.0, vCrFace) * mix(1.0, crAO, 0.7);
    reflectedLight.indirectDiffuse += material.diffuseContribution * vec3(0.82, 0.9, 1.1) * (fill * fk);
    if (kAmt > 0.0) {
      // The same fill picks out the coat's relief and rim.
      vec3 H = normalize(V + normalize(vec3(-0.35, 0.55, 0.75)));
      float lobe = kFibre > 0.5 ? kStrand(gKT, H, gKExp * 0.5) : pow(saturate(dot(normal, H)), 16.0) * 2.0;
      if (uKPlush.x > 0.0) reflectedLight.indirectSpecular += fill * kAmt * kFibre * pow(saturate(dot(normalize(mix(crN0, normal, 0.35)), H)), 8.0) * 0.05 * uKPlush.x * gKPlush + fill * kAmt * kFibre * vC3.z * 0.04 * uKPlush.x * gKPlush;
      reflectedLight.indirectSpecular += fill * kAmt * (lobe * 0.02 * gKSpec * uKSheen + rim * 0.03 * uK0.y * kFibre * uKSheen)
        + fill * gKIrid * kIrid(nvf) * 0.05 * (1.0 - uK3.y);
    }
  }
  if (eye > 0.0) {
    vec3 H = normalize(V + normalize(vec3(0.45, 0.65, 0.6)));
    float c = smoothstep(0.9955, 0.9985, dot(normal, H));
    reflectedLight.indirectSpecular += eye * c * uCrParams.z * min(inDiff * 4.0 + dirDiff * 0.5, vec3(40.0)) * 1.2;
  }
}
`;

export function createCoatMaterial(color: THREE.Texture, data: THREE.Texture, p: CreatureMaterialParams, k: CoatParams, svc?: MaterialService) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide });
  mat.name = 'creature-coat';
  const col = (c: string | undefined, d = '#000000') => ({ value: new THREE.Color(c ?? d) });
  const uniforms = {
    uCrColor: { value: color },
    uCrData: { value: data },
    uCrParams: { value: new THREE.Vector4(p.sheen, p.wrap, p.catchlight, 0) },
    uCrSheen: col(p.sheenColor),
    uK0: { value: new THREE.Vector4(k.spec, k.sheen, k.sss, k.back) },
    uK1: { value: new THREE.Vector4(k.width, k.detail, k.tip, k.ambient) },
    uK2: { value: new THREE.Vector4(k.cut ?? 0.45, k.shellScale ?? 12, k.irid ?? 0, k.root ?? 0.7) },
    uK3: { value: new THREE.Vector4(k.cull ?? 0, k.ramp ?? 0, k.wet ?? 0, k.fill ?? 0) },
    uKPlush: { value: new THREE.Vector4(...(k.plush ?? [0, 0, 0, 0])) },
    uKSheen: col(k.sheenColor), uKTip: col(k.tipColor), uKSss: col(k.sssColor),
    uKIridA: col(k.iridA), uKIridB: col(k.iridB),
  };
  mat.userData.creature = uniforms;
  // Structural colour is built in.
  mat.userData.kipIrid = true;
  patchMaterial(mat, {
    id: 'creature-coat-v1',
    uniforms,
    apply(sh) {
      sh.vertexShader = injectChunk(injectChunk(sh.vertexShader, 'common', VERT_PARS), 'begin_vertex', VERT_MAIN);
      let f = sh.fragmentShader;
      f = injectChunk(f, 'common', FRAG_PARS);
      f = injectChunk(f, 'color_fragment', FRAG_COLOR);
      f = injectChunk(f, 'metalnessmap_fragment', FRAG_RM);
      f = injectChunk(f, 'normal_fragment_maps', FRAG_NORMAL);
      f = injectChunk(f, 'lights_physical_pars_fragment', FRAG_DIRECT);
      f = injectChunk(f, 'lights_physical_fragment', FRAG_SPEC + FRAG_SETUP);
      f = injectChunk(f, 'aomap_fragment', FRAG_LIGHT);
      sh.fragmentShader = f;
    },
  });
  return shadeAwareDriver(shareLightCap(adoptMaterial(mat, svc, { wettable: 0.4 })));
}
