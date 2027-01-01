/** Materials of the baked cabin: Cycles lightmap, parallax-corrected probes captured inside the car, shared wear. */
import * as THREE from 'three';
import { SR_GLSL, extendMaterial, inject } from '../../../../render/lighting/shared';
import { wearChunk } from '../../../../render/materials/wear/attach';
import { wearUniforms } from '../../../../render/materials/wear/state';
import type { Shared } from '../../kit/material';
import { LOOK, lookTier } from '../../kit/realism';
import { CAR } from '../../kit/stock';
import { LAMP_GAP } from '../../kit/tunnel';
import type { UV } from '../../kit/atlas';
import type { CarEnv } from '../cabin';
import type { Cells } from './art';
import { C951_SPEC, type CabinSpec } from './spec';

export interface CabinMeta {
  version: number; lmax: number; pmax: number; atlas: [number, number]; border: number; rough: number[];
  probes: [number, number, number][]; tiles: [number, number, number][][]; art: Cells;
  /** r g b roughness metal kind emission tinted */
  mats: number[][]; names: string[];
  stock?: string; spec?: CabinSpec;
  /** Rows of the trimmed artwork sheet. */
  artH?: number;
}
export const specOf = (m: CabinMeta) => m.spec ?? C951_SPEC;
export interface CabinTextures { light: THREE.Texture; probes: THREE.Texture; art: THREE.Texture }

/** Live tuning. uCab: x light gain, y reflection gain, z glass reflection, w contrast of the baked light.
 * uCabTint: rgb white balance, w lift of the ceiling. */
const looks = new Map<string, { uCab: THREE.IUniform<THREE.Vector4>; uCabTint: THREE.IUniform<THREE.Vector4> }>();
export function cabinTuning(id: string, s: CabinSpec) {
  let l = looks.get(id);
  if (!l) looks.set(id, (l = { uCab: { value: new THREE.Vector4(...s.tune.gain) }, uCabTint: { value: new THREE.Vector4(...s.tune.tint) } }));
  return l;
}
export const CABIN_LOOK = cabinTuning('c951', C951_SPEC);
if (typeof window !== 'undefined') Object.assign(window, { __cabinLook: CABIN_LOOK, __cabinLooks: looks });

const tints = (c: number[]) => c.map((h) => { const k = new THREE.Color(h); return new THREE.Vector3(k.r, k.g, k.b); });

const f = (v: number) => v.toFixed(4);
/** Shortest GLSL float literal. */
const g = (v: number) => (Number.isInteger(v) ? v.toFixed(1) : String(+v.toFixed(5)));
const PERIOD = 5.7;

const vertexPars = /* glsl */ `
attribute vec4 aInfo;
uniform float uCbCars;
varying vec3 vCP; varying vec3 vCN; varying vec3 vCT; varying float vCar;
#ifndef CAB_GLASS
attribute vec2 aLm; attribute vec2 aUv; attribute vec4 aLit;
uniform vec4 uCbSlots[SLOTS];
varying vec4 vCUv; varying vec4 vCInfo; varying vec3 vCLit;
#endif
`;
const pars = (m: CabinMeta) => vertexPars.replace('SLOTS', specOf(m).legacy ? '3' : '4');
const vertexBody = (m: CabinMeta) => {
  const s = specOf(m), cw = s.legacy ? 100 : 84;
  return /* glsl */ `
vec3 cP = (instanceMatrix * vec4(transformed, 1.0)).xyz;
vCN = mat3(instanceMatrix) * objectNormal;
float cI = clamp(floor(instanceMatrix[3].z / ${f(CAR)} + uCbCars * 0.5), 0.0, uCbCars - 1.0);
vCT = cP; vCP = vec3(cP.xy, cP.z - (cI - (uCbCars - 1.0) * 0.5) * ${f(CAR)});
vCar = ${s.scheme === 'inward' ? 'min(min(cI, uCbCars - 1.0 - cI), 2.0)' : 'mod(cI, 3.0)'};
#ifdef CAB_GLASS
vCar = ${s.legacy ? '' : 'aInfo.x > 1.5 ? -11.0 - vCar : '}aInfo.x > 0.5 ? -1.0 - vCar : vCar;
#else
vCInfo = aInfo; vCLit = aLit.rgb * aLit.rgb * ${f(m.lmax)};
vec2 cUv = aUv; int slot = int(aInfo.z + 0.5);${s.legacy ? '' : '\n// turned modules keep each display on its own side of the train\nif (instanceMatrix[0].x < 0.0) slot = slot == 1 ? 2 : slot == 2 ? 1 : slot == 3 ? 16 : slot == 16 ? 3 : slot;'}
if (slot >= 1 && slot <= 3) { vec4 r = uCbSlots[slot - 1]; cUv = mix(r.xy, r.zw, aUv); }
else if (slot == 4) cUv.y -= vCar * ${f(100 / 2048)};${s.legacy ? '' : '\nelse if (slot == 16) { vec4 r = uCbSlots[3]; cUv = mix(r.xy, r.zw, aUv); }'}
else if (slot >= 8) {
  // door codes run along the whole train
  float k = float(slot - 8), d = mod(k, 4.0), b = step(3.5, k);
  if (instanceMatrix[0].x < 0.0) { d = 3.0 - d; b = 1.0 - b; }
  cUv += vec2((${s.codes > 12 ? 'cI' : 'vCar'} * 4.0 + d) * ${f(cw / 2048)}, -b * ${f(64 / 2048)});
}
vCUv = vec4(aLm, cUv);
#endif
`;
};

