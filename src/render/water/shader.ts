import { LX_WATER_PARS, lxWater } from '../longexp/water';
import { MAX_CUTS } from './cuts';
import { FIELD_GLSL } from './field';
import { MAX_HULLS } from './hulls';

export const MAX_LAYERS = 4;

const PARS = /* glsl */ `
${FIELD_GLSL}
uniform sampler2D uWWaves;
uniform sampler2D uWRefl;
uniform sampler2D uWWake;
uniform sampler2D uWField;
uniform mat4 uWReflMat;
uniform mat4 uWPrevMat;
uniform vec4 uWHist;       // x weight of the previous update, y 1 when the atlas has a history row
uniform vec4 uWReflInfo;   // x enabled, yz projection scale (uv per tan), w mirror level
uniform vec4 uWWakeRect;
uniform vec4 uWFieldRect;  // origin xz, 1/span, flags: 1 on, 2 has flow
uniform vec4 uWLevels;     // x field level, y wake level, z hull count, w cut count
uniform vec4 uWHullA[${MAX_HULLS}]; // centre xz, forward xz
uniform vec4 uWHullB[${MAX_HULLS}]; // half length, half width, speed, wake strength
uniform vec4 uWCutA[${MAX_CUTS}];  // centre xz, axis xz
uniform vec4 uWCutB[${MAX_CUTS}];  // half extents
uniform vec4 uWSkyA;       // fallback zenith
uniform vec4 uWSkyB;       // fallback horizon
uniform vec4 uWLayer[${MAX_LAYERS}];   // cos, sin of rotation; 1/scale; weight
uniform vec4 uWScroll[${MAX_LAYERS / 2}]; // uv scroll offsets
uniform vec4 uWGust;       // xy macro scroll, z rms slope, w time
uniform vec4 uWBodyA;      // scatter rgb, roughness
uniform vec4 uWBodyB;      // clarity, shore foam, flow xz

vec3 wSlopeN;
float wVar;
vec2 wCoarse;
float wGlintCap;
vec3 wEnvRad;
vec3 wSunD;
vec3 wSunS;
vec3 wSkyD;
float wLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 wAtlasRow(vec2 uv, float half_, float row, float lod) {
  uv = clamp(uv, vec2(0.01, 0.006), vec2(0.99, 0.994));
  float y = uWHist.y > 0.5 ? (uv.y + row) * 0.5 : uv.y;
  return textureLod(uWRefl, vec2((uv.x + half_) * 0.5, y), lod).rgb;
}
vec2 wShift;
vec3 wAtlas(vec2 uv, float half_, float lod) {
  vec3 c = wAtlasRow(uv, half_, 0.0, lod);
  if (uWHist.x > 0.0) c = mix(c, wAtlasRow(uv + wShift, half_, 1.0, lod), uWHist.x);
  return c;
}

float wSq(float v) { return v * v; }
vec2 wHash2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
vec4 wField(vec2 uv, float tile) {
  uv = clamp(uv, 0.5 / WF_N, 1.0 - 0.5 / WF_N);
  return textureLod(uWField, vec2(uv.x, (uv.y + tile) / 3.0), 0.0);
}

// Sample one rotated layer. Returns slope in world xz and the unresolved variance in z.
vec4 wLayer(vec2 p, vec4 L, vec2 scroll, vec2 gx, vec2 gy) {
  mat2 R = mat2(L.x, L.y, -L.y, L.x);
  vec2 uv = R * p * L.z;
  vec4 t = textureGrad(uWWaves, uv - scroll, R * gx * L.z, R * gy * L.z);
  float lost = max(t.z - dot(t.xy, t.xy), 0.0);
  return vec4(t.xy * R, lost, t.w);
}

vec2 wRain(vec2 p, float t, float amount) {
  vec2 cell = floor(p), f = fract(p) - 0.5;
  vec2 h = wHash2(cell);
  float ph = t * 1.3 + h.x * 7.0;
  float cyc = floor(ph), a = fract(ph);
  vec2 h2 = wHash2(cell + cyc * 0.731);
  if (fract(h2.x * 13.7 + h.y) > amount) return vec2(0.0);
  vec2 d = f - (h2 - 0.5) * 0.4;
  float r = length(d);
  float x = r - a * 0.28;
  float e = exp(-x * x * 90.0) * (1.0 - a);
  return d / max(r, 1e-3) * sin(x * 45.0) * e * 0.7;
}

vec3 wSky(vec3 d) {
  float up = clamp(d.y, 0.0, 1.0);
  return mix(uWSkyB.rgb, uWSkyA.rgb, pow(up, 0.45));
}

// Rough-surface Fresnel for water (after Bruneton et al. 2010).
float wFresnel(float c, float sigma) {
  c = clamp(c, 0.0, 1.0);
  return 0.02 + 0.98 * pow(1.0 - c, 5.0 * exp(-2.69 * sigma)) / (1.0 + 22.7 * pow(sigma, 1.5));
}

void wDirect(in IncidentLight l, in vec3 gp, in vec3 gn, in vec3 gv, in vec3 gc, in PhysicalMaterial m, inout ReflectedLight o) {
  // Diffused light entering the water column.
  wSunD += l.color * saturate(dot(gn, l.direction)) * RECIPROCAL_PI;
  vec3 L = transpose(mat3(viewMatrix)) * l.direction;
  vec3 V = transpose(mat3(viewMatrix)) * gv;
  if (L.y <= 0.0 || l.color.r + l.color.g + l.color.b <= 0.0) return;
  vec3 H = normalize(L + V);
  float nh = saturate(dot(wSlopeN, H));
  float a2 = max(wVar, 0.0012);
  float dd = nh * nh * (a2 - 1.0) + 1.0;
  // Blend in a wider lobe so the glare path has a soft shoulder.
  float b2 = a2 * 4.0 + 0.004, de = nh * nh * (b2 - 1.0) + 1.0;
  float D = 0.75 * a2 / (PI * dd * dd) + 0.25 * b2 / (PI * de * de);
  float nv = max(V.y, 0.04), nl = max(L.y, 0.04);
  // Smith height-correlated visibility.
  float vis = 0.5 / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2));
  float F = 0.02 + 0.98 * pow(1.0 - saturate(dot(V, H)), 5.0);
  vec3 s = l.color * (D * vis * F * L.y);
  float lum = max(max(s.r, s.g), s.b);
  // Soft shoulder keeps sub-pixel glints from flickering through bloom.
  wSunS += s / (1.0 + lum / wGlintCap);
}
void wIndirectDiffuse(in vec3 irr, in vec3 gp, in vec3 gn, in vec3 gv, in vec3 gc, in PhysicalMaterial m, inout ReflectedLight o) {
  wSkyD += irr * RECIPROCAL_PI;
}
void wIndirectSpecular(in vec3 rad, in vec3 cr, in vec3 gp, in vec3 gn, in vec3 gv, in vec3 gc, in PhysicalMaterial m, inout ReflectedLight o) {
  wEnvRad += rad;
}
#undef RE_Direct
#undef RE_IndirectDiffuse
#undef RE_IndirectSpecular
#define RE_Direct wDirect
#define RE_IndirectDiffuse wIndirectDiffuse
#define RE_IndirectSpecular wIndirectSpecular
`;

