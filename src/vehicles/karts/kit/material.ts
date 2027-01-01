/**
 * The shared kart uber material. One instance serves every kart: per-instance livery, race
 * number and lamp levels travel in one reserved bone of each skeleton.
 */
import * as THREE from 'three';
import type { MaterialService } from '../../../core/world-types';
import { capLights, adoptMaterial, injectChunk, patchMaterial } from '../../core/renderBridge';
import { shadeAware } from '../../core/inShade';
import { PHYSICAL_PARS, physical } from '../../core/physical';
import { HERO_SURF } from './hero';
import { makeDecalTexture, makeDetailTexture } from './textures';
import { fixed } from '../../../perf/mem/vehicles/fixed';

/** Bone slots that carry per-instance shading data. */
export const DATA_BONE = 0;
/** Bone slot holding the per-kart detail layout from `layoutDetail`. */
export const DETAIL_BONE = 24;

const VERT_PARS = /* glsl */ `
attribute vec4 kCol; attribute vec4 kSrf; attribute vec4 kId; attribute vec3 kSpt; attribute vec2 kUv; attribute vec4 kAlt;
varying vec4 vKCol; varying vec4 vKSrf; varying vec3 vKAlt; varying vec4 vKUv; varying vec4 vKPos;
flat varying vec4 vKId; flat varying vec4 vKLit; flat varying vec4 vKMisc;
flat varying vec4 vKD; flat varying vec4 vKL; varying vec4 vKN;
`;
const VERT = /* glsl */ `
mat4 kD = getBoneMatrix(${DATA_BONE}.0);
vKCol = vec4(kCol.rgb * kCol.rgb, kCol.a);
vKAlt = kAlt.rgb * kAlt.rgb;
float kSlot = mod(kId.x, 4.0), kSlot2 = floor(kId.x / 4.0 + 0.01);
vec3 kTint = kSlot < 0.5 ? vec3(1.0) : kSlot < 1.5 ? kD[0].rgb : kSlot < 2.5 ? kD[1].rgb : kD[2].rgb;
vec3 kTint2 = kSlot2 < 0.5 ? vec3(1.0) : kSlot2 < 1.5 ? kD[0].rgb : kSlot2 < 2.5 ? kD[1].rgb : kD[2].rgb;
vKCol.rgb *= kTint; vKAlt *= kTint2;
// Pale liveries read better as solid paint.
float kLum = dot(vKCol.rgb, vec3(0.3, 0.55, 0.15));
vKSrf = vec4(kSrf.xyz, kSrf.w * 4.0);
if (kSlot > 0.5 && kId.y < 1.5) vKSrf.y *= 1.0 - smoothstep(0.15, 0.4, kLum);
vKId = kId;
vKUv = vec4(kUv, kSpt.xy);
vKPos = vec4(position, kSpt.z);
vKLit = vec4(kD[1].w, kD[2].w, kD[3].x, kD[3].y);
vKMisc = vec4(kD[0].w, kD[3].z, kD[3].w, 0.0);
mat4 kE = getBoneMatrix(${DETAIL_BONE}.0);
// x finish, y brake, z rear axle z, w rear wheel |x|; vKMisc.w is night.
vKD = vec4(kE[0].x, kE[0].z, kE[0].w, kE[1].x); vKMisc.w = kE[0].y;
// Both lids, two millimetre values per float.
vec4 kLa = floor(clamp(vec4(kE[2].xy, kE[3].xy) + 2.0, 0.0, 4.0) * 1000.0), kLb = floor(clamp(vec4(kE[2].zw, kE[3].zw), 0.0, 1.0) * 1000.0);
vKL = kLa * 1024.0 + kLb;
// Tyres carry their posed height so the contact patch stays grounded while they spin.
vKN = vec4(normal, (int(kId.w + 0.5) & 8) != 0 ? (boneMatX * vec4(position, 1.0)).y : kAlt.a);
`;

const FRAG_PARS = /* glsl */ `${PHYSICAL_PARS}
uniform highp sampler2DArray kDetail; uniform sampler2D kDecal;
varying vec4 vKCol; varying vec4 vKSrf; varying vec3 vKAlt; varying vec4 vKUv; varying vec4 vKPos;
flat varying vec4 vKId; flat varying vec4 vKLit; flat varying vec4 vKMisc;
flat varying vec4 vKD; flat varying vec4 vKL; varying vec4 vKN;
#define KT(l, s) textureGrad(kDetail, vec3(kuv * (s) + koff, float(l)), kdx * (s), kdy * (s))
vec2 kUnpack(float v) { float a = floor(v / 1024.0); return vec2(a * 0.001 - 2.0, (v - a * 1024.0) * 0.001); }
// Signed distance in plan to a tapered, round-cornered lid.
float kLid(vec2 p, vec2 a, vec2 b) {
  float t = clamp((p.y - a.x) / max(b.x - a.x, 1e-3), 0.0, 1.0), r = 0.04;
  vec2 q = vec2(abs(p.x) - mix(a.y, b.y, t), abs(p.y - (a.x + b.x) * 0.5) - (b.x - a.x) * 0.5) + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
// Antialiased step.
float kStep(float e, float x, float w) { return smoothstep(e - w, e + w, x); }
float kHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float kGlyph(float d, vec2 g, vec2 gx, vec2 gy) {
  if (abs(g.x) > 0.95 || abs(g.y) > 0.95) return -1.0;
  vec2 c = (vec2(mod(d, 8.0), floor(d / 8.0)) + g / 1.9 + 0.5) * vec2(0.125, 0.25);
  return textureGrad(kDecal, c, gx * vec2(0.125, 0.25) / 1.9, gy * vec2(0.125, 0.25) / 1.9).r - 0.5;
}
vec3 kPerturb(vec3 N, vec3 px, vec3 py, vec2 ux, vec2 uy, vec2 t) {
  vec3 a = cross(py, N), b = cross(N, px);
  vec3 T = a * ux.x + b * uy.x, B = a * ux.y + b * uy.y;
  float m = max(dot(T, T), dot(B, B));
  if (m < 1e-24) return N;
  return normalize(N + (T * t.x + B * t.y) * inversesqrt(m));
}
`;

