/**
 * Kilo's single uber material. Colour, AO, roughness, metalness and a surface mode arrive per
 * vertex. Animated state (visor expression, lamps) rides in two unbound bones of each
 * instance's skeleton, so every Kilo shares one material and one program.
 */
import * as THREE from 'three';
import type { MaterialService } from '../../../core/world-types';
import { adoptMaterial, injectChunk, patchMaterial } from '../../core/renderBridge';
import { PHYSICAL_PARS, physical } from '../../core/physical';
import { shadeAwareDriver } from '../../core/inShade';
import { makeDetail } from './detail';
import { fixed } from '../../../perf/mem/vehicles/fixed';

const VERT_PARS = /* glsl */ `
attribute vec4 kCol; attribute vec4 kSrf; attribute vec2 kDec;
varying vec4 vKCol; varying vec4 vKSrf; varying vec3 vKPos;
varying vec3 vKNrm; varying vec2 vKDec; varying vec4 vKE0; varying vec4 vKE1; varying vec4 vKE2;
`;

const VERT = /* glsl */ `
vKCol = vec4(kCol.rgb * kCol.rgb * (kCol.rgb * 0.3 + 0.7), kCol.a);
vKSrf = kSrf; vKDec = kDec; vKNrm = normal;
vKE0 = vec4(0.0); vKE1 = vec4(0.0); vKE2 = vec4(0.0);
float kMode = floor(kSrf.a * 255.0 + 0.5);
#ifdef USE_SKINNING
if (kMode > 2.5 && kMode < 4.5) {
  if (kMode < 3.5) {
    vKE0 = boneMatZ[2];
    vKE1 = boneMatW[0];
    vKE2 = boneMatW[1];
  } else {
    int ch = int(kSrf.b * 255.0 + 0.5);
    vec4 l0 = boneMatZ[1];
    float l1 = boneMatZ[0].w;
    vKE0.x = ch == 0 ? l0.x : ch == 1 ? l0.y : ch == 2 ? l0.z : ch == 3 ? l0.w : l1;
  }
}
#endif
vKPos = position;
`;

const FRAG_PARS = /* glsl */ `${PHYSICAL_PARS}
uniform sampler2D kDetail;
varying vec4 vKCol; varying vec4 vKSrf; varying vec3 vKPos;
varying vec3 vKNrm; varying vec2 vKDec; varying vec4 vKE0; varying vec4 vKE1; varying vec4 vKE2;

float kSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
float kBox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
const vec3 LIME = vec3(0.30, 0.52, 0.03);
float kFill(float d, float aa) { return 1.0 - smoothstep(-aa, aa, d); }

/** Race number "40" as heavy industrial numerals; units are metres. */
float kForty(vec2 p) {
  p.x -= p.y * 0.16;
  vec2 a = p - vec2(-0.026, 0.0);
  float w = 0.0058, h = 0.031;
  float four = min(min(kBox(a - vec2(0.009, 0.0), vec2(w, h), 0.001), kBox(a - vec2(-0.001, -0.011), vec2(0.021, w), 0.001)),
    kSeg(a, vec2(-0.016, -0.009), vec2(0.007, 0.025)) - w * 0.95);
  vec2 b = p - vec2(0.028, 0.0);
  float zero = abs(kBox(b, vec2(0.0135, h - w), 0.011)) - w;
  return min(four, zero);
}

/** One light bar in mirrored visor space (+x outward). */
float kBar(vec2 p) {
  p -= vKE1.xy;
  float c = cos(vKE2.x), s = sin(vKE2.x);
  p = vec2(c * p.x + s * p.y, c * p.y - s * p.x);
  float hw = vKE1.z, hh = vKE1.w;
  float u = clamp(p.x / hw, -1.3, 1.3);
  p.y += vKE2.y * (u * u - 0.35) * 0.02;
  hh *= 1.0 - 0.25 * u * u * step(0.3, abs(vKE2.y));
  float seg = floor((p.x + hw) / (hw * 0.5));
  p.y += vKE0.x * (fract(sin(seg * 12.9898 + vKE2.w * 78.233) * 4375.85) - 0.5) * 0.012;
  return kBox(p, vec2(hw, hh), hh * 0.8);
}
`;