const SETUP = /* glsl */ `
vec3 wPos = transpose(mat3(viewMatrix)) * (-vViewPosition - viewMatrix[3].xyz);
vec3 wToCam = cameraPosition - wPos;
float wDist = length(wToCam);
vec3 wV = wToCam / max(wDist, 1e-4);
vec2 wP = wPos.xz;
vec2 wGx = dFdx(wP), wGy = dFdy(wP);
float wFoot = max(length(wGx), length(wGy));
float wT = uWGust.w;
#ifdef W_SHEET
for (int i = 0; i < ${MAX_CUTS}; i++) {
  if (float(i) >= uWLevels.w) break;
  vec2 d = wP - uWCutA[i].xy, ax = uWCutA[i].zw;
  vec2 q = abs(vec2(dot(d, ax), dot(d, vec2(-ax.y, ax.x))));
  if (q.x < uWCutB[i].x && q.y < uWCutB[i].y) discard;
}
#endif

vec3 wScatter = uWBodyA.rgb;
float wRough = uWBodyA.w, wClarity = uWBodyB.x, wShoreFoam = uWBodyB.y;
vec2 wFlow = uWBodyB.zw;
float wShore = WF_MAX_DIST;
if (uWFieldRect.w > 0.5 && abs(wPos.y - uWLevels.x) < 0.75) {
  vec2 fuv = (wP - uWFieldRect.xy) * uWFieldRect.z;
  vec2 fe = min(fuv, 1.0 - fuv);
  float fw = smoothstep(0.0, 0.08, min(fe.x, fe.y));
  if (fw > 0.0) {
    vec4 fa = wField(fuv, 0.0), fb = wField(fuv, 1.0);
    float fs = mix(WF_MIN_DIST, WF_MAX_DIST, fa.x);
    // Well inland the mapped shore no longer matches what is drawn.
    fs = mix(fs, WF_MAX_DIST, smoothstep(6.0, 12.0, -fs));
    wShore = mix(wShore, fs, fw);
    wRough = mix(wRough, fa.y * 2.0, fw);
    wClarity = mix(wClarity, fa.z, fw);
    wShoreFoam = mix(wShoreFoam, fa.w, fw);
    wScatter = mix(wScatter, fb.rgb * WF_SCATTER, fw);
    vec2 ff = uWFieldRect.w > 1.5 ? (wField(fuv, 2.0).xy * 2.0 - 1.0) * WF_FLOW : vec2(0.0);
    wFlow = mix(wFlow, ff, fw);
  }
}

// --- interaction ---
vec4 wWake = vec4(0.0);
float wInWake = 0.0;
float wContact = 0.0, wHullNear = 0.0;
if (abs(wPos.y - uWLevels.y) < 0.75) {
  if (uWWakeRect.w > 0.0) {
    vec2 wuv = (wP - uWWakeRect.xy) * uWWakeRect.z;
    vec2 we = min(wuv, 1.0 - wuv);
    wInWake = smoothstep(0.0, 0.15, min(we.x, we.y));
    if (wInWake > 0.0) wWake = textureGrad(uWWake, wuv, wGx * uWWakeRect.z, wGy * uWWakeRect.z) * wInWake;
  }
  for (int i = 0; i < ${MAX_HULLS}; i++) {
    if (float(i) >= uWLevels.z) break;
    vec4 A = uWHullA[i], B = uWHullB[i];
    vec2 d = wP - A.xy;
    float reach = B.x + 60.0;
    if (dot(d, d) > reach * reach) continue;
    float f = dot(d, A.zw);
    vec2 R = vec2(-A.w, A.z);
    float l = dot(d, R);
    // Rounded hull footprint.
    vec2 q = abs(vec2(f, l)) - B.xy * vec2(0.92, 0.85) + B.y * 0.5;
    float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - B.y * 0.5;
    float soft = 0.5 + B.y * 0.6;
    wContact = max(wContact, 1.0 - smoothstep(-0.2, soft * 1.6 + wFoot, sd));
    // The mirrored hull lies between hull and eye.
    vec2 toEye = wV.xz / max(length(wV.xz), 1e-3);
    float ext = (0.6 + B.y * 0.9) / max(wV.y, 0.1);
    float t = clamp(dot(d, toEye), 0.0, min(ext, 30.0));
    vec2 d2 = d - toEye * t;
    vec2 q2 = abs(vec2(dot(d2, A.zw), dot(d2, R))) - B.xy;
    wHullNear = max(wHullNear, (1.0 - smoothstep(-0.5, 1.0 + t * 0.15, length(max(q2, 0.0)) + min(max(q2.x, q2.y), 0.0))) * (1.0 - smoothstep(0.55, 1.0, t / max(min(ext, 30.0), 0.1))));
    // Faint straight wake beyond the wake window.
    float behind = -f - B.x * 0.8;
    if (wInWake < 1.0 && B.w > 0.02 && behind > -B.x && behind < 60.0) {
      float b = max(behind, 0.0);
      float k = B.w * (1.0 - wInWake) * (1.0 - smoothstep(10.0, 60.0, b)) * smoothstep(-B.x, 0.0, behind);
      float arm = B.y + (behind + B.x) * 0.3;
      float aw = max(1.0 + b * 0.08, wFoot);
      float xa = (abs(l) - arm) / aw;
      float e = exp(-xa * xa);
      wWake.xy += R * sign(l) * (-xa * e) * 0.3 * k;
      wWake.a += (1.0 - smoothstep(B.y * 0.4, B.y + b * 0.06 + wFoot, abs(l))) * k * step(0.0, behind) * 0.8;
    }
  }
}
float wChurn = saturate(wWake.a);

// --- cat's paws and large-scale breakup ---
vec2 wG1 = mat2(1.0, 0.0, 0.0, 0.6) * wP / 900.0 - uWGust.xy * 0.25;
float wMacro = 0.5 + 0.4 * textureLod(uWWaves, wG1, 3.5).x;
vec2 wG2 = mat2(0.6, 0.8, -0.8, 0.6) * wP / 310.0 - uWGust.xy * 0.9;
float wMacro2 = 0.5 + 0.4 * textureLod(uWWaves, wG2, 3.5).y;
float wGustN = (wMacro - 0.5) * 2.6 + (wMacro2 - 0.5) * 1.8;
float wGust = mix(0.55, 1.5, smoothstep(-0.6, 0.7, wGustN));
// Calm strip in the lee of quays.
wGust *= mix(0.65, 1.0, smoothstep(0.0, 12.0, wShore));

float wAmp = uWGust.z * wRough * wGust;
vec2 wSc[${MAX_LAYERS}];
wSc[0] = uWScroll[0].xy; wSc[1] = uWScroll[0].zw; wSc[2] = uWScroll[1].xy; wSc[3] = uWScroll[1].zw;

// Gentle current: two cross-faded advection phases on the finer layers.
float wFlowSp = length(wFlow);
const float W_FT = 8.0;
float wPh0 = fract(wT / W_FT), wPh1 = fract(wT / W_FT + 0.5);
float wFw = abs(wPh0 * 2.0 - 1.0);

vec2 wS = vec2(0.0);
wCoarse = vec2(0.0);
float wLost = 0.0;
float wN2 = 0.5;
for (int i = 0; i < W_LAYERS; i++) {
  vec4 L = uWLayer[i];
  // Bend the long crests so mid-distance rows lose their regularity.
  vec2 pp = wP + (vec2(wMacro, wMacro2) - 0.5) * (0.5 / L.z);
  vec4 t;
  if (i == 1 && wFlowSp > 0.03) {
    vec4 a = wLayer(pp - wFlow * (wPh0 - 0.5) * W_FT, L, wSc[i], wGx, wGy);
    vec4 b = wLayer(pp - wFlow * (wPh1 - 0.5) * W_FT + 17.3, L, wSc[i], wGx, wGy);
    float norm = inversesqrt(wSq(1.0 - wFw) + wSq(wFw));
    t = mix(a, b, wFw);
    t.xy *= norm;
  } else {
    t = wLayer(pp, L, wSc[i], wGx, wGy);
  }
  float w = L.w;
  // Trade energy between the two coarsest layers from patch to patch.
  if (i < 2) w *= mix(0.6, 1.35, smoothstep(0.3, 0.7, i == 0 ? wMacro2 : 1.0 - wMacro2));
  // Disturbed water in the wake damps the large chop and adds fine churn.
  w *= i < 2 ? 1.0 - 0.55 * wChurn : 1.0 + (wChurn * 2.0) / max(wAmp * 8.0, 0.6);
  wS += t.xy * w;
  if (i < 2) wCoarse += t.xy * w;
  wLost += t.z * w * w;
  if (i == W_LAYERS - 1) wN2 = t.w;
}
// Steeper near-field facets by day give distinct patches of sky in the foreground.
float wNearK = (1.0 - smoothstep(15.0, 90.0, wDist)) * (1.0 - smoothstep(0.05, 0.8, srNight));
wS *= wAmp * (1.0 + 0.3 * wNearK) * (1.0 - 0.6 * wHullNear);
wCoarse = wCoarse * wAmp * (1.0 - 0.45 * wHullNear) + wWake.xy;
// Hand sub-pixel energy over to roughness a little early to suppress sparkle.
float wRms2 = wLost * wAmp * wAmp + 0.0006 + 0.0004 * saturate(wDist / 400.0);
wRms2 += srRain * 0.004 + wChurn * 0.0015;
wS += wWake.xy * (1.0 - 0.7 * wHullNear);

if (srRain > 0.01) {
  float near = 1.0 - smoothstep(8.0, 28.0, wDist);
  if (near > 0.0) {
    vec2 rr = wRain(wP * 1.6, wT, min(1.0, srRain * 1.3)) + wRain(wP * 2.3 + 5.2, wT * 1.1 + 3.0, srRain);
    wS += rr * near;
  }
}
float wSl = length(wS);
if (wSl > 0.8) wS *= 0.8 / wSl;
wSlopeN = normalize(vec3(-wS.x, 1.0, -wS.y));
float wSigma = sqrt(wRms2);

// --- foam ---
float wFoamN = wN2;
float wFineFade = 1.0 - smoothstep(0.15, 1.2, wFoot);
float wShoreBand = 0.0;
if (wShore < 8.0) {
  float lap = 0.5 + 0.5 * sin(wT * 0.9 + wMacro2 * 30.0);
  float reach = mix(0.8, 5.0, wShoreFoam);
  wShoreBand = (1.0 - smoothstep(0.0, reach * (0.7 + 0.5 * lap), wShore)) * wShoreFoam * (0.6 + 0.6 * saturate(uWGust.z * 10.0));
}
float wFoamAmt = wWake.b + wShoreBand;
float wCaps = smoothstep(0.16, 0.3, uWGust.z * wRough) * smoothstep(0.1, 0.35, wSl) ;
wFoamAmt += wCaps * 0.6;
float wFoam = 0.0;
if (wFoamAmt > 0.02) {
  if (wFineFade > 0.0) {
    mat2 fr = mat2(0.8, -0.6, 0.6, 0.8);
    vec2 fp = fr * wP * 0.19;
    float n0 = textureGrad(uWWaves, fp + vec2(wT * 0.01, 0.0), fr * wGx * 0.19, fr * wGy * 0.19).w;
    wFoamN = mix(n0, wFoamN, 0.4);
  }
  // Soft, translucent coverage broken up by noise.
  float th = 0.66 - min(wFoamAmt, 1.1) * 0.36;
  float soft = smoothstep(th - 0.14, th + 0.2, wFoamN + wSl * 0.3 - 0.04) * saturate(wFoamAmt * 1.3);
  wFoam = mix(saturate(wFoamAmt) * 0.5, soft, wFineFade) * 0.8;
}

wVar = wRms2 + 0.001 + wFoam * 0.2;
wGlintCap = 4.0 / max(srExposure, 0.5);
wEnvRad = vec3(0.0); wSunD = vec3(0.0); wSunS = vec3(0.0); wSkyD = vec3(0.0);
float wNight = smoothstep(0.05, 0.8, srNight);
float wPlanarOn = (abs(wPos.y - uWReflInfo.w) < 0.75 && srSecondary < 0.5) ? uWReflInfo.x : 0.0;

normal = normalize(mat3(viewMatrix) * normalize(mix(vec3(0.0, 1.0, 0.0), wSlopeN, 0.35)));
material.roughness = clamp(sqrt(sqrt(wRms2)) * 0.8, 0.08, 0.3);
material.specularColor = material.specularColorBlended = vec3(0.02);
srWetMask = 0.0;
srPuddleMask = 0.0;
`;

