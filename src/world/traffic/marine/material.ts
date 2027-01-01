import * as THREE from 'three';
import { extendMaterial, inject } from '../../../render/lighting/shared';
import { atlas, UV } from './atlas';
import { HERO_LAMPS } from './cabin';
import { HAIR } from './people';

const f1 = (n: number) => n.toFixed(3);
// Cabin layouts from boat.ts and catamaran.ts.
const CAB0 = -5.0, BAY = 8.9 / 7;
/** Bridges whose undersides come within reach of the mast: axis ends in world x, z and the half width of the deck. */
const LOW_BRIDGES: [number, number, number, number, number][] = [[-86, -419, -58, -367, 5], [-27, -495, 28, -452, 12], [-881, -655, -877, -714, 8]];
const glsl = (hex: number) => { const c = new THREE.Color(hex); return `vec3(${f1(c.r)}, ${f1(c.g)}, ${f1(c.b)})`; };

const VERT_PARS = /* glsl */ `
attribute vec4 aSurf; attribute vec2 aSway; attribute vec4 aInst; attribute vec4 aInst2;
uniform float uTime; uniform float uLamps;
varying vec4 vSurf; varying vec4 vInst; varying vec3 vLocal; varying vec3 vN; varying vec3 vRole; varying vec3 vEye;
float lowBridge(vec2 p, vec2 a, vec2 b, float w) {
  vec2 d = b - a; float t = clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0);
  return 1.0 - smoothstep(w + 3.0, w + 12.0, distance(p, a + d * t));
}
`;
const VERT = /* glsl */ `
vLocal = transformed; vInst = aInst; vN = normal;
mat4 mW = modelMatrix;
#ifdef USE_INSTANCING
mW = modelMatrix * instanceMatrix;
#endif
// Eye in model space, to match vN.
vEye = transpose(mat3(mW)) * (cameraPosition - mW[3].xyz);
float role = floor(aSurf.w + 0.001);
float occ = (aSurf.w - role) / 0.9;
vRole = vec3(role, aSway.y > 3.5 ? 1.0 : aSway.y, step(3.5, aSway.y));
vSurf = vec4(fract(aSurf.x), aSurf.y, aSurf.z, floor(aSurf.x) / 8.0);
if (aSway.x > 0.0 && aInst2.y > 0.0) {
  float ph = aInst.x * 40.0 + occ * 91.0;
  transformed += vec3(sin(uTime * 0.9 + ph), 0.0, cos(uTime * 0.7 + ph * 1.3)) * 0.025 * aSway.x * aInst2.y;
}
// The mast hinges down aft under low bridges.
if (vRole.y == 1.0 && position.y > 2.53 && abs(position.x) < 0.3 && abs(position.z + 2.3) < 0.1) {
  vec2 p = (mW * vec4(0.0, 2.5, -2.3, 1.0)).xz;
  float fold = 0.0;
${LOW_BRIDGES.map(([a, b, c, d, w]) => `  fold = max(fold, lowBridge(p, vec2(${f1(a)}, ${f1(b)}), vec2(${f1(c)}, ${f1(d)}), ${f1(w)}));`).join('\n')}
  float an = fold * 1.5, cs = cos(an), sn = sin(an);
  vec2 r = vec2(position.y - 2.54, position.z + 2.3);
  transformed.y = 2.54 + r.x * cs - r.y * sn; transformed.z = -2.3 + r.x * sn + r.y * cs;
}
if (role == 12.0 && uLamps < 0.3) transformed = vec3(0.0);
if (role == 25.0 && (uLamps < 0.3 || fract(aInst.x * 3.77) > 0.6)) transformed = vec3(0.0);
// Boats moored by a track are given few or no passengers; seat a working load on them.
float fill = aInst2.z < 0.5 && aSway.y > 0.5 && aSway.y < 1.5 ? max(aInst2.w, 0.6 + 0.4 * fract(aInst.x * 23.7)) : aInst2.w;
if (occ > 0.01 && (occ > fill || occ < aInst2.x)) transformed = vec3(0.0);
#ifdef USE_MAP
if (role == 8.0 && fract(aInst.x * 7.31) > 0.75) vMapUv.y += ${UV.hullStep.toFixed(4)};
if (role == 15.0) { float k = floor(fract(aInst.x * 11.13 + 0.37) * 6.0); vMapUv += vec2(mod(k, 2.0) * 0.25, -floor(k / 2.0) * 0.0625); }
if (role == 27.0) { float k = floor(fract(aInst.x * 11.13 + 0.37) * 6.0); vMapUv += vec2(mod(k, 3.0) * 0.125, -floor(k / 3.0) * 0.0625); }
if (role == 28.0) vMapUv.x += floor(fract(aInst.x * 11.13 + 0.37) * 6.0) * 0.0625;
#endif
`;
const FRAG_PARS = /* glsl */ `
uniform float uTime; uniform float uGlow; uniform float uLamps;
varying vec4 vSurf; varying vec4 vInst; varying vec3 vLocal; varying vec3 vN; varying vec3 vRole; varying vec3 vEye;
float mHash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
vec3 bandTint(float l) {
  // Shades of the same yellow.
  float k = fract(l * 0.37 + 0.2);
  return mix(vec3(0.78, 0.36, 0.008), vec3(0.82, 0.42, 0.012), k);
}
vec3 ledTint(float s) {
  float k = fract(s * 13.7);
  return k < 0.6 ? vec3(1.0, 0.72, 0.45) : k < 0.85 ? vec3(1.0, 0.84, 0.66) : vec3(1.0, 0.6, 0.32);
}
vec3 crewTint(float s) {
  float k = fract(s * 5.77);
  return k < 0.55 ? vec3(0.72, 0.5, 0.04) : k < 0.8 ? vec3(0.62, 0.62, 0.6) : vec3(0.12, 0.2, 0.35);
}
/** Light reaching p from one fitting. */
float fit(vec3 p, vec3 n, vec3 c, float r) {
  vec3 d = c - p; float q = dot(d, d);
  float fall = 1.0 / (1.0 + q / (r * r));
  return fall * fall * (0.2 + 0.8 * max(dot(n, d * inversesqrt(q + 1e-4)), 0.0));
}
float cabinInside(vec3 p, vec3 n, float y) {
  float outward = smoothstep(0.3, 0.8, n.x * sign(p.x)) * step(1.3, abs(p.x));
  return step(abs(p.x), 1.9) * step(p.y, y + 0.15) * (1.0 - outward);
}
/** Baked-style cabin light: a row of ceiling fittings plus spill over the sides. */
float cabinLight(vec3 p, vec3 n, float z0, float step_, float count, float y, float floorY, float zEnd) {
  float i = clamp(floor((p.z - z0) / step_), 0.0, count - 1.0);
  float l = 0.0;
  for (int k = -1; k <= 1; k++) {
    float j = i + float(k);
    if (j >= 0.0 && j < count) l += fit(p, n, vec3(0.0, y, z0 + (j + 0.5) * step_), 0.9);
  }
  float inside = cabinInside(p, n, y);
  // Contact darkening low down, under the benches and in the corners.
  float ao = mix(0.4, 1.0, smoothstep(floorY, floorY + 1.0, p.y)) * (1.0 - 0.5 * smoothstep(0.5, 0.9, -n.y) * step(y - 0.2, p.y)) * mix(1.0, 0.7, smoothstep(1.3, 1.8, abs(p.x)));
  float beyond = max(max(z0 - 0.6 - p.z, p.z - zEnd), 0.0);
  float pulse = 0.5 + 0.5 * cos((p.z - z0) / step_ * 6.283 - 3.1416);
  float spill = 0.035 * exp(-beyond * 1.2) * smoothstep(0.7, 1.4, p.y) * (0.4 + 0.6 * pulse);
  return (l * 3.4 * ao + 0.08 * ao) * inside * exp(-beyond * 1.5) + spill * step(p.y, y + 0.1);
}
/** Inside the bumboat cabin, leaving out the top of the roof. */
float bumInside(vec3 p, vec3 n) {
  return cabinInside(p, n, 2.3) * step(-5.1, p.z) * step(p.z, 3.98) * (1.0 - step(2.3, p.y) * step(0.3, n.y));
}
vec3 hairTint(int i) {
  ${HAIR.slice(1).map((c, i) => `if (i == ${i + 1}) return ${glsl(c)};`).join(' ')}
  return ${glsl(HAIR[0])};
}
/** Ceiling fitting i of a bumboat. The helm bay is left dark. */
vec3 lampAt(int i, bool hero) {
  if (hero) return i == 0 ? vec3(0.0, 2.28, ${f1(HERO_LAMPS[0])}) : i == 1 ? vec3(0.0, 2.28, ${f1(HERO_LAMPS[1])}) : vec3(0.0, 2.36, ${f1(HERO_LAMPS[2])});
  return vec3(0.0, 2.24, ${f1(CAB0 + BAY * 2.5)} + float(i) * ${f1(BAY * 2)});
}
float mNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7))) + vec4(0.0, 127.1, 311.7, 438.8)) * 437.585);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}
/** Grain value around 1 and, in y, how open the pores are. */
vec2 timber(vec3 p, vec3 n, float code) {
  float mode = floor(code), seed = fract(code) * 37.0;
  vec3 an = abs(n);
  float along, across;
  if (mode == 0.0 || mode == 4.0) { along = p.x; across = an.y > an.z ? p.z : p.y; }
  else if (mode == 1.0 || mode == 5.0) { along = p.y; across = an.x > an.z ? p.z : p.x; }
  else { along = p.z; across = an.x > an.y ? p.y : p.x; }
  float seam = 0.0, tone = 1.0;
  float fw = fwidth(across) + 1e-5;
  if (mode > 2.5) {
    float w = mode == 3.0 ? 0.12 : 0.1, c = across / w, id = floor(c);
    float h = mHash(vec3(id, mode, 3.0));
    float seg = floor((along + h * 3.0) / 1.8);
    tone = 0.82 + 0.3 * mHash(vec3(id, seg, mode));
    seed += h * 20.0 + seg * 3.1;
    float e = min(fract(c), 1.0 - fract(c)) * w, e2 = abs(fract((along + h * 3.0) / 1.8 + 0.5) - 0.5) * 1.8;
    seam = (1.0 - smoothstep(0.0015, 0.003 + fw, min(e, e2))) * (1.0 - smoothstep(0.01, 0.04, fw));
  }
  vec2 q = vec2(along + seed, across + seed * 0.37);
  float warp = mNoise(q * vec2(1.2, 9.0)) * 0.05 + mNoise(q * vec2(4.0, 30.0)) * 0.008;
  float ring = (q.y + warp) * 90.0;
  float sharp = 1.0 - smoothstep(0.25, 0.8, fw * 90.0);
  float line = smoothstep(0.55, 0.95, abs(fract(ring) * 2.0 - 1.0)) * sharp;
  float broad = mNoise(vec2(q.x * 1.5, (q.y + warp) * 28.0));
  float fine = mNoise(vec2(q.x * 14.0, q.y * 420.0));
  float pore = smoothstep(0.62, 0.8, fine) * (1.0 - smoothstep(0.001, 0.004, fw));
  float v = tone * (0.8 + 0.4 * broad) * (1.0 - 0.3 * line) * (1.0 - 0.25 * pore) * (1.0 - 0.65 * seam);
  return vec2(v, max(max(line, pore) * 0.6, seam));
}
/** Occlusion of the bumboat's recesses: under the eaves, low in the cabin, beneath the strake and around the deck edges. */
float mIn = 0.0;
float boatAO(vec3 p, vec3 n) {
  float ax = abs(p.x), inZ = smoothstep(-5.3, -4.9, p.z) * (1.0 - smoothstep(3.9, 4.4, p.z));
  float outw = max(n.x * sign(p.x) * step(1.4, ax), max(n.z * step(3.85, p.z), -n.z * step(p.z, -4.95)));
  float inner = inZ * step(ax, 1.8) * step(p.y, 2.45) * (1.0 - smoothstep(0.3, 0.8, outw));
  mIn = inner;
  float ao = 1.0 - inner * (vRole.z > 0.5 ? 0.1 + 0.3 * (1.0 - smoothstep(0.4, 1.2, p.y)) : 0.25 + 0.3 * (1.0 - smoothstep(0.4, 1.3, p.y)));
  // Under the eave.
  ao *= 1.0 - 0.35 * inZ * smoothstep(1.9, 2.32, p.y) * step(p.y, 2.33) * (1.0 - inner);
  // Beneath the strake and where the bulwark meets the ledge.
  float sh = 0.64 + 0.14 * smoothstep(-2.0, -7.0, p.z);
  ao *= 1.0 - 0.4 * (1.0 - smoothstep(0.0, 0.3, abs(p.y - sh + 0.1))) * step(p.y, sh - 0.06);
  ao *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.12, p.y - sh)) * step(sh, p.y);
  // Corners of the aft deck.
  if (p.z > 3.9 && p.y < 1.3 && ax < 1.75) ao *= 1.0 - 0.35 * max(max(smoothstep(1.0, 1.6, ax), 1.0 - smoothstep(3.9, 4.4, p.z)), smoothstep(6.3, 6.7, p.z)) * (1.0 - smoothstep(0.72, 1.2, p.y));
  return ao;
}
float mGlowK;
float mRough;
float mAO = 1.0;
vec3 mAlb;
`;
const FRAG_COLOR = /* glsl */ `
int mr = int(vRole.x + 0.5);
int rig = int(vRole.y + 0.5);
bool hero = vRole.z > 0.5;
mGlowK = vSurf.z;
vec3 mEmit = vec3(-1.0);
mAlb = vec3(0.0);
mRough = vSurf.x;
float mAlong = abs(vN.z) > 0.7 ? vLocal.x : vLocal.z;
float mFw = length(fwidth(vLocal));
if (mr == 1 || mr == 26) {
  if (mr == 1) diffuseColor.rgb *= bandTint(vInst.y);
  // Faint plank lines, sun fade and grime running down from the cap.
  float pl = mAlong * 1.0 + vInst.x * 50.0;
  float streak = mNoise(vec2(pl * 7.0, vLocal.y * 1.5)), fade = mNoise(vec2(pl * 0.7, vLocal.y * 2.0));
  float seam = abs(fract(vLocal.y / 0.13) - 0.5) * 0.13;
  float line = (1.0 - smoothstep(0.002, 0.006 + mFw, seam)) * (1.0 - smoothstep(0.01, 0.04, mFw));
  diffuseColor.rgb *= (0.9 + 0.14 * fade) * (1.0 - 0.1 * smoothstep(0.55, 0.9, streak)) * (1.0 - 0.25 * line);
  mRough = vSurf.x + 0.2 * (fade - 0.3);
  if (mr == 1 && abs(vN.x) > 0.7) {
    // Scuppers.
    vec2 d = vec2(mod(vLocal.z + 0.4, 2.6) - 1.3, vLocal.y - 0.8);
    diffuseColor.rgb *= mix(0.15, 1.0, smoothstep(0.022, 0.03 + mFw, length(d)));
  }
}
else if (mr == 20) {
  float n = mNoise(vec2(mAlong * 6.0 + vLocal.x, vLocal.y * 14.0));
  // Pale scuffs where the strake rubs the quay.
  float scuff = smoothstep(0.62, 0.8, mNoise(vec2(mAlong * 2.2 + vLocal.x * 3.0, vLocal.y * 22.0))) * (0.5 + 0.5 * mNoise(vec2(mAlong * 0.8, 3.0)));
  diffuseColor.rgb = diffuseColor.rgb * (0.75 + 0.6 * n) + vec3(0.05, 0.048, 0.045) * scuff; mRough = vSurf.x + 0.2 * (n - 0.5) + 0.15 * scuff;
}
else if (mr == 21) {
  vec2 q = vLocal.xz + vInst.x * 40.0;
  float n = mNoise(q * 1.3) * 0.6 + mNoise(q * 5.0) * 0.4;
  float edge = smoothstep(1.3, 1.9, abs(vLocal.x));
  float seam = abs(fract((vLocal.z + 5.0) / 1.2714 + 0.5) - 0.5) * 1.27;
  float line = (1.0 - smoothstep(0.004, 0.01 + mFw, seam)) * (1.0 - smoothstep(0.03, 0.1, mFw)) * step(0.7, vN.y);
  float dirt = smoothstep(0.35, 0.9, n + edge * 0.25);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.68, 0.65, 0.6), dirt * 0.8) * (1.0 - 0.25 * line);
  mRough = 0.45 + 0.35 * dirt;
}
else if (mr == 22) {
  float n = mNoise(vLocal.xz * 3.0), g = mNoise(vLocal.xz * 90.0);
  vec2 t = abs(fract(vLocal.xz / 0.9) - 0.5) * 0.9;
  float line = (1.0 - smoothstep(0.004, 0.01 + mFw, 0.45 - max(t.x, t.y))) * (1.0 - smoothstep(0.02, 0.06, mFw));
  // Foot-worn path down the middle, scuffs and damp patches.
  float worn = (1.0 - smoothstep(0.2, 0.9, abs(vLocal.x))) * mNoise(vLocal.xz * vec2(5.0, 1.5));
  float scuff = smoothstep(0.7, 0.85, mNoise(vLocal.xz * vec2(9.0, 30.0))) * smoothstep(0.4, 0.7, n);
  float damp = smoothstep(0.55, 0.75, mNoise(vLocal.xz * 1.3 + 7.0)) * (1.0 - vSurf.w);
  diffuseColor.rgb = diffuseColor.rgb * (0.75 + 0.45 * n) * (1.0 + 0.3 * (g - 0.5) * (1.0 - smoothstep(0.004, 0.015, mFw))) * (1.0 - 0.3 * line) * (1.0 + 0.5 * worn) * (1.0 - 0.3 * damp) + vec3(0.03) * scuff;
  mRough = mix(vSurf.x, 0.4, damp);
}
else if (mr == 23) {
  // Head: face toward u = 0, hair or a cap over the crown and nape.
  float st = floor(vSurf.z * 0.5 + 0.01), el = (vSurf.z - st * 2.0) * 2.0 - 1.0, u = (vSurf.y - 0.5) * 2.0, au = abs(u);
  int kind = int(st / 8.0), tint = int(mod(st, 8.0));
  float line = kind == 2 ? mix(0.3, 0.05, smoothstep(0.2, 0.7, au)) : kind == 1 ? mix(0.42, -0.95, smoothstep(0.22, 0.42, au)) : mix(0.45, -0.6, smoothstep(0.22, 0.62, au));
  float hair = smoothstep(line - 0.05, line + 0.05, el);
  float near = 1.0 - smoothstep(0.02, 0.08, mFw);
  vec2 f = vec2(au, el);
  float eye = (1.0 - smoothstep(0.6, 1.2, length((f - vec2(0.12, 0.08)) / vec2(0.045, 0.06))));
  float brow = (1.0 - smoothstep(0.6, 1.2, length((f - vec2(0.12, 0.24)) / vec2(0.06, 0.035))));
  float mouth = (1.0 - smoothstep(0.6, 1.2, length((f - vec2(0.0, -0.48)) / vec2(0.08, 0.04))));
  vec3 skin = diffuseColor.rgb * (0.8 + 0.2 * smoothstep(-1.0, -0.3, el));
  skin = mix(skin, vec3(0.03, 0.02, 0.018), max(eye, brow * 0.7) * near * 0.6);
  skin = mix(skin, skin * vec3(0.75, 0.5, 0.5), mouth * near * 0.7);
  vec3 hc = hairTint(tint) * (kind == 2 ? 1.0 : 0.8 + 0.5 * mNoise(vec2(u * 30.0, el * 4.0)));
  diffuseColor.rgb = mix(skin, hc, hair); mRough = mix(0.55, 0.75, hair); mGlowK = 0.0;
}
else if (mr == 24) {
  float pitch = abs(vSurf.y), level = vSurf.y < 0.0 ? 1.0 : 0.0, flat_ = step(0.7, abs(vN.y));
  float u = (level > 0.5 ? vLocal.y : flat_ > 0.5 ? vLocal.x : mAlong) / pitch, fw = fwidth(u);
  float base = level + flat_ > 0.5 ? 0.72 : 0.24;
  float cover = base + (1.0 - base) * 0.7 * smoothstep(0.3, 0.9, fw);
  if (fw < 0.9 && abs(fract(u) - 0.5) > cover * 0.5) discard;
  if (fw >= 0.9 && base < 0.5 && fract(vLocal.y * 3.0) > 0.55) discard;
}
else if (mr == 29) {
  // Four narrow reflective bands and a row of dark lettering.
  float t = fract(vSurf.y * 4.0 + 0.5) - 0.5;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.5, 0.48), 1.0 - smoothstep(0.025, 0.035, abs(t)));
  float txt = step(0.36, abs(t)) * step(0.5, fract(vSurf.y * 90.0)) * step(0.97, max(abs(vN.x), abs(vN.z))) * (1.0 - smoothstep(0.01, 0.03, mFw));
  diffuseColor.rgb *= 1.0 - 0.5 * txt;
}
else if (mr == 30) diffuseColor.rgb *= 0.94 + 0.08 * mNoise(vLocal.xz * 3.0);
else if (mr == 25) { diffuseColor.rgb = vec3(0.1); mEmit = fract(vInst.x * 8.3) < 0.8 ? vec3(0.02, 1.0, 0.3) : vec3(0.1, 0.4, 1.0); mGlowK *= 1.8; }
else if (mr == 2) { diffuseColor.rgb = vec3(0.25); mEmit = ledTint(vInst.x); }
else if (mr == 3) {
  float h = fract(vInst.x * 3.1 + vSurf.z * 7.13); mGlowK = 0.0;
  diffuseColor.rgb = mix(diffuseColor.rgb, h < 0.5 ? diffuseColor.gbr : diffuseColor.brg, 0.6 * step(0.35, fract(h * 5.0)));
}
else if (mr == 9) diffuseColor.rgb *= crewTint(vInst.x);
else if (mr == 4) {
  float core = pow(max(dot(normalize(vNormal), normalize(vViewPosition)), 0.0), 4.0);
  if (rig == 1) { mEmit = vec3(1.0, 0.9, 0.78); mGlowK *= 0.8 + 0.4 * core; }
  else {
  if (diffuseColor.g < diffuseColor.r * 0.2) { mEmit = mix(vec3(0.7, 0.03, 0.01), vec3(1.0, 0.3, 0.08), core); diffuseColor.rgb *= 0.6; }
  mGlowK *= 0.35 + 1.1 * core;
  }
}
else if (mr == 13) { diffuseColor.rgb = vec3(0.012, 0.016, 0.02); mEmit = vec3(1.0, 0.6, 0.3); mGlowK *= 0.03 + 0.07 * smoothstep(1.3, 2.2, vLocal.y); }
else if (mr == 14) {
  vec2 t = timber(vLocal, normalize(vN), vSurf.y);
  // Each piece takes its own tone and sheen, and the varnish dulls in patches.
  float piece = fract(fract(vSurf.y) * 7.31), dull = mNoise(vec2(mAlong * 1.7 + vLocal.x, vLocal.y * 2.3 + vLocal.z));
  diffuseColor.rgb *= t.x * (0.88 + 0.24 * piece);
  mRough = clamp(vSurf.x + 0.18 * t.y + 0.1 * (piece - 0.5) + 0.14 * (dull - 0.4), 0.1, 0.9);
  // Sun-bleached, drier tops on exposed timber.
  float worn = (1.0 - vSurf.w) * smoothstep(0.5, 0.95, vN.y) * smoothstep(0.4, 0.9, mNoise(vLocal.xz * 4.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))) * 1.5, 0.25 * worn); mRough += 0.25 * worn;
}
else if (mr == 15 || mr == 27 || mr == 28) {
  if (sampledDiffuseColor.r < 0.4) discard;
  diffuseColor.rgb = vColor.rgb;
}
else if (mr == 18) {
  float core = pow(max(dot(normalize(vNormal), normalize(vViewPosition)), 0.0), 2.5);
  float rib = 0.72 + 0.28 * smoothstep(0.1, 0.5, abs(fract(vLocal.y * 55.0) - 0.5) * 2.0);
  mEmit = mix(vec3(0.85, 0.035, 0.005), vec3(1.0, 0.16, 0.015), core) * rib; diffuseColor.rgb *= (0.65 - 0.55 * uLamps) * rib;
  mGlowK *= 0.3 + 0.6 * core;
}
else if (mr == 16) {
  // Balcony cabins: glazing, a pale rail and dividers, two decks to every 6 m.
  float along = abs(vN.z) > 0.7 ? vLocal.x : vLocal.z;
  vec2 q = vec2(along / 3.2, (vLocal.y - 26.0) / 3.0), f = fract(q);
  float aa = clamp(max(fwidth(q.x), fwidth(q.y)) * 1.6, 0.0, 1.0);
  float glass = step(0.08, f.x) * step(0.42, f.y) * step(f.y, 0.86);
  float rail = step(0.2, f.y) * step(f.y, 0.42) * step(0.08, f.x);
  vec3 col = mix(mix(vec3(0.72, 0.71, 0.68), vec3(0.3, 0.36, 0.4), rail), vec3(0.03, 0.045, 0.06), glass);
  diffuseColor.rgb = mix(col, vec3(0.42, 0.43, 0.43), aa);
  mRough = mix(0.55, 0.2, glass);
  float h = mHash(vec3(floor(q), floor(vLocal.x * 0.05)));
  mGlowK *= mix(glass * step(0.4, h) * (0.5 + h), 0.22, aa); mEmit = vec3(1.0, 0.78, 0.5);
}
else if (mr == 17) {
  float along = abs(vN.z) > 0.7 ? vLocal.x : vLocal.z;
  float u = along / 1.5, aa = clamp(fwidth(u) * 2.0, 0.0, 1.0);
  float frame = mix(1.0 - smoothstep(0.03, 0.06, min(fract(u), 1.0 - fract(u))), 0.1, aa);
  diffuseColor.rgb = mix(vec3(0.02, 0.03, 0.04), vec3(0.6), frame);
  mRough = mix(0.12, 0.5, frame);
  mGlowK *= (1.0 - frame) * (0.6 + 0.4 * mHash(vec3(floor(u), 1.0, vInst.x * 30.0))); mEmit = vec3(1.0, 0.8, 0.55);
}
else if (mr == 19) {
  float along = abs(vN.z) > 0.7 ? vLocal.x : vLocal.z;
  vec2 q = vec2(along / 10.0, vLocal.y / 2.5), f = abs(fract(q) - 0.5);
  float aa = clamp(max(fwidth(q.x), fwidth(q.y)) * 4.0, 0.0, 1.0);
  float streak = mNoise(vec2(along * 0.8, vLocal.y * 0.15));
  diffuseColor.rgb *= (0.9 + 0.12 * streak) * (1.0 - 0.12 * step(0.48, max(f.x, f.y)) * (1.0 - aa));
}
else if (mr == 11) { mEmit = diffuseColor.rgb; diffuseColor.rgb *= 0.25; }
else if (mr == 10) {
  float k = fract(vInst.x * 9.1);
  diffuseColor.rgb *= k < 0.35 ? vec3(0.5, 0.58, 0.7) : k < 0.6 ? vec3(0.9, 0.45, 0.38) : k < 0.8 ? vec3(0.5, 0.65, 0.55) : vec3(0.45, 0.45, 0.47);
} else if (mr == 5) {
  vec3 q = vLocal / vec3(3.0, 3.0, 3.0);
  float aa = clamp(length(fwidth(q)) * 1.5, 0.0, 1.0);
  float on = mix(step(0.55, mHash(floor(q) + vInst.x * 50.0)) * step(0.3, fract(q.y)), 0.3, aa);
  mGlowK *= on; mEmit = vec3(1.0, 0.75, 0.45);
} else if (mr == 6) {
  vec3 q = vLocal / vec3(2.6, 2.6, 12.5);
  float aa = clamp(length(fwidth(q)) * 1.2, 0.0, 1.0);
  float hsh = mHash(floor(q) + floor(vInst.x * 40.0));
  vec3 k = hsh < 0.35 ? vec3(0.26, 0.11, 0.08) : hsh < 0.65 ? vec3(0.1, 0.15, 0.22) : hsh < 0.85 ? vec3(0.3, 0.3, 0.28) : vec3(0.14, 0.2, 0.16);
  diffuseColor.rgb = mix(k, vec3(0.2, 0.17, 0.16), 0.35 + 0.65 * aa);
} else if (mr == 7 || mr == 12) {
  // A strip of cabin light under a dark eave, broken by posts and passengers.
  float along = abs(vN.z) > 0.7 ? vLocal.x : vLocal.z;
  float u = (along + 5.0) / 1.2714, aa = clamp(fwidth(u) * 1.2, 0.0, 1.0);
  float f = fract(u), cell = floor(u);
  float hgt = (vLocal.y - 1.15) / 1.1;
  float post = smoothstep(0.04, 0.12, f) * (1.0 - smoothstep(0.88, 0.96, f));
  float hs = mHash(vec3(cell, vInst.x * 90.0, 1.0));
  vec2 hd = vec2((f - 0.3 - 0.4 * hs) * 1.27, (hgt - 0.42) * 1.1);
  float body = step(0.12, hs) * max(1.0 - smoothstep(0.1, 0.15, length(hd)), (1.0 - smoothstep(0.18, 0.24, abs(hd.x))) * (1.0 - smoothstep(-0.16, -0.1, hd.y)));
  float w = mix(post * (1.0 - 0.85 * body), 0.6, aa) * smoothstep(0.0, 0.2, hgt) * (1.0 - smoothstep(0.72, 0.92, hgt));
  diffuseColor.rgb *= 1.3 - 0.6 * w;
  float lamp = 0.0;
  if (rig == 1 && mr == 7) {
    // Transom and a lantern in each bay of the distant model.
    float bar = (1.0 - smoothstep(0.03, 0.06, abs(vLocal.y - 1.9))) * (1.0 - aa);
    lamp = (1.0 - smoothstep(0.08, 0.14, length(vec2((f - 0.5) * 1.27, vLocal.y - 2.08)))) * (1.0 - aa);
    diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(0.12, 0.04, 0.02), max(bar, (1.0 - post) * (1.0 - aa))), vec3(0.5, 0.02, 0.01), lamp);
    w *= 1.0 - bar;
  }
  float each = 0.65 + 0.5 * fract(vInst.x * 17.3);
  mGlowK *= w * mix(0.45 + 0.8 * fract(hs * 7.7), 0.85, aa) * each * (0.6 + 0.4 * hgt); mEmit = mix(vec3(1.0, 0.6, 0.3), vec3(1.0, 0.74, 0.48), fract(vInst.x * 5.1));
  if (lamp > 0.0) { mEmit = mix(mEmit, vec3(1.0, 0.15, 0.04), lamp); mGlowK = mix(mGlowK, 1.5, lamp); }
}
if (mr == 8) mRough = mix(0.25, 0.55, smoothstep(0.0, 0.35, vLocal.y));
mAlb = diffuseColor.rgb;
if (rig == 1 && mr != 18 && mr != 4) {
  mAO = boatAO(vLocal, normalize(vN));
#ifdef SR_LIT
  diffuseColor.rgb *= mix(1.0, mAO, 0.4);
#else
  diffuseColor.rgb *= mAO;
#endif
}
if ((rig == 1 || rig == 2) && uLamps > 0.0 && mr != 4 && mr != 18 && mr != 2 && mr != 11 && mr != 25) {
  // Hold the outside of the hull down at night so the cabin stays the brightest part.
  vec3 nn = normalize(vN);
  float outside = 1.0 - (rig == 1 ? bumInside(vLocal, nn) : cabinInside(vLocal, nn, 2.2) * step(-5.1, vLocal.z) * step(vLocal.z, 4.2));
  diffuseColor.rgb *= 1.0 - 0.7 * uLamps * outside * (1.0 - (mr == 21 ? 0.1 : 0.6) * max(nn.y, 0.0));
  // Aboard, the fittings carry the light and moonlight stays out.
  if (hero) { diffuseColor.rgb *= 1.0 - 0.8 * uLamps * (1.0 - outside); mRough = mix(mRough, max(mRough, 0.6), uLamps * (1.0 - outside)); }
}
if (vInst.z < 0.999) {
  float dz = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (dz > vInst.z) discard;
}
`;
const FRAG_EMIT = /* glsl */ `
{
  float lit = uLamps * vInst.w * uGlow;
  vec3 g = (mEmit.x < 0.0 ? diffuseColor.rgb : mEmit) * mGlowK;
  vec3 n = normalize(vN);
  if (lit > 0.0) {
    // Keep distant cabins close to the brightness of the near model.
    float far = smoothstep(60.0, 300.0, length(vViewPosition));
    if (mr == 7) g *= 0.6 + 0.25 * far;
    else if (mr == 12) g *= 0.5 + 0.3 * far;
    else if (mr == 13 || mr == 25 || mr == 18 || (rig == 1 && (mr == 4 || mr == 11 || mr == 2))) { }
    else if (rig == 1 || rig == 2) {
      if (rig == 1) {
        // Rear bulkhead faces and metal take less of the baked light.
        float back = smoothstep(3.85, 3.95, vLocal.z) * smoothstep(0.3, 0.8, n.z);
        float metal = (mr == 14 || mr == 24 || mr == 23 || mr == 29) ? 0.0 : vSurf.y;
        vec3 V = normalize(vEye - vLocal);
        float inside = bumInside(vLocal, n);
        float low = mix(0.35, 1.0, smoothstep(0.4, 1.3, vLocal.y));
        float cl = 0.0, sp = 0.0, gloss = mr == 14 ? 1.0 - mRough : 0.0;
        for (int i = 0; i < 3; i++) {
          vec3 d = lampAt(i, hero) - vLocal; float q = dot(d, d); vec3 L = d * inversesqrt(q + 1e-4);
          // A downward pool under each fitting, with a little bounce onto the ceiling around it.
          float pool = 1.0 / (1.0 + q * (hero ? 1.5 : 0.9));
          float cone = mix(hero ? 0.12 : 0.25, 1.0, smoothstep(0.2, 0.85, L.y));
          float ndl = max(dot(n, L), 0.0);
          cl += pool * pool * cone * (0.08 + 0.92 * ndl) + (hero ? 0.07 : 0.22) * exp(-q * (hero ? 2.0 : 3.0)) * max(-n.y, 0.0);
          if (gloss > 0.0) sp += pow(max(dot(n, normalize(L + V)), 0.0), mix(30.0, 140.0, gloss)) * pool * pool * ndl;
        }
        vec3 tint = hero ? vec3(1.0, 0.95, 0.9) : vec3(1.0, 0.8, 0.6);
        float gain = hero ? 1.7 : 3.6 + 3.0 * far;
        float amb = (hero ? 0.035 : 0.14 + 0.2 * far) * mix(0.5, 1.0, smoothstep(-5.0, -3.2, vLocal.z));
        float k = inside * low * mix(0.6, 1.0, mAO) * (1.0 - 0.7 * back);
        g += (hero ? mix(mAlb, vec3(dot(mAlb, vec3(0.3, 0.6, 0.1))), 0.3) : mAlb) * tint * (cl * gain + amb) * k * (1.0 - 0.7 * metal) * (mr == 30 ? 0.6 : 1.0);
        g += tint * sp * gloss * (hero ? 3.0 : 1.0) * inside * (1.0 - step(2.1, vLocal.y));
        // Cool spill from the city through the open sides.
        if (hero) g += mAlb * vec3(0.6, 0.7, 1.0) * 0.03 * inside * smoothstep(0.6, 1.7, abs(vLocal.x));
        // Red spill from the lanterns and a little light over the aft deck.
        float lz = (fract((vLocal.z + 5.0) / 1.2714) - 0.5) * 1.27;
        g += mAlb * vec3(1.0, 0.2, 0.08) * (hero ? 0.25 : 0.5) * exp(-(lz * lz + (vLocal.y - 2.08) * (vLocal.y - 2.08)) * 12.0) * step(1.5, abs(vLocal.x)) * step(-3.7, vLocal.z) * step(vLocal.z, 3.9);
        g += mAlb * vec3(1.0, 0.82, 0.62) * 0.4 * fit(vLocal, n, vec3(0.0, 2.3, 4.6), 1.2) * step(3.95, vLocal.z);
      } else {
        g += mAlb * vec3(1.0, 0.66, 0.38) * (1.3 + 0.6 * far) * cabinLight(vLocal, n, -4.2, 2.1, 4.0, 2.2, 0.62, 4.2);
      }
      // A faint wash keeps the yellow band readable from afar.
      if (mr == 1) g += mAlb * vec3(1.0, 0.8, 0.55) * (0.04 + 0.1 * far);
    }
    else if (rig == 3) {
      float deck = vSurf.w * (0.5 + 0.5 * max(n.y, 0.0)) * (0.6 + 0.4 * cos(vLocal.z * 0.16));
      g += diffuseColor.rgb * vec3(1.0, 0.8, 0.55) * deck * 0.5;
    }
  }
  g *= lit;
#ifdef SR_LIT
  // Keep reflections of lamps from flaring.
  if (srSecondary > 0.5) g = g / (1.0 + max(g.r, max(g.g, g.b))) * 0.8;
#endif
  totalEmissiveRadiance += g;
  if (rig == 1 && mIn > 0.0 && uLamps < 1.0) {
    // Daylight through the open sides and skylights, and its reflection in the varnish.
#ifdef SR_LIT
    vec3 sky = mix(srHorizonColor, srSkyColor, 0.2) * (1.0 - uLamps);
#else
    vec3 sky = vec3(0.6, 0.65, 0.7) * (1.0 - uLamps);
#endif
    float side = smoothstep(0.3, 1.7, abs(vLocal.x)) * smoothstep(0.5, 1.4, vLocal.y);
    if (hero) {
      float slot = exp(-(abs(vLocal.x) - 0.56) * (abs(vLocal.x) - 0.56) * 3.0) * step(-3.6, vLocal.z) * step(vLocal.z, 2.6);
      totalEmissiveRadiance += mAlb * sky * mIn * mAO * (0.25 + 0.35 * side + 0.25 * slot * max(n.y, 0.0) + (mr == 30 ? 0.2 : 0.0));
    }
    if (mr == 14) {
      vec3 V = normalize(vEye - vLocal), R = reflect(-V, n);
      // Where the reflected ray leaves the cabin.
      float tx = (1.74 * sign(R.x + 1e-4) - vLocal.x) / (abs(R.x) < 1e-3 ? 1e-3 : R.x);
      float tz = ((R.z < 0.0 ? -5.0 : 3.9) - vLocal.z) / (abs(R.z) < 1e-3 ? 1e-3 : R.z);
      vec3 h = vLocal + R * max(min(tx, tz), 0.0);
      float soft = 0.05 + mRough * 0.6;
      float win = smoothstep(1.25 - soft, 1.25 + soft, h.y) * (1.0 - smoothstep(2.2 - soft, 2.2 + soft, h.y));
      float post = smoothstep(0.03, 0.12 + soft * 0.5, abs(fract((h.z + 5.0) / 1.2714 + 0.5) - 0.5));
      win *= mix(1.0, 0.3 + 0.7 * post, step(tx, tz));
      float fr = 0.04 + 0.5 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
      totalEmissiveRadiance += sky * win * fr * (1.0 - mRough) * mIn * (hero ? 0.9 : 0.35);
    }
  }
}
#ifdef SR_LIT
srSkyVis = 1.0 - (hero ? 0.25 : 0.4) * vSurf.w * (rig == 3 ? 0.0 : 1.0);
srAO = mAO;
if (hero) srIndoorMix = 0.95 * uLamps * mIn;
srWetMask = 0.6 - 0.6 * vSurf.w;
srPuddleMask = 0.0;
#endif
`;