// Computes kC, kR, kM, kCoat, kAO, kEm, kN (tangent offset).
const FRAG_SURF = /* glsl */ `
float ksdx = dFdx(vKUv.z), ksdy = dFdy(vKUv.z);
vec2 kuv = vKUv.xy, kdx = dFdx(kuv), kdy = dFdy(kuv), koff = vec2(0.0);
vec3 kpx = dFdx(-vViewPosition), kpy = dFdy(-vViewPosition);
float kSplitW = max(fwidth(vKUv.z), 1e-5);
float kfw = max(length(kdx), length(kdy)) + 1e-6;
vec3 kC = vKCol.rgb; float kAO = vKCol.a;
float kR = vKSrf.x, kM = vKSrf.y, kCoat = vKSrf.z, kG = vKSrf.w;
vec2 kN = vec2(0.0); vec2 kNc = vec2(0.0);
float kCore = 0.0; float kBead = 0.0; float kLipS = 0.0; vec2 kCutD = vec2(dFdx(vKPos.w), dFdy(vKPos.w));
float kEmitMask = 1.0, kAlpha = 1.0, kTrans = 0.0;
int kP = int(vKId.y + 0.5), kCh = int(vKId.z + 0.5), kMode = int(vKId.w + 0.5);
bool kBody = kMode >= 16, kTyre = (kMode & 8) != 0; kMode = kMode & 7;
int kFinish = int(vKD.x + 0.5);
vec3 kObjN = normalize(vKN.xyz + vec3(0.0, 1e-5, 0.0));
vec2 gp = vec2(vKPos.x + vKPos.z * 0.6, vKPos.y + vKPos.z * 0.8), gx = dFdx(gp), gy = dFdy(gp);
// Stretched along the direction of travel on top faces and downward on upright ones.
vec2 sp = vec2(vKPos.x + vKPos.z * abs(kObjN.x), vKPos.y + vKPos.z * abs(kObjN.y)) * vec2(2.2, 0.45), sx = dFdx(sp), sy = dFdy(sp);

float kShift = kP == 30 ? 1.0 : 0.0;
// Shader livery split driven by a per-vertex signed distance.
if (kMode > 0) {
  float kd = vKUv.z, kw = vKUv.w;
  if (kMode == 1 || kMode == 4 || kMode == 5) kC = mix(vKAlt, kC, kStep(0.0, kd, kSplitW));
  else if (kMode == 2) kC = mix(vKAlt, kC, kStep(kw, abs(kd), kSplitW));
  else if (kMode == 6) { float sw = max(kw, kSplitW * 0.6); kC *= 1.0 - 0.45 * (1.0 - kStep(sw * 1.7, abs(kd), kSplitW)); kShift = (1.0 - kStep(sw, abs(kd), kSplitW)) * clamp(kw / sw, 0.5, 1.0); }
  if (kMode == 3 || kMode == 4) {
    float sw = max(kMode == 3 ? kw : 0.0025, kSplitW * 0.75);
    float g = (1.0 - kStep(sw, abs(kd), kSplitW)) * clamp((kMode == 3 ? kw : 0.0025) / sw, 0.35, 1.0);
    float halo = (1.0 - smoothstep(0.0, 0.018, abs(kd))) * 0.3;
    kC *= 1.0 - 0.9 * g; kAO *= (1.0 - 0.7 * g) * (1.0 - halo); kCoat *= 1.0 - g; kR = mix(kR, 0.8, g); kM *= 1.0 - g;
  }
}
#if defined(KART_HI) || defined(KART_MID)
{
  // Panel shut lines: a crisp dark gap inside a soft band of occlusion.
  float fw = max(abs(kCutD.x) + abs(kCutD.y), 1e-5), d = abs(vKPos.w), sw = max(0.0024, fw * 0.7);
  float g = (1.0 - kStep(sw, d, fw * 0.6)) * clamp(0.0024 / sw, 0.45, 1.0) * step(fw, 0.2);
  float halo = (1.0 - smoothstep(0.002, 0.018, d)) * 0.3;
  #ifdef KART_HERO
  kLipS = -sign(vKPos.w) * (1.0 - smoothstep(sw, sw + max(0.008, fw * 2.0), d)) * step(fw, 0.2) * 0.3;
  #endif
  kC *= 1.0 - 0.88 * g; kAO *= (1.0 - 0.7 * g) * (1.0 - halo); kCoat *= 1.0 - g; kR = mix(kR, 0.8, g); kM *= 1.0 - g;
}
vec2 kLidF = vec2(abs(dFdx(vKPos.x)) + abs(dFdy(vKPos.x)), abs(dFdx(vKPos.z)) + abs(dFdy(vKPos.z)));
if (kBody && kP == 1 && kObjN.y > 0.3 && vKPos.y > 0.3) {
  // Hand-placed lid outline: a thin, even gap.
  vec2 la = kUnpack(vKPos.z < 0.0 ? vKL.x : vKL.z), lb = kUnpack(vKPos.z < 0.0 ? vKL.y : vKL.w);
  if (lb.y > 0.01) {
    float sd = kLid(vKPos.xz, la, lb), d = abs(sd);
    float fw = clamp(length(kLidF) * 0.75, 1e-5, 0.02), hw = 0.0022, sw = max(hw, fw * 0.55);
    float g = (1.0 - kStep(sw, d, fw * 0.5)) * clamp(hw / sw * 1.3, 0.5, 1.0);
    float halo = (1.0 - smoothstep(0.0, 0.012, d)) * 0.2;
    kC *= 1.0 - 0.9 * g; kAO *= (1.0 - 0.7 * g) * (1.0 - halo); kCoat *= 1.0 - g; kR = mix(kR, 0.8, g); kM *= 1.0 - g;
  }
}
#endif

#if defined(KART_HI) || defined(KART_MID)
if (kP == 1 || kP == 19 || kP == 27) {
  vec4 n = KT(0, 1.3);
  kR += (n.a - 0.5) * (kFinish >= 2 ? 0.1 : 0.02);
  #ifdef KART_HI
  vec4 fl = KT(1, 9.0);
  float flv = 1.0 - smoothstep(0.0006, 0.002, kfw);
  kN = (fl.rg - 0.5) * 0.15 * kM * flv;
  kC *= 1.0 + (fl.b - 0.5) * 0.15 * kM * flv;
  #endif
  if (kP == 19) {
    float s = fract((kuv.x + kuv.y) * 8.0);
    kC = mix(vec3(0.015), kC, kStep(0.5, abs(s - 0.5) * 2.0, kfw * 16.0));
  } else if (kP == 27) {
    float w = smoothstep(0.66, 0.72, n.b * 0.7 + KT(7, 5.0).a * 0.4);
    kC = mix(kC * (0.9 + 0.2 * n.a), vec3(0.32), w); kM = mix(kM, 0.9, w); kCoat *= 1.0 - w;
  }
}
else if (kP == 2) { vec4 n = KT(0, 2.1); kR += kFinish >= 2 ? 0.03 + max(0.0, (n.a - 0.4) * 0.16) : max(0.0, (n.a - 0.45) * 0.08); }
else if (kP == 3) { vec4 n = KT(6, vec2(3.0, 6.0)); kR += (n.b - 0.5) * 0.16 + (n.a - 0.5) * 0.1; kN = (n.rg - 0.5) * 0.25; kC *= 0.94 + 0.12 * n.a; }
else if (kP == 4) {
  vec4 n = KT(2, 30.0);
  float fade = 1.0 - smoothstep(0.001, 0.004, kfw);
  kC *= mix(0.9, 0.55 + 0.9 * n.a, 0.3 + 0.7 * fade);
  kM = mix(0.2, 0.1 + 0.4 * n.a, fade); kR += (n.a - 0.5) * 0.15 * fade;
  kN = (n.rg - 0.5) * 0.6 * fade;
}
else if (kP == 5) {
  vec4 n = KT(7, 12.0); kN = (n.rg - 0.5) * 0.35; kR += (n.a - 0.5) * 0.12; kC *= 0.9 + 0.2 * n.a;
  // Scuffed slicks, lugs and distant tyres.
  if (kTyre) {
    #ifdef KART_HERO
    vec4 sc = KT(10, 4.0);
    kC *= 0.85 + 0.9 * sc.a; kN += (sc.rg - 0.5) * 0.4; kR += (sc.a - 0.3) * 0.2;
    #else
    kC *= 0.8 + 0.6 * n.b;
    #endif
  }
}
else if (kP >= 6 && kP <= 8) {
  vec4 n = KT(3, 9.0);
  kN = (n.rg - 0.5) * 0.7; kC *= 0.8 + 0.25 * n.b + 0.15 * (n.a - 0.5); kR += (0.5 - n.a) * 0.18 + (1.0 - n.b) * 0.1;
  vec3 thread = mix(kC * 2.2, vec3(0.6, 0.5, 0.38), 0.45);
  float dash = mix(kStep(-0.3, 0.0 - abs(fract(kuv.x / 0.009) - 0.5), kfw / 0.009), 0.6, smoothstep(0.003, 0.007, kfw));
  float tw = max(0.0011, kfw * 0.6), ta = clamp(0.0011 / tw, 0.4, 1.0);
  float vis = 1.0 - smoothstep(0.006, 0.014, kfw);
  if (kP == 7) {
    float d = abs(kuv.y);
    float groove = exp(-d / 0.003);
    kC *= 1.0 - 0.7 * groove; kN.y += -sign(kuv.y) * exp(-d / 0.006) * 0.9;
    float th = (1.0 - kStep(tw, abs(d - 0.008), kfw * 0.7)) * dash * vis * ta;
    kC = mix(kC, thread, th);
  } else if (kP == 8) {
    float f = fract(kuv.y / 0.05) - 0.5; float e = (0.5 - abs(f)) * 0.05;
    // Plump flute with a pinched seam.
    kN.y += sign(f) * (pow(abs(f) * 2.0, 2.0) * 0.9);
    float gw = max(0.0015, kfw * 0.6);
    float g = (1.0 - smoothstep(gw * 0.5, gw * 2.0, e)) * clamp(0.0015 / gw, 0.45, 1.0);
    kC *= (1.0 - 0.8 * g) * (0.82 + 0.18 * smoothstep(0.0, 0.012, e)); kAO *= 1.0 - 0.5 * g; kCoat *= 1.0 - g;
    float th = (1.0 - kStep(tw, abs(e - 0.005), kfw * 0.7)) * dash * vis * ta;
    kC = mix(kC, thread, th * 0.85);
  }
}
else if (kP == 9 || kP == 10) {
  float seamG = 0.0, tone = 1.0;
  if (kP == 10) {
    float row = floor(kuv.y / 0.09), col = floor((kuv.x + kHash(vec2(row, 1.0)) * 2.0) / 1.1);
    vec2 id = vec2(row, col);
    koff = vec2(kHash(id), kHash(id + 7.1)); tone = 0.82 + 0.36 * kHash(id + 3.3);
    float e = (0.5 - abs(fract(kuv.y / 0.09) - 0.5)) * 0.09;
    float e2 = (0.5 - abs(fract((kuv.x + kHash(vec2(row, 1.0)) * 2.0) / 1.1) - 0.5)) * 1.1;
    seamG = 1.0 - kStep(0.0022, min(e, e2), kfw);
  }
  vec4 n = KT(4, vec2(1.6, 4.0));
  kC *= tone * (0.55 + 0.9 * n.a); kC = mix(kC, kC * vec3(1.08, 0.95, 0.85), n.a);
  kN = (n.rg - 0.5) * 0.5; kR += (0.5 - n.b) * 0.15;
  kC *= 1.0 - 0.8 * seamG; kCoat *= 1.0 - seamG; kAO *= 1.0 - 0.5 * seamG;
}
else if (kP == 11 || kP == 12) {
  vec4 n = KT(5, 14.0); vec4 m = KT(0, 1.7);
  kN = (n.rg - 0.5) * 0.6 + (m.rg - 0.5) * 0.25;
  kC *= 0.85 + 0.3 * n.a;
  if (kP == 12) {
    // Ripstop grid and panel seams.
    vec2 q = abs(fract(kuv / 0.03) - 0.5); float grid = kStep(0.44, max(q.x, q.y), kfw / 0.03) * (1.0 - smoothstep(0.003, 0.01, kfw));
    float sm = (0.5 - abs(fract(kuv.x / 0.28) - 0.5)) * 0.28;
    float seam = 1.0 - kStep(0.006, sm, kfw);
    kC *= 1.0 - 0.12 * grid - 0.25 * seam; kN += (m.rg - 0.5) * 0.5; kTrans = 1.0 - 0.5 * seam;
  }
}
else if (kP == 13 || kP == 14 || kP == 15) {
  float sharp = 1.0 - vKLit.z * 0.6;
  vec4 n = KT(7, vec2(6.0, 3.0));
  float v = kuv.y, av = abs(v), groove = 0.0;
  // Road dust settles unevenly; the scrubbed crown is smoother than the flanks.
  vec4 dn = KT(0, vec2(1.6, 0.7));
  float dust = smoothstep(0.3, 0.8, dn.a);
  kR += (n.a - 0.5) * 0.15 + (dust - 0.5) * 0.15;
  kC *= 0.85 + 0.35 * n.a;
  kC = mix(kC, vec3(0.08), dust * (kP == 15 ? 0.22 * (1.0 - 0.6 * abs(v - 0.15)) : 0.06 + 0.14 * smoothstep(0.5, 1.2, av)));
  if (kP == 13) {
    // Racing slick: two faint circumferential lines and nothing across the crown.
    float ch = abs(av - 0.45);
    float cv = min(abs(kdx.y) + abs(kdy.y), 0.12), cw = max(0.025, cv * 0.5);
    groove = (1.0 - kStep(cw, ch, max(0.02, cv * 0.5))) * 0.15;
  } else if (kP == 14) {
    vec2 q = vec2(kuv.x / 0.07 + step(0.0, v) * 0.5, av * 2.0);
    vec2 c = abs(fract(q) - 0.5);
    groove = kStep(0.33, max(c.x, c.y), 0.06);
    groove = mix(0.4, groove, sharp);
    kN = (fract(q) - 0.5) * groove * 1.5;
  } else {
    float rib = sin(v * 90.0) * (1.0 - smoothstep(0.004, 0.012, kfw));
    kN.y = rib * 0.08 * (1.0 - kStep(0.3, v, 0.02));
    if (v > 0.3 && v < 0.74) {
      vec2 t = vec2(fract(-kuv.x / 0.58), (v - 0.3) / 0.44);
      float s = textureGrad(kDecal, vec2(0.25 + t.x * 0.75, 0.5 + t.y * 0.125), vec2(kdx.x / 0.58 * 0.75, 0.0), vec2(0.0, kdy.y / 0.44 * 0.125)).r;
      float th = kStep(0.5, s, 0.15) * sharp;
      kC = mix(kC, vec3(0.45, 0.43, 0.38), th * (0.7 - 0.3 * dust)); kR -= th * 0.15;
    }
    groove = (1.0 - kStep(0.02, abs(v - 0.84), 0.02)) * 0.7;
    kN += (n.rg - 0.5) * 0.2;
  }
  kC *= 1.0 - 0.8 * groove; kAO *= 1.0 - 0.7 * groove; kR += 0.2 * groove;
  // Fine, irregular scuffing of used rubber, a little heavier on the shoulders.
  {
    float where = (kP == 15 ? 0.35 + 0.65 * smoothstep(0.75, 1.0, v) : 0.75 + 0.5 * smoothstep(0.7, 1.1, av)) * (1.0 - groove);
    #ifdef KART_HERO
    vec4 sc = KT(10, vec2(2.2, 0.55));
    float fine = 1.0 - 0.7 * vKLit.z;
    kC *= mix(1.0, 0.65 + 2.0 * sc.a, min(where, 1.0) * fine);
    // Broader scrubbed patches that survive at chase distance.
    kC *= 0.8 + 0.5 * smoothstep(0.3, 0.7, KT(10, vec2(0.9, 0.3)).a * 2.0 + (dn.b - 0.5));
    // Sparse flecks of road grit.
    kC += vec3(0.03) * KT(9, vec2(3.0, 0.75)).g * min(where, 1.0) * fine;
    kN += (sc.rg - 0.5) * 0.7 * where * fine;
    kR = mix(kR, 0.86, sc.a * where);
    #else
    kC *= mix(1.0, 0.75 + 0.7 * n.b * (0.6 + 0.8 * dn.b), where);
    kR = mix(kR, 0.84, 0.3 * where);
    #endif
  }
}
else if (kP == 16 && kCh == 2) {
  // Tail lamp: round optics in a row behind a fluted red lens, inside a dark housing.
  float asp = vKUv.w > 0.1 ? vKUv.w : 1.0;
  vec2 q = vec2(kuv.x * asp, kuv.y);
  float cells = max(1.0, floor(asp + 0.4));
  float cr = cells > 1.5 ? min(0.72, asp * 0.72 / cells) : 0.74;
  float pitch = cr * 2.1, span = pitch * (cells - 1.0);
  float ci = clamp(floor((q.x + span * 0.5) / pitch + 0.5), 0.0, cells - 1.0);
  vec2 c = q - vec2(ci * pitch - span * 0.5, 0.0);
  c /= cr;
  float r = length(c), a = atan(c.y, c.x + 1e-6), w = max(kfw / cr, 0.02);
  vec2 dir = c / max(r, 1e-4);
  float far = smoothstep(0.15, 0.5, w);
  float seg = fract(a / 6.2832 * 12.0) - 0.5, ringF = fract(r * 3.5) - 0.5;
  float bowl = 1.0 - kStep(1.0, r, w);
  float flute = 0.5 + 0.5 * cos(q.x * 26.0);
  kN = mix(vec2(sin(q.x * 26.0) * 0.35, q.y * 0.5), -dir * (0.5 + ringF * 0.8) + vec2(-dir.y, dir.x) * seg * 0.8, bowl) * (1.0 - far);
  float core = exp(-r * r * mix(9.0, 4.0, far));
  float halo = exp(-r * r * mix(2.8, 2.2, far));
  float facet = 0.65 + 0.35 * cos(ringF * 6.2832) * (0.6 + 0.4 * cos(seg * 6.2832));
  facet = mix(facet, 0.65, far); flute = mix(flute, 0.5, far);
  float rim = smoothstep(0.84, 0.94, length(kuv));
  float ring = (1.0 - kStep(0.08, abs(r - 0.88), w)) * 0.3 * (1.0 - far);
  float lit = max(vKMisc.w, vKD.y);
  kEmitMask = (core * 3.2 + halo * mix(0.7, 1.0, lit) * facet + (0.08 + 0.1 * lit) * flute + ring) * (1.0 - rim * (1.0 - 0.4 * far));
  kCore = core;
  // By day the lens shows deep red with lighter reflector facets.
  vec3 red = vKCol.rgb * 0.34 + vec3(0.0, 0.006, 0.006);
  kC = mix(red * (0.5 + 0.5 * flute), red * (0.6 + 1.3 * facet * (1.0 - 0.5 * r)) + vec3(0.03) * facet, bowl) * (1.0 - 0.92 * rim);
  kM = 0.25 * bowl * (1.0 - rim); kR = 0.12;
}
else if (kP == 16) {
  float r = length(kuv), a = atan(kuv.y, kuv.x + 1e-6);
  vec2 dir = kuv / max(r, 1e-4);
  float seg = fract(a / 6.2832 * 16.0) - 0.5, ringI = floor(r * 4.0), ringF = fract(r * 4.0) - 0.5;
  float refl = step(0.42, r);
  // Faceted reflector bowl around a projector lens.
  kN = mix(dir * r * 0.8, -dir * (0.7 + ringF * 0.9) + vec2(-dir.y, dir.x) * seg * 0.9, refl);
  float core = exp(-r * r * 22.0);
  float halo = 1.0 - kStep(0.07, abs(r - 0.86), 0.03);
  float bezel = 1.0 - kStep(0.05, abs(r - 0.44), 0.03);
  float spill = refl * (1.0 - smoothstep(0.45, 0.9, r)) * (0.6 + 0.4 * sin(ringI * 2.0 + floor(a * 2.5) * 1.7));
  kEmitMask = core * 2.4 + 0.12 * (1.0 - refl) + spill * 0.22 + halo * 1.8;
  kEmitMask *= 1.0 - smoothstep(0.95, 1.0, r);
  if (kCh == 1) {
    kC = mix(vec3(0.03, 0.04, 0.06), vec3(0.75), refl) * (1.0 - 0.9 * bezel); kM = refl * (1.0 - bezel); kR = mix(0.1, 0.18, refl);
  } else { kC = vKCol.rgb * 0.22 * (1.0 - 0.8 * bezel); kM = 0.2 * refl; kEmitMask += 0.3 * refl; }
}
else if (kP == 17 && kCh == 2) {
  // Light bar: a row of small optics behind a ribbed lens with dark margins.
  float y = fract(kuv.y) * 2.0 - 1.0, c = 1.0 - abs(y);
  float far = smoothstep(0.004, 0.014, kfw);
  float x = fract(kuv.x / 0.03) - 0.5;
  float d2 = x * x * 5.0 + y * y * 1.6;
  float core = mix(exp(-d2 * 7.0), exp(-y * y * 8.0) * 0.6, far);
  float halo = mix(exp(-d2 * 1.8), exp(-y * y * 2.5) * 0.8, far);
  float rib = mix(0.5 + 0.5 * cos(x * 18.85), 0.5, far);
  float margin = smoothstep(0.12, 0.3, c);
  kEmitMask = (core * 2.2 + halo * 0.7 + 0.08 * rib) * margin;
  kCore = core;
  kN = vec2(sin(x * 18.85) * 0.3 * (1.0 - far), y * 0.8); kR = 0.1;
  kC = (vKCol.rgb * 0.3 + vec3(0.0, 0.004, 0.004)) * (0.4 + 0.4 * rib + 0.9 * halo) * mix(0.1, 1.0, margin);
  kM = 0.2 * margin;
}
else if (kP == 17) {
  float c = 1.0 - abs(fract(kuv.y) * 2.0 - 1.0);
  float cell = (0.5 + 0.5 * cos(kuv.x / 0.012 * 6.2832)) * (1.0 - smoothstep(0.004, 0.012, kfw)) + 0.5 * smoothstep(0.004, 0.012, kfw);
  kEmitMask = (0.3 + 0.8 * smoothstep(0.1, 0.9, c)) * (0.75 + 0.5 * cell);
  kN.x = (fract(kuv.x / 0.012) - 0.5) * 0.4;
  // Domed lens with a bright core.
  kN.y = (fract(kuv.y) - 0.5) * 1.2; kR = 0.08;
  kC *= 0.3;
}
else if (kP == 18 || kP == 23 || kP == 24) {
  float sc = kP == 18 ? 0.016 : kP == 23 ? 0.006 : 0.01;
  vec2 q = kuv / sc; q.x += mod(floor(q.y), 2.0) * 0.5;
  float d = length(fract(q) - 0.5), w = kfw / sc;
  float hole = mix(1.0 - kStep(kP == 24 ? 0.28 : 0.38, d, max(w, 0.05)), 0.45, smoothstep(0.3, 0.8, w));
  kC *= 1.0 - 0.92 * hole; kAO *= 1.0 - 0.8 * hole; kM *= 1.0 - hole; kR = mix(kR, 0.9, hole);
  kN = (fract(q) - 0.5) * hole;
}
else if (kP == 22) {
  float s = sin((kuv.x + kuv.y * 1.2) / 0.006 * 6.2832 * 0.5);
  kC *= 0.75 + 0.25 * s; kN = vec2(s, s) * 0.4;
}
else if (kP == 25) {
  float r = length(kuv), a = atan(kuv.y, kuv.x) / 6.2832;
  vec2 q = vec2(fract(a * 20.0) - 0.5, fract(r * 9.0) - 0.5);
  float hole = (1.0 - kStep(0.18, length(q), 0.08)) * (1.0 - vKLit.z);
  kC *= (1.0 - 0.85 * hole) * 0.8;
}
else if (kP == 26) {
  vec2 q = kuv; float bars = step(0.3, fract(q.x * 10.0)) * step(q.y, 0.3 + 0.5 * kHash(vec2(floor(q.x * 10.0), 2.0))) * step(0.15, q.y) * step(0.1, q.x) * step(q.x, 0.9);
  kEmitMask = 0.08 + bars; kC *= 0.2;
}
#endif
if (kMode == 5) {
  float bw = max(vKUv.w, kSplitW * 0.6), bd = vKUv.z / bw;
  float bead = 1.0 - kStep(bw, abs(vKUv.z), kSplitW);
  kC = mix(kC, vec3(0.78), bead); kM = mix(kM, 1.0, bead); kR = mix(kR, 0.1, bead); kCoat *= 1.0 - bead;
  kBead = clamp(bd, -1.0, 1.0) * bead;
}
#if defined(KART_HI) || defined(KART_MID)
if (kP == 31) {
  vec4 n = KT(3, 6.0); float sp = KT(7, 2.5).b;
  kC *= 0.82 + 0.3 * n.a; kR += (sp - 0.5) * 0.25 + (KT(0, 2.0).a - 0.5) * 0.15;
} else if (kP == 32) {
  float streak2 = textureGrad(kDetail, vec3(kuv.yx * vec2(0.8, 5.0), 6.0), kdx.yx * vec2(0.8, 5.0), kdy.yx * vec2(0.8, 5.0)).b;
  vec4 n = KT(0, 1.7); float fine = KT(7, 7.0).a;
  float dirt = smoothstep(0.45, 0.9, streak2 * 0.6 + n.a * 0.5);
  kC *= (0.97 + 0.06 * n.b) * (1.0 - 0.05 * dirt);
  kR += (n.a - 0.5) * 0.1 + dirt * 0.06;
  #ifdef KART_HI
  // Wear gathers in a few scuffed patches low on the panels.
  float patchy = smoothstep(0.62, 0.7, n.a) * (1.0 - smoothstep(0.2, 0.4, vKPos.y));
  float chip = patchy * smoothstep(0.55, 0.65, fine) * (1.0 - smoothstep(0.003, 0.008, kfw)) * 0.8;
  kC = mix(kC, vec3(0.16, 0.15, 0.14), chip); kM = mix(kM, 0.8, chip);
  #endif
}
#endif
if (kP == 33) {
  // Distant wheel face drawn in the shader.
  float r = length(kuv), a = atan(kuv.y, kuv.x + 1e-6);
  float spoke = max(kStep(0.1, cos(a * 6.0), 0.4), max(1.0 - kStep(0.3, r, 0.06), kStep(0.84, r, 0.05)));
  kC = mix(vec3(0.02), kC, spoke); kM *= spoke; kAO *= mix(0.4, 1.0, spoke);
} else if (kP == 34) {
  float t = clamp(kuv.y, 0.0, 1.0);
  vec3 tint = t < 0.5 ? mix(vec3(0.45, 0.45, 0.7), vec3(0.95, 0.68, 0.42), t * 2.0) : mix(vec3(0.95, 0.68, 0.42), vec3(0.95, 0.9, 0.85), t * 2.0 - 1.0);
  kC *= mix(vec3(rlLum(tint)), tint, 0.5);
}
if (kShift > 0.0) {
  // Hue rotates with viewing angle.
  float f = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
  vec3 base = kMode == 6 ? vKAlt : kC;
  vec3 kk = vec3(0.57735); float an = -0.9 * smoothstep(0.15, 1.0, f) + 0.15;
  vec3 sh = max(base * cos(an) + cross(kk, base) * sin(an) + kk * dot(kk, base) * (1.0 - cos(an)), 0.0) * 1.3;
  kC = mix(kC, sh, kShift); kM = mix(kM, 0.55, kShift); kR = mix(kR, 0.28, kShift); kCoat = mix(kCoat, 1.0, kShift);
}
#ifdef KART_HERO
${HERO_SURF}
#endif
// Decals work at every LOD.
if (kP == 20) {
  vec2 g = kuv * 2.0 - 1.0; float r = length(g), w = kfw * 2.0;
  kAlpha = 1.0 - kStep(0.97, r, w);
  if (r > 0.97 + w) discard;
  float ring = kStep(0.84, r, w) * (1.0 - kStep(0.9, r, w));
  float num = floor(vKMisc.x + 0.5), s;
  if (num < 10.0) s = kGlyph(num, g * 1.25, kdx * 2.5, kdy * 2.5);
  else { vec2 q = g * vec2(1.75, 1.5); s = max(kGlyph(floor(num / 10.0), q + vec2(0.6, 0.0), kdx * 3.2, kdy * 3.2), kGlyph(mod(num, 10.0), q - vec2(0.6, 0.0), kdx * 3.2, kdy * 3.2)); }
  float ink = max(ring, smoothstep(-0.06 - kfw, 0.06 + kfw, s));
  kC = mix(kC, vec3(0.012, 0.014, 0.016), ink);
}
else if (kP == 21) {
  vec2 g = (kuv * 2.0 - 1.0); float w = kfw * 2.0;
  float sd = max(abs(g.x - g.y * 0.3) - 0.72, abs(g.y) - 0.72);
  if (sd > w) discard;
  kAlpha = 1.0 - kStep(0.0, sd, w);
  vec2 e = (kuv * 2.0 - 1.0) * 1.75;
  vec2 t = textureGrad(kDecal, clamp(e / 2.6 + 0.5, 0.01, 0.99) * vec2(0.25, 0.5) + vec2(0.0, 0.5), kdx * vec2(0.337, 0.673), kdy * vec2(0.337, 0.673)).rg;
  float rim = kStep(-0.08, sd, w);
  kC = mix(kC, vec3(0.72, 0.68, 0.6), smoothstep(0.45, 0.55, t.r));
  kC = mix(kC, vec3(0.02, 0.36, 0.35), smoothstep(0.45, 0.55, t.g));
  kC = mix(kC, vec3(0.75), rim); kM = mix(0.1, 1.0, rim);
}
`;