const common = (m: CabinMeta) => {
  const [AW, AH] = m.atlas, T = m.tiles[0], S = specOf(m), L = S.lamp, B = S.box;
  const lv = T.map(([x, y, n]) => `vec3(${f(x)}, ${f(y)}, ${f(n)})`).join(', ');
  return SR_GLSL + /* glsl */ `
uniform sampler2D uCbProbes; uniform vec4 uCab; uniform vec4 uCabTint; uniform vec4 uGain; uniform vec4 uCabin; uniform vec4 uMirror;
uniform vec4 uCbInst; uniform vec4 uCbState; uniform vec3 uCbSeat[3];${S.legacy ? '' : ' uniform vec3 uCbTint[9];'}
varying vec3 vCP; varying vec3 vCN; varying vec3 vCT; varying float vCar;
const vec3 cTiles[5] = vec3[5](${lv});
float cLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 cSeat() { return uCbSeat[int(mod(vCar < 0.0 ? -vCar - 1.0 : vCar, 3.0) + 0.5)]; }
float cHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float cNoise(vec2 p) {
  vec2 i = floor(p), t = fract(p); t = t * t * (3.0 - 2.0 * t);
  return mix(mix(cHash(i), cHash(i + vec2(1, 0)), t.x), mix(cHash(i + vec2(0, 1)), cHash(i + 1.0), t.x), t.y);
}
float cLine(float d, float w, float fw) { return (1.0 - smoothstep(w - fw, w + fw, abs(d))) * clamp(w * 2.0 / max(fw, 1e-5), 0.0, 1.0); }
float cPulse(float z, float w) { float ph = abs(fract((z + uCbInst.y) / ${f(LAMP_GAP)}) - 0.5) * ${f(LAMP_GAP)}; return exp(-ph * ph / (w * w)); }

vec4 cFetch(int probe, int l, vec2 o) {
  vec3 t = cTiles[l];
  vec2 px = t.xy + vec2(0.0, float(probe) * ${f(T[0][2])}) + ${f(m.border)} + o * (t.z - ${f(2 * m.border)});
  vec4 s = textureLod(uCbProbes, px / vec2(${f(AW)}, ${f(AH)}), 0.0);
  s.r = (exp2(s.r * ${f(Math.log2(1 + m.pmax * 16))}) - 1.0) / 16.0;
  return s;
}
vec4 cProbe(int probe, vec3 d, float lod) {
  d /= abs(d.x) + abs(d.y) + abs(d.z);
  vec2 o = d.xz;
  if (d.y < 0.0) o = (1.0 - abs(o.yx)) * vec2(o.x >= 0.0 ? 1.0 : -1.0, o.y >= 0.0 ? 1.0 : -1.0);
  o = o * 0.5 + 0.5;
  int l = int(min(floor(lod), 3.0));
  return mix(cFetch(probe, l, o), cFetch(probe, l + 1, o), clamp(lod - float(l), 0.0, 1.0));
}
// Probe instance k along the car, in steps of 2.85 m; k = 3 is the car end.
vec4 cAt(float k, vec3 H, float lod) {
  if (abs(k) == 3.0) { float s = sign(k); vec3 d = H - vec3(0.0, ${f(m.probes[2][1])}, s * ${f(m.probes[2][2])}); d.xz *= s; return cProbe(2, d, lod); }
  int p = int(mod(abs(k), 2.0) + 0.5);
  return cProbe(p, H - vec3(0.0, ${f(m.probes[0][1])}, k * ${f(PERIOD / 2)}), lod);
}
vec3 cOutside(vec3 R) {
  vec3 hall = vec3(0.42 + 0.25 * smoothstep(0.0, 0.6, R.y)) * uGain.x;
  vec3 tun = vec3(${S.legacy ? '0.06' : '0.02'}) + vec3(1.0, 0.8, 0.55) * ${S.legacy ? '0.8' : '0.06'} * cPulse(vCT.z, 1.5) * step(R.x * uCbState.y, 0.0);
  return mix(tun, hall, uCbState.x);
}
// Radiance arriving at P from direction R, both in car space.
${S.legacy ? '' : 'bool cNearProbe = false;\n'}vec3 cEnv(vec3 P, vec3 R, float rough) {
  vec3 p = clamp(P, vec3(-1.5, 0.01, -${S.legacy ? '10.7' : '11.5'}), vec3(1.5, 2.25, ${S.legacy ? '10.7' : '11.5'}));
  vec3 r = R + vec3(equal(R, vec3(0.0))) * 1e-4;
  // the box narrows at seat height so benches land in the right place
  vec3 hi = vec3(${g(B.x)}, ${g(B.y)}, ${g(B.z)}), lo = vec3(-${g(B.x)}, 0.0, -${g(B.z)});
  vec3 tt = max((hi - p) / r, (lo - p) / r);
  float t = min(min(tt.x, tt.y), tt.z);
  vec3 H = p + r * t;
  if (H.y < 0.95 && abs(H.x) > 1.15 && abs(r.x) > 1e-3 && abs(p.x) < 1.15) {
    float t2 = (sign(r.x) * ${g(B.seatX)} - p.x) / r.x; vec3 H2 = p + r * t2;
    float dz = abs(mod(H2.z, ${f(PERIOD)}) - ${f(PERIOD / 2)});
    if (H2.y > 0.0 && H2.y < ${g(B.seatY)} && dz > 1.15 && abs(H2.z) < 7.5) H = H2;
  }
  float lod = clamp(rough < 0.12 ? rough / 0.12 : rough < 0.25 ? 1.0 + (rough - 0.12) / 0.13 : rough < 0.4 ? 2.0 + (rough - 0.25) / 0.15 : 3.0 + (rough - 0.4) / 0.25, 0.0, 4.0);
  // The bay probe is repeated along the car and chosen per view, crossfading between neighbours,
  // so reflections neither tear within a frame nor jump while walking.
  float q = (vCP.z + (transpose(vCRot) * vViewPosition).z) / ${f(PERIOD)};${S.legacy ? '' : `
  // glass seen at a slant reflects parts of the car far from the viewer, so it reads the nearest probe
  if (cNearProbe) q = clamp(H.z / ${f(PERIOD)}, -1.0, 1.0);`}
  float k = floor(q) * 2.0, f = smoothstep(0.35, 0.65, fract(q));
  float w = smoothstep(8.0, 9.6, abs(H.z)) * smoothstep(6.5, 8.5, abs(P.z));${S.legacy ? '' : '\n  if (cNearProbe) w = smoothstep(8.0, 9.6, abs(H.z));'}
  vec4 s = vec4(0.0);
  if (w < 1.0) {
    if (f <= 0.0) s = cAt(k, H, lod); else if (f >= 1.0) s = cAt(k + 2.0, H, lod);
    else s = mix(cAt(k, H, lod), cAt(k + 2.0, H, lod), f);
  }
  if (w > 0.0) s = mix(s, cAt(3.0 * sign(H.z), H, lod), w);
  float c = s.g * 2.0 - 1.0;
  vec3 col = vec3(1.0 + c, 1.0, 1.0 - c); col /= cLum(col);
  vec3 seat = cSeat(); seat /= 0.42;
  col = mix(col, seat, s.b) * s.r;
  return (col + cOutside(R) * s.a) * uCab.y * uCabin.z * uGain.x;
}
// Soft, stretched sheen of the two lamp rows. The probes supply the rest of the room.
float cSheen(vec3 P, vec3 R, float rough) {
  if (R.y < 0.02) return 0.0;
  float t = (${g(L.y)} - P.y) / R.y;
  vec3 H = P + R * t;
  float w = 0.07 + t * rough * 0.17;
  float dx = max(abs(abs(H.x) - ${g(L.x)}) - ${g(L.w)}, 0.0);
  float across = exp(-dx * dx / (w * w)) * (0.16 / (0.12 + w * 1.2));
  // gaps between fittings blur away with distance
  float gap = abs(fract(H.z / ${g(L.pitch)}) - 0.5) * ${g(L.pitch)}, b = 0.05 + t * rough * 0.4;
  float along = mix(1.0 - smoothstep(${g(L.len / 2)} - b, ${g(L.len / 2)} + b, gap), ${g(Math.round((L.len / L.pitch) * 100) / 100)}, clamp(b / 0.7, 0.0, 1.0));
  return across * mix(1.0, along, 0.75) * step(abs(vCT.z + R.z * t), uCbState.w);
}
${S.legacy ? '' : `// Broad satin sheen of both lamp rows on the floor, merging toward the middle of the aisle.
float cSatin(vec3 P, vec3 R, float rough) {
  if (R.y < 0.02) return 0.0;
  float t = (${g(L.y)} - P.y) / R.y;
  vec3 H = P + R * t;
  float w = 0.3 + t * rough * 0.2;
  vec2 dx = (H.x - vec2(${g(L.x)}, -${g(L.x)})) / w;
  vec2 e = exp(-dx * dx);
  return (e.x + e.y) * (0.3 / (0.3 + w)) * step(abs(vCT.z + R.z * t), uCbState.w);
}
`}vec3 cGrade(vec3 c) {
  c *= 0.75 * uCabTint.rgb;
  float l = cLum(c);
  return max(mix(vec3(l), c, 1.0), 0.0);
}
`;
};