export interface MarineUniforms { uTime: { value: number }; uGlow: { value: number }; uLamps: { value: number } }

export function makeUniforms(): MarineUniforms {
  return { uTime: { value: 0 }, uGlow: { value: 1 }, uLamps: { value: 0 } };
}
export function setUniforms(u: MarineUniforms, night: number, time: number) {
  u.uTime.value = time % 3600;
  u.uLamps.value = THREE.MathUtils.smoothstep(night, 0.08, 0.6);
}

/** One material for every hull, ship and airframe. aInst: seed, livery, fade, lamps. aInst2: min occupancy, idle motion, 1 when occupancy is authoritative, max occupancy. */
export function marineMaterial(u: MarineUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: atlas(), roughness: 1, metalness: 1 });
  m.name = 'marine';
  return extendMaterial(m, {
    id: 'marine-v6', uniforms: { ...u },
    apply(s) {
      s.vertexShader = inject(inject(s.vertexShader, 'common', VERT_PARS), 'begin_vertex', VERT);
      let f = inject(s.fragmentShader, 'lights_pars_begin', FRAG_PARS);
      f = inject(f, 'color_fragment', FRAG_COLOR);
      f = inject(f, 'roughnessmap_fragment', 'roughnessFactor = mRough;');
      f = inject(f, 'metalnessmap_fragment', 'metalnessFactor = (mr == 14 || mr == 24 || mr == 23 || mr == 29) ? 0.0 : vSurf.y;');
      s.fragmentShader = inject(f, 'emissivemap_fragment', FRAG_EMIT);
    },
  });
}