const FRAG_EMIT = /* glsl */ `
vec3 kEm = vec3(0.0);
if (kCh > 0) {
  float lvl = kCh == 1 ? vKLit.x : kCh == 2 ? vKLit.y : kCh == 3 ? 1.0 : kCh == 4 ? vKLit.w : vKMisc.y;
  // Lamps rest by day and light for braking.
  if (kCh == 1) lvl *= mix(0.15, 1.0, vKMisc.w); else if (kCh == 2) lvl *= mix(0.2, 1.0, max(vKMisc.w, vKD.y));
  kEm = vKCol.rgb * lvl * kG * kEmitMask;
  if (kCh == 2) {
    // A hot core burns toward orange-pink, as on a camera sensor.
    float hot = kCore * max(vKMisc.w, vKD.y);
    kEm = mix(kEm, vec3(kEm.r) * vec3(1.0, 0.62, 0.28), 0.02 + 0.42 * hot);
  }
  if (kCh >= 4) kC = vKCol.rgb * 0.08;
  #if !defined(KART_HI) && !defined(KART_MID)
  kC = vKCol.rgb * 0.4;
  #endif
}
// Road grime: kept to the lower sill and the spray behind the wheels.
if (vKMisc.z > 0.0 && kCh == 0 && !kTyre && (kP < 20 || (kP > 21 && kP < 28) || kP > 30)) {
  vec3 p = vKPos.xyz;
  float ax = abs(p.x);
  float nearW = smoothstep(vKD.w - 0.32, vKD.w - 0.14, ax);
  float behind = max(smoothstep(vKD.z - 0.05, vKD.z + 0.25, p.z), smoothstep(-vKD.z, -vKD.z + 0.3, p.z) * (1.0 - smoothstep(-vKD.z + 0.4, -vKD.z + 0.75, p.z))) * nearW;
  float amt = 0.25 + vKMisc.z * 1.3;
  float top = 0.27 + 0.1 * behind;
  float gr = amt * (1.0 - smoothstep(0.12, top, p.y)) * (0.6 + 0.6 * behind);
  if (kFinish == 1) gr *= 0.25 + 0.6 * behind;
  float rearF = smoothstep(0.55, 0.95, p.z) * smoothstep(0.0, 0.6, kObjN.z);
  if (kFinish >= 2) {
    // Working and powder-coated bodies carry a broader film.
    amt = 0.4 + vKMisc.z * 0.7;
    top = 0.38 + 0.18 * rearF + 0.12 * behind;
    gr = amt * (1.0 - smoothstep(0.14, top, p.y));
  }
  gr *= 1.0 - smoothstep(1.2, 1.5, abs(p.z));
  #if defined(KART_HI) || defined(KART_MID)
  #ifdef KART_HERO
  float n1 = kRoad.b;
  gr += amt * 0.6 * kRoad.g * (1.0 - smoothstep(0.14, top + 0.04, p.y)) * (kFinish == 1 ? 0.4 : 1.0);
  if (kFinish >= 2 && kBody) {
    float n2 = textureGrad(kDetail, vec3(sp * vec2(0.6, 2.0), 9.0), sx * vec2(0.6, 2.0), sy * vec2(0.6, 2.0)).r;
    gr += amt * 0.4 * (1.0 - abs(kObjN.y)) * smoothstep(0.4, 0.85, n2) * (1.0 - smoothstep(0.3, 0.62, p.y)) * (0.4 + 0.6 * rearF);
    float thrown = smoothstep(0.08, 0.42, ax) * smoothstep(-0.4, 0.3, p.z);
    float mottle = smoothstep(0.38, 0.68, n1 * 0.45 + n2 * 0.35 + (kRoad.g * 0.5 + kRoad.a * 0.5) * 0.2);
    gr += amt * 0.55 * max(thrown, smoothstep(0.55, 1.0, p.z) * 0.8) * mottle * smoothstep(-0.2, 0.5, kObjN.y) * (1.0 - smoothstep(0.6, 0.8, p.y));
    gr += amt * 0.5 * (1.0 - smoothstep(0.4, 0.8, vKCol.a)) * (1.0 - smoothstep(0.4, 0.7, p.y));
  }
  #else
  float n1 = textureGrad(kDetail, vec3(gp * 1.8, 0.0), gx * 1.8, gy * 1.8).a;
  #endif
  gr *= 0.5 + 1.2 * smoothstep(0.25, 0.75, n1);
  #endif
  // Safety stripes stay legible under the dirt.
  gr = clamp(gr, 0.0, 0.75) * (kP == 19 ? 0.35 : 1.0);
  #ifdef KART_HERO
  kCoatR += gr * 0.3;
  #endif
  kC = mix(kC, kFinish >= 2 ? vec3(0.15, 0.135, 0.12) : vec3(0.12, 0.11, 0.1), gr * 0.7); kR = mix(kR, 0.85, gr); kM *= 1.0 - gr; kCoat *= 1.0 - gr * 0.8;
}
bool kPaint = kCh == 0 && !kTyre && (kP == 1 || kP == 19 || kP == 27 || kP == 30 || kP == 32);
if (kCh == 0 && !kTyre) rlRaw = rlLum(kC);
if (kTyre) kCoat = 0.0;
else if (kP == 20 || kP == 21) kC = rlPigment(kC, 0.9, 0.36);
else if (kCh == 0 && (kM < 0.5 || kPaint)) kC = rlPigment(kC, kP == 19 ? 1.0 : 0.95, 0.7);
if (kP == 1 && kCh == 0) kR = max(kR, 0.35);
#ifndef USE_CLEARCOAT
// Approximate the missing coat with a glossier base.
kR = mix(kR, min(kR, 0.3), kCoat * 0.5);
kR = max(kR, 0.12);
#endif
diffuseColor.rgb = clamp(kC, 0.015, 0.9);
roughnessFactor = clamp(kR, 0.05, 1.0);
metalnessFactor = clamp(kM, 0.0, 1.0);
totalEmissiveRadiance = kEm;
`;