const surfacePars = (m: CabinMeta) => /* glsl */ `
uniform sampler2D uCbLight; uniform sampler2D uCbArt; uniform sampler2D uCbLive;
uniform vec4 uCbMat[${m.mats.length * 2}];
varying vec4 vCUv; varying vec4 vCInfo; varying vec3 vCLit;
`;

const id = (m: CabinMeta, n: string) => m.names.indexOf(n);
const v3 = (b: number[], o: number) => `vec3(${[0, 2, 4].map((i) => g(b[i + o])).join(', ')})`;
/** Panels, floor and seats of the types built after the C951. */
const finishes = (m: CabinMeta, S: CabinSpec) => {
  return /* glsl */ `if (cK == 0) { // painted panels
  cAlb *= 1.0 + cVar * 0.03; cR += cVar * 0.05;
  if (cId == ${id(m, 'ceil')}) {
    // joints between ceiling panels, kept clear of the displays
    float j = (fract(vCP.z / ${g(S.lamp.pitch)} + 0.5) - 0.5) * ${g(S.lamp.pitch)};
    float dz = abs(mod(vCP.z, ${f(PERIOD)}) - ${f(PERIOD / 2)});
    float s = cLine(j, 0.003, cFw) * (abs(vCP.x) > 1.05 ? step(0.7, dz) : 1.0);
    cAlb *= 1.0 - 0.55 * s;
    cAlb *= 0.985 + 0.03 * cHash(vec2(floor(vCP.z / ${g(S.lamp.pitch)}), sign(vCP.x)));
  }
} else if (cK == 1) { // dark, finely flecked vinyl laid in two runs
  float g = cNoise(vCP.xz * 220.0), g2 = cNoise(vCP.xz * 520.0 + 7.0);
  float k1 = 1.0 - smoothstep(0.003, 0.01, cFw), k2 = 1.0 - smoothstep(0.0012, 0.004, cFw);
  cAlb *= 1.0 + (g - 0.5) * 0.22 * k1 + (g2 - 0.5) * 0.25 * k2;
  float worn = cNoise(vCP.xz * vec2(2.5, 0.8) + vCar * 7.0);
  cAlb *= 0.98 + 0.04 * worn;
  cAlb *= 1.0 - 0.3 * cLine(vCP.x, 0.0025, cFw);
  cR = ${g(S.tune.floor?.[0] ?? 0.4)} + (g - 0.5) * 0.03 * k1;
} else if (cK == 2) { // glossy moulded shell
  cAlb *= 1.0 + cVar * 0.03;
  if (cId != ${id(m, 'perch')} && abs(cN.z) < 0.9) {
    float edge = 0.235 - abs(cM2.y);
    cAlb *= (1.0 - 0.35 * cLine(edge, 0.003, cFw)) * mix(0.92, 1.0, smoothstep(0.0, 0.025, edge));
    cR += 0.04 * (1.0 - smoothstep(0.05, 0.16, abs(cM2.y))) * smoothstep(0.5, 0.9, cN.y);
  } else if (cId == ${id(m, 'perch')}) {
    vec2 q = cM2 / 0.012; q.x += 0.5 * mod(floor(q.y), 2.0);
    float w = cFw / 0.012;
    float dots = mix(1.0 - smoothstep(0.22 - w, 0.22 + w, length(fract(q) - 0.5)), 0.15, smoothstep(0.15, 0.5, w));
    cAlb *= 1.0 - 0.15 * dots; cR += dots * 0.1;
  }
`;
};
const surface = (m: CabinMeta) => {
  const S = specOf(m), L = S.lamp, old = !!S.legacy, P = g(L.pitch);
  return /* glsl */ `
int cId = int(vCInfo.x + 0.5);
vec4 cA = uCbMat[cId * 2], cB = uCbMat[cId * 2 + 1];
int cK = int(cB.y + 0.5);
vec3 cAlb = cA.rgb; float cR = cA.a, cM = cB.x, cE = cB.z, cVar = vCInfo.y / 255.0 - 0.5;
vec3 cN = normalize(vCN);
vec2 cM2 = vCUv.zw;
// Only artwork is laid out for a 2048-row canvas; other surfaces keep their own coordinates.
${(m.artH ?? 2048) === 2048 ? '' : `if (cK == 11 || cK == 15 || cK == 16) cM2.y = 1.0 - (1.0 - cM2.y) * ${f(2048 / m.artH!)};
`}vec2 cDx = dFdx(cM2), cDy = dFdy(cM2);
float cFw = max(length(cDx), length(cDy));
// thin tubes far away take a softer reflection so they do not sparkle
float cTurn = cK == 3 ? 0.04 + length(vViewPosition) * 0.025 : 0.0;
vec4 cL = vCInfo.w > 0.5 ? vec4(vCLit, 1.0) : textureLod(uCbLight, vCUv.xy, 0.0);
if (vCInfo.w < 0.5) cL.rgb = cL.rgb * cL.rgb * ${f(m.lmax)};
vec3 cIrr = cL.rgb; float cAO = cL.a;
bool cVent = false;
bool cCeil = cId == ${m.names.indexOf('ceil')} && vCP.y > 1.94;
if (!cCeil) {
  float l = max(cLum(cIrr), 1e-3);
  cIrr *= 1.45 * pow(l / 1.45, uCab.w) / l;
  // deepen the baked shading in corners and under overhangs
  cIrr *= mix(${old ? '0.72' : '0.8'}, 1.0, smoothstep(0.2, 0.95, cAO));
}
// Real fittings spill light sideways onto the ceiling, which downward area lights miss.
float cUp = smoothstep(1.9, 2.25, vCP.y) * smoothstep(0.2, 0.8, -cN.y);
if (cCeil) {
  // Keep the baked falloff, and add the wash each fitting throws onto the panels beside it.
  float l = max(cLum(cIrr), 0.05);
  float gap = abs(fract(vCP.z / ${P}) - 0.5) * ${P};
  float wash = exp(-abs(abs(vCP.x) - ${g(L.x)}) * 2.6) * mix(1.0, 0.7, smoothstep(${g(L.len / 2 - 0.14)}, ${g(L.pitch / 2 - 0.0025)}, gap));
  cIrr *= 0.8 * pow(l / 0.8, ${old ? '0.45' : '0.3'}) / l * (0.82 + 0.55 * wash);
  cUp = 1.0;
}
if (vCP.y > ${g(S.vent[2])} && abs(vCP.x) > ${g(S.vent[0])} && abs(vCP.x) < ${g(S.vent[1])} && cK != 3) {
  // grilles catch light from the lamps beside them
  cIrr = max(cIrr, vec3(${old ? '1.3' : '0.9'})); cUp = 0.0; cVent = true;
}
cIrr *= 1.0 + uCabTint.w * cUp;
// The car ends are lit by one pair of lamps; lift them toward the exposure of the photos.
cIrr *= 1.0 + ${g(S.tune.endLift)} * smoothstep(8.6, 10.2, abs(vCP.z));${S.tune.locker ? `\n// light from the saloon reaches into the extinguisher locker\nvec3 cLk = vec3(vCP.x * sign(vCP.z), vCP.y, abs(vCP.z));
if (all(greaterThan(cLk, ${v3(S.tune.locker, 0)})) && all(lessThan(cLk, ${v3(S.tune.locker, 1)}))) cIrr = max(cIrr, vec3(${g(S.tune.locker[6])}));` : ''}
vec3 cTilt = vec3(0.0); float cSpec = cVent ? 0.3 : 1.0;
vec3 cT = abs(cN.y) > 0.7 ? vec3(1, 0, 0) : normalize(vec3(cN.z, 0.0, -cN.x) + 1e-5), cBt = cross(cN, cT);
vec2 cW = vec2(dot(vCP, cT), dot(vCP, cBt));
${old ? 'if (cB.w > 0.5) cAlb = cK == 0 ? mix(cSeat(), vec3(cLum(cSeat())), 0.1) * 1.1 : cSeat();' : 'if (cB.w > 0.5) cAlb = uCbTint[int(cB.w - 0.5) * 3 + int(vCar + 0.5)];'}
float cNear = 1.0 - smoothstep(0.002, 0.008, cFw);

${old ? `if (cK == 0) { // painted panels
  cAlb *= 1.0 + cVar * 0.03; cR += cVar * 0.05;
  if (cN.y < -0.3 && vCP.y > 1.94) {
    // joints between ceiling panels
    float j = (fract(vCP.z / 1.425 + 0.5) - 0.5) * 1.425;
    float s = cLine(j, 0.003, cFw);
    cAlb *= 1.0 - 0.6 * s;
    cAlb *= 0.985 + 0.03 * cHash(vec2(floor(vCP.z / 1.425), sign(vCP.x)));
  } else if (abs(cN.x) > 0.9 && abs(vCP.x) > 1.46) {
    float dz = abs(mod(vCP.z, ${f(PERIOD)}) - ${f(PERIOD / 2)});
    float s = abs(vCP.z) < 7.8 ? cLine(dz - 1.37, 0.0025, cFw) : cLine(abs(vCP.z) - 10.04, 0.0025, cFw);
    cAlb *= 1.0 - 0.55 * s;
  }
} else if (cK == 1) { // speckled vinyl
  float g = cNoise(vCP.xz * 160.0), g2 = cNoise(vCP.xz * 420.0 + 7.0);
  float k1 = 1.0 - smoothstep(0.004, 0.012, cFw), k2 = 1.0 - smoothstep(0.0015, 0.005, cFw);
  cAlb *= 1.0 + (g - 0.5) * 0.16 * k1 + (g2 - 0.5) * 0.2 * k2;
  cAlb *= 0.98 + 0.04 * cNoise(vCP.xz * 1.3);
  float dz = mod(vCP.z, ${f(PERIOD)}) - ${f(PERIOD / 2)};
  float seam = max(cLine(dz, 0.003, cFw), cLine(abs(abs(vCP.z) - 5.7), 0.003, cFw));
  seam = max(seam, cLine(abs(vCP.x) - 0.98, 0.002, cFw) * step(0.95, abs(dz)));
  cAlb *= 1.0 - 0.35 * seam;
  cR += (g - 0.5) * 0.06 * k1 + (cNoise(vCP.xz * vec2(2.0, 0.7)) - 0.5) * 0.08;
} else if (cK == 2) { // moulded seat with a dotted inlay
  cAlb *= 1.0 + cVar * 0.02;
  if (cId != ${m.names.indexOf('perch')}) {
    vec2 q = cM2 / 0.011; q.x += 0.5 * mod(floor(q.y), 2.0);
    float d = length(fract(q) - 0.5), w = cFw / 0.011;
    float dots = mix(1.0 - smoothstep(0.24 - w, 0.24 + w, d), 0.18, smoothstep(0.15, 0.5, w));
    float zone = (1.0 - smoothstep(0.17, 0.19, abs(cM2.y))) * smoothstep(0.16, 0.2, cM2.x) * (1.0 - smoothstep(0.98, 1.02, cM2.x));
    dots *= zone;
    cAlb = mix(cAlb, cB.w > 0.5 ? cAlb * 1.2 + 0.06 : cAlb * 1.2 + 0.16, dots * (cB.w > 0.5 ? 0.5 : 0.9));
    cR += dots * 0.15;
    // the joint between neighbouring shells
    float edge = 0.235 - abs(cM2.y);
    float joint = cLine(edge, 0.0025, cFw);
    cAlb *= (1.0 - 0.18 * joint) * mix(0.94, 1.0, smoothstep(0.0, 0.02, edge));
    // rubbed smoother where people sit
    cR -= 0.05 * (1.0 - smoothstep(0.05, 0.2, abs(cM2.y))) * smoothstep(0.5, 0.9, cN.y);
  } else {
    float r = sin(cM2.x * 900.0) * 0.5 + 0.5;
    cAlb *= 1.0 + (r - 0.5) * 0.12 * cNear;
  }
` : finishes(m, S)}} else if (cK == 4) { // brushed sheet
  float b = cNoise(vec2(cW.x * 3.0, cW.y * 300.0)) * cNear + cNoise(vec2(cW.x * 2.0, cW.y * 40.0)) - 0.5 - 0.5 * cNear;
  cAlb *= 1.0 + b * 0.12; cR += b * 0.08;
} else if (cK == 8) { // grooves
  if (vCP.y < 0.1) { float g = cLine((fract(vCP.x / 0.015) - 0.5) * 0.015, 0.003, cFw); cAlb *= 1.0 - 0.6 * g; }
} else if (cK == 9) { // tread plate
  vec2 q = mat2(0.707, 0.707, -0.707, 0.707) * vCP.xz / 0.03; vec2 c = fract(q) - 0.5;
  if (mod(floor(q.x) + floor(q.y), 2.0) > 0.5) c = c.yx;
  float bump = (1.0 - smoothstep(0.6, 1.0, length(c * vec2(2.6, 9.0)))) * (1.0 - smoothstep(0.005, 0.02, cFw));
  cAlb *= 0.85 + 0.4 * bump; cR -= bump * 0.1;
  cTilt = vec3(c.x, 0.0, c.y) * bump * 0.4;
} else if (cK == 13) { // perforated speaker
  ${old ? 'vec2 q = cM2 / 0.006; float w = cFw / 0.006;' : `float pitch = cId == ${id(m, 'grille')} ? 0.02 : 0.006; vec2 q = cM2 / pitch; float w = cFw / pitch;`}
  cAlb *= 1.0 - ${old ? '0.6' : '0.85'} * mix(1.0 - smoothstep(0.3 - w, 0.3 + w, length(fract(q) - 0.5)), 0.28, smoothstep(0.2, 0.6, w));
} else if (cK == 11) { // artwork over the wall colour
  vec4 a = textureGrad(uCbArt, cM2, cDx, cDy);
  cAlb = mix(uCbMat[${m.names.indexOf('wall') * 2}].rgb, a.rgb * (cId == ${m.names.indexOf('print')} ? 0.85 : 0.8), a.a);
} else if (cK == 12) {
  int slot = int(vCInfo.z + 0.5);
  cAlb = textureGrad(uCbLive, cM2, cDx, cDy).rgb;
  ${old ? `if (slot == 3) {
    // dot-matrix LED
    float l = cLum(cAlb) * 1.6;
    vec2 q = vCP.xy / 0.005; float w = cFw / 0.005;
    float px = mix(1.0 - smoothstep(0.25, 0.5, length(fract(q) - 0.5)), 0.45, smoothstep(0.3, 0.8, w));
    cAlb = vec3(1.0, 0.42, 0.08) * l * (0.4 + px * 1.6);
  }` : ''}
  cSpec = 0.5;
}${old ? '' : `
else if (cK == 14) { cAlb *= 1.0 + cVar * 0.06; } // moulded grip
else if (cK == 15) { cAlb = textureGrad(uCbArt, cM2, cDx, cDy).rgb * 0.85; } // print on glass
else if (cK == 16) { cAlb = textureGrad(uCbArt, cM2, cDx, cDy).rgb; } // lit sign`}

// shared wear, in car space
int wc = cK == 1 ? WEAR_TILE : cK == 2 || cB.w > 0.5 ? WEAR_PLASTIC : cM > 0.5 ? WEAR_METAL : cK == 0 || cK == 11 ? WEAR_PAINT : WEAR_NONE;
WearIn w = wearInput(wc, vCP + vec3(0.0, 0.0, vCar * 31.0), cN);
w.above = max(vCP.y, 0.0); w.indoor = 1.0; w.zones = 0.0;
float cDoor = abs(mod(vCP.z, ${f(PERIOD)}) - ${f(PERIOD / 2)});
if (cK == 1) { w.walk = max(1.0 - smoothstep(0.3, 0.9, abs(vCP.x)), 1.0 - smoothstep(0.5, 1.0, cDoor)); w.satin = ${old ? '1.0' : '0.6'}; w.k = 0.6; }
if (cK == 3) { w.touch = smoothstep(0.8, 1.0, vCP.y) * (1.0 - smoothstep(1.6, 1.9, vCP.y)) * 0.3; w.k = 0.4; }
if (cK == 2) { w.touch = 0.3; w.satin = 1.0; }
w.corner = (1.0 - cAO) * (cUp > 0.5 ? 0.15 : 0.6);
${old ? '' : 'w.k *= cK == 1 ? 0.25 : 0.4;\n'}WearOut wo = wearApply(w, cAlb, cR, cM);
cTilt += wo.tilt * (cK == 1 || cK == 3 ? 0.3 : cK == 4 ? 0.0 : 1.0); cSpec *= wo.spec;

diffuseColor.rgb = cE > 0.0 ? vec3(0.0) : min(cAlb, vec3(0.95));
roughnessFactor = clamp(cR, 0.05, 1.0); metalnessFactor = cM;
`;
};

export interface CabinUniforms { inst: THREE.Vector4; env: CarEnv; live: THREE.Texture; slots: UV[]; cars: number }

const key = (m: CabinMeta) => `transit-cabin-${m.stock ?? 'c951'}`;

function base(m: CabinMeta, tx: CabinTextures, sh: Shared, u: CabinUniforms) {
  const S = specOf(m), C = S.colours;
  return {
    ...cabinTuning(m.stock ?? 'c951', S), ...wearUniforms, uCabin: LOOK.uCabin, uGain: sh.uGain, uMirror: { value: u.env.mirror },
    uCbProbes: { value: tx.probes }, uCbInst: { value: u.inst }, uCbState: { value: u.env.state }, uCbCars: { value: u.cars },
    uCbSeat: { value: tints(C.seat) },
    ...(S.legacy ? {} : { uCbTint: { value: tints([...C.seat, ...(C.reserved ?? C.seat), ...(C.grip ?? C.seat)]) } }),
  } as Record<string, THREE.IUniform>;
}

export function cabinMaterial(m: CabinMeta, tx: CabinTextures, sh: Shared, u: CabinUniforms) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1 });
  mat.name = 'transit-cabin';
  mat.defines = { ...mat.defines, SR_LOCAL_ENV: '', SR_NO_DIRECT: '', SR_OWN_LIGHTMAP: '' };
  mat.userData.pbr = 'own'; mat.userData.wear = 'off';
  const table = new Float32Array(m.mats.flat());
  const tier = lookTier(), S = specOf(m), old = !!S.legacy;
  const [, glint, room, mirror] = S.tune.floor ?? [0.3, 2.6, 1.3, 0.65], [sr, sg, sl] = S.tune.seat ?? [0.38, 1.1, 0.8];
  extendMaterial(mat, {
    id: `${key(m)}${tier}`,
    uniforms: { ...base(m, tx, sh, u), uCbLight: { value: tx.light }, uCbArt: { value: tx.art }, uCbLive: { value: u.live }, uCbMat: { value: table }, uCbSlots: { value: u.slots.map((s) => new THREE.Vector4(...s)) }, uCbRefl: u.env.refl, uCbReflM: { value: u.env.reflM } },
    apply(s) {
      s.vertexShader = inject(inject(s.vertexShader, 'common', pars(m) + 'varying mat3 vCRot;'), 'begin_vertex', vertexBody(m) + 'vCRot = mat3(modelViewMatrix);');
      let fr = inject(s.fragmentShader, 'common', 'varying mat3 vCRot;\n' + common(m) + surfacePars(m) + (tier >= 2 ? '#define CAB_MIRROR\nuniform sampler2D uCbRefl; uniform mat4 uCbReflM;\n' : '') + wearChunk());
      fr = inject(fr, 'metalnessmap_fragment', surface(m));
      fr = inject(fr, 'normal_fragment_maps', 'normal = normalize(normal + vCRot * cTilt);');
      fr = inject(fr, 'emissivemap_fragment', `
cIrr *= uGain.x * uCbInst.z * uCab.x * (uCabin.x / 0.8);
if (uCbInst.w > 0.0) cIrr += vec3(1.0, 0.8, 0.55) * uCbInst.w * cPulse(vCT.z, 1.8) * 0.45 * (0.3 + 0.7 * smoothstep(-1.2, 1.4, -vCP.x * uCbState.y));
totalEmissiveRadiance = cAlb * cE * uGain.y * uCabin.w;
if (uMirror.z > 0.5) totalEmissiveRadiance /= 1.0 + max(totalEmissiveRadiance.r, totalEmissiveRadiance.g) * (uMirror.z > 0.9 ? 0.35 : 0.12);`);
      fr = inject(fr, 'lights_fragment_begin', `#ifdef SR_LIT
srIndoorMix = 1.0; srWetMask = 0.0; srPuddleMask = 0.0; srLocalIrradiance = cIrr; srOwnFixtures = 1.0;
#endif`, 'before');
      fr = inject(fr, 'lights_fragment_maps', `
reflectedLight.directDiffuse = vec3(0.0); reflectedLight.directSpecular = vec3(0.0);
{
  mat3 toCar = transpose(vCRot);
  vec3 V = normalize(toCar * vViewPosition), N = normalize(toCar * normal), R = reflect(-V, N);
  float ro = material.roughness;
  vec3 env = vec3(0.0);
  float gain = uCab.y * uCabin.z * uGain.x;
  vec3 lampC = vec3(${S.lamp.colour.map(g).join(', ')});
  if ((cE <= 0.0 || cK == 12) && uMirror.z < 0.5) {
    if (ro < 0.75) {
      vec3 O = vCP + cN * 0.02;
      if (cK == 1) {
        vec3 glint = lampC * ${old ? 'cSheen' : 'cSatin'}(O, R, ro) * ${g(glint)} * gain;${old ? '' : '\n        // the sheen eases gently along the aisle and stays straight\n        glint *= 0.9 + 0.2 * cNoise(vec2(vCP.z * 0.4, 3.0));'}
        // two taps stretch the room along the view
        env = 0.5 * (cEnv(O, R, max(ro, 0.3)) + cEnv(O, normalize(R + vec3(0.0, 0.12, 0.0)), max(ro, 0.3)));
        env = env / (1.0 + env * 0.8) * ${g(room)} + glint;
#ifdef CAB_MIRROR
        if (uMirror.y > 0.5) {
          vec3 W = transpose(mat3(viewMatrix)) * (-vViewPosition - viewMatrix[3].xyz);
          vec4 cp = uCbReflM * vec4(W, 1.0);
          float len = ${old ? '0.012' : '0.025'} + 0.03 * (1.0 - clamp(V.y, 0.0, 1.0));
          vec3 mr = vec3(0.0);
          for (int i = 0; i < 7; i++) mr += textureLod(uCbRefl, cp.xy / cp.w + vec2(0.0, (float(i) / 3.0 - 1.0) * len), ${old ? '2.5' : '3.5'}).rgb;
          mr /= 7.0;
          env = mix(env, mr / (1.0 + mr * 0.3) * ${g(room)} * uCabin.z + glint * 0.8, ${g(mirror)});
        }
#endif
        env *= 1.15;
      } else if (cK == 4) {
        // brushed sheet stretches highlights vertically
        vec3 S = vec3(0.0, 0.35, 0.0);
        env = 0.5 * (cEnv(O, normalize(R + S), 0.65) + cEnv(O, normalize(R - S), 0.65));
        env = mix(vec3(cLum(env)), env, 0.4) * (1.1 + 0.5 * clamp(R.y + 0.3, 0.0, 1.0));
      } else if (cK == 2) {
        env = cEnv(O, R, max(ro, ${g(sr)})) * ${g(sg)} + lampC * cSheen(O, R, max(ro, ${old ? '0.4' : g(sr)})) * ${g(sl)} * gain;${old ? '' : '\n      } else if (cK == 14) {\n        env = cEnv(O, R, max(ro, 0.25)) * 1.2 + lampC * cSheen(O, R, 0.3) * 1.2 * gain;'}
      } else if (cK == 0 || cK == 11) env = cEnv(O, R, max(ro, 0.45));
      else {
        float q = max(ro, min(0.5, 0.2 + cTurn * 2.0));
        env = cEnv(O, R, q);
        if (cK == 3) env = env * 1.15 + lampC * cSheen(O, R, q) * 1.5 * gain;
      }
    } else env = cIrr * RECIPROCAL_PI;
  } else if (cE <= 0.0) env = cIrr * RECIPROCAL_PI;
  // occluded corners see less of the room
  float occ = mix(0.35, 1.0, cAO) * clamp(0.55 + cLum(cIrr) * 0.35, 0.6, 1.15);
  radiance = env * occ * cSpec * uCab.x;
}`);
      fr = inject(fr, 'opaque_fragment', 'if (uMirror.z < 0.5) outgoingLight = cGrade(outgoingLight);', 'before');
      s.fragmentShader = fr;
    },
  });
  return mat;
}