const COMPOSE = /* glsl */ `
{
  vec3 wN = wSlopeN;
  // Keep facets facing the viewer, as visible facets must.
  float wAway = dot(wN.xz, -wV.xz);
  float wC = dot(wN, wV);
  if (wC < 0.02) { wN = normalize(wN + wV * (0.02 - wC) * 1.05); wC = max(dot(wN, wV), 0.02); }
  float wF = wFresnel(wC, wSigma * 0.7);

  vec3 wR = reflect(-wV, wN);
  wR.y = abs(wR.y);

  vec3 wRefl = vec3(0.0);
  // Sheltered river water is calmer and holds reflections in longer, narrower streaks.
  float wCalm = smoothstep(0.9, 0.62, wRough);
  float wPlanar = 0.0;
  if (wPlanarOn > 0.0) {
    vec2 fwd = -normalize(wV.xz + vec2(1e-5));
    vec2 side = vec2(-fwd.y, fwd.x);
    // After dark the coarser waves steer the lookup, so lights form continuous wiggles and not speckle.
    vec2 steer = mix(wN.xz, -wCoarse / sqrt(1.0 + dot(wCoarse, wCoarse)), 0.75 * wNight);
    float along = dot(steer, fwd), across = dot(steer, side);
    float el = max(wV.y, 0.01);
    // A tilt of theta moves the mirror ray by 2 theta vertically but only 2 theta sin(el) sideways.
    float near = mix(0.45, 1.0, saturate(wDist / 40.0));
    float kv = mix(1.0, 0.5, saturate(el * 2.0)) * mix(0.8, 1.2, wNight);
    // Nearby hulls mirror with little displacement.
    near *= 1.0 - 0.75 * wHullNear;
    vec2 off = vec2(across * 2.0 * max(el, 0.05) * mix(0.9, 0.6, wNight) * mix(1.0, 0.4, wCalm), -along * 2.0 * kv * mix(1.0, mix(1.3, 1.2, wNight), wCalm)) * uWReflInfo.yz * near;
    // Project a point along the mirrored ray, so a reflection reused from the previous frame
    // stays registered with the skyline while the camera moves.
    vec3 hit = wPos + vec3(-wV.x, wV.y, -wV.z) * mix(250.0, 2.0, wHullNear);
    vec4 pc = uWReflMat * vec4(hit, 1.0);
    vec2 uv = pc.xy / max(pc.w, 1e-4);
    vec4 pp = uWPrevMat * vec4(hit, 1.0);
    wShift = pp.xy / max(pp.w, 1e-4) - uv;
    vec2 suv = uv + off;
    // Far off, single-texel flecks turn to grain, so lean on the smear.
    float far = smoothstep(120.0, 500.0, wDist);
    float lod = clamp(wSigma * mix(18.0, 14.0, wNight) + far + 0.4 * wNight, 0.0, 2.5);
    vec3 sharp = wAtlas(suv, 0.0, lod);
    vec3 smear = wAtlas(uv + off * vec2(mix(0.6, 0.3, wNight), 0.55), 1.0, 0.0);
    float k = clamp(0.15 + wSigma * 7.0 + 0.3 * wCalm * (1.0 - wNight), 0.15, 0.8) * (1.0 - 0.7 * wHullNear);
    // After dark each facet flashes its own sample, over a faint continuous column.
    // Widen the transition where the slope changes fast across a pixel, to filter sub-pixel glints.
    float aa = 0.03 + min(wFoot * 0.15, 0.08);
    float fleck = smoothstep(0.03 - aa, 0.03 + aa * 1.3, -along);
    vec3 nightMix = mix(sharp * mix(0.3, 1.8, fleck), smear * mix(0.45, 1.8, fleck), mix(max(k * 0.7, 0.55), 0.8, far));
    // On the river, sparse flecks over thin columns with dark gaps between.
    if (wNight > 0.01) {
      float spark = smoothstep(0.03 - aa, 0.03 + aa, -along);
      // Local contrast across the columns splits an evenly floodlit front into separate streaks.
      float here = wLum(smear);
      float around = 0.25 * (wLum(wAtlas(uv + vec2(0.012, 0.0), 1.0, 1.5)) + wLum(wAtlas(uv - vec2(0.012, 0.0), 1.0, 1.5))
        + wLum(wAtlas(uv + vec2(0.03, 0.0), 1.0, 2.0)) + wLum(wAtlas(uv - vec2(0.03, 0.0), 1.0, 2.0)));
      float split = clamp(pow((here + 0.004) / (around + 0.004), 3.0) * 0.8, 0.3, 2.5);
      nightMix *= mix(1.0, clamp(split * 1.2, 0.6, 1.6), 0.8);
      nightMix = mix(nightMix, mix(sharp * mix(0.2, 2.0, spark), smear * mix(0.4, 1.5, spark), mix(0.4, 0.65, far)) * split, wCalm);
    }
    wRefl = mix(mix(sharp, smear, k), nightMix, wNight);
    wPlanar = wPlanarOn * step(0.0, pc.w);
  }
  if (wPlanar < 1.0) {
    vec3 fb = wEnvRad;
    if (dot(fb, fb) <= 0.0) fb = wSky(wR);
    // Distant shoreline stand-in low on the horizon so the fallback isn't a pure mirror of sky.
    float band = (1.0 - smoothstep(0.02, 0.12 + wSigma, wR.y)) * 0.45;
    vec3 cityGlow = vec3(0.035, 0.033, 0.03) * srNight * (0.4 + wMacro2 * 1.2);
    fb = mix(fb, fb * 0.35 + cityGlow, band);
    wRefl = mix(fb, wRefl, wPlanar);
  }
  // By day, multiple scattering and the turbid body mute blue sky in the reflection.
  float rl = wLum(wRefl);
  vec3 tint = wScatter / max(wLum(wScatter), 1e-4);
  vec3 dayR = mix(vec3(rl), wRefl, 0.6) * mix(vec3(1.0), tint, mix(0.2, 0.3, wCalm)) * (1.0 - 0.15 * wCalm);
  // After dusk, crush the dim sky and keep lights bright and saturated.
  float ex = max(srExposure, 0.5);
  float deep = smoothstep(0.55, 1.0, srNight);
  float lit = smoothstep(mix(0.2, 0.22 + 0.06 * wCalm, deep), mix(0.9, 0.85 + 0.15 * wCalm, deep), max(max(wRefl.r, wRefl.g), wRefl.b) * ex);
  // Gaps stay neutral; colour comes from the lights themselves.
  vec3 nightR = max(mix(vec3(rl), wRefl, mix(0.3, mix(0.8, 1.0 - 0.25 * wCalm, deep), lit)), 0.0) * mix(mix(0.7, 0.18, deep), mix(1.4, 3.8, deep), lit);
  // Roll off broad floodlit facades so they do not turn into a solid sheet.
  nightR /= 1.0 + deep * max(max(nightR.r, nightR.g), nightR.b) * ex / 6.0;
  wRefl = mix(mix(dayR, wRefl, wHullNear * 0.8), nightR, wNight);

  // Local city lights reach the water through the global hooks; scale them apart from sun and sky.
  vec3 wLocD = max(reflectedLight.directDiffuse, vec3(0.0));
  vec3 wLocI = max(reflectedLight.indirectDiffuse, vec3(0.0));
  vec3 wLocS = max(reflectedLight.directSpecular, vec3(0.0));
  vec3 wDir = wSunD + wLocD;
  vec3 wInd = wSkyD + wLocI;
  vec3 wLight = wDir + wInd;
  // Shallow margins pick up a warmer, lighter bottom tint.
  float wShallow = (1.0 - smoothstep(0.0, mix(6.0, 30.0, wClarity), wShore)) * wClarity;
  vec3 wAlb = mix(wScatter, wScatter * vec3(1.5, 1.5, 1.3) + vec3(0.006, 0.007, 0.003), wShallow * 0.8);
  wAlb *= 0.92 + 0.16 * wMacro;
  wAlb = mix(wAlb, vec3(wLum(wAlb)), wNight);
  // Aerated water scatters more and reads lighter and milkier.
  wAlb = mix(wAlb, wAlb * 1.8 + vec3(0.015, 0.022, 0.018) * (0.6 + wClarity), wChurn * saturate(wWake.b * 1.5 + 0.08));
  // Forward scatter through crests facing the sun.
  float back = pow(saturate(dot(wV.xz, -normalize(srLightDir.xz + 1e-4))), 4.0);
  float crest = saturate(dot(wN.xz, wV.xz) * 4.0) * back;
  vec3 bodyL = (wSunD * (1.0 + crest * 1.5) + wSkyD) * mix(1.0, 0.25, wNight) + vec3(wLum(wLocD)) * 0.12 + vec3(wLum(wLocI)) * 0.05;
  vec3 body = wAlb * bodyL * (1.0 - wF);
  // Facets leaning away from the eye partly mirror other waves.
  wRefl *= 1.0 - mix(0.7, 0.8, wNight) * smoothstep(-0.02, 0.1, wAway) * (1.0 - smoothstep(0.1, 0.5, wV.y)) * (1.0 - 0.7 * wHullNear);
  wF = mix(wF, min(wF * 1.3, 1.0), max(wNight, wCalm * 0.5));
  // Seen from above, the night bay stays dark.
  wF *= 1.0 - 0.7 * wNight * smoothstep(0.1, 0.3, wV.y);
  // Banks and buildings shade the river margins.
  float wBank = wCalm * (1.0 - wNight) * (1.0 - smoothstep(0.0, 14.0, wShore));
  body *= 1.0 - 0.35 * wBank;
  wF = mix(wF, max(wF, 0.55), wHullNear * 0.9);
  vec3 locS = wLocS * mix(1.0, 0.35, wPlanar);
  locS /= 1.0 + wLum(locS) * ex / 3.0;
  vec3 spec = wRefl * wF + (wSunS + locS) * (1.0 - wFoam);
  // Steep ripple faces catch extra light; keeps rings and wakes legible under flat skies.
  vec3 col = body + spec * (1.0 + clamp(dot(wWake.xy, wV.xz / max(length(wV.xz), 0.2)) * 1.1, -0.3, 0.5));
  col *= 1.0 - 0.45 * wContact;
  body *= 1.0 - 0.45 * wContact;
  // Foam: rough diffuse, slightly grey, held back after dark so it does not glow.
  vec3 fDir = wSunD + wLocD * 0.35, fInd = wSkyD + wLocI * 0.25;
  vec3 foamCol = vec3(0.58, 0.6, 0.57) * (fDir * (0.85 + clamp(dot(wN.xz, srLightDir.xz) * 2.5, -0.4, 0.6)) + fInd * (1.0 + clamp(wWake.x + wWake.y, -0.5, 0.5) * 0.6));
  foamCol = foamCol * mix(1.0, 0.65, wNight) + min(wRefl, vec3(1.0 / ex)) * 0.06 * srNight;
  foamCol = mix(foamCol, foamCol / (1.0 + wLum(foamCol) * ex / 0.8), wNight);
  outgoingLight = mix(col, foamCol, wFoam) + totalEmissiveRadiance;
  // Leave a faithful decomposition for later hooks (post AO reads these).
  float wLit = max(dot(wLight, vec3(0.3333)), 1e-5);
  vec3 dif = mix(body, foamCol, wFoam);
  reflectedLight.indirectDiffuse = dif * saturate(dot(wInd, vec3(0.3333)) / wLit);
  reflectedLight.directDiffuse = dif - reflectedLight.indirectDiffuse;
  reflectedLight.directSpecular = (wSunS + locS) * (1.0 - wFoam);
  reflectedLight.indirectSpecular = wRefl * wF * (1.0 - wFoam);
}
`;

/** Patch a MeshStandardMaterial program in place, leaving every include tag intact for other hooks. */
export function patchWaterShader(fragment: string, inject: (src: string, chunk: string, code: string, where?: 'before' | 'after') => string): string {
  let f = inject(fragment, 'lights_physical_pars_fragment', PARS + LX_WATER_PARS, 'after');
  f = inject(f, 'lights_fragment_begin', SETUP, 'before');
  f = inject(f, 'opaque_fragment', lxWater(COMPOSE), 'before');
  return f;
}
