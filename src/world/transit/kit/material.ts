import * as THREE from 'three';
import { SR_GLSL, extendMaterial, inject } from '../../../render/lighting/shared';
import { wearUniforms } from '../../../render/materials/wear/state';
import { LIGHT_MAX, type MeshArrays } from './mesh';
import { LOOK, lookTier, realismBody, realismOutputs, realismPars } from './realism';
import { TILE_M, type SurfaceSet } from './surfaces';
import { wearOf, type FloorField } from './wear';

export interface Shared { uAlb: THREE.IUniform; uNrm: THREE.IUniform; uAtlas: THREE.IUniform; uRefl: THREE.IUniform; uReflM: THREE.IUniform; uMirror: THREE.IUniform; uGain: THREE.IUniform; uAxis: THREE.IUniform; uTime: THREE.IUniform; uProbe: THREE.IUniform; uProbeAt: THREE.IUniform; uProbeBox: THREE.IUniform; /** Floor fields of one station part. */ uField?: THREE.IUniform; uField2?: THREE.IUniform; fields?: FieldStore }

interface FieldStore { set: SurfaceSet; held: Map<FloorField, number>; of: Map<object, number> }

/** Gives one station part its own floor-field uniform. */
export function ownField(sh: Shared): Shared { sh.uField = { value: new THREE.Vector4() }; sh.uField2 = { value: new THREE.Vector4() }; return sh; }
export function dropField(sh: Shared) {
  const st = sh.fields, u = sh.uField; if (!st || !u) return;
  for (const [f, at] of st.held) if (st.of.get(u) === at) { st.set.freeFields?.(at, f.data.length); st.held.delete(f); }
  st.of.delete(u); (u.value as THREE.Vector4).set(0, 0, 0, 0);
}

export function makeShared(s: SurfaceSet): Shared {
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;
  return {
    uAlb: { value: s.albedo }, uNrm: { value: s.normal }, uAtlas: { value: blank }, uRefl: { value: blank },
    uReflM: { value: new THREE.Matrix4() },
    // x: mirror world y, y: enabled, z: disable reflections (during the pass)
    uMirror: { value: new THREE.Vector4(0, 0, 0, 0) },
    // x: irradiance gain, y: emissive gain
    uGain: { value: new THREE.Vector4(1, 1, 0, 0) },
    // cos, sin of the station frame
    uAxis: { value: new THREE.Vector2(1, 0) },
    uTime: { value: 0 }, uField: { value: new THREE.Vector4() }, fields: { set: s, held: new Map(), of: new Map() },
    uProbe: { value: null }, uProbeAt: { value: new THREE.Vector4() }, uProbeBox: { value: new THREE.Vector4(8, 1.6, 2, 30) },
  };
}

const vs = /* glsl */ `
attribute vec4 aCol; attribute vec4 aSurf; attribute vec4 aLight;
varying vec4 vTCol; varying vec4 vTSurf; varying vec4 vTLight; varying vec3 vTPos; varying vec3 vTNrm; varying vec2 vTUv; varying vec3 vTW;
attribute vec4 aWear; varying vec4 vWear;
`;
const vbody = /* glsl */ `
vTCol = vec4(pow(aCol.rgb, vec3(2.2)), aCol.a);
vTSurf = vec4(aSurf.x * 255.0, aSurf.yz, aSurf.w * 8.0);
vTLight = vec4(aLight.rgb * ${LIGHT_MAX.toFixed(1)}, aLight.a);
vTPos = transformed; vTUv = uv; vTNrm = objectNormal; vWear = aWear;
#ifdef USE_INSTANCING
vWear = vec4(0.0);
#endif
vec4 tW = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
tW = instanceMatrix * tW;
#endif
vTW = (modelMatrix * tW).xyz;
`;

