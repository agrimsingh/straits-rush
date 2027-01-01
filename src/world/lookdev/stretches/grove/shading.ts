import * as THREE from 'three';
import { SR_GLSL, extendMaterial } from '../../../../render/lighting/shared';
import { pbrGlsl } from '../../../../render/materials/pbr/glsl';
import { loadPbr, pbrUniforms } from '../../../../render/materials/pbr/store';
import { groundMaterial, type U } from '../../stretch/nature/shading';
import { DISCS, TRUNKS } from './layout';

const f = (v: number) => v.toFixed(2);
const v3s = (a: number, b: number, c: number) => `vec3(${f(a)}, ${f(b)}, ${f(c)})`;

/** Paving in world space, shared by the track and the ground beside it so the two read as one plaza. */
const PAVING = /* glsl */ `
uniform sampler2D nPlan;
uniform vec4 gTune; // x stone gain after dark, y show gain, z relief, w wear
const vec3 gRing[${TRUNKS.length}] = vec3[${TRUNKS.length}](${TRUNKS.map((t) => v3s(t.x, t.z, t.ring)).join(', ')});
const float gWall[${TRUNKS.length}] = float[${TRUNKS.length}](${TRUNKS.map((t) => f(t.seat)).join(', ')});
const vec3 gDisc[${DISCS.length}] = vec3[${DISCS.length}](${DISCS.map(([x, z, r]) => v3s(x, z, r)).join(', ')});
float gTar = 0.0, gOcc = 1.0, gStone = 0.0;

// Irregular polygonal cells on a jittered, staggered lattice: x distance to the joint, y cell id, zw direction to the joint.
vec2 gSite(vec2 c) { float h = nHash(c); return vec2(0.5 + 0.5 * mod(c.y, 2.0), 0.5) + (vec2(h, fract(h * 13.7)) - 0.5) * 0.7; }
vec4 gCells(vec2 p) {
  p.y /= 0.87;
  vec2 i = floor(p), f = fract(p), mr = vec2(0.0), mg = vec2(0.0), mn = vec2(1.0, 0.0); float md = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -2; x <= 1; x++) {
    vec2 g = vec2(x, y), r = (g + gSite(i + g) - f) * vec2(1.0, 0.87);
    float d = dot(r, r); if (d < md) { md = d; mr = r; mg = g; }
  }
  md = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    if (x == 0 && y == 0) continue;
    vec2 g = mg + vec2(x, y), r = (g + gSite(i + g) - f) * vec2(1.0, 0.87), n = normalize(r - mr);
    float d = dot(0.5 * (mr + r), n);
    if (d < md) { md = d; mn = n; }
  }
  return vec4(md, nHash(i + mg + 7.3), mn);
}

// Direction toward the light that shapes relief here: the sun by day, the nearest lamps after dark.
vec3 gLight(vec3 w) {
  vec3 dr = texture(nField, vec3(nFuv(w), 2.0)).xyz;
  return normalize(mix(srLightDir, normalize(dr + vec3(0.0, 0.35, 0.0)), nFill.w));
}

// One laid stone with a recessed joint. e: metres from the joint's centre, n: direction toward the joint.
// Returns the joint mask and writes the bevel tilt and the shade inside the recess.
float gLaid(float e, vec2 n, float jw, float bev, float depth, float aa, vec3 V, vec3 L, out vec2 tilt, out float shade) {
  float joint = 1.0 - smoothstep(jw - aa * 0.5, jw + aa * 0.5, e);
  float b = 1.0 - smoothstep(0.0, bev + aa * 0.5, e - jw);
  tilt = n * b * (1.0 - joint) * 0.6 * gTune.z;
  // The far wall of the recess faces the viewer; the near wall is hidden under the stone's lip.
  float graze = min(length(V.xz) / max(V.y, 0.08), 6.0);
  float toward = dot(n, normalize(V.xz + 1e-4));
  float wall = joint * (1.0 - smoothstep(0.0, depth * graze * max(toward, 0.0) + 0.004, jw - e)) * step(0.0, toward);
  // Shadow the neighbouring stone throws into the recess.
  float reach = depth * min(length(L.xz) / max(L.y, 0.2), 3.0);
  float lit = dot(n, normalize(L.xz + 1e-4));
  float cast_ = (1.0 - smoothstep(0.0, reach * max(lit, 0.0) + 0.006, jw - e)) * step(0.0, lit);
  float k = (1.0 - smoothstep(0.03, 0.12, aa)) * gTune.z;
  shade = mix(1.0, mix(1.0 - 0.12 * b, (1.0 + 1.3 * wall) * (1.0 - 0.55 * cast_), joint), k);
  tilt *= 1.0 - smoothstep(0.04, 0.16, aa);
  return joint;
}

vec3 gRel(PbrSample s, float k) { return clamp(mix(vec3(1.0), s.rel, k), 0.5, 1.7); }

// w world xz, edge metres inside the paving.
nTap gPaving(vec2 w, float edge, vec2 wx, vec2 wy, out float rough) {
  float aa = max(length(abs(wx) + abs(wy)) * 0.75, 0.004);
  vec2 q = w - vec2(1217.0, 117.0);
  float mac = nFbm(q * 0.08), mid = nFbm(q * 0.7 + 3.0);
  vec3 V = normalize(cameraPosition - vW), L = gLight(vW);
  float night = nFill.w;
  nTap t; t.a = vec3(0.1); t.n = vec2(0.0); t.h = 0.5; rough = 0.85;
  gTar = 0.0; gOcc = 1.0; gStone = 0.0;
  vec2 tilt; float shade;

  float slab = (q.x - 79.0) * 0.86 + (q.y + 53.0) * -0.51;
  if (slab > 0.0) {
    // Dark stone paving of the approach, in courses of mixed length.
    mat2 rot = mat2(0.86, 0.51, -0.51, 0.86);
    vec2 p = rot * q;
    float row = floor(p.y / 0.6), rh = nHash(vec2(row, 3.0)), len = 0.6 + 0.6 * floor(rh * 3.0) * 0.5;
    vec2 c2 = vec2(p.x / len + rh * 7.0, p.y / 0.6);
    vec2 id = floor(c2), fr = fract(c2) - 0.5, e = (0.5 - abs(fr)) * vec2(len, 0.6);
    vec2 n = transpose(rot) * (e.x < e.y ? vec2(sign(fr.x), 0.0) : vec2(0.0, sign(fr.y)));
    float h = nHash(id), near = 1.0 - smoothstep(0.08, 0.35, aa);
    float joint = gLaid(min(e.x, e.y), n, 0.007, 0.02, 0.01, aa, V, L, tilt, shade) * min(1.0, 0.03 / (aa + 0.012));
    PbrSample s = pbrSample(PBR_GRANITE_GRAIN, q + h * 5.0, wx, wy);
    PbrSample s2 = pbrSampleLod(PBR_CONCRETE_FLOOR, q * 0.6 + h * 3.0, wx * 0.6, wy * 0.6, near);
    vec3 tone = mix(vec3(0.95, 0.97, 1.03), vec3(1.06, 1.0, 0.94), fract(h * 7.3));
    t.a = vec3(0.095, 0.095, 0.098) * tone * gRel(s, 1.0) * gRel(s2, 0.7) * (0.86 + 0.28 * mix(0.5, h, near)) * mix(0.8, 1.2, mac) * mix(0.88, 1.1, mid);
    t.a *= (1.0 - 0.45 * joint) * shade;
    t.h = mix(0.7, 0.15, joint) + (s.height - 0.5) * 0.3;
    t.n = s.normal * 0.4 + tilt + (vec2(h, fract(h * 17.0)) - 0.5) * 0.06 * near;
    gOcc = 1.0 - 0.5 * joint;
    rough = mix(0.5, 0.72, mix(mid, h, 0.5));
    // Fallen leaves near the beds.
    vec2 lc = q * 2.5, li = floor(lc); float lh = nHash(li + 17.0);
    vec2 lo = fract(lc) - 0.5 - (vec2(nHash(li + 1.0), nHash(li + 2.0)) - 0.5) * 0.5;
    float la = lh * 40.0; lo = mat2(cos(la), sin(la), -sin(la), cos(la)) * lo;
    float lm = (1.0 - smoothstep(0.8, 1.0, length(lo * vec2(6.0, 12.0)))) * step(lh, 0.03 + 0.2 * (1.0 - smoothstep(0.0, 3.0, edge))) * (1.0 - smoothstep(0.04, 0.12, aa));
    t.a = mix(t.a, mix(vec3(0.16, 0.1, 0.04), vec3(0.1, 0.08, 0.04), fract(lh * 91.0)), lm);
    return t;
  }

  // Nearest ring of cells.
  float best = 1e3; int k = 0;
  for (int i = 0; i < ${TRUNKS.length}; i++) { float d = distance(w, gRing[i].xy) - gRing[i].z; if (d < best) { best = d; k = i; } }
  vec2 o = w - gRing[k].xy;
  float r = length(o);
  float footE = r - gWall[k] - 1.0;
  float inRing = (1.0 - smoothstep(-aa, aa, best)) * smoothstep(-aa, aa, footE);

  // Asphalt: scanned aggregate, older bleached stretches and broad weathering.
  PbrSample A = pbrSample(PBR_ASPHALT_CITY, q, wx, wy);
  PbrSample B = pbrSampleLod(PBR_ASPHALT_WORN, q * 0.4 + 5.1, wx * 0.4, wy * 0.4, 1.0 - smoothstep(0.2, 0.6, aa));
  float aged = smoothstep(0.42, 0.7, nFbm(q * 0.16 + 21.0));
  vec3 tar = vec3(0.11, 0.108, 0.106) * mix(1.0, 0.7, night) * gRel(A, 1.0) * gRel(B, 0.5 + 0.4 * aged) * mix(0.78, 1.2, mac) * mix(0.9, 1.1, mid);
  tar *= mix(vec3(1.0), vec3(1.16, 1.13, 1.08), aged * gTune.w);
  t.a = tar; t.n = A.normal * 0.7; t.h = A.height; rough = clamp(mix(0.88, 0.72, mid) + A.dRough, 0.55, 1.0);
  gTar = 1.0 - inRing;

  float sg = mix(1.0, gTune.x, night);
  vec3 cream = mix(vec3(0.27, 0.24, 0.19), vec3(0.36, 0.31, 0.24) * sg, night) * mix(0.85, 1.1, mac);
  vec3 dark = vec3(0.07, 0.07, 0.075) * gRel(A, 0.8);
  if (inRing > 0.0) {
    float ang = float(k) * 0.7;
    mat2 rot = mat2(cos(ang), sin(ang), -sin(ang), cos(ang));
    const float S = 1.3;
    float far = smoothstep(0.12, 0.5, aa);
    vec4 fl = far < 1.0 ? gCells(rot * o / S + float(k) * 17.0) : vec4(1.0, 0.5, 1.0, 0.0);
    float h = fl.y, h2 = fract(h * 7.31), h3 = fract(h * 23.7);
    vec2 n = transpose(rot) * fl.zw;
    // Chipped, uneven joints.
    float chip = (nNoise(q * 9.0) - 0.5) * 0.02;
    float e = min(fl.x * S + chip, min(-best, footE) - 0.2);
    if (min(-best, footE) - 0.2 < fl.x * S) n = (o / r) * (-best < footE ? 1.0 : -1.0);
    float joint = mix(gLaid(e, n, 0.025 + 0.01 * mid, 0.045, 0.02, aa, V, L, tilt, shade), 0.1, far);
    PbrSample s = pbrSample(PBR_CAST_STONE, q + vec2(h, h2) * 9.0, wx, wy);
    PbrSample s2 = pbrSample(PBR_GRANITE_GRAIN, q * 0.8 + h3 * 4.0, wx * 0.8, wy * 0.8);
    vec3 hue = mix(vec3(1.07, 1.0, 0.9), vec3(0.93, 0.98, 1.06), h2);
    vec3 cell = cream * mix(hue * (0.72 + 0.5 * h3), vec3(0.97), far) * gRel(s, 1.3) * gRel(s2, 0.8) * mix(0.88, 1.1, mid);
    // Grime gathers toward each stone's edge.
    cell *= mix(mix(0.88, 1.0, smoothstep(0.03, 0.2, e)), 0.98, far);
    cell = mix(cell, dark * 1.3, joint) * shade;
    // Rim of dark setts around the ring.
    float rimE = min(-best, footE);
    float rim = 1.0 - smoothstep(0.22 - aa, 0.22 + aa, rimE);
    float arc = atan(o.y, o.x) * gRing[k].z / 0.9;
    float sett = (1.0 - smoothstep(0.01, 0.01 + aa, (0.5 - abs(fract(arc) - 0.5)) * 0.9)) * (1.0 - far);
    vec3 rimC = dark * (0.85 + 0.35 * nHash(vec2(floor(arc), float(k)))) * (1.0 - 0.5 * sett);
    t.a = mix(t.a, mix(cell, rimC, rim), inRing);
    vec2 cn = s.normal * 0.6 + tilt + (vec2(h, h2) - 0.5) * 0.09 * (1.0 - far);
    t.n = mix(t.n, cn, inRing * (1.0 - rim));
    t.h = mix(t.h, mix(0.75, 0.1, joint) + (s.height - 0.5) * 0.3, inRing);
    rough = mix(rough, mix(0.62, 0.85, h2) + s.dRough, inRing);
    gOcc = 1.0 - 0.55 * joint * inRing;
    gStone = inRing * (1.0 - rim);
  }
  // A bluer band of setts follows the rim of each ring.
  float band = 1.0 - smoothstep(0.35 - aa, 0.35 + aa, abs(best - 0.9));
  if (band > 0.0) {
    float arc = atan(o.y, o.x) * gRing[k].z / 1.2;
    float sett = (1.0 - smoothstep(0.012, 0.012 + aa, (0.5 - abs(fract(arc) - 0.5)) * 1.2)) * min(1.0, 0.04 / (aa + 0.02));
    t.a = mix(t.a, vec3(0.075, 0.083, 0.1) * gRel(A, 0.6) * (0.85 + 0.3 * nHash(vec2(floor(arc), 3.0))) * (1.0 - 0.5 * sett), band);
    rough = mix(rough, 0.6, band); gTar *= 1.0 - band;
  }
  for (int i = 0; i < ${DISCS.length}; i++) {
    vec2 dd = w - gDisc[i].xy;
    float d = length(dd) - gDisc[i].z;
    if (d < aa) {
      float m = (1.0 - smoothstep(-aa, aa, d)) * (1.0 - inRing);
      PbrSample s = pbrSample(PBR_CAST_STONE, q * 0.8, wx, wy);
      float rad = length(dd), sec = atan(dd.y, dd.x) / 6.2832 * 8.0;
      float er = abs(rad - gDisc[i].z * 0.5), es = rad > gDisc[i].z * 0.5 ? (0.5 - abs(fract(sec) - 0.5)) * rad * 0.785 : 9.0;
      float jn = (1.0 - smoothstep(0.015, 0.015 + aa, min(er, es))) * min(1.0, 0.05 / (aa + 0.02));
      float hh = nHash(vec2(rad > gDisc[i].z * 0.5 ? floor(sec) : 20.0, float(i)));
      vec3 c = cream * gRel(s, 1.3) * (0.82 + 0.3 * hh) * (1.0 - 0.6 * jn);
      t.a = mix(t.a, mix(c, dark, 1.0 - smoothstep(0.14 - aa, 0.14 + aa, -d)), m);
      t.n = mix(t.n, s.normal * 0.6, m);
      rough = mix(rough, 0.72, m); gTar *= 1.0 - m; gStone = max(gStone, m);
    }
  }
  // Grit and damp along the edge.
  float dirt = 1.0 - smoothstep(0.0, 0.8 + mid, edge);
  t.a *= 1.0 - 0.3 * dirt;
  gOcc *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.6, edge));
  return t;
}
`;