const FRAG_N = /* glsl */ `
#ifdef KART_HI
if (kN != vec2(0.0)) normal = kPerturb(normal, kpx, kpy, kdx, kdy, kN);
#ifdef KART_HERO
vec3 kLipV = vec3(0.0);
if (kLipS != 0.0) { vec3 g = cross(kpy, normal) * kCutD.x + cross(normal, kpx) * kCutD.y; if (dot(g, g) > 1e-30) kLipV = normalize(g) * kLipS; }
normal = normalize(normal + kLipV);
#endif
if (kBead != 0.0) { vec3 g = cross(kpy, normal) * ksdx + cross(normal, kpx) * ksdy; if (dot(g, g) > 1e-30) normal = normalize(normal + normalize(g) * kBead * 0.6); }
#endif
`;
const FRAG_CC = /* glsl */ `
#ifdef USE_CLEARCOAT
#ifdef KART_HI
#ifdef KART_HERO
if (kNc != vec2(0.0)) clearcoatNormal = kPerturb(clearcoatNormal, kpx, kpy, gx, gy, kNc);
clearcoatNormal = normalize(clearcoatNormal + kLipV);
#else
if (kNc != vec2(0.0)) clearcoatNormal = kPerturb(clearcoatNormal, kpx, kpy, kdx, kdy, kNc);
#endif
#endif
#endif
`;
const FRAG_MAT = /* glsl */ `
#ifdef USE_CLEARCOAT
material.clearcoat = saturate(kCoat);
float kCR = kCh > 0 ? 0.06 : 0.07 + (1.0 - kCoat) * 0.2;
#ifdef KART_HERO
kCR += kCoatR;
#endif
material.clearcoatRoughness = min(1.0, max(clearcoatRoughness, kCR) + geometryRoughness * 0.5);
#endif
#ifdef SR_LIT
srPuddleMask = 0.0;
srPorosity = 1.0 - kCoat * 0.8;
srWetMask = kCh == 0 ? 1.0 : 0.3;
#endif
`;
const FRAG_AO = /* glsl */ `
float kOcc = clamp(kAO, 0.0, 1.0);
// The road hides the sky from the foot of each tyre and from the underside.
if (kTyre) kOcc *= mix(0.4, 1.0, smoothstep(0.0, 0.16, vKN.w));
else if (kBody) kOcc *= mix(0.6, 1.0, smoothstep(0.08, 0.24, vKPos.y));
#if NUM_DIR_LIGHTS > 0
if (kTrans > 0.0) {
  // Sun passing through sailcloth.
  float back = saturate(-dot(geometryNormal, directionalLights[0].direction));
  reflectedLight.directDiffuse += directionalLights[0].color * kC * back * 0.22 * kTrans;
}
#endif
`;