const fsHead = SR_GLSL + /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uAlb; uniform sampler2DArray uNrm; uniform sampler2D uAtlas; uniform sampler2D uRefl;
uniform mat4 uReflM; uniform vec4 uMirror; uniform vec4 uGain; uniform vec2 uAxis; uniform float uTime;
uniform samplerCube uProbe; uniform vec4 uProbeAt; uniform vec4 uProbeBox;
`;
const fs = /* glsl */ `
// Prefiltered probe (GGX mips) in station axes. Box projection is trusted only near the capture point.
vec3 tProbe(vec3 R, vec3 Pw, float rough) {
  vec3 o = Pw - uProbeAt.xyz;
  vec3 l = vec3(o.x*uAxis.x - o.z*uAxis.y, o.y, o.x*uAxis.y + o.z*uAxis.x);
  vec3 d = vec3(R.x*uAxis.x - R.z*uAxis.y, R.y, R.x*uAxis.y + R.z*uAxis.x);
  vec3 co = cameraPosition - uProbeAt.xyz; l.z -= co.x*uAxis.y + co.z*uAxis.x;
  vec3 hi = vec3(uProbeBox.x, uProbeBox.z, uProbeBox.w), lo = vec3(-uProbeBox.x, -uProbeBox.y, -uProbeBox.w);
  // Fade to a direction-only lookup toward and beyond the walls of the box.
  vec3 e = abs(l) / vec3(hi.x, l.y > 0.0 ? hi.y : -lo.y, hi.z);
  float trust = (1.0 - smoothstep(0.45, 1.0, max(e.x, e.y))) * (1.0 - smoothstep(0.25, 0.7, rough));
  l = clamp(l, lo * 0.8, hi * 0.8);
  vec3 dd = d + vec3(equal(d, vec3(0.0))) * 1e-4;
  vec3 tt = max((hi - l) / dd, (lo - l) / dd);
  vec3 q = normalize(l + d * min(min(tt.x, tt.y), tt.z));
  q = normalize(mix(d, q, trust * 0.8));
  vec3 w = vec3(q.x*uAxis.x + q.z*uAxis.y, q.y, -q.x*uAxis.y + q.z*uAxis.x);
  float r = clamp(rough, 0.0, 1.0);
  return trSoft(textureLod(uProbe, w, 5.0 * r * (2.0 - r)).rgb, 0.15);
}
// What brushed steel shows indoors: a lit floor below, a darker band at eye level and a bright ceiling,
// broken into soft vertical bands that slide with the view.
vec3 tSteel(vec3 R, vec3 Pw, float rough, vec3 irr) {
  float base = dot(irr, vec3(0.3333)) * 0.36;
  vec3 tintc = mix(vec3(1.0), irr / max(dot(irr, vec3(0.3333)), 1e-3), 0.4);
  float b = 0.06 + rough * 0.5;
  float v = mix(0.9, 0.42, smoothstep(-0.25 - b, -0.05 + b, R.y));
  v = mix(v, 1.25, smoothstep(0.05 - b, 0.3 + b, R.y));
  vec2 rx = vec2(R.x*uAxis.x - R.z*uAxis.y, R.x*uAxis.y + R.z*uAxis.x);
  vec2 px = vec2(Pw.x*uAxis.x - Pw.z*uAxis.y, Pw.x*uAxis.y + Pw.z*uAxis.x);
  vec2 h = px + rx * 5.0;
  float s = sin(h.x * 1.3 + h.y * 0.4) * 0.5 + sin(h.y * 1.7 - h.x * 0.6 + 1.3) * 0.35 + sin((h.x + h.y) * 3.1) * 0.15;
  v *= 1.0 + s * 0.4 * (1.0 - smoothstep(0.2, 0.7, abs(R.y)));
  return tintc * base * v;
}
uniform vec4 uInst; // x outside light, y travel phase, z gain
varying vec4 vTCol; varying vec4 vTSurf; varying vec4 vTLight; varying vec3 vTPos; varying vec3 vTNrm; varying vec2 vTUv; varying vec3 vTW;
const float tTile[16] = float[16](${TILE_M.map((v) => v.toFixed(2)).join(',')});
float tH(vec2 p){ vec3 q=fract(vec3(p.xyx)*0.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
// Analytic room reflection in the station frame: bright ceiling band with lamp rows, mid walls, darker floor.
vec3 tEnv(vec3 R, vec3 Pw, float rough, vec3 irr) {
  vec2 rx = vec2(R.x*uAxis.x - R.z*uAxis.y, R.x*uAxis.y + R.z*uAxis.x);
  vec2 px = vec2(Pw.x*uAxis.x - Pw.z*uAxis.y, Pw.x*uAxis.y + Pw.z*uAxis.x);
  float base = dot(irr, vec3(0.3333)) * 0.32;
  vec3 tintc = irr / max(dot(irr, vec3(0.3333)), 1e-3);
  float y = R.y;
  float v = y > 0.0 ? mix(0.55, 0.75, smoothstep(0.0, 0.6, y)) : mix(0.7, 1.05, smoothstep(0.0, -0.5, y));
  v *= 1.0 - 0.45 * (1.0 - smoothstep(0.0, 0.12 + rough * 0.3, abs(y - 0.08)));
  // lamp rows projected onto a ceiling 1.8 m above
  float t = 1.8 / max(y, 0.08);
  vec2 hit = px + rx * t;
  vec2 g = abs(fract(hit / vec2(3.6, 4.2)) - 0.5) * vec2(3.6, 4.2);
  float blur = 0.08 + rough * 1.2;
  float lamp = (1.0 - smoothstep(0.1, 0.1 + blur, g.x)) * (1.0 - smoothstep(0.4, 0.4 + blur, g.y));
  lamp *= 1.6 * (1.0 - smoothstep(0.05, 0.4, rough)) * smoothstep(0.02, 0.2, y) + 0.1;
  float side = 0.8 + 0.4 * sin(atan(rx.x, rx.y) * 3.0 + Pw.y);
  return tintc * base * (v * mix(side, 1.0, rough) + lamp) * 1.25;
}
`;

const surfaceHead = /* glsl */ `
int pat = int(vTSurf.x + 0.5);
vec3 tAlb = vTCol.rgb; float tR = vTSurf.y; float tM = vTSurf.z; float tE = vTSurf.w; float tCav = 1.0; vec2 tBump = vec2(0.0);
vec2 tdx = dFdx(vTUv), tdy = dFdy(vTUv);
vec3 tDp1 = dFdx(vTPos), tDp2 = dFdy(vTPos), tGn = normalize(vTNrm);
float tCurve = clamp(length(fwidth(vTNrm)) / max(length(tDp1), 1e-4) * 0.8, 0.0, 1.0);
`;
const surface = surfaceHead + /* glsl */ `if (pat < 16) {
  int q = max(pat, 0); float sc = 1.0 / tTile[q];
  vec3 uvw = vec3(vTUv * sc, float(q));
  vec4 A = textureGrad(uAlb, uvw, tdx * sc, tdy * sc);
  vec4 N = textureGrad(uNrm, uvw, tdx * sc, tdy * sc);
  tAlb *= mix(1.0, A.r / 0.6, q == 1 || q == 2 || q == 13 ? 0.7 : q == 5 ? 0.25 : 1.0); tR = clamp(tR + (A.g - 0.5) * (q == 5 ? 0.05 : 0.5), 0.04, 1.0); tCav = A.b; tBump = (N.xy - 0.5) * (q == 5 ? 0.6 : 2.0);
} else if (pat == 16) {
  vec3 A = texture(uAtlas, vTUv).rgb; tAlb *= A;
}
else if (pat == 18) { // striped glazing frit
  float fu = vTUv.x * 7.0; float f = fract(fu); float w = max(fwidth(fu), 0.002); float id = tH(vec2(floor(fu), 3.0));
  float s = mix(smoothstep(id * 0.7 + 0.15 - w, id * 0.7 + 0.15 + w, f), 0.5, clamp(w * 2.5, 0.0, 1.0));
  float joint = 1.0 - 0.6 * (1.0 - smoothstep(0.0, 0.02, abs(fract(vTUv.x / 1.5) - 0.5) * 1.5));
  tAlb = mix(tAlb * 0.35, tAlb * 1.1, s) * joint; tR = mix(0.3, 0.45, s);
} else if (pat == 19) {
  vec4 N = textureGrad(uNrm, vec3(vTUv * 0.7, 6.0), tdx * 0.7, tdy * 0.7);
  vec4 A = textureGrad(uAlb, vec3(vTUv * 1.3, 2.0), tdx, tdy);
  tAlb *= A.r * 1.6 * (0.6 + N.w); tBump = (N.xy - 0.5) * 5.0; tCav = 0.55 + 0.45 * N.z;
} else if (pat == 20) { // concentric concourse bands; uv in metres from the centre
  float rr = length(vTUv); float w = max(fwidth(rr), 0.002);
  float k = mod(rr, 2.2);
  float s = smoothstep(1.55 - w, 1.55 + w, k) * (1.0 - smoothstep(2.2 - w, 2.2, k));
  vec4 A = textureGrad(uAlb, vec3(vTUv / 2.4, 13.0), tdx / 2.4, tdy / 2.4);
  tAlb = mix(tAlb, vec3(0.075, 0.08, 0.085), s) * (A.r / 0.6); tR = clamp(tR + (A.g - 0.5) * 0.4, 0.05, 1.0);
} else if (pat == 21) {
  vec4 N = textureGrad(uNrm, vec3(vTUv * 0.3, 0.0), tdx * .3, tdy * .3); tR += (N.w - 0.5) * 0.08; tBump = (N.xy - .5) * 0.6;
}
else if (pat == 22) { // satin metal ceiling panels, 1.2 m, each slightly tilted
  vec2 g = vTUv / 1.2, id = floor(g), q = abs(fract(g) - 0.5);
  float d = (0.5 - max(q.x, q.y)) * 1.2, w = max(fwidth(vTUv.x) + fwidth(vTUv.y), 0.002);
  float j = (1.0 - smoothstep(0.004, 0.004 + w, d)) * clamp(0.015 / (w + 0.008), 0.0, 1.0);
  float h = tH(id);
  vec4 N = textureGrad(uNrm, vec3(vTUv * 0.5, 5.0), tdx * 0.5, tdy * 0.5);
  tAlb *= (0.95 + 0.08 * h) * (1.0 - 0.5 * j); tCav = 1.0 - 0.4 * j; tR += (h - 0.5) * 0.1 + (N.w - 0.5) * 0.08;
  tBump = (vec2(h, tH(id + 7.0)) - 0.5) * 0.09 + (N.xy - 0.5) * 0.5;
} else if (pat == 23) { // honed stone slabs
  vec2 g = vTUv / vec2(1.2, 0.6); g.x += mod(floor(g.y), 2.0) * 0.5;
  vec2 q = (0.5 - abs(fract(g) - 0.5)) * vec2(1.2, 0.6); float h = tH(floor(g));
  vec4 A = textureGrad(uAlb, vec3(vTUv / 1.2 + h, 2.0), tdx / 1.2, tdy / 1.2);
  vec4 N = textureGrad(uNrm, vec3(vTUv * 0.25, 6.0), tdx * 0.25, tdy * 0.25);
  float j = 1.0 - smoothstep(0.004, 0.012, min(q.x, q.y));
  tAlb *= (A.r / 0.6) * (0.9 + 0.16 * h) * (0.85 + 0.3 * N.w) * (1.0 - 0.45 * j); tCav = 1.0 - 0.4 * j; tBump = (N.xy - 0.5);
} else if (pat == 25) { // leaf: uv across and along the blade
  float rib = 1.0 - smoothstep(0.0, 0.12, abs(vTUv.x - 0.5));
  tAlb *= mix(0.45, 1.15, vTUv.y) * (1.0 + 0.25 * rib); tCav = mix(0.5, 1.0, vTUv.y);
}
diffuseColor.rgb = pat == 17 ? tAlb * 0.0 : tAlb * (1.0 - min(tE, 1.0) * 0.85);
${realismBody}
diffuseColor.rgb = pat == 17 ? vec3(0.0) : tAlb * (1.0 - min(tE, 1.0) * 0.85);
roughnessFactor = tR; metalnessFactor = tM;
`;

const bump = /* glsl */ `
float tRelief = 1.0;
{
  vec3 dp1 = dFdx(vTW), dp2 = dFdy(vTW), wn = transpose(mat3(viewMatrix)) * normal;
  vec3 p2 = cross(dp2, wn), p1 = cross(wn, dp1);
  vec3 T = p2 * tdx.x + p1 * tdy.x, B = p2 * tdx.y + p1 * tdy.y;
  float im = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
  vec3 bn = mat3(viewMatrix) * ((T * tBump.x + B * tBump.y) * im * 0.5);
  bn += mat3(viewMatrix) * vec3(trTilt.x*uAxis.x + trTilt.z*uAxis.y, trTilt.y, -trTilt.x*uAxis.y + trTilt.z*uAxis.x) * 0.5;
  tRelief = 1.0 + clamp(dot(bn, mat3(viewMatrix) * vec3(0.35, 0.85, 0.4)) * 1.5, -0.2, 0.2);
  normal = normalize(normal + bn);
}
`;

const emit = /* glsl */ `
float tIn = vTLight.a;
vec3 tIrr = vTLight.rgb * uGain.x * uInst.z;
if (uInst.y != 0.0) { float ph = abs(fract((vTPos.z + uInst.y) / 14.0) - 0.5); tIrr += vec3(1.0, 0.8, 0.55) * 0.5 * exp(-ph * 18.0) * uInst.w; }
tIrr += vec3(uInst.x);
float tEm = tE * uGain.y;
if (tIn < 0.99 && srBound) tEm *= mix(clamp(1.5 / max(srExposure, 0.3), 0.18, 1.5), 1.0, tIn);
totalEmissiveRadiance = tAlb * tEm;
// Reflections are captured with compressed highlights.
if (uMirror.z > 0.5) totalEmissiveRadiance = trSoft(totalEmissiveRadiance, uMirror.z > 0.9 ? 0.2 : 0.12);
`;

const ctrl = /* glsl */ `
#ifdef SR_LIT
srIndoorMix = tIn; srWetMask = 1.0 - tIn; srPuddleMask *= step(0.5, 1.0 - tIn);
srSkyVis = mix(vTCol.a, 1.0, tIn);
srLocalIrradiance = tIrr * tCav * trAO * mix(1.0, tRelief, tIn);
srAO = mix(trAO, 1.0, tIn);
#endif
`;

const reflectHead = /* glsl */ `
#ifdef SR_LIT
if (tIn > 0.0) {
  vec3 Vw = normalize(cameraPosition - srWorld);
  vec3 Rw = reflect(-Vw, srWorldN);
  float ro = material.roughness;
`;
const reflectTail = /* glsl */ `  radiance = radiance * (1.0 - tIn) + env * trSpec * tIn * tCav * mix(trAO, 1.0, 0.3);
}
#endif
`;
const reflect = reflectHead + /* glsl */ `  vec3 env = tEnv(Rw, srWorld, ro, mix(tIrr, vec3(dot(tIrr, vec3(.333))), 0.3)) * mix(0.35, 1.0, vTCol.a);
#ifndef TR_CAR
  float upright = 1.0 - smoothstep(0.6, 0.9, abs(srWorldN.y));
  float steel = smoothstep(0.4, 0.8, tM);
  float ceilM = smoothstep(0.6, 0.9, -srWorldN.y) * smoothstep(0.15, 0.5, tM);
  // Satin steel is lit by the whole room, so its level follows a floor rather than the light on the sheet itself.
  vec3 sIrr = max(tIrr, vec3(0.0)) * 0.6 + vec3(0.35) * uGain.x * uInst.z;
  vec3 satin = vec3(0.0);
  if (steel > 0.0) { satin = tSteel(Rw, srWorld, ro, sIrr) * mix(0.6, 1.0, vTCol.a); env = mix(env, satin, steel * upright); }
  if (uProbeAt.w > 0.5 && uInst.y == 0.0 && trCeil == 0.0) {
    // Curved and upright surfaces take a blurrier share of the probe.
    float pr = max(ro, mix(0.3, 0.22, steel) + trSoftFloor * 0.15) + tCurve * mix(0.12, 0.3, steel) + upright * (1.0 - steel) * 0.15;
    vec3 Rp = normalize(mix(Rw, srWorldN, pr * pr * 0.4));
    vec3 pc = tProbe(Rp, srWorld, pr);
    if (steel > 0.0 && upright > 0.5) {
      // Brushed steel smears highlights across the grain.
      vec3 o = vec3(0.0, 0.1 + ro * 0.25, 0.0);
      pc = pc * 0.5 + 0.25 * (tProbe(normalize(Rp + o), srWorld, pr) + tProbe(normalize(Rp - o), srWorld, pr));
      // Keep the probe's structure around the satin level, so distant or curved sheets stay clean and neutral.
      vec3 avg = tProbe(srWorldN, srWorld, 0.9);
      float rel = clamp(trLum(pc) / max(trLum(avg), 0.02), 0.45, 2.2);
      vec3 hue = mix(vec3(1.0), pc / max(trLum(pc), 1e-3), 0.35);
      pc = satin * mix(1.0, rel, mix(0.9, 0.45, tCurve)) * hue;
      env = mix(env, pc, steel);
    } else {
      pc *= mix(0.3, 1.0, vTCol.a) * clamp(0.4 + dot(tIrr, vec3(0.25)), 0.45, 1.15);
      env = mix(env, pc, mix(0.5, 1.0, max(steel, ceilM)));
    }
  }
  if (trCeil > 0.0) {
    // Brushed metal ceilings: a dark body with the light below smeared along the view.
    float graze = 1.0 - clamp(abs(dot(Vw, srWorldN)), 0.0, 1.0);
    vec2 rl = vec2(Rw.x*uAxis.x - Rw.z*uAxis.y, Rw.x*uAxis.y + Rw.z*uAxis.x);
    vec2 pl = vec2(srWorld.x*uAxis.x - srWorld.z*uAxis.y, srWorld.x*uAxis.y + srWorld.z*uAxis.x);
    vec2 dir = normalize(rl + 1e-4);
    vec2 q = pl + rl * 2.4 / max(abs(Rw.y), 0.16) + trJit * 0.5;
    float acc = 0.0;
    for (int i = 0; i < 6; i++) {
      vec2 c = (q + dir * (float(i) - 2.5) * 0.7) / vec2(4.6, 5.4);
      vec2 f = (fract(c) - 0.5) * 2.0;
      acc += (0.4 + 1.0 * tH(floor(c) + 3.0)) * exp(-dot(f, f) * 7.0);
    }
    acc /= 6.0;
    // Brushing runs along the station.
    float brush = textureLod(uAlb, vec3(vTPos.zx / vec2(8.0, 6.0), 5.0), 1.5).r / 0.6 - 1.0;
    vec3 light = mix(vec3(trLum(sIrr)), sIrr, 0.6);
    vec3 hue = vec3(1.0); float rel = 1.0;
    if (uProbeAt.w > 0.5 && uInst.y == 0.0) {
      // Colour of signs and lamps from the probe, stretched along the view.
      vec3 o = vec3(Rw.x, 0.0, Rw.z) * 0.18;
      vec3 pc = tProbe(Rw, srWorld, 0.4) * 0.4 + 0.3 * (tProbe(normalize(Rw + o), srWorld, 0.4) + tProbe(normalize(Rw - o), srWorld, 0.4));
      float pl0 = max(trLum(pc), 1e-3);
      hue = clamp(pc / pl0, 0.5, 1.8);
      rel = clamp(pl0 / max(trLum(tProbe(vec3(0.0, -1.0, 0.0), srWorld, 1.0)), 0.02), 0.7, 1.6);
    }
    float body = 0.09 + 0.14 * graze * graze * graze;
    float v = (body * rel + acc * 0.85 * (0.6 + graze)) * clamp(1.0 + brush * 1.5, 0.8, 1.2);
    env = light * hue * v;
  } else if (ceilM > 0.0) {
    // Other metal ceilings show a broad sheen of the lit floor at grazing angles.
    float graze = 1.0 - clamp(Vw.y, 0.0, 1.0);
    vec2 q = vec2(srWorld.x*uAxis.x - srWorld.z*uAxis.y, srWorld.x*uAxis.y + srWorld.z*uAxis.x) + vec2(Rw.x*uAxis.x - Rw.z*uAxis.y, Rw.x*uAxis.y + Rw.z*uAxis.x) * 3.0 / max(-Rw.y, 0.15);
    float pool = 0.88 + 0.12 * sin(q.x * 1.6) * sin(q.y * 1.4);
    vec3 sheen = mix(vec3(trLum(sIrr)), sIrr, 0.5) * (0.15 + 0.35 * graze * graze) * pool;
    env = mix(env, max(env, sheen) + sheen * 0.2, ceilM);
  }
#endif
  if (pat == 24) { // corridor mirror: lit floor, far wall with piers, bright ceiling
    vec2 rx = vec2(Rw.x*uAxis.x - Rw.z*uAxis.y, Rw.x*uAxis.y + Rw.z*uAxis.x);
    vec2 px = vec2(vTPos.x, vTPos.z);
    float t = 6.0 / max(abs(rx.y), 0.05); vec2 hp = vec2(px.x + rx.x * t, 1.5 + Rw.y * t);
    vec3 c;
    if (hp.y > 3.0) { float k = 1.5 / Rw.y; vec2 q = px + rx * k; c = vec3(0.55) + 3.0 * step(0.93, fract(q.x / 3.5)) * step(0.8, fract(q.y / 2.5)); }
    else if (hp.y < 0.0) { float k = -1.5 / Rw.y; vec2 q = px + rx * k; c = vec3(0.42, 0.41, 0.4) * (0.9 + 0.2 * tH(floor(q))); }
    else { float m = fract(hp.x / 4.6); vec3 far = mix(vec3(0.34, 0.33, 0.32), vec3(0.5), smoothstep(0.0, 3.0, hp.y)) * (0.92 + 0.12 * step(0.5, fract(hp.x * 0.8)));
      c = mix(far, vec3(0.36, 0.27, 0.16) * (0.75 + 0.4 * tH(floor(hp * 12.0))), smoothstep(0.0, 0.04, m) * (1.0 - smoothstep(0.26, 0.3, m))); c += vec3(1.0, 0.9, 0.75) * smoothstep(2.6, 3.0, hp.y); }
    env = trSoft(c, 0.3) * 1.2;
  }
  if (uMirror.y > 0.5 && uInst.y == 0.0 && abs(srWorld.y - uMirror.x) < 0.03 && srWorldN.y > 0.8 && ro < 0.75) {
    vec4 cp = uReflM * vec4(srWorld, 1.0);
    vec2 ruv = cp.xy / cp.w + tBump * 0.02 + trJit * 0.15;
    // Rough floors stretch reflections along the view direction; polished ones stay nearly round.
    float graze = 1.0 - clamp(Vw.y, 0.0, 1.0);
    float len = (0.002 + ro * ro * 0.3) * (0.3 + graze), lod = 0.5 + max(ro - 0.1, 0.0) * 5.0;
    len += trSoftFloor * 0.02 * (0.4 + graze); lod += trSoftFloor * 1.15;
    len = max(len, trPolish * (TR_TIER >= 2 ? 0.017 : 0.013) * (0.3 + graze * graze)); lod = max(lod, trPolish * (TR_TIER >= 2 ? 1.9 : 1.5));
    vec3 mr = vec3(0.0); float ws = 0.0;
#if TR_TIER >= 2
    const int NT = 7;
#else
    const int NT = 4;
#endif
    float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
    for (int i = 0; i < NT; i++) {
      float t = (float(i) + 0.5 + jit * 0.6) / float(NT) * 2.0 - 1.0, wt = 1.0 - 0.6 * abs(t);
      mr += textureLod(uRefl, ruv + vec2(0.0, t * len), lod).rgb * wt; ws += wt;
    }
    mr /= ws;
    // Trim the broad haze and let the lamps stand out. Speckled granite keeps only faint, broad pools.
    float ml = trLum(mr);
    mr *= mix(0.55, 1.05, smoothstep(0.1, 1.0, ml)) + trStone * 0.5 * smoothstep(0.6, 2.0, ml) + trPolish * 0.5 * smoothstep(0.3, 1.2, ml);
    mr = trSoft(mr, 0.15 + trSoftFloor * 0.2) * uMirror.w * uLook.w * mix(1.0, 1.1, trSoftFloor);
    env = mix(mr, env, smoothstep(0.45, 0.75, ro));
  }
  // Lit signs keep deep blacks.
if (pat == 16) env *= mix(1.0, 0.35, min(tE * 1.5, 1.0));
` + reflectTail;

const fallback = /* glsl */ `
#ifndef SR_LIT
reflectedLight.directDiffuse *= 1.0 - tIn; reflectedLight.directSpecular *= 1.0 - tIn;
reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * (1.0 - tIn) + tIrr * tCav * BRDF_Lambert(material.diffuseColor);
reflectedLight.indirectSpecular += tIrr * 0.02;
#endif
`;


/**
 * Replaces the stock finish, light and reflections of the transit material for geometry lit by an offline bake.
 * The kit keeps ownership of the surrounding shader and declares every variable its later stages read,
 * so additions to the stock finish do not reach into baked materials. `TR_BAKED` is defined.
 */
export interface BakedSurface {
  /** Unique id for the shader cache. */ id: string;
  uniforms?: Record<string, THREE.IUniform>;
  /** Vertex declarations and code run after `vTCol`, `vTSurf`, `vTLight`, `vTPos`, `vTNrm`, `vTUv`, `tW` and `vTW` are set. */
  vertexHead?: string; vertex?: string;
  /** Fragment declarations. */
  head?: string;
  /** Replaces the stock patterns and finish. Reads `pat`, `tGn`, `tDp1`, `tDp2`, `tCurve`; writes `tAlb`, `tR`, `tM`, `tE`, `tCav`,
   *  `tdx`, `tdy` and the finish outputs `trAO`, `trSpec`, `trTilt`, `trSmudge`. */
  surface: string;
  /** Adjusts `tIrr` and `tE` before emission. Baked surfaces are always fully enclosed. */
  light?: string;
  /** Replaces the stock reflections and floor mirror. Reads `Vw`, `Rw`, `ro`; writes `env`, which starts at zero. */
  reflect: string;
  /** Highlight compression of emitters while reflections are captured: [floor mirror, probes]. */
  captured?: [number, number];
  /** Glass only: code run after `outgoingLight` and `diffuseColor.a` are set. Reads `specC`, `body`, `haze`, `fr`, `op`. */
  glass?: string;
}

// Baked surfaces are fully enclosed and carry their own light and occlusion, so the kit leaves out
// the stock light and wear inputs, the tangent frame of `tBump` and the outdoor terms.
const bakedVs = vs.replace(' attribute vec4 aLight;', '').replace('attribute vec4 aWear; varying vec4 vWear;', '');
const bakedVbody = vbody.replace(/vTLight = .*;/, 'vTLight = vec4(0.0, 0.0, 0.0, 1.0);').replace(' vWear = aWear;', '').replace(/#ifdef USE_INSTANCING\nvWear[^#]*#endif\n/, '');
const bakedBump = /* glsl */ `
float tRelief = 1.0;
if (trTilt != vec3(0.0)) {
  vec3 bn = mat3(viewMatrix) * vec3(trTilt.x*uAxis.x + trTilt.z*uAxis.y, trTilt.y, -trTilt.x*uAxis.y + trTilt.z*uAxis.x) * 0.5;
  tRelief = 1.0 + clamp(dot(bn, mat3(viewMatrix) * vec3(0.35, 0.85, 0.4)) * 1.5, -0.2, 0.2);
  normal = normalize(normal + bn);
}
`;
const bakedEmit = emit.replace(/if \(uInst.y[^\n]*\ntIrr \+= vec3\(uInst.x\);\n/, '').replace(/if \(tIn < 0.99[^\n]*\n/, '');
const bakedCtrl = /* glsl */ `
#ifdef SR_LIT
srIndoorMix = 1.0; srWetMask = 0.0; srPuddleMask = 0.0;
srLocalIrradiance = tIrr * tCav * trAO * tRelief;
// The bake holds this surface's own fittings.
srOwnFixtures = 1.0;
#endif
`;

const bakedChunks = (b: BakedSurface) => ({
  vs: bakedVs + (b.vertexHead ?? ''), vbody: bakedVbody + (b.vertex ?? ''), fs: fs + (b.head ?? ''), bump: bakedBump,
  surface: `${surfaceHead}${realismOutputs}\n${b.surface}\ndiffuseColor.rgb = tE >= 1.0 ? vec3(0.0) : tAlb * (1.0 - min(tE, 1.0) * 0.85);\nroughnessFactor = clamp(tR, 0.05, 1.0); metalnessFactor = tM;\n`,
  emit: bakedEmit.replace('float tEm', `${b.light ?? ''}\nfloat tEm`).replace('uMirror.z > 0.9 ? 0.2 : 0.12', b.captured ? `uMirror.z > 0.9 ? ${b.captured[0].toFixed(3)} : ${b.captured[1].toFixed(3)}` : '$&'),
  ctrl: bakedCtrl,
  reflect: `${reflectHead}  vec3 env = vec3(0.0);\n${b.reflect}\n${reflectTail}`,
});

export function makeMaterial(sh: Shared, inst = new THREE.Vector4(0, 0, 1, 0), baked?: BakedSurface) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1 });
  m.name = 'transit-uber';
  m.defines = { ...(m.defines ?? {}), SR_LOCAL_ENV: '', ...(baked ? { TR_BAKED: '', SR_NO_SURFACE: '', SR_OWN_LIGHTMAP: '' } : {}) };
  const C = baked ? bakedChunks(baked) : { vs, vbody, fs, surface, emit, ctrl, reflect, bump };
  m.userData.inst = inst; m.userData.pbr = 'own'; m.userData.wear = 'off';
  const { fields, ...uni } = sh;
  if (fields) m.userData.fields = sh;
  const tier = lookTier();
  extendMaterial(m, {
    id: 'transit-uber' + tier + (baked ? '-' + baked.id : ''), uniforms: { uField: { value: new THREE.Vector4() }, uField2: { value: new THREE.Vector4() }, ...uni, ...LOOK, ...wearUniforms, uInst: { value: inst }, ...baked?.uniforms } as Record<string, THREE.IUniform>,
    apply(s) {
      s.vertexShader = inject(inject(s.vertexShader, 'common', C.vs), 'begin_vertex', C.vbody);
      let f = inject(s.fragmentShader, 'common', fsHead + (baked ? realismPars(tier).replace('varying vec4 vWear;', '') : realismPars(tier)) + C.fs);
      f = inject(inject(f, 'metalnessmap_fragment', C.surface), 'normal_fragment_maps', C.bump);
      f = inject(f, 'emissivemap_fragment', C.emit);
      f = inject(f, 'lights_fragment_begin', C.ctrl, 'before');
      f = inject(f, 'lights_fragment_maps', C.reflect);
      s.fragmentShader = inject(f, 'lights_fragment_end', fallback);
    },
  });
  return m;
}

/** Glass: Fresnel-weighted reflection over a light tint. */
export function makeGlass(sh: Shared, inst = new THREE.Vector4(0, 0, 1, 0), baked?: BakedSurface) {
  const m = makeMaterial(sh, inst, baked);
  m.transparent = true; m.premultipliedAlpha = true; m.depthWrite = false; m.side = THREE.DoubleSide; m.forceSinglePass = true;
  m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.name = 'transit-glass'; m.defines = { ...m.defines, TR_GLASS: '' };
  extendMaterial(m, {
    id: 'transit-glass',
    apply(s) {
      s.fragmentShader = inject(s.fragmentShader, 'opaque_fragment', `
{
  float ndv = clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);
  float fr = 0.06 + 0.94 * pow(1.0 - ndv, 5.0);
  float op = vTSurf.w / 8.0; // emissive channel carries opacity
  vec3 specC = (reflectedLight.directSpecular + reflectedLight.indirectSpecular);
  vec3 body = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) * op;
  // Smudges scatter a little of the surrounding light.
  vec3 haze = (tIrr * tIn * 0.318 + 0.05 * (1.0 - tIn)) * trSmudge * 0.06;
  outgoingLight = specC * (0.95 - 0.3 * trSmudge) + body + haze;
  diffuseColor.a = clamp(op + fr * 0.5 + trSmudge * 0.03, 0.0, 0.95);${baked?.glass ? `\n${baked.glass}` : ''}
}`, 'before').replace('totalEmissiveRadiance = tAlb * tEm;', 'totalEmissiveRadiance = vec3(0.0); diffuseColor.rgb = tAlb;');
    },
  });
  return m;
}

export function toGeometry(a: MeshArrays) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(a.nrm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(a.uv, 2));
  g.setAttribute('aCol', new THREE.BufferAttribute(a.col, 4, true));
  g.setAttribute('aSurf', new THREE.BufferAttribute(a.surf, 4, true));
  g.setAttribute('aLight', new THREE.BufferAttribute(a.light, 4, true));
  g.setIndex(new THREE.BufferAttribute(a.idx, 1));
  const w = wearOf(a);
  if (w) { g.setAttribute('aWear', new THREE.BufferAttribute(w.attr, 4)); geoField.set(g, w.field); }
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

const geoField = new WeakMap<THREE.BufferGeometry, FloorField>();
/** Uploads the floor field recorded on `g` for the station part that owns `m`. */
export function bindField(g: THREE.BufferGeometry, m: THREE.Material) {
  const f = geoField.get(g), sh = m.userData.fields as Shared | undefined;
  if (!f || !sh?.fields || !sh.uField || sh.fields.held.has(f)) return;
  const at = sh.fields.set.putFields?.(f.data) ?? -1;
  if (at < 0) return;
  sh.fields.held.set(f, at); sh.fields.of.set(sh.uField, at);
  (sh.uField.value as THREE.Vector4).set(f.box[0], f.box[1], 1 / f.box[2], at);
  (sh.uField2?.value as THREE.Vector4 | undefined)?.set(1 / f.box[3], 0, 0, 0);
}