export interface GroveU { gShow: { value: THREE.Vector4[] }; gTune: { value: THREE.Vector4 } }
export const makeGroveU = (): GroveU => ({ gShow: { value: TRUNKS.map(() => new THREE.Vector4()) }, gTune: { value: new THREE.Vector4(0.5, 1.1, 1, 1) } });

/** Stronger response of relief to baked lamps, and a tighter falloff so light lies in pools. */
const RELIEF = (src: string) => src
  .replace('float k = saturate(dot(wn, L) * 1.1 + 0.15) * mix(0.6, 1.15, nH) * nOcc;', 'float k = saturate(dot(wn, L) * 1.25 + 0.05) * mix(0.55, 1.2, nH) * nOcc;')
  .replace('lamp /= 1.0 + max(lamp.r, max(lamp.g, lamp.b)) * 0.12;', 'lamp /= 1.0 + max(lamp.r, max(lamp.g, lamp.b)) * 0.04;');

/** Coloured light falling from the lit canopies onto the ground below them. */
function withShow(m: THREE.Material, G: GroveU) {
  void loadPbr();
  m.userData.pbr = 'own';
  return extendMaterial(m, {
    id: 'grove-show2', uniforms: { ...pbrUniforms, ...(G as unknown as Record<string, THREE.IUniform>) },
    apply(s) {
      s.fragmentShader = RELIEF(s.fragmentShader)
        .replace('#define SR_BEAM_GAIN 0.3', '#define SR_BEAM_GAIN 0.45')
        .replace('uniform sampler2D nPlan;', `${SR_GLSL}\n${pbrGlsl}\nuniform sampler2D nPlan; uniform vec4 gShow[${TRUNKS.length}];`)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
if (nFill.w > 0.0) {
  vec3 acc = vec3(0.0);
  for (int i = 0; i < ${TRUNKS.length}; i++) {
    float r = distance(vW.xz, gRing[i].xy) / (gRing[i].z * 1.5);
    if (r < 1.0) acc += gShow[i].rgb * (exp(-2.0 * r * r) * (1.0 - smoothstep(0.5, 1.0, r)));
  }
  acc /= 1.0 + max(acc.r, max(acc.g, acc.b)) * 1.2;
  reflectedLight.directDiffuse += acc * gTune.y * nFill.w * (nAlb + 0.03) * RECIPROCAL_PI * nOcc;
}`);
    },
  });
}

export function trackMaterial(u: U, G: GroveU) {
  return withShow(groundMaterial('grove-track2', u, true, 'attribute vec4 aRoad; varying vec4 vRoad;', 'vRoad = aRoad;', 'varying vec4 vRoad;', `
// vRoad: lateral, along, half width, racing line
float edge = vRoad.z - abs(vRoad.x);
vec2 wx = dFdx(vW.xz), wy = dFdy(vW.xz), rm = vRoad.xy, rx = dFdx(rm), ry = dFdy(rm);
nTap t = gPaving(vW.xz, edge, wx, wy, nRough);
float s = vRoad.y, W = gTune.w;
// Repairs, cracks and covers in the asphalt.
if (gTar > 0.01) {
  vec3 c = t.a, rr; float rg = nRough;
  vec2 du = pbrScatter(rm, vec2(5.0, 18.0), vec2(2.0, 3.2), 0.3 * W, 3.0, rr);
  pbrApplyDecal(pbrDecal(PBRD_REPAIR_PATCH, du, rx / 2.0, ry / 3.2), 0.4, c, rg);
  du = pbrScatter(rm + 1.7, vec2(3.5, 9.0), vec2(1.8, 2.6), 0.35 * W, 11.0, rr);
  pbrApplyDecal(pbrDecal(rr.y < 0.5 ? PBRD_CRACK : PBRD_OIL, du, rx / 1.8, ry / 2.6), 0.55, c, rg);
  float cellS = floor(s / 37.0), ch = nHash(vec2(cellS, 8.0));
  vec2 mh = vec2(vRoad.x - (ch - 0.5) * 9.0, s - (cellS + 0.5) * 37.0) / 0.8 + 0.5;
  if (ch > 0.3) pbrApplyDecal(pbrDecal(PBRD_MANHOLE, mh, rx / 0.8, ry / 0.8), 0.9, c, rg);
  vec2 dg = vec2((edge - 0.75) / 0.45, mod(s + (vRoad.x > 0.0 ? 0.0 : 9.0), 18.0) / 0.8);
  pbrApplyDecal(pbrDecal(PBRD_DRAIN_GRATE, dg, rx / 0.45, ry / 0.8), 0.9, c, rg);
  t.a = mix(t.a, c, gTar); nRough = mix(nRough, rg, gTar);
}
// Rubber along the racing line: a soft band with wandering wheel tracks.
float aa = max(fwidth(edge), 0.004);
float x = vRoad.x - vRoad.w + (nNoise(vec2(s / 31.0, 4.0)) - 0.5) * 1.6;
float wid = 1.5 + 1.3 * nNoise(vec2(s / 47.0, 9.0));
float tracks = 0.0;
if (abs(x) < 6.0) for (int i = 0; i < 4; i++) {
  float fi = float(i);
  float c = (nNoise(vec2(s / (38.0 + fi * 11.0), 20.0 + fi * 3.0)) - 0.5) * wid * 1.8;
  float amt = 0.3 + 0.7 * smoothstep(0.25, 0.7, nNoise(vec2(s / (22.0 + fi * 7.0), 60.0 + fi * 5.0)));
  float dd = (abs(x - c) - 0.65) / (0.22 + 0.2 * fract(fi * 0.618) + aa);
  tracks += exp(-dd * dd) * amt;
}
float rub = clamp(0.45 * exp(-x * x / (wid * wid * 1.6)) * (0.6 + 0.8 * nNoise(vec2(x * 1.3, s / 12.0))) + 0.35 * tracks, 0.0, 1.0) * W;
t.a *= 1.0 - mix(0.32, 0.4, gStone) * rub;
nRough -= 0.1 * rub;
// Temporary race paint along the edge, worn by tyres.
float line = (1.0 - smoothstep(0.08 - aa * 0.5, 0.08 + aa * 0.5, abs(edge - 0.4))) * min(1.0, 0.2 / (aa + 0.08));
float wear = mix(0.85, 0.5 + 0.45 * smoothstep(0.25, 0.65, nNoise(vW.xz * 2.3) * 0.6 + t.h * 0.4), 1.0 - smoothstep(0.03, 0.12, aa));
// A dark border keeps the line readable over pale stone.
float border = (1.0 - smoothstep(0.14 - aa * 0.5, 0.14 + aa * 0.5, abs(edge - 0.4))) * min(1.0, 0.3 / (aa + 0.1));
t.a = mix(t.a, vec3(0.05), border * 0.7 * gStone);
t.a = mix(t.a, vec3(0.5, 0.49, 0.46), line * wear);
nAlb = t.a * nTune3.w; nNx = t.n; nH = t.h; nOcc = gOcc;`, PAVING), G);
}

export function terrainMaterial(u: U, G: GroveU) {
  return withShow(groundMaterial('grove-terrain2', u, true, 'attribute vec4 aMix; varying vec4 vMix;', 'vMix = aMix;', 'varying vec4 vMix;', `
// vMix: x trodden ground under crowds, y planted bed, z occlusion
vec2 uv = vW.xz * 0.42;
vec2 dx = dFdx(uv), dy = dFdy(uv);
vec2 wx = dFdx(vW.xz), wy = dFdy(vW.xz);
float pd = texture(nPlan, nFuv(vW)).r;
float aa = max(length(abs(wx) + abs(wy)) * 0.7, 0.03);
float pm = 1.0 - smoothstep(-aa, aa, pd);
nAlb = vec3(0.0);
if (pm < 1.0) {
  float mac = nFbm(vW.xz * 0.09), mid = nFbm(vW.xz * 0.6);
  vec2 uv2 = mat2(0.8, 0.6, -0.6, 0.8) * uv * 0.37;
  nTap g = nTapAt(3.0, uv, dx, dy);
  vec3 g2 = textureGrad(nScanA, vec3(uv2, 3.0), dx * 0.37, dy * 0.37).rgb;
  vec3 grass = mix(g.a, g2, 0.35) * 0.8 * mix(vec3(0.88, 0.95, 0.9), vec3(1.12, 1.08, 0.92), mac);
  nTap mu = nTapAt(7.0, uv * 1.1, dx * 1.1, dy * 1.1);
  float wm = smoothstep(0.4, 0.6, vMix.y + (mid - 0.5) * 0.2);
  // Mulch and low cover between the plants.
  vec3 under = mix(mu.a * 0.8, grass * vec3(0.6, 0.68, 0.58), 0.35 + 0.4 * mid) * mix(0.8, 1.2, mac);
  nAlb = mix(grass, under, wm);
  nAlb = mix(nAlb, mix(grass, mu.a, 0.5) * 0.9, vMix.x);
  nNx = mix(g.n, mu.n, wm);
  nH = mix(g.h, mu.h, wm);
  nOcc = vMix.z * mix(0.75, 1.0, nH);
  nRough = 0.9;
}
if (pm > 0.0) {
  float pr; nTap pv = gPaving(vW.xz, -pd, wx, wy, pr);
  nAlb = mix(nAlb, pv.a * nTune3.w, pm); nNx = mix(nNx, pv.n, pm); nH = mix(nH, pv.h, pm); nRough = mix(nRough, pr, pm); nOcc = mix(nOcc, gOcc * mix(0.6, 1.0, vMix.z), pm);
}`, PAVING), G);
}

/** Material codes of `solidMaterial`, beyond the shared ones. */
export const MAT = { stone: -20, concrete: -21, granite: -22, metal: -23, paint: -24, timber: -25, cloth: -26, soil: -27, green: -28, glass: -29, rubber: -30 } as const;

/** Built surfaces of the grove: each code takes its own scan, roughness and metalness, with grime near the ground. */
export function solidMaterial(u: U) {
  void loadPbr();
  const m = groundMaterial('grove-solid2', u, true, 'attribute vec2 aUv; attribute vec3 aTint; attribute vec4 aInfo; varying vec3 vUvL; varying vec4 vT; varying vec3 vN;',
    'vUvL = vec3(aUv, aInfo.x); vT = vec4(aTint, aInfo.y); vN = normal;', 'varying vec3 vUvL; varying vec4 vT; varying vec3 vN; float gMetal = 0.0;', `
float c = floor(vUvL.z + 0.5);
vec3 N = normalize(vN), T, B;
vec2 fm = pbrFrame(vW - vec3(1217.0, 0.0, 117.0), N, T, B);
vec3 d1 = dFdx(vW), d2 = dFdy(vW);
vec2 dx = vec2(dot(d1, T), dot(d1, B)), dy = vec2(dot(d2, T), dot(d2, B));
nUv = fm;
nAlb = vT.rgb; nOcc = vT.a; nRough = 0.6;
if (c < -11.5 && c > -12.5) { nAlb = vT.rgb * 0.1; nLampK = 0.0; }
else {
  int id = PBR_PAINTED_METAL; float k = 0.5; nRough = 0.5; float grime = 0.3;
  if (c == -20.0) { id = PBR_KERB; k = 1.2; nRough = 0.8; grime = 1.0; }
  else if (c == -21.0) { id = PBR_CONCRETE; k = 1.1; nRough = 0.85; grime = 1.0; }
  else if (c == -22.0) { id = PBR_GRANITE_GRAIN; k = 1.2; nRough = 0.55; grime = 0.6; }
  else if (c == -23.0) { id = PBR_BRUSHED_METAL; k = 1.0; nRough = 0.42; gMetal = 0.55; }
  else if (c == -24.0) { id = PBR_PAINTED_METAL; k = 0.8; nRough = 0.5; grime = 0.5; }
  else if (c == -25.0) { id = PBR_TIMBER_GRAIN; k = 1.2; nRough = 0.65; grime = 0.5; }
  else if (c == -26.0) { id = PBR_FABRIC; k = 0.8; nRough = 0.92; grime = 0.0; }
  else if (c == -27.0) { id = PBR_SOIL; k = 1.3; nRough = 0.95; grime = 0.0; }
  else if (c == -28.0) { id = PBR_FOLIAGE; k = 1.4; nRough = 0.85; grime = 0.0; }
  else if (c == -29.0) { id = -1; nRough = 0.12; gMetal = 0.3; grime = 0.0; }
  else if (c == -30.0) { id = PBR_CONCRETE; k = 0.6; nRough = 0.9; grime = 0.4; }
  if (id >= 0) {
    PbrSample s = pbrSample(id, fm, dx, dy);
    nAlb *= clamp(mix(vec3(1.0), s.rel, k), 0.5, 1.7);
    nNx = s.normal * k; nH = s.height; nRough = clamp(nRough + s.dRough, 0.1, 1.0);
    float above = vW.y - nBox.w - texture(nField, vec3(nFuv(vW), 1.0)).a;
    float g = pbrWear(fm, dx, dy, abs(N.y) < 0.7 ? max(above, 0.0) : -1.0) * grime;
    nAlb *= mix(vec3(1.0), vec3(0.7, 0.66, 0.6), g * 0.6);
    nAlb *= 0.9 + 0.2 * nNoise(fm * 0.8);
  }
}`);
  m.userData.pbr = 'own';
  return extendMaterial(m, {
    id: 'grove-solid2x', uniforms: { ...pbrUniforms }, apply(s) {
      s.fragmentShader = RELIEF(s.fragmentShader)
        .replace('float gMetal = 0.0;', `${pbrGlsl}\nfloat gMetal = 0.0;`)
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (c < -11.5 && c > -12.5) totalEmissiveRadiance = vT.rgb * nTune2.z * nFill.w;
if (c == -29.0) totalEmissiveRadiance += vec3(1.0, 0.7, 0.4) * 0.16 * nFill.w * (0.3 + nNoise(vW.xz * 0.7 + vW.y));`);
    },
  });
}