const GLASS = /* glsl */ `
int gP = int(vKId.y + 0.5);
diffuseColor.rgb = vKCol.rgb; roughnessFactor = vKSrf.x; metalnessFactor = vKSrf.y;
if (gP == 29) {
  float r = length(vKUv.xy);
  // Coverage follows spoke density; dark gaps and a shadowed hub recess keep structure.
  float dens = clamp(0.3 / max(r, 0.3), 0.0, 1.0);
  float ring = 0.5 + 0.5 * sin(r * 26.0);
  float cover = smoothstep(0.36, 0.42, r) * (1.0 - smoothstep(0.9, 0.98, r));
  float lit = mix(0.25, 0.7, dens * dens) * (0.8 + 0.2 * ring) * mix(0.55, 1.0, smoothstep(0.4, 0.9, r));
  diffuseColor.a = vKLit.z * cover * vKSrf.w * (0.55 + 0.4 * dens);
  diffuseColor.rgb *= lit;
} else {
  float f = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 4.0);
  diffuseColor.a = clamp(vKSrf.w + f * 0.8, 0.0, 1.0);
}
`;

type Tier = 'hero' | 'hi' | 'mid' | 'glass';
interface Tex { kDetail: THREE.IUniform; kDecal: THREE.IUniform }
let tex: Tex | null = null, heroTex: Tex | null = null;
const cache = new WeakMap<object, Map<string, THREE.MeshStandardMaterial>>();
const NO_SVC = {};