/** Two swept arcs etched into the draught screens. */
const FROST = /* glsl */ `
float cFrost(vec2 p) {
  if (vCar > -10.0) return 0.0;
  vec2 q = vec2(abs(p.x) - 1.52, p.y - 0.98);
  if (abs(p.x) < 1.0 || p.y < 0.6 || p.y > 1.4) return 0.0;
  float fw = max(fwidth(q.x), 0.002), o = 0.0;
  for (int i = 0; i < 2; i++) {
    vec2 c = q - vec2(0.0, i == 0 ? 0.12 : -0.12);
    float a = atan(c.y, -c.x), w = 0.022 * sin(clamp((a + 1.1) / 2.2, 0.0, 1.0) * 3.1416);
    o = max(o, (1.0 - smoothstep(w - fw, w + fw, abs(length(c) - 0.36))) * step(0.002, w));
  }
  return o * 0.6;
}
`;

export function cabinGlass(m: CabinMeta, tx: CabinTextures, sh: Shared, u: CabinUniforms) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.05, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  mat.forceSinglePass = true;
  mat.blending = THREE.CustomBlending; mat.blendSrc = THREE.OneFactor; mat.blendDst = THREE.OneMinusSrcAlphaFactor;
  mat.name = 'transit-cabin-glass';
  mat.defines = { ...mat.defines, SR_LOCAL_ENV: '', SR_NO_DIRECT: '', SR_OWN_LIGHTMAP: '', CAB_GLASS: '' };
  mat.userData.pbr = 'own'; mat.userData.wear = 'off';
  const S = specOf(m), old = !!S.legacy, [f0, f1, o0, o1] = S.tune.glass ?? [0.2, 0.24, 0.38, 0.62];
  extendMaterial(mat, {
    id: `${key(m)}-glass${lookTier()}`, uniforms: base(m, tx, sh, u),
    apply(s) {
      s.vertexShader = inject(inject(s.vertexShader, 'common', pars(m) + 'varying mat3 vCRot;'), 'begin_vertex', vertexBody(m) + 'vCRot = mat3(modelViewMatrix);');
      let fr = inject(s.fragmentShader, 'common', 'varying mat3 vCRot;\n' + common(m) + (old ? '' : FROST) + wearChunk());
      fr = inject(fr, 'lights_fragment_begin', '#ifdef SR_LIT\nsrIndoorMix = 1.0; srWetMask = 0.0; srPuddleMask = 0.0;\n#endif', 'before');
      fr = inject(fr, 'opaque_fragment', `{
  mat3 toCar = transpose(vCRot);
  vec3 V = normalize(toCar * vViewPosition), N = normalize(toCar * normal);
  vec3 eye = vCP + toCar * vViewPosition;
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  vec3 alb = vec3(0.0); float ro = 0.05, me = 0.0;
  WearIn w = wearInput(WEAR_GLASS, vCP, N); w.above = vCP.y; w.indoor = 1.0; w.zones = 0.0;
  w.touch = 0.4 * smoothstep(0.9, 1.1, vCP.y) * (1.0 - smoothstep(1.5, 1.8, vCP.y));
  WearOut wo = wearApply(w, alb, ro, me);
  vec3 R = reflect(-V, N);
  bool inside = abs(eye.x) < 1.55;
  bool locker = vCar < 0.0;
  if (inside || locker) {
    // laminated, tinted glazing reflects more than a single clear pane
    // strongest against the dark track side
    float dark = max(1.0 - uCbState.x, step(vCP.x * uCbState.y, 0.0));
    float F0 = locker ? ${old ? '0.06' : '(vCar > -10.0 ? 0.03 : 0.07)'} : mix(${g(f0)}, ${g(f1)}, dark);
    float F = F0 + (1.0 - F0) * pow(1.0 - ndv, 5.0);${old ? '' : '\n    // keep grazing panes from washing out\n    if (!locker) F = F0 + (0.5 - F0) * pow(1.0 - ndv, 5.0);'}
    vec3 O = vCP + N * 0.08;
${old ? '' : '    if (!locker) cNearProbe = true;\n'}    vec3 env = uMirror.z > 0.5 ? vec3(0.0) : cEnv(O, R, ${old ? 'max(ro, 0.03)' : 'locker ? max(ro, 0.03) : 0.03'});
    float op = locker ? 0.08 : mix(${g(o0)}, ${g(o1)}, dark);
    ${old ? '' : '// against the dark, keep the reflected cabin distinct and trim only the haze\n    if (!locker) { float e = max(cLum(env), 1e-3); env = mix(env, env * min(pow(e / 0.5, 0.5), 1.3), dark); }\n    '}outgoingLight = env * F * uCab.z * uCab.x * wo.spec + vec3(0.004, 0.006, 0.007) * op + vec3(0.02) * wo.haze;${old ? '' : '\n    if (locker) { float fr = cFrost(vCP.xy); outgoingLight = mix(outgoingLight, vec3(0.42) * uGain.x * uCab.x, fr); op = mix(op, 0.75, fr); }'}
    diffuseColor.a = clamp(op + F * 0.6 + wo.haze * 0.03, 0.0, 0.95);
  } else {
    float F = 0.06 + 0.94 * pow(1.0 - ndv, 5.0);
    outgoingLight = cOutside(R) * 0.6 * F + vec3(0.003, 0.005, 0.006);
    diffuseColor.a = clamp(0.4 + F * 0.5, 0.0, 0.95);
  }
  if (uMirror.z < 0.5) outgoingLight = cGrade(outgoingLight);
}`, 'before');
      s.fragmentShader = fr;
    },
  });
  return mat;
}