/** An instanced batch sharing `base` geometry buffers. */
export class Batch {
  mesh: THREE.InstancedMesh; a: THREE.InstancedBufferAttribute; b: THREE.InstancedBufferAttribute; n = 0; tris: number;
  /** Set by traffic's own batches, whose occupancy is final. */
  own = 0;
  constructor(base: THREE.BufferGeometry, mat: THREE.Material, readonly cap: number, name: string) {
    const g = new THREE.BufferGeometry();
    for (const k in base.attributes) g.setAttribute(k, base.attributes[k]);
    g.setIndex(base.index); g.userData.aboard = base.userData.aboard; g.boundingSphere = base.boundingSphere; g.boundingBox = base.boundingBox;
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.b = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aInst', this.a); g.setAttribute('aInst2', this.b);
    this.mesh = new THREE.InstancedMesh(g, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.name = name; this.mesh.frustumCulled = false; this.mesh.count = 0;
    this.tris = (base.index?.count ?? 0) / 3;
  }
  get full() { return this.n >= this.cap; }
  push(m: THREE.Matrix4, seed: number, livery: number, fade: number, lamps: number, occ: number, idle = 0, lo = 0) {
    const i = this.n++;
    m.toArray(this.mesh.instanceMatrix.array, i * 16);
    this.a.setXYZW(i, seed, livery, fade, lamps); this.b.setXYZW(i, lo, idle, this.own, occ);
  }
  flush() {
    this.mesh.count = this.n; this.mesh.visible = this.n > 0;
    if (this.n) { this.mesh.instanceMatrix.needsUpdate = true; this.a.needsUpdate = true; this.b.needsUpdate = true; }
    this.n = 0;
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.dispose(); }
}