function compile(t: Tier) {
  return (sh: THREE.WebGLProgramParametersWithUniforms) => {
    sh.vertexShader = injectChunk(injectChunk(sh.vertexShader, 'skinning_pars_vertex', VERT_PARS), 'begin_vertex', VERT);
    const def = t === 'hero' ? '#define KART_HI\n#define KART_HERO\n' : t === 'hi' ? '#define KART_HI\n' : t === 'mid' ? '#define KART_MID\n' : '';
    let f = injectChunk(sh.fragmentShader, 'common', def + FRAG_PARS);
    if (t === 'glass') f = injectChunk(f, 'metalnessmap_fragment', GLASS);
    else {
      f = injectChunk(f, 'normal_fragment_begin', FRAG_SURF + FRAG_EMIT, 'before');
      f = injectChunk(f, 'normal_fragment_maps', FRAG_N);
      f = injectChunk(f, 'clearcoat_normal_fragment_maps', FRAG_CC);
      f = injectChunk(f, 'lights_physical_fragment', FRAG_MAT);
      f = injectChunk(f, 'lights_fragment_begin', FRAG_AO, 'before');
    }
    sh.fragmentShader = f;
  };
}

/** Shared material for a LOD tier. Never mutate it. `compileOnly` skips the hero textures, for compiling its shader. */
export function kartMaterial(tier: Tier, svc?: MaterialService, compileOnly = false): THREE.MeshStandardMaterial {
  tex ??= { kDetail: { value: fixed(makeDetailTexture(), 'kart kit') }, kDecal: { value: fixed(makeDecalTexture(), 'kart kit') } };
  const bare = compileOnly && tier === 'hero' && !heroTex, key = bare ? 'hero-bare' : tier;
  if (tier === 'hero' && !bare) heroTex ??= { kDetail: { value: fixed(makeDetailTexture(512, true), 'kart kit') }, kDecal: tex.kDecal };
  let m0 = cache.get(svc ?? NO_SVC);
  if (!m0) cache.set(svc ?? NO_SVC, (m0 = new Map()));
  let m = m0.get(key);
  if (m) return m;
  if (tier === 'hi' || tier === 'hero') m = new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.03 });
  else if (tier === 'glass') m = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  else m = new THREE.MeshStandardMaterial();
  m.name = `kart-${tier}`;
  patchMaterial(m, { id: `kart-uber-${tier}`, order: -10, uniforms: { ...(tier === 'hero' && !bare ? heroTex : tex) }, apply: compile(tier) });
  m = adoptMaterial(m, svc, { wettable: tier === 'glass' ? 0 : 1 });
  if (tier !== 'glass') m = physical(m, { ao: 'kOcc', rubber: 'float(kTyre)', wear: 'kCh > 0 || kP == 12 || kP == 26 ? 0.0 : kP == 20 || kP == 21 ? 0.4 : 1.0', paint: 'float(kPaint && kCoat > 0.1)', hints: true });
  m = shadeAware(m);
  if (tier === 'mid') capLights(m);
  m0.set(key, m);
  return m;
}