const FRAG_SURF = /* glsl */ `
int kMode = int(vKSrf.a * 255.0 + 0.5);
vec3 kC = vKCol.rgb; float kAO = vKCol.a;
float kR = vKSrf.x, kM = vKSrf.y, kW = vKSrf.z;
vec3 kE = vec3(0.0); float kH = 0.0;
vec3 kAn = abs(normalize(vKNrm));
vec3 kWt = pow(kAn, vec3(6.0)); kWt /= (kWt.x + kWt.y + kWt.z);
vec3 kS = vKPos * 3.0;
// Triplanar detail keeps curved shells free of seams.
vec4 kTx = texture2D(kDetail, kS.zy), kTy = texture2D(kDetail, kS.xz + 0.31), kTz = texture2D(kDetail, kS.xy + 0.67);
vec4 kT = kTx * kWt.x + kTy * kWt.y + kTz * kWt.z;
float kMac = 0.5 + 0.25 * sin(dot(vKPos, vec3(13.1, 9.7, 11.3)) + kT.g * 3.0) + 0.2 * sin(dot(vKPos, vec3(-7.3, 17.9, 8.1)));
float kAA = max(length(fwidth(vKDec)), 1e-5) * 0.8;
float kFar = smoothstep(0.0012, 0.004, length(fwidth(vKPos.xyz)));
vec2 kP = vKDec;

if (kMode == 3) {
  // Smoked glass over a recessed LED matrix.
  kR = 0.05 + (kMac - 0.5) * 0.05; kM = 0.0; kW = 0.0;
  vec3 V = normalize(vViewPosition), Nw = normalize(vNormal);
  vec3 dp1 = dFdx(-vViewPosition), dp2 = dFdy(-vViewPosition);
  vec2 du1 = dFdx(vKDec), du2 = dFdy(vKDec);
  vec3 t1 = cross(dp2, Nw), t2 = cross(Nw, dp1);
  vec3 T = t1 * du1.x + t2 * du2.x, Bt = t1 * du1.y + t2 * du2.y;
  float im = inversesqrt(max(max(dot(T, T), dot(Bt, Bt)), 1e-30));
  vec2 par = vec2(dot(V, T * im), dot(V, Bt * im)) * 0.010;
  vec2 q = vKDec - par;
  q.x -= vKE0.y;
  float sg = q.x < 0.0 ? -1.0 : 1.0;
  vec2 m = vec2(abs(q.x), q.y + sg * vKE0.z);
  float d = kBar(m);
  vec2 cell = fract(q / 0.0042) - 0.5;
  float led = mix(0.55 + 0.75 * smoothstep(0.5, 0.2, length(cell)), 1.0, smoothstep(0.0008, 0.002, kAA));
  float core = kFill(d, max(kAA, 0.0008));
  float hot = kFill(d + 0.0035, 0.003);
  float glow = exp(-max(d, 0.0) * 150.0);
  vec3 amber = mix(vec3(1.0, 0.36, 0.03), vec3(1.0, 0.12, 0.02), vKE0.w);
  kE = (mix(amber, vec3(1.0, 0.58, 0.16), hot * 0.45) * core * led * 3.6 + amber * glow * 0.4 * (0.6 + 0.4 * led)) * vKE2.z;
  kE += vec3(0.010, 0.006, 0.003) * led * (1.0 - core);
  kE *= smoothstep(0.05, 0.036, abs(vKDec.y));
  kC = vec3(0.008, 0.008, 0.009);
} else if (kMode == 4) {
  float r = length(kP);
  float lens = 0.75 + 0.25 * sin(kP.x * 40.0) * (1.0 - kFar);
  kE = vec3(1.0, 0.40, 0.04) * (vKE0.x * 6.0 * (1.3 - 0.6 * r * r) * lens + 0.05);
  kC *= 0.8 + 0.3 * lens;
} else if (kMode == 5 || kMode == 6) {
  // laid wire rope
  float h;
  if (kMode == 5) {
    float tt = fract((kP.y + 0.1) / (0.2 / 12.0));
    float strand = sin((tt + kP.x * (64.0 / 0.65345)) * 6.2831853) * (1.0 - smoothstep(0.0006, 0.0016, kAA));
    h = sqrt(max(0.0, 1.0 - pow(tt * 2.0 - 1.0, 2.0)));
    h = mix(h * 0.85 + 0.15 * strand * h, 0.3 + h * 0.5, kFar * 0.6);
  } else {
    float rad = kW * 255.0 / 10000.0;
    float a = kP.x * 6.0, b = kP.y / (rad * 1.6);
    float s1 = sin((a + b) * 6.2831853), s2 = sin((a - b) * 6.2831853);
    float over = step(0.0, sin((a + b) * 3.14159) * sin((a - b) * 3.14159));
    h = mix(0.5 + 0.4 * mix(s1, s2, over), 0.5, kFar);
  }
  kH = h * 0.0016;
  kC *= 0.55 + 0.6 * h; kR += (0.5 - h) * 0.25 + (kMac - 0.5) * 0.3;
  kAO *= 0.6 + 0.4 * h;
} else if (kMode == 9) {
  kC *= 0.8 + 0.5 * kT.a + 0.6 * max(kMac - 0.55, 0.0);
  kR += (kT.g - 0.5) * 0.25 - kT.b * 0.1; kH = (kT.a - 0.5) * 0.0005;
} else if (kMode == 8) {
  float brush = 0.5 + 0.5 * sin(vKPos.y * 2400.0 + kT.g * 20.0) * (1.0 - kFar);
  kR += (brush - 0.5) * 0.12 * (0.3 + kR * 2.0) + (kMac - 0.5) * 0.22;
  kC *= 0.85 + 0.3 * kMac + kW * 0.25;
} else {
  // enamel over primer and steel
  {
    if (kMode == 1) {
      // Chevrons on the outer, front and rear faces of each pauldron, laid out in bind space.
      vec3 c = vec3(abs(vKPos.x), vKPos.yz) - vec3(0.265, 0.822, 0.18);
      bool flank = abs(vKNrm.x) > abs(vKNrm.z);
      vec2 f = flank ? vec2(c.z, c.y) : vec2(c.x - 0.004, c.y);
      float ext = flank ? 0.085 : 0.058;
      float y = f.y - abs(f.x) * 0.8 + ext * 0.42;
      float band = max(abs(abs(y) - 0.021) - 0.0125, abs(f.x) - ext);
      float aa = max(length(fwidth(vKPos)) * 0.7, 1e-4);
      float keep = (abs(vKNrm.y) < 0.62 && (!flank || c.x > 0.0)) ? 1.0 : 0.0;
      kC = mix(kC, LIME, kFill(band, aa) * keep);
    } else if (kMode == 2) {
      float d = kForty(kP);
      float edge = abs(kBox(kP, vec2(0.071, 0.046), 0.01)) - 0.0014;
      float stripe = kBox(kP - vec2(0.0, -0.041), vec2(0.05, 0.0022), 0.0);
      kC = mix(kC, LIME, kFill(stripe, kAA));
      float ink = kFill(d, kAA) * (1.0 - smoothstep(0.8, 0.86, kT.r + kT.b * 0.25));
      kC = mix(kC, vec3(0.018, 0.02, 0.024), ink);
      kC *= 1.0 - 0.35 * kFill(edge, kAA) * (1.0 - kFar);
      kW = max(kW, smoothstep(-0.012, 0.0, kBox(kP, vec2(0.075, 0.05), 0.012)) * 0.7);
    } else if (kMode == 7) {
      float inside = kFill(kBox(kP, vec2(0.058, 0.03), 0.006), kAA);
      float slat = fract(kP.y / 0.012);
      float slot = inside * mix(smoothstep(0.35, 0.5, slat) * smoothstep(1.0, 0.85, slat), 0.45, kFar);
      kC *= 1.0 - slot * 0.9; kAO *= 1.0 - slot * 0.7; kR = mix(kR, 0.8, slot); kM *= 1.0 - slot;
      kH = -slot * 0.0015;
    } else if (kMode == 10) {
      float ch = kW * 255.0;
      kW = 0.0;
      if (ch > 1.5) {
        // lightening holes in the drum flange
        float an = atan(kP.y, kP.x); float sec = 6.2831853 / 8.0;
        an = mod(an, sec) - sec * 0.5; float rr = length(kP);
        float hole = kFill(length(vec2(cos(an), sin(an)) * rr - vec2(0.07, 0.0)) - 0.008, kAA);
        kC *= 1.0 - hole * 0.92; kAO *= 1.0 - hole * 0.8; kH = -hole * 0.002;
      } else {
        float sd = kBox(kP, vec2(0.024, 0.048), 0.008);
        float seam = kFill(abs(sd) - 0.0009, kAA) * (1.0 - kFar);
        vec2 cp = abs(kP) - vec2(0.016, 0.04);
        float rivet = kFill(length(cp) - 0.0028, kAA);
        kC *= (1.0 - seam * 0.75); kAO *= 1.0 - seam * 0.5;
        kC = mix(kC * (sd < 0.0 ? 0.9 : 1.0), vec3(0.2), rivet); kM = mix(kM, 1.0, rivet);
        kH = -seam * 0.001 + rivet * 0.0012;
        kW = (1.0 - smoothstep(0.0, 0.006, abs(sd))) * 0.4;
      }
    }
  }
  // chipped enamel: thresholded chip field biased toward exposed convex edges
  float edgeW = smoothstep(0.1, 0.9, kW);
  float gate = smoothstep(0.35, 0.75, kMac);
  float chipF = kT.r + edgeW * 0.17 + gate * 0.07 + kT.b * 0.12 * edgeW;
  float lim = 0.97;
  float caa = mix(0.012, 0.08, kFar);
  float primer = smoothstep(lim - 0.025 - caa, lim - 0.025 + caa, chipF) * mix(1.0, 0.5, kFar);
  float bare = smoothstep(lim - caa, lim + caa, chipF) * mix(1.0, 0.5, kFar);
  kC *= 0.93 + 0.14 * kMac;
  kR += (kT.g - 0.5) * 0.22 + kT.b * 0.15 - 0.03;
  kC = mix(kC, vec3(0.13, 0.11, 0.10), primer * 0.7);
  kC = mix(kC, vec3(0.52, 0.52, 0.53), bare);
  kM = mix(kM, 1.0, bare); kR = mix(mix(kR, 0.6, primer), 0.32, bare);
  kH += -primer * 0.0004 + (kT.a - 0.5) * 0.00018 * (1.0 - kFar);
}
if (kMode != 3 && kMode != 4) {
  // grime settles in occluded recesses and low on the body
  float low = smoothstep(0.75, 0.3, vKPos.y);
  float dirt = clamp((0.8 - kAO) * 0.9 + low * 0.15 + (kMac - 0.6) * 0.4 + (kT.g - 0.55) * 0.4 - 0.05, 0.0, 0.55);
  if (kMode == 8) dirt *= 0.6;
  kC = mix(kC, vec3(0.07, 0.058, 0.045), dirt * 0.55);
  kR = mix(kR, 0.75, dirt * 0.7); kM *= 1.0 - dirt * 0.6;
}
diffuseColor.rgb = mix(rlPigment(kC, 0.95, 0.7), kC, step(0.5, kM));
roughnessFactor = clamp(kR, 0.04, 1.0); metalnessFactor = kM;
#ifdef SR_SHARED
// stay readable as scene exposure adapts at night
kE /= srBound && srExposure > 1.0 ? pow(srExposure, 0.85) : 1.0;
#endif
#ifdef SR_LIT
srPorosity = 0.1; srPuddleMask = 0.0;
if (kMode == 3) srWetMask = 0.4;
#endif
`;

const FRAG_NRM = /* glsl */ `
{
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
  float det = dot(sx, r1) * faceDirection;
  vec3 g = sign(det) * (dFdx(kH) * r1 + dFdy(kH) * r2);
  normal = normalize(abs(det) * normal - g);
}
`;


let shared: THREE.MeshStandardMaterial | null = null;

export function kiloMaterial(svc?: MaterialService): THREE.MeshStandardMaterial {
  if (!shared) {
    const tex = fixed(makeDetail(), 'kilo');
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0 });
    m.name = 'kilo-uber';
    patchMaterial(m, {
      id: 'kilo-uber-1', order: -10, uniforms: { kDetail: { value: tex } },
      apply(sh) {
        sh.vertexShader = injectChunk(injectChunk(sh.vertexShader, 'skinning_pars_vertex', VERT_PARS), 'skinnormal_vertex', VERT, 'before');
        let f = sh.fragmentShader;
        f = injectChunk(f, 'common', FRAG_PARS);
        f = injectChunk(f, 'metalnessmap_fragment', FRAG_SURF);
        f = injectChunk(f, 'normal_fragment_maps', FRAG_NRM);
        f = injectChunk(f, 'emissivemap_fragment', 'totalEmissiveRadiance += kE;');
        sh.fragmentShader = f;
      },
    });
    shared = m;
  }
  return shadeAwareDriver(physical(adoptMaterial(shared, svc), { ao: 'kAO', driver: true }));
}
