import * as THREE from 'three';
import { SIGNALS, type Theme } from './themes';
import type { Atlas, NoiseTextures } from './textures';
import { SCAN_SPILL_HEAD, SCAN_SPILL_V, SCAN_PROP, SCAN_PROP_AFTER, SCAN_PROP_HEAD, SCAN_ROAD, SCAN_ROAD_AFTER, SCAN_ROAD_HEAD, SCAN_WEAR_F, SCAN_WEAR_V, type Scans } from './scan';
import { PLACE_HEAD } from './placeglsl';
import { RECEIVE_PARS, receiveTune } from '../../render/lighting/sun/receive';
import { BIN_CAP } from './bake';
import { canMask, chaseSkips, familyOf, gateNoise, leanProps, leanWords, maskBins, maskLoop, pruneRoad, skipsDecals } from './lean';
import { FIELD_KEEP, fieldGlsl } from '../../render/lighting/step/night-field/api';
import { chaseOn, chaseProps, chaseRoad, chaseRoadAfter, chaseRoadHead } from './chase';
import { waterOn } from './water/flag';
import { FOAM_HEAD, FOAM_VERT, waterDecals } from './water/foam';
import { BOTH_SIDES, joinGroup, KIND_DECL } from './share';
import type { SpillSource, TracksideHost, MaterialRole } from './types';

export interface Shared {
  uTime: { value: number };
  uNight: { value: number };
  /** 1 / exposure. */
  uInv: { value: number };
  uFill: { value: THREE.Color };
  uGlow: { value: number };
  uWet: { value: number };
  uStart: { value: number };
  uCheer: { value: number };
  uGrain: { value: THREE.Texture };
  uMacro: { value: THREE.Texture };
  uBoost: { value: THREE.Color };
  uTrav: { value: THREE.Color };
  uGlide: { value: THREE.Color };
  uLine: { value: THREE.Color };
  uPaintA: { value: THREE.Color };
  uPaintB: { value: THREE.Color };
}

interface Patch { id: string; head?: string; vhead?: string; vert?: string; surf: string; after?: string; uniforms?: Record<string, THREE.IUniform>; attrs?: boolean }

const COMMON = /* glsl */ `
uniform float uTime, uNight, uInv, uGlow, uWet, uStart, uCheer;
uniform vec3 uFill, uBoost, uTrav, uGlide, uLine, uPaintA, uPaintB;
uniform sampler2D uGrain, uMacro;
float sq(float x) { return x * x; }
float tsH(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float tsLine(float d, float hw, float fw) { return 1.0 - smoothstep(hw - fw, hw + fw, abs(d)); }
float tsH2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// Aperiodic value noise, so broad variation never repeats.
float tsN(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(tsH2(i), tsH2(i + vec2(1.0, 0.0)), f.x), mix(tsH2(i + vec2(0.0, 1.0)), tsH2(i + 1.0), f.x), f.y);
}
// Scattered scuff marks: at most one per cell along x, each with its own length, height, tilt and weight.
// Returns coverage 0..1.
float tsScuff(vec2 uv, float cell, float yMid, float ySpread, float thick, float chance, float seed) {
  float o = 0.0;
  float c0 = floor(uv.x / cell);
  for (int k = -1; k <= 1; k++) {
    float c = c0 + float(k);
    float h0 = tsH2(vec2(c, seed)), h1 = tsH2(vec2(c, seed + 17.0)), h2 = tsH2(vec2(c, seed + 41.0));
    if (h0 > chance) continue;
    float hl = cell * (0.15 + 0.6 * h1);
    float x = (uv.x - (c + h2) * cell) / hl;
    if (abs(x) >= 1.0) continue;
    float y = yMid + (fract(h1 * 7.3) - 0.5) * ySpread + (fract(h2 * 5.1) - 0.5) * 0.25 * x * hl * 0.3 + (h0 * 9.0 - floor(h0 * 9.0) - 0.5) * thick * (1.0 - x * x);
    float th = thick * (0.5 + fract(h2 * 11.7)) * (1.0 - sq(x) * 0.6);
    float v = abs(uv.y - y) / th;
    o = max(o, (1.0 - smoothstep(0.55, 1.0, v)) * smoothstep(1.0, 0.6, abs(x)) * (0.45 + 0.55 * fract(h1 * 3.7 + h2)));
  }
  return o;
}
vec3 tsBump(vec3 n, vec3 pos, vec2 uv, vec2 b) {
  vec3 q0 = dFdx(pos), q1 = dFdy(pos); vec2 st0 = dFdx(uv), st1 = dFdy(uv);
  vec3 q1p = cross(q1, n), q0p = cross(n, q0);
  vec3 T = q1p * st0.x + q0p * st1.x; vec3 B = q1p * st0.y + q0p * st1.y;
  float det = max(dot(T, T), dot(B, B));
  float s = det == 0.0 ? 0.0 : inversesqrt(det);
  return normalize(n + (T * b.x + B * b.y) * s);
}
`;

/**
 * Patch a MeshStandardMaterial. Custom code is injected around the standard chunks and
 * keeps every include the host renderer relies on.
 * In `surf`: vec3 alb, float rgh, float met, vec3 em (display-referred), float fillK, vec2 bmp, float retro.
 */
function lit(sh: Shared, params: THREE.MeshStandardMaterialParameters, p: Patch): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, ...params });
  const attrs = p.attrs ?? true;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, sh, p.uniforms ?? {});
    const vary = `varying vec2 vUvT; varying vec4 vMat; varying vec4 vExt; varying vec2 vLit; varying vec3 vW;\n`;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${vary}${attrs ? 'attribute vec2 aUv; attribute vec4 aMat; attribute vec4 aExt; attribute vec2 aLit;' : ''}\nuniform float uTime, uNight, uCheer;\n${p.vhead ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${attrs ? 'vUvT = aUv; vMat = aMat; vExt = aExt; vLit = aLit;' : 'vUvT = vec2(0.0); vMat = vec4(0.0); vExt = vec4(0.0); vLit = vec2(0.0, 1.0);'}\n${p.vert ?? ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n{ vec4 wp = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nwp = instanceMatrix * wp;\n#endif\nvW = (modelMatrix * wp).xyz; }`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${vary}${COMMON}\n${p.head ?? ''}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
vec3 alb = diffuseColor.rgb; float alpha = diffuseColor.a; float rgh = 0.7; float met = 0.0; vec3 em = vec3(0.0);
float fillK = 1.0; float height0 = 0.5; float sheen = 0.0; float retro = 0.0; vec2 bmp = vec2(0.0); float ao = vLit.y; float dist = length(vViewPosition);
vec2 fw2 = fwidth(vUvT); float fw = max(max(fw2.x, fw2.y), 1e-4);
{
${p.surf}
}
diffuseColor = vec4(alb, alpha); roughnessFactor = clamp(rgh, 0.04, 1.0); metalnessFactor = met;
totalEmissiveRadiance = em * uInv * uGlow;
#ifdef SR_LIT
if (retro > 0.5) srPuddleMask = min(srPuddleMask, 0.25);
srSurfaceHeight = height0;
#endif`)
      .replace('#include <lights_fragment_end>', `#ifndef SR_LIT
#define TS_FILL
#endif
#ifndef TS_FILL
{
  // Baked floodlight enters as irradiance so AO and the host's shading treat it as light.
  irradiance *= ao;
  radiance *= mix(1.0, ao, 0.7);
${fieldGlsl('fillK *= mix(0.15, 1.0, '+FIELD_KEEP+');')}  irradiance += uFill * (1.6 * vLit.x * fillK * ao + retro * (0.5 + 0.8 * vLit.x) * uNight);
}
#endif
#include <lights_fragment_end>`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal = tsBump(normal, -vViewPosition, vUvT, bmp);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{
  vec3 F = uFill * (vLit.x * fillK) * ao;
#ifdef TS_FILL
${fieldGlsl('F *= mix(0.15, 1.0, '+FIELD_KEEP+');')}  reflectedLight.indirectDiffuse *= ao;
  reflectedLight.directDiffuse += F * 0.51 * material.diffuseContribution;
  reflectedLight.directDiffuse += uFill * retro * material.diffuseContribution * (0.16 + 0.25 * vLit.x) * uNight;
  reflectedLight.indirectSpecular *= mix(1.0, ao, 0.7);
#endif
  vec3 Vv = normalize(vViewPosition);
  float ndv = clamp(dot(normal, Vv), 0.0, 1.0);
  float fres = sq(sq(1.0 - ndv));
  // Glossy sheen of overhead floodlights.
  vec3 spec = F * (0.006 + 0.12 * fres) * (1.0 - material.roughness) + F * met * diffuseColor.rgb * 0.3 + uFill * sheen * ao;
#if defined(SR_BAKE_API) && defined(SR_LIT)
  // Real reflections from local probes replace part of the faked sheen.
  spec *= 1.0 - 0.6 * srProbeCover(vW);
#endif
  reflectedLight.directSpecular += spec;
  ${p.after ?? ''}
#if defined(TS_CIRCUIT) && defined(TS_ROAD)
  float poolW = mod(vExt.w, 4.0);
  if (poolW > 0.5 && uNight > 0.0) {
    // Shape the light after the host has gathered it: distinct pools, dimmer gaps, less flat fill.
    float pk = smoothstep(0.08, 0.85, poolW - 1.0), keep = 1.0 - retro;${fieldGlsl('keep *= '+FIELD_KEEP+';')}
    float poolK = mix(1.0, mix(0.55, 1.6, pk), uNight * keep);
    float ambK = mix(1.0, mix(0.55, 1.05, pk), uNight * keep);
    reflectedLight.directDiffuse *= poolK; reflectedLight.directSpecular *= poolK;
    reflectedLight.indirectDiffuse *= ambK; reflectedLight.indirectSpecular *= mix(1.0, 0.4, uNight);
  }
#endif
}`);
  };
  m.customProgramCacheKey = () => 'trackside:' + p.id;
  return m;
}

export const SURF = { asphalt: 0, worn: 1, deck: 2, steel: 3, timber: 4, paving: 5, grass: 6, dirt: 7, sand: 8, runoff: 9, brick: 10, stone: 11, resin: 12, concrete: 13, alley: 14 } as const;
export type SurfId = keyof typeof SURF;

/* Road layout: uv = (d, s), mat = (halfWidth, id, lineOffset, rubber), ext = (edgeLineLeft, runoffPaint, edgeLineRight, 1 + floodlight pool) */
const ROAD = /* glsl */ `
float d = vUvT.x, s = vUvT.y;
float hw = vMat.x; int id = int(vMat.y + 0.5);
float rubberAmt = vMat.w;
vec2 tuv = vec2(d, s);
vec4 g1 = texture(uGrain, tuv / 1.7);
vec4 g2 = texture(uGrain, vec2(tuv.y, -tuv.x) / 7.1);
vec4 mac = texture(uMacro, tuv / 61.0);
vec4 mac2 = texture(uMacro, tuv / 13.0 + 0.37);
vec4 streak = texture(uMacro, vec2(d / 9.0, s / 70.0));
float grain = (g1.r - 0.47) * 0.9 + (g2.r - 0.47) * 0.3;
float farF = 1.0 - smoothstep(25.0, 120.0, dist);
float nearF = 1.0 - smoothstep(8.0, 45.0, dist);
float edgeD = hw - abs(d);
float dl = d - vMat.z;

float gloss = 0.0;
height0 = g1.a;
vec2 tuvDx = dFdx(vUvT), tuvDy = dFdy(vUvT);
float pxm = max(length(dFdx(vW)), length(dFdy(vW)));
#ifdef TS_CIRCUIT
if (id <= 2 || id == 9) {
  // Race tarmac: finite, fine aggregate with shuffled tiles and aperiodic broad variation.
  float broad = tsN(vW.xz / 38.0) * 0.65 + tsN(mat2(0.8, 0.6, -0.6, 0.8) * vW.xz / 11.0 + 7.1) * 0.35;
  float mid = tsN(vW.xz / 3.1 + 3.3);
  const float TS = 1.35;
  vec2 q = tuv / TS, dx = tuvDx / TS, dy = tuvDy / TS;
  float sel = broad * 9.0, selI = floor(sel), selF = fract(sel);
  vec4 ta = textureGrad(uGrain, q + vec2(tsH2(vec2(selI, 1.0)), tsH2(vec2(selI, 2.0))), dx, dy);
  vec4 tb = textureGrad(uGrain, vec2(-q.y, q.x) + vec2(tsH2(vec2(selI + 1.0, 1.0)), tsH2(vec2(selI + 1.0, 2.0))), vec2(-dx.y, dx.x), vec2(-dy.y, dy.x));
  tb.gb = tb.bg; tb.b = 1.0 - tb.b;
  vec4 gr = mix(ta, tb, smoothstep(0.2, 0.8, selF));
  float closeF = 1.0 - smoothstep(0.012, 0.09, pxm);
  grain = (gr.r - 0.47) * mix(0.5, 1.1, closeF);
  g1 = gr; height0 = gr.a; g2 = vec4(0.47, 0.5, 0.5, 0.5);
  mac.r = broad; mac2.a = mid; streak.g = tsN(vec2(d / 0.9, s / 23.0));
  float used = id == 1 ? 1.5 : id == 2 ? 0.6 : 1.0;
  // Long paving runs with faint longitudinal lay stripes.
  float lay = (tsH2(vec2(floor(d / 4.6 + 0.5), floor(s / 140.0 + broad * 0.4))) - 0.5) * 0.07 * used;
  alb *= (1.0 + grain) * (0.78 + 0.44 * broad) * (1.0 + lay) * (0.92 + 0.16 * mid) * (0.96 + 0.08 * streak.g);
  rgh = 0.86 + (mid - 0.5) * 0.06 + grain * 0.2;
  bmp = (gr.gb - 0.5) * 0.6 * closeF;
  float sd = abs(fract(d / 4.6) - 0.5) * 4.6;
  alb *= 1.0 - 0.12 * used * tsLine(2.3 - sd, 0.015, fw) * smoothstep(0.3, 0.7, mid) * farF;
  if (id == 2) {
    vec2 cellS = vec2(4.0, 6.0);
    vec2 qq = abs(fract(tuv / cellS + vec2(0.25, 0.0)) - 0.5) * cellS;
    float joint = max(tsLine(cellS.x * 0.5 - qq.x, 0.01, fw), tsLine(cellS.y * 0.5 - qq.y, 0.01, fw)) * farF;
    alb *= (0.97 + 0.06 * tsH2(floor(tuv / cellS + vec2(0.25, 0.0)))) * (1.0 - 0.35 * joint);
  } else if (id == 1) {
    alb *= 1.0 - 0.4 * mac2.b * farF;
  }
  if (id != 9 && hw > 0.5) {
    // Scattered repair patches, most of them fresher and darker, with a sealed seam.
    for (int k = 0; k < 2; k++) {
      float fk = float(k);
      vec2 cs = k == 0 ? vec2(5.5, 13.0) : vec2(3.6, 7.0);
      vec2 pc = (tuv + fk * vec2(1.7, 4.3)) / cs, pid = floor(pc) + fk * 31.0, pf = fract(pc);
      float ph = tsH2(pid + 5.0);
      if (ph > (k == 0 ? 0.2 : 0.08) * used) continue;
      float h1 = tsH2(pid + 11.0), h2 = tsH2(pid + 23.0);
      vec2 sz = vec2(0.35 + 0.5 * h1, 0.25 + 0.6 * h2);
      vec2 lo = (0.94 - sz) * vec2(fract(h1 * 7.1), fract(h2 * 5.3)) + 0.03;
      vec2 e2 = min(pf - lo, lo + sz - pf) * cs;
      float pe = min(e2.x, e2.y) + (mid - 0.5) * 0.12 + grain * 0.05;
      float aa = min(fw, 0.4) + 0.04;
      float inside = smoothstep(-aa, aa, pe);
      float tone = fract(h2 * 13.7) > 0.25 ? -0.14 - 0.12 * h1 : 0.1;
      alb *= 1.0 + tone * inside * (0.6 + 0.8 * mid);
      alb *= 1.0 - 0.2 * tsLine(pe, 0.02, fw) * farF * smoothstep(0.3, 0.6, mid);
      rgh -= 0.06 * inside;
    }
  }
  // Rubber laid along the racing line: a soft band with darker wheel tracks.
  float on = step(0.5, hw);
  float drift = (tsN(vec2(s / 31.0, 4.0)) - 0.5) * 1.6 + (tsN(vec2(s / 9.0, 2.0)) - 0.5) * 0.4;
  float x = dl + drift;
  float wid = 1.6 + 1.4 * tsN(vec2(s / 47.0, 9.0));
  // Overlapping wheel tracks from many laps, each wandering and fading on its own.
  float tracks = 0.0;
  for (int k = 0; k < 5; k++) {
    float fk = float(k);
    float c = (tsN(vec2(s / (38.0 + fk * 11.0), 20.0 + fk * 3.0)) - 0.5) * wid * 1.8;
    float amt = 0.25 + 0.75 * smoothstep(0.25, 0.7, tsN(vec2(s / (22.0 + fk * 7.0), 60.0 + fk * 5.0)));
    float w = 0.22 + 0.2 * fract(fk * 0.618) + fw;
    tracks += exp(-sq((abs(x - c) - 0.65) / w)) * amt;
  }
  float fib = texture(uMacro, vec2(x / 4.0, s / 55.0)).g;
  float coarse = tsN(vec2(x / 0.9, s / 14.0));
  float ragged = (coarse - 0.5) * 1.3 + (fib - 0.5) * 0.8;
  float band = (1.0 - smoothstep(wid * 0.3, wid * 1.4, abs(x) + ragged)) * 0.75;
  float load = (0.75 + 0.6 * rubberAmt) * (0.8 + 0.45 * tsN(vec2(s / 60.0, 5.0)));
  float rub = clamp((band + min(tracks, 1.3) * 0.6) * load * (0.65 + 0.7 * mix(0.5, fib, 0.4 + 0.6 * farF)), 0.0, 1.0) * on;
  // Individual skid pairs in braking and cornering zones.
  float skid = 0.0;
  if (dist < 140.0 && on > 0.5) {
    for (int k = 0; k < 4; k++) {
      float fk = float(k), cell = 26.0 + fk * 9.0;
      float cs = (s + fk * 13.0) / cell, ci = floor(cs), cf = fract(cs);
      float h0 = tsH2(vec2(ci, fk + 3.0)), h1 = tsH2(vec2(ci, fk + 21.0)), h2 = tsH2(vec2(ci, fk + 50.0));
      if (h0 > 0.12 + max(rubberAmt - 0.4, 0.0) * 1.3) continue;
      float a0 = h2 * 0.35, ln = 0.18 + 0.35 * h1, t = (cf - a0) / ln;
      if (t <= 0.0 || t >= 1.0) continue;
      float curve = (h2 - 0.5) * 3.0;
      float cc = (h1 - 0.5) * 4.2 + curve * t * t;
      float sep = 0.6 + 0.1 * h0, tw = 0.13 + 0.05 * fract(h1 * 5.0);
      float w = abs(abs(x - cc) - sep);
      float cov = tsLine(w, tw, fw * 0.8 + 0.02) * clamp(tw * 2.0 / (fw + tw), 0.4, 1.0);
      float env = smoothstep(0.0, 0.25 + 0.3 * h0, t) * smoothstep(1.0, 0.8, t);
      skid = max(skid, cov * env * (0.4 + 0.6 * fract(h2 * 7.0)));
    }
    skid *= (0.6 + 0.6 * gr.a) * farF;
  }
  alb *= 1.0 - mix(0.62, 0.58, uNight) * rub;
  alb *= 1.0 - 0.5 * clamp(skid, 0.0, 1.0);
  gloss = clamp(rub + skid * 0.5, 0.0, 1.0);
  rgh += 0.05 * gloss; bmp *= 1.0 - 0.6 * gloss;
  // Dust gathers off line.
  float dust = (1.0 - smoothstep(0.0, 3.0, edgeD)) * on * (1.0 - rub) * (0.5 + mid);
  alb += vec3(0.012, 0.010, 0.008) * dust * 0.6;
  if (vExt.y > 0.01) {
    float o = -edgeD;
    vec3 pc2 = mod(floor(o / 1.1), 2.0) < 1.0 ? uPaintA : uPaintB;
    float cover = step(0.0, o) * (1.0 - step(2.2, o)) * smoothstep(0.3, 0.6, vExt.y);
    alb = mix(alb, pc2 * (0.85 + grain), cover * 0.85); rgh = mix(rgh, 0.6, cover); retro = cover * 0.2;
  }
} else
#endif
if (id <= 2 || id == 9 || id == 12) {
  float wearK = id == 1 ? 1.8 : id == 2 ? 0.45 : id == 12 ? 0.3 : 1.0;
  // Large-scale repaving stretches, each with its own tone and aggregate.
  float zone = floor((s + mac.r * 1.5) / 70.0);
  float tone = (tsH(vec2(zone, 7.0)) - 0.5) * 0.22 * min(wearK, 1.3);
  float blotch = streak.r;
  alb *= (1.0 + grain * (id == 12 ? 1.5 : 1.25)) * (0.8 + 0.4 * mac.r) * (0.88 + 0.24 * mac2.a) * (1.0 + tone) * (0.92 + 0.16 * blotch);
  alb *= mix(vec3(1.03, 1.0, 0.97), vec3(0.97, 1.0, 1.04), blotch);
  rgh = 0.84 + grain * 0.35 + (blotch - 0.5) * 0.12;
  bmp = (g1.gb - 0.5) * 0.9 * nearF + (g2.gb - 0.5) * 0.3 * farF;
  float seamD = abs(fract(d / 4.2 + 0.5) - 0.5) * 4.2;
  alb *= 1.0 - 0.1 * wearK * tsLine(seamD, 0.02, fw) * (0.4 + streak.g) * (id == 12 ? 0.0 : 1.0);
  if (id == 2) {
    vec2 cellS = vec2(4.0, 6.0);
    vec2 q = abs(fract(tuv / cellS + vec2(0.25, 0.0)) - 0.5) * cellS;
    float joint = max(tsLine(cellS.x * 0.5 - q.x, 0.012, fw), tsLine(cellS.y * 0.5 - q.y, 0.012, fw)) * (1.0 - smoothstep(20.0, 120.0, dist));
    alb *= 0.96 + 0.08 * tsH(floor(tuv / cellS + vec2(0.25, 0.0)));
    alb *= 1.0 - 0.5 * joint;
  } else if (id != 12) {
    // Irregular repair patches with sealed edges.
    vec2 pc = vec2(d / 4.5, s / 11.0); vec2 pid = floor(pc); vec2 pf = fract(pc) + (mac2.a - 0.5) * 0.04;
    float ph = tsH(pid + 7.0);
    vec2 lo = vec2(0.1, 0.15) + fract(ph * 13.0) * 0.2, hi = vec2(0.85, 0.8) - fract(ph * 29.0) * 0.25;
    vec2 e2 = min((pf - lo), (hi - pf)) * vec2(4.5, 11.0); float pe = min(e2.x, e2.y);
    float has = step(1.0 - 0.16 * wearK, ph);
    float inside = smoothstep(0.0, 0.02 + fw, pe) * has;
    alb *= 1.0 - (fract(ph * 91.0) > 0.3 ? 0.14 : -0.06) * inside; rgh -= 0.08 * inside;
    float seal = tsLine(pe, 0.03, fw) * has * farF;
    float tar = smoothstep(0.2, 0.6, texture(uMacro, tuv / 27.0).b) * min(1.0, 0.6 * wearK);
    float crack = mac2.b * 0.3 * wearK;
    alb *= 1.0 - 0.35 * max(seal * 0.6, tar) - 0.5 * crack;
    rgh = mix(rgh, 0.6, max(seal, tar));
    // Oil and fluid stains.
    float stain = smoothstep(0.62, 0.85, mac2.r) * exp(-sq(dl / 3.0)) * 0.5;
    alb *= 1.0 - 0.25 * stain;
  }
  // Rubber: a broad polished band plus several pairs of drifting tyre streaks.
  float rub = 0.0;
  {
    float wob = (mac.r - 0.5) * 2.5;
    float band = exp(-sq((dl + wob * 0.6) / 2.6)) * (0.6 + 0.8 * exp(-sq((abs(dl + wob * 0.4) - 0.9) / 0.8)));
    float pair = 0.0;
    for (int k = 0; k < 3; k++) {
      float fk = float(k);
      pair = max(pair, tsScuff(vec2(s + fk * 11.0, abs(dl - (fk - 1.0) * 1.4) - 0.62), 24.0 + fk * 13.0, 0.0, 0.5, 0.16 + fw, 0.25 + 0.6 * rubberAmt, fk * 5.0 + 2.0));
    }
    float breakup = 0.55 + 0.7 * streak.g;
    rub = clamp((band * (0.3 + 0.6 * rubberAmt) + pair * (0.3 + 0.8 * rubberAmt)) * breakup * (0.7 + rubberAmt * 0.7), 0.0, 1.0);
    if (id == 12) rub *= 0.35;
    alb *= 1.0 - mix(0.5, 0.36, nearF * g1.a * 0.6) * rub;
    rgh -= 0.25 * rub;
    gloss = rub;
    bmp *= 1.0 - 0.6 * rub;
  }
  float marb = (1.0 - smoothstep(0.2, 2.5, edgeD)) * step(-0.01, edgeD) * step(0.5, hw);
  alb = mix(alb, alb * vec3(1.25, 1.15, 1.0), marb * mac2.a * 0.8);
  // Painted runoff on corner shoulders.
  if (vExt.y > 0.01) {
    float o = -edgeD;
    float bandI = floor(o / 1.1);
    vec3 pc2 = mod(bandI, 2.0) < 1.0 ? uPaintA : uPaintB;
    float cover = step(0.0, o) * (1.0 - step(2.2, o)) * smoothstep(0.3, 0.6, vExt.y + (g1.r - 0.5) * 0.3);
    cover *= 0.75 + 0.25 * smoothstep(0.3, 0.6, g1.r + mac2.a * 0.3);
    alb = mix(alb, pc2 * (0.85 + grain), cover * 0.92);
    rgh = mix(rgh, 0.55, cover); retro = cover * 0.25;
  }
} else if (id >= 13) {
  Placed pl = plSurface(id, tuv, hw > 0.5 ? edgeD : 10.0, hw, fw2 + 0.003);
  alb *= pl.tint * pl.tone * (0.9 + 0.2 * mac.r) * (0.97 + 0.06 * mac2.a) * (1.0 + grain * 0.7);
  alb *= 1.0 - 0.15 * exp(-sq(dl / 2.6)) * step(0.5, hw) * (0.5 + rubberAmt);
  alb *= (1.0 - 0.55 * pl.joint) * (1.0 - 0.85 * pl.hole);
  alb = mix(alb, vec3(0.5, 0.33, 0.05), pl.paint * 0.8);
  rgh = 0.9; bmp = (g1.gb - 0.5) * 0.4 * nearF + pl.bump * nearF;
} else if (id == 3) {
  // Steel deck plate.
  vec2 cs = vec2(2.5, 5.0); vec2 q = fract(tuv / cs) * cs;
  float joint = max(tsLine(min(q.x, cs.x - q.x), 0.012, fw), tsLine(min(q.y, cs.y - q.y), 0.012, fw));
  vec2 tq = mat2(0.707, 0.707, -0.707, 0.707) * tuv * 16.0;
  vec2 tc = fract(tq) - 0.5;
  float tread = (1.0 - smoothstep(0.1, 0.25, abs(mod(floor(tq.x) + floor(tq.y), 2.0) > 0.5 ? tc.x : tc.y))) * step(max(abs(tc.x), abs(tc.y)), 0.38) * (1.0 - smoothstep(6.0, 25.0, dist));
  float polished = exp(-sq(dl / 2.5));
  alb *= (0.8 + 0.4 * tsH(floor(tuv / cs))) * (0.8 + 0.4 * mac2.a) * (1.0 + grain * 0.5) ;
  alb = mix(alb, alb * 1.5, tread * 0.5 + polished * 0.25);
  alb *= 1.0 - 0.7 * joint;
  met = 0.35 + 0.3 * tread; rgh = 0.58 - 0.15 * polished + (mac.r - 0.5) * 0.2;
  bmp.x = tread * 0.25;
} else if (id == 4) {
  // Timber planks across travel.
  float pw = 0.28; float row = floor(s / pw);
  float off = tsH(vec2(row, 1.0)) * 4.0;
  float plank = floor((d + off) / 3.2);
  float hp = tsH(vec2(row, plank));
  vec4 wood = texture(uMacro, vec2(s / 3.0 + hp, d / 12.0 + hp));
  float k = 1.0 - smoothstep(0.03, 0.12, fw);
  alb *= mix(1.0, 0.78 + 0.4 * hp, k) * (0.8 + 0.4 * wood.g) * (1.0 + grain * 0.5);
  float gap = max(tsLine(abs(fract(s / pw) - 0.5) * pw - pw * 0.5, 0.01, fw), tsLine(abs(fract((d + off) / 3.2) - 0.5) * 3.2 - 1.6, 0.012, fw));
  alb *= 1.0 - 0.75 * gap * k;
  alb *= 1.0 + 0.12 * exp(-sq(dl / 2.5));
  rgh = 0.72; bmp = (g1.gb - 0.5) * 0.3 * nearF;
} else if (id == 5) {
  // Paving slabs.
  float row = floor(s / 0.6);
  vec2 q = vec2(d / 1.2 + mod(row, 2.0) * 0.5, s / 0.6);
  vec2 f = abs(fract(q) - 0.5) * vec2(1.2, 0.6);
  float gap = max(tsLine(0.6 - f.x, 0.012, fw), tsLine(0.3 - f.y, 0.012, fw));
  float k = 1.0 - smoothstep(0.05, 0.2, fw);
  alb *= mix(1.0, 0.85 + 0.3 * tsH(floor(q)), k) * (1.0 + grain) * (0.85 + 0.3 * mac.r);
  alb *= 1.0 - 0.6 * gap * k;
  rgh = 0.8; bmp = (g1.gb - 0.5) * 0.6 * nearF;
} else if (id == 10 || id == 11) {
  // Herringbone-like pavers or granite setts.
  vec2 sz = id == 10 ? vec2(0.22, 0.11) : vec2(0.45, 0.28);
  float k = 1.0 - smoothstep(sz.y * 0.12, sz.y * 0.6, fw);
  float row = floor(s / sz.y);
  vec2 q = vec2(d / sz.x + mod(row, 2.0) * 0.5 + (id == 11 ? tsH(vec2(row, 3.0)) : 0.0), s / sz.y);
  vec2 f = (0.5 - abs(fract(q) - 0.5)) * sz;
  float e = min(f.x, f.y);
  float gap = (1.0 - smoothstep(0.004, 0.012 + fw, e)) * k;
  float hp = tsH(floor(q)) - 0.5;
  alb *= (1.0 + hp * mix(0.0, 0.45, k)) * (0.8 + 0.4 * mac.r) * (1.0 + grain * 0.9);
  alb *= 1.0 - 0.5 * gap;
  float worn = exp(-sq(dl / 3.0)) * step(0.5, hw);
  alb *= 1.0 - 0.25 * worn * rubberAmt;
  rgh = (id == 11 ? 0.7 : 0.85) - worn * 0.15;
  vec2 dirE = f.x < f.y ? vec2(sign(fract(q.x) - 0.5), 0.0) : vec2(0.0, sign(fract(q.y) - 0.5));
  bmp = dirE * (1.0 - smoothstep(0.0, 0.04, e)) * 0.9 * k + (g1.gb - 0.5) * 0.5 * nearF;
} else {
  vec4 fine = texture(uMacro, tuv / 4.0);
  if (id == 6) {
    alb *= (0.65 + 0.7 * mac.r) * (0.7 + 0.6 * fine.a) * (1.0 + grain * 1.6);
    alb = mix(alb, alb * vec3(1.5, 1.15, 0.7), smoothstep(0.5, 0.8, mac2.r) * 0.6);
    alb *= 0.75 + 0.5 * texture(uGrain, tuv / 13.0).a;
    float stripe = step(0.5, fract(s / 8.0));
    alb *= 0.95 + 0.1 * stripe;
    rgh = 0.95;
  } else if (id == 7) {
    alb *= (0.75 + 0.5 * mac.r) * (0.85 + 0.3 * fine.a) * (1.0 + grain * 1.4);
    alb *= 1.0 - 0.25 * smoothstep(0.5, 0.8, streak.g) * (edgeD > 0.0 ? 1.0 : 0.3);
    rgh = 0.95;
#ifdef TS_CIRCUIT
    // Feathered verge where loose dirt meets the paving.
    float verge = smoothstep(-0.3, 0.9, edgeD + (tsN(vW.xz / 1.3) - 0.5) * 1.0 + grain * 0.5);
    alb *= 0.85 + 0.3 * tsN(vec2(dl / 0.5, s / 9.0));
    alb = mix(vec3(0.075, 0.076, 0.08) * (1.0 + grain), alb, verge);
#endif
  } else {
    float ruts = sin(d * 7.0 + mac2.r * 3.0) * nearF;
    alb *= (0.85 + 0.3 * mac.r) * (1.0 + grain * 1.2) * (1.0 + 0.07 * ruts);
    bmp.x += ruts * 0.15;
    rgh = 1.0;
  }
  bmp += (g1.gb - 0.5) * 1.4 * nearF + (g2.gb - 0.5) * 0.8;
}
// Drain grates just outside the edge line.
if (hw > 0.5 && (id <= 1 || id == 9 || id == 5 || id == 11) && edgeD < -0.1 && edgeD > -1.2) {
  vec2 dq = vec2(-edgeD - 0.65, (fract(s / 28.0 + step(0.0, d) * 0.5) - 0.5) * 28.0);
  vec2 de = abs(dq) - vec2(0.28, 0.45);
  float dm = 1.0 - smoothstep(0.0, fw + 0.005, max(de.x, de.y));
  if (dm > 0.0) {
    float slot = mix(step(0.45, fract(dq.y / 0.09)) * step(max(de.x, de.y), -0.05), 0.5, smoothstep(0.02, 0.08, fw));
    alb = mix(alb, mix(vec3(0.07, 0.065, 0.06), vec3(0.01), slot), dm);
    rgh = mix(rgh, 0.6, dm);
  }
}
// Edge lines.
if ((d > 0.0 ? vExt.x : vExt.z) > 0.5 && hw > 0.5) {
  float lw = 0.17 + fw * 0.35;
  float ln = tsLine(edgeD - 0.4, lw, fw * 0.7);
  float chip = smoothstep(0.5, 0.8, g1.a * 0.6 + mac2.a * 0.6 + mac.r * 0.3);
  ln *= 0.5 + 0.5 * mix(0.8, chip, farF);
  ln *= 1.0 - 0.35 * gloss;
  alb = mix(alb, uLine * (0.85 + grain * 0.8), ln);
  rgh = mix(rgh, 0.55, ln); retro = max(retro, ln * 0.6); met *= 1.0 - ln; bmp *= 1.0 - ln * 0.7;
}
// Night: a satin sheen on sealed surfaces, stretched toward the lights ahead.
if (uNight > 0.0 && id != 6 && id != 7 && id != 8) {
  float wetLook = smoothstep(0.3, 0.75, mac.r * 0.6 + mac2.a * 0.4);
  rgh = mix(rgh, min(rgh, 0.5 - 0.15 * wetLook), uNight * 0.8);
  vec3 Vw = normalize(vViewPosition);
  float graze = 1.0 - clamp(dot(normalize(vNormal), Vw), 0.0, 1.0);
  float streaky = 0.8 + 0.4 * streak.g;
  float pp = smoothstep(0.2, 2.0, vLit.x);
  sheen = pp * pp * 0.075 * (0.15 + sq(graze)) * streaky * (0.6 + wetLook + gloss * 0.6);
#ifdef TS_CIRCUIT
  // Only the rubbered line keeps a sheen.
  rgh = mix(0.86, mix(0.8, 0.6, gloss) + (mac.r - 0.5) * 0.08 + grain * 0.3, uNight);
  // Less sky sheen, so the pools under the masts carry the shape.
  alb *= 1.0 - 0.12 * uNight * (1.0 - retro);
  rgh = mix(rgh, 0.6, retro);
  sheen = pp * pp * 0.02 * (0.15 + sq(graze)) * (0.25 + 0.4 * wetLook + gloss * 0.9);
  fillK = 1.0;
#endif
  if (id >= 13) { rgh = 0.86; sheen *= 0.3; }
  bmp *= 1.0 - 0.7 * uNight;
  alb *= 1.0 - 0.25 * uNight * retro;
}
if (uWet > 0.0) {
  float wetF = uWet * (1.0 - retro * 0.6);
  float puddle = smoothstep(0.62 - uWet * 0.2, 0.7 - uWet * 0.2, mac.r * 0.7 + mac2.r * 0.3 + (id == 6 ? -1.0 : 0.0)) * (id == 6 ? 0.0 : 1.0);
  alb *= 1.0 - 0.4 * wetF;
  rgh = mix(rgh, mix(0.32, 0.06, puddle) + grain * 0.1, wetF);
  bmp *= 1.0 - puddle * uWet;
}
`;

/* Edge lines painted over a city road: the same line as ROAD without the tarmac. */
const OVERLAY = /* glsl */ `
vec2 tuv = vUvT;
float edgeD = vMat.x - abs(tuv.x);
float lw = 0.17 + fw * 0.35;
float ln = tsLine(edgeD - 0.4, lw, fw * 0.7) * step(0.5, vExt.x);
vec4 g1 = texture(uGrain, tuv / 1.7);
vec4 mac = texture(uMacro, tuv / 61.0);
vec4 mac2 = texture(uMacro, tuv / 13.0 + 0.37);
float grain = (g1.r - 0.47) * 0.9;
float chip = smoothstep(0.5, 0.8, g1.a * 0.6 + mac2.a * 0.6 + mac.r * 0.3);
ln *= 0.5 + 0.5 * mix(0.8, chip, 1.0 - smoothstep(25.0, 120.0, dist));
alpha = ln;
if (alpha < 0.01) discard;
height0 = g1.a;
alb = mix(alb, uLine * (0.85 + grain * 0.8), ln);
retro = ln * 0.6;
rgh = mix(mix(0.85, 0.55, ln), 0.6, uNight);
alb *= (1.0 - 0.25 * uNight * retro) * (1.0 - 0.4 * uWet * (1.0 - retro * 0.6));
rgh = mix(rgh, 0.32, uWet * (1.0 - retro * 0.6));
`;

/* Contact shadows and wall-foot occlusion, multiplied onto what lies beneath. */
const SHADEV = /* glsl */ `
attribute vec2 aUv; attribute vec4 aMat;
varying vec2 vUvT; varying vec4 vMat; varying vec3 vW;
void main() {
  vUvT = aUv; vMat = aMat;
  vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const SHADEF = /* glsl */ `
varying vec2 vUvT; varying vec4 vMat; varying vec3 vW;
void main() {
  float a;
  if (vMat.x < 4.5) a = (1.0 - smoothstep(0.35, 1.0, length(vUvT / vMat.yz))) * 0.55;
  else { float t = 1.0 - clamp(vUvT.x / vMat.y, 0.0, 1.0); a = t * t * 0.65; }
  a *= vMat.w;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vec3(1.0 - a * TS_FOG), 1.0);
}`;

const PROP = /* glsl */ `
float code = floor(vMat.z + 0.5);
int pid = int(mod(code, 32.0)); int emode = int(floor(code / 32.0));
rgh = vMat.x; met = vMat.y;
float nearF = 1.0 - smoothstep(10.0, 70.0, dist);
vec4 g1 = texture(uGrain, vUvT / 1.7);
vec4 mac = texture(uMacro, vUvT / 9.0 + vW.xz * 0.013);
float grain = g1.r - 0.47;
vec2 uv = vUvT;
vec4 mac2f = vec4(0.5);
if (pid == 19) pid = 13;
if (pid == 20) { emode = 3; }
if (pid == 22) pid = 15;
if (pid == 23 || pid == 24) pid = 2;
if (pid == 1 || pid == 2 || pid == 3 || pid == 13 || pid == 17) mac2f = texture(uMacro, uv / 2.3 + 0.5);
vec4 hor = vec4(0.5);
if (pid == 1 || pid == 3 || pid == 6 || pid == 13) hor = texture(uMacro, vec2(uv.y / 2.5, uv.x / 18.0));
#ifdef TS_CIRCUIT
if (pid == 1) {
  vec2 wq = vec2(uv.x, uv.y);
  float closeF = 1.0 - smoothstep(0.01, 0.08, fw);
  float unitI = floor(uv.x / 4.0), uh = tsH2(vec2(unitI, 3.0)), uh2 = tsH2(vec2(unitI, 11.0));
  float ux = uv.x - unitI * 4.0;
  vec4 um = texture(uMacro, vec2(ux, uv.y) / 5.3 + vec2(uh, uh2));
  float weather = tsN(wq / vec2(23.0, 4.0));
  alb *= (0.86 + 0.22 * weather) * (0.93 + 0.12 * uh) * (1.0 + grain * 0.6 * (0.3 + closeF)) * (0.93 + 0.12 * um.a);
  alb *= mix(vec3(1.0), vec3(1.05, 0.99, 0.92), uh2);
  float seg = min(ux, 4.0 - ux);
  float chipN = tsN(vec2(uv.y * 9.0, floor(uv.x / 4.0 + 0.5) * 3.1));
  float joint = tsLine(seg, 0.01 + 0.05 * smoothstep(0.7, 0.9, chipN) * uh2, fw);
  alb *= 1.0 - 0.55 * joint * (1.0 - smoothstep(40.0, 150.0, dist));
  // Rain runs of unequal length.
  float run = tsN(vec2(uv.x * 5.0, 1.7)) * tsN(vec2(uv.x * 1.3, 8.2));
  alb *= mix(vec3(1.0), vec3(0.72, 0.68, 0.62), smoothstep(0.25, 0.6, run) * smoothstep(1.4 - uh * 1.2, 1.4, uv.y + (um.a - 0.5) * 0.3) * 0.8);
  // Pitting.
  vec2 pit = floor(wq * 45.0);
  alb *= 1.0 - 0.35 * step(0.985 - uh2 * 0.01, tsH2(pit)) * (1.0 - smoothstep(0.004, 0.015, fw));
  float smear = 0.0;
  if (dist < 90.0) {
    smear = max(tsScuff(uv, 9.0, 0.9, 0.45, 0.1, 0.45, 1.0), tsScuff(uv, 5.3, 0.8, 0.5, 0.035, 0.3, 7.0));
    smear *= smoothstep(0.2, 0.8, hor.g + 0.2 + grain) * (1.0 - smoothstep(50.0, 90.0, dist));
    float paintT = tsScuff(uv, 17.0, 1.05, 0.3, 0.04, 0.25, 31.0) * closeF;
    alb = mix(alb, mix(vec3(0.25, 0.03, 0.03), vec3(0.04, 0.08, 0.2), step(0.5, uh)), paintT * 0.5);
  }
  alb = mix(alb, vec3(0.035), smear * 0.45);
  float dirt = smoothstep(0.3, 0.65 + 0.5 * weather + (um.a - 0.5) * 0.4, uv.y);
  alb = mix(alb * vec3(0.66, 0.63, 0.58), alb, dirt);
  bmp = (g1.gb - 0.5) * 0.5 * closeF; rgh = 0.92 - smear * 0.25;
} else if (pid == 3) {
  float unitI = floor(uv.x / 4.0);
  float e = abs(fract(uv.x / 4.0) - 0.5);
  float k = 1.0 - smoothstep(0.05, 0.2, fw);
  alb *= mix(1.0, 1.0 - 0.5 * smoothstep(0.49, 0.5, e), k);
  alb *= 0.93 + 0.1 * tsH2(vec2(unitI, 5.0)) + (mac.r - 0.5) * 0.15 + grain * 0.3 * nearF;
  alb *= 1.0 - 0.25 * tsLine(uv.y - 0.55, 0.012, fw) * k;
  float smear = dist < 90.0 ? max(tsScuff(uv, 7.0, 0.6, 0.5, 0.1, 0.5, 3.0), tsScuff(uv, 4.1, 0.5, 0.5, 0.04, 0.35, 19.0)) * smoothstep(0.2, 0.8, hor.g + 0.15) : 0.0;
  alb = mix(alb, vec3(0.03), smear * 0.5);
  alb *= 0.72 + 0.28 * smoothstep(0.1, 0.6, uv.y + (mac2f.a - 0.5) * 0.4);
  bmp = (mac2f.ag - 0.5) * 0.5 * nearF; rgh = 0.7;
} else if (pid == 13) {
  float chip = smoothstep(0.68, 0.85, mac.a * 0.6 + g1.a * 0.5);
  alb = mix(alb, vec3(0.1), chip * 0.5 * nearF) * (0.95 + grain * 0.4);
  alb *= 1.0 - 0.4 * (dist < 100.0 ? tsScuff(uv, 11.0, 0.4, 0.8, 0.25, 0.5, 13.0) : 0.0) * hor.g * 1.4;
  retro = 0.2; bmp = (g1.gb - 0.5) * 0.25 * nearF;
} else
#endif
if (pid == 1) {
  // Cast concrete: formwork, rain streaks, chips and rubber smears.
  float blockI = floor(uv.x / 4.0);
  float drip = texture(uMacro, vec2(uv.x / 5.0, uv.y / 14.0)).g;
  alb *= (0.8 + 0.32 * mac.r) * (1.0 + grain * 0.9) * (0.88 + 0.2 * mac.a);
  alb *= 0.93 + 0.12 * tsH(vec2(blockI, 1.0));
  alb *= mix(vec3(1.0), vec3(0.78, 0.74, 0.68), smoothstep(0.45, 0.85, drip) * 0.8);
  float seg = 2.0 - abs(fract(uv.x / 4.0) - 0.5) * 4.0;
  float joint = tsLine(seg, 0.012 + 0.02 * g1.a * nearF, fw);
  alb *= 1.0 - 0.6 * joint;
  vec2 hole = vec2(fract(uv.x / 2.0) - 0.5, fract(uv.y / 0.9) - 0.5) * vec2(2.0, 0.9);
  alb *= 1.0 - 0.5 * (1.0 - smoothstep(0.015, 0.03, length(hole))) * nearF;
  float scuff = max(tsScuff(uv, 9.0, 0.75, 0.6, 0.12, 0.4, 1.0), tsScuff(uv, 5.3, 0.6, 0.5, 0.04, 0.3, 7.0)) * smoothstep(0.25, 0.8, hor.g + 0.15);
  alb *= 1.0 - 0.55 * scuff;
  alb = mix(alb * vec3(0.55, 0.5, 0.45), alb, smoothstep(0.0, 0.7, uv.y + (mac2f.a - 0.5) * 0.4));
  bmp = (g1.gb - 0.5) * 0.7 * nearF; rgh = 0.9 - scuff * 0.3;
} else if (pid == 2) {
  alb *= 0.85 + 0.28 * mac.a; rgh += (mac.r - 0.5) * 0.3;
  alb = mix(alb, vec3(0.12, 0.06, 0.03), smoothstep(0.78, 0.95, mac2f.a * 0.7 + g1.r * 0.4) * 0.5);
} else if (pid == 3) {
  float e = fract(uv.x / 2.0);
  float pil = smoothstep(0.0, 0.06, min(e, 1.0 - e));
  alb *= mix(1.0, 0.4 + 0.6 * pil, 1.0 - smoothstep(0.05, 0.2, fw));
  alb *= 0.86 + 0.18 * mac.r + grain * 0.4 + (tsH(vec2(floor(uv.x / 2.0), 2.0)) - 0.5) * 0.1;
  float band = tsLine(uv.y - 0.52, 0.015, fw) ; alb *= 1.0 - 0.4 * band;
  float gate = smoothstep(0.4, 0.6, mac.r);
  alb = mix(alb, vec3(0.02), 0.7 * tsScuff(uv, 7.0, 0.6, 0.5, 0.11, 0.5, 3.0) * (0.4 + gate * 0.6) * smoothstep(0.25, 0.8, hor.g + 0.15));
  alb *= 0.7 + 0.3 * smoothstep(0.0, 0.4, uv.y);
  // Wrinkles in the vinyl.
  bmp = vec2((smoothstep(0.9, 1.0, e) - (1.0 - smoothstep(0.0, 0.1, e))) * 0.8, (mac2f.a - 0.5) * 1.2 * nearF);
  rgh += (mac.a - 0.5) * 0.3;
} else if (pid == 4) {
  alb *= 0.8 + 0.7 * mac.a + grain * 1.5; alb += vec3(0.012, 0.01, 0.008) * mac.r; bmp = (g1.gb - 0.5) * 0.7 * nearF;
} else if (pid == 5) {
  float w = texture(uMacro, vec2(uv.y / 1.2, uv.x / 8.0)).g;
  alb *= (0.68 + 0.55 * w + grain * 0.4) * (0.85 + 0.3 * mac.r);
  bmp = vec2(0.0, (w - 0.5) * 0.8) * nearF;
} else if (pid == 6) {
  float st = fract((uv.x + uv.y) / 0.9);
  float k = smoothstep(0.5 - fw, 0.5 + fw, st) * (1.0 - smoothstep(1.0 - fw, 1.0, st));
  k = mix(k, 0.5, smoothstep(0.15, 0.4, fw));
  alb = mix(alb, vExt.rgb, k) * (0.88 + 0.15 * mac.r + grain * 0.6);
  alb *= 1.0 - 0.4 * smoothstep(0.65, 0.85, hor.g); retro = 0.35;
} else if (pid == 7) {
  float rib = abs(fract(uv.y / 0.5) - 0.5);
  float k = 1.0 - smoothstep(0.06, 0.2, fw);
  alb *= mix(1.0, 0.7 + 0.5 * smoothstep(0.3, 0.45, rib), k) * (1.0 + grain * 0.6);
  bmp.y = (rib - 0.25) * 0.8 * k;
  float joint = tsLine(abs(fract(uv.x / 2.0) - 0.5) * 2.0 - 1.0, 0.015, fw);
  alb *= 1.0 - joint * 0.6;
} else if (pid == 8) {
  // Grind rail: polished steel with a travelling light channel.
  float ch = tsLine(fract(uv.x * 2.0) - 0.5, 0.16, 0.03);
  float run = 0.55 + 0.45 * sq(sq(0.5 + 0.5 * sin(uv.y * 0.9 - uTime * 9.0)));
  alb = mix(vec3(0.32, 0.31, 0.36), uTrav, ch); met = 0.8 * (1.0 - ch); rgh = 0.28;
  em = uTrav * (0.2 + ch * (run + 0.4) * mix(1.2, 1.4, uNight));
} else if (pid == 14) {
  // Wall ride: a ribbed, rubber-marked composite surface; violet only in thin guidance lights.
  float H = max(vExt.w, 1.0), rel = uv.y / H;
  vec2 cs = vec2(3.0, H / max(1.0, floor(H / 1.8 + 0.5)));
  float row = floor(uv.y / cs.y);
  vec2 q = vec2(uv.x / cs.x + mod(row, 2.0) * 0.5, uv.y / cs.y), f = abs(fract(q) - 0.5);
  float seam = max(tsLine(0.5 - f.x, 0.004, fw / cs.x), tsLine(0.5 - f.y, 0.006, fw / cs.y));
  float rib = mix(0.5 + 0.5 * sin(uv.y * 70.0), 0.5, smoothstep(0.015, 0.05, fw));
  alb = vec3(0.13, 0.13, 0.138) * (0.88 + 0.22 * tsH2(floor(q))) * (0.85 + 0.3 * mac.r + grain * 0.5) * (0.9 + 0.2 * rib) * (1.0 - seam * 0.6);
  float worn = exp(-sq((rel - 0.5) / 0.2));
  float marks = dist < 120.0 ? max(tsScuff(uv, 13.0, H * 0.5, H * 0.35, 0.13, 0.6, 5.0), tsScuff(uv, 8.0, H * 0.5, H * 0.3, 0.06, 0.5, 23.0)) : 0.0;
  alb *= 1.0 - 0.3 * worn - 0.4 * marks;
  met = 0.1; rgh = 0.78 - 0.2 * worn;
  bmp = (g1.gb - 0.5) * 0.3 * nearF;
  float period = 8.0, cx = (fract(uv.x / period) - 0.5) * period;
  float ay = abs(uv.y - H * 0.5), arm = min(1.1, H * 0.2);
  float cd = abs(cx + ay * 0.8 - 0.4) * 0.78;
  float housing = tsLine(cd, 0.2, fw) * step(ay, arm + 0.08);
  float chev = tsLine(cd, 0.085 + fw * 0.3, fw) * step(ay, arm);
  float wave = 0.45 + 0.55 * sq(0.5 + 0.5 * sin(uv.x * 0.3 - uTime * 5.0));
  float low = abs(uv.y - 0.35);
  housing = max(housing, tsLine(low, 0.1, fw));
  float rim = tsLine(low, 0.03 + fw * 0.4, fw) * step(0.15, fract(uv.x / 3.0)) * clamp(0.12 / (fw + 0.06), 0.5, 1.0);
  float L = max(chev, rim);
  alb = mix(alb, vec3(0.025), housing);
  vec3 tv = mix(uTrav, vec3(dot(uTrav, vec3(0.333))) * 1.2, 0.45);
  alb = mix(alb, tv * 0.6, L);
  em = tv * (chev * wave * 1.1 + rim * 0.8 + exp(-cd * 6.0) * step(ay, arm) * 0.04 * wave);
  retro = 0.1;
} else if (pid == 9) {
  // Surge strip: chevron LED bars set into a dark matte housing.
  float width = vExt.x > 0.0 ? max(vExt.x, 0.3) : 2.5;
  float cells = max(1.0, floor(width / 2.6 + 0.5)), cw = width / cells;
  float lx = (fract((uv.x + width) / (2.0 * cw)) - 0.5) * 2.0 * cw;
  float slat = (uv.y + abs(lx) * 0.75) / 1.4;
  float sw = clamp(fwidth(slat), 0.01, 0.2);
  float far2 = smoothstep(0.15, 0.5, fwidth(slat));
  float on = mix(tsLine(fract(slat) - 0.5, 0.13, sw), 0.26, far2);
  float led = mix(0.55 + 0.6 * tsLine((fract(lx * 7.0) - 0.5) / 7.0, 0.045, fw), 1.0, smoothstep(0.02, 0.06, fw));
  on *= step(abs(lx), cw - 0.18);
  float wave = 0.55 + 0.9 * sq(0.5 + 0.5 * sin(uv.y * 1.1 - uTime * 9.0));
  float rim = max(1.0 - smoothstep(0.12, 0.14, width - abs(uv.x)), 1.0 - smoothstep(0.05, 0.07, cw - abs(lx)));
  alb = mix(vec3(0.025, 0.028, 0.032) * (1.0 + grain), uBoost * 0.5, on);
  alb = mix(alb, vec3(0.3, 0.31, 0.32), rim);
  met = 0.7 * rim; rgh = mix(0.5, 0.25, on);
  em = uBoost * on * led * wave * mix(1.0, 0.8, uNight) * (vExt.y > 0.0 ? vExt.y : 1.0);
#ifdef TS_CIRCUIT
  {
    // Calmer pad: sparser, thinner, desaturated chevrons in a housing close to the tarmac.
    float sl2 = (uv.y + abs(lx) * 0.7) / 2.4, sw2 = clamp(fwidth(sl2), 0.01, 0.2);
    float on2 = mix(tsLine(fract(sl2) - 0.5, 0.065, sw2), 0.13, smoothstep(0.15, 0.5, fwidth(sl2)));
    on2 *= smoothstep(cw - 0.3, cw - 0.6, abs(lx));
    float rim2 = tsLine(width - abs(uv.x) - 0.12, 0.04, fw);
    vec3 tint = mix(uBoost, vec3(dot(uBoost, vec3(0.3, 0.55, 0.15))), 0.4);
    float w2 = 0.6 + 0.5 * sq(0.5 + 0.5 * sin(uv.y * 0.8 - uTime * 7.0));
    alb = mix(vec3(0.05, 0.052, 0.056) * (1.0 + grain), tint * 0.3, on2 * 0.8);
    alb = mix(alb, vec3(0.16), rim2);
    met = 0.0; rgh = mix(0.8, 0.6, on2);
    em = tint * on2 * w2 * mix(0.6, 0.45, uNight) * min(vExt.y > 0.0 ? vExt.y : 1.0, 1.1);
  }
#endif
  bmp = (g1.gb - 0.5) * 0.2;
#ifdef SR_LIT
  srPuddleMask = 0.0;
#endif
  retro = 0.0;
} else if (pid == 10) {
  // Glide: swept-wing marks gliding forward.
  vec2 q = vec2(uv.x, uv.y - uTime * 6.0);
  float ax = abs(q.x);
  float w = vExt.x > 0.0 ? vExt.x : 4.0;
  // Repeat across wide pads.
  float cells = max(1.0, floor(w / 4.0 + 0.5)), cw = w / cells;
  float lx = abs(fract(q.x / (2.0 * cw) + 0.5) * 2.0 - 1.0);
  float fv = (q.y + lx * cw * 0.8 + lx * lx * 1.5) / 5.0;
  float f = fract(fv), aw = fwidth(fv) + 0.01;
  float th = 0.1 * (1.0 - lx * 0.85);
  float wing = (1.0 - smoothstep(th - aw, th + aw * 0.3, abs(f - 0.5))) * smoothstep(0.03, 0.08, lx);
  float rim = 1.0 - smoothstep(0.2, 0.26, w - ax);
  float L = max(wing, rim);
  vec3 tg = mix(uGlide, vec3(dot(uGlide, vec3(0.333))), 0.3);
  alb = mix(vec3(0.05, 0.055, 0.065) * (1.0 + grain), tg * 0.5, L);
  rgh = 0.6; met = 0.0;
  em = tg * L * mix(0.85, 0.7, uNight);
#ifdef SR_LIT
  srPuddleMask = 0.0;
#endif
} else if (pid == 11) {
  alb *= (0.55 + 0.9 * mac.a) * (1.0 + grain * 2.0);
  alb = mix(alb, alb * vec3(1.4, 1.2, 0.6), smoothstep(0.6, 0.9, mac.r) * 0.5);
  bmp = (g1.gb - 0.5) * 1.5 * nearF;
} else if (pid == 12) {
  alb *= 0.88 + 0.2 * mac.r; fillK *= 0.8;
  // Light passing through fabric.
  em = alb * 0.12 * (1.0 - uNight);
} else if (pid == 13) {
  // Worn road paint (kerbs).
  float chip = smoothstep(0.62, 0.8, mac.a * 0.6 + g1.a * 0.5);
  alb = mix(alb, vec3(0.12), chip * 0.6 * nearF) * (0.93 + grain * 0.5);
  alb *= 1.0 - 0.45 * smoothstep(0.55, 0.8, hor.g);
  retro = 0.15; bmp = (g1.gb - 0.5) * 0.4 * nearF;
} else if (pid == 15) {
  // Coursed masonry.
  vec2 sz = vec2(0.9, 0.35);
  float row = floor(uv.y / sz.y);
  vec2 q = vec2(uv.x / sz.x + tsH(vec2(row, 5.0)), uv.y / sz.y);
  vec2 f = (0.5 - abs(fract(q) - 0.5)) * sz; float e = min(f.x, f.y) + (g1.a - 0.5) * 0.02;
  float k = 1.0 - smoothstep(0.04, 0.15, fw);
  float mortar = (1.0 - smoothstep(0.005, 0.02 + fw, e)) * k;
  alb *= (1.0 + (tsH(floor(q)) - 0.5) * 0.5 * k) * (0.8 + 0.4 * mac.r) * (1.0 + grain * 1.2);
  alb = mix(alb, vec3(0.3, 0.29, 0.26), mortar * 0.6);
  alb = mix(alb, alb * vec3(0.6, 0.75, 0.45), smoothstep(0.55, 0.8, mac.r) * 0.7);
  vec2 dirE = f.x < f.y ? vec2(sign(fract(q.x) - 0.5), 0.0) : vec2(0.0, sign(fract(q.y) - 0.5));
  bmp = dirE * (1.0 - smoothstep(0.0, 0.05, e)) * k + (g1.gb - 0.5) * nearF; rgh = 0.9;
} else if (pid == 17) {
  // Painted vertical boards.
  float b = uv.x / 0.16, k = 1.0 - smoothstep(0.03, 0.1, fw);
  alb *= (1.0 + (tsH(vec2(floor(b), 4.0)) - 0.5) * 0.25 * k) * (0.85 + 0.25 * mac.g) * (1.0 + grain * 0.4);
  alb *= 1.0 - 0.5 * tsLine((0.5 - abs(fract(b) - 0.5)) * 0.16, 0.006, fw) * k;
  alb = mix(alb, vec3(0.16, 0.1, 0.06), smoothstep(0.85, 1.0, mac2f.a * 0.6 + g1.r * 0.6) * 0.8 * nearF);
  rgh = 0.7;
} else if (pid == 16) {
  // Shrub: break up the silhouette with leafy clumps.
  vec4 lv = texture(uMacro, vec2(vW.x + vW.z * 0.7, vW.y + (vW.x - vW.z) * 0.4) / 1.8);
  float clump = lv.a, leaf = lv.r;
  float ndv0 = abs(dot(normalize(vNormal), normalize(vViewPosition)));
  if (dist < 120.0 && ndv0 + (clump - 0.5) * 1.1 < 0.42) discard;
  alb *= (0.35 + 1.3 * clump) * (0.8 + grain * 2.0 + 0.4 * lv.g);
  alb = mix(alb, alb * vec3(1.5, 1.25, 0.7), leaf * 0.6);
  if (vExt.x + vExt.y + vExt.z > 0.0) alb = mix(alb, vExt.rgb * (0.4 + clump * 1.2), smoothstep(0.5, 0.56, clump * 0.7 + leaf * 0.4 - 0.04));
  bmp = (g1.gb - 0.5) * 2.0 * nearF; rgh = 0.75;
} else if (pid == 21) {
  // Floating hull: sun-faded plastic above a wet, algae-stained waterline. vExt.x is the water level.
  float h = vW.y - vExt.x + (mac.a - 0.5) * 0.06;
  float wet = 1.0 - smoothstep(0.03, 0.13, h);
  float weed = 1.0 - smoothstep(0.0, 0.05, h + (g1.a - 0.5) * 0.04);
  alb *= 0.85 + 0.2 * mac.r + grain * 0.3;
  alb = mix(alb, alb * 0.5, wet);
  alb = mix(alb, vec3(0.05, 0.06, 0.03), weed * 0.75);
  rgh = mix(0.55, 0.18, wet);
} else if (pid == 18) {
  // Striped awning cloth.
  float st = step(0.5, fract(uv.x / 0.6));
  alb = mix(alb, vExt.rgb, mix(st, 0.5, smoothstep(0.1, 0.4, fw))) * (0.9 + 0.15 * mac.r);
  em = alb * (0.08 * (1.0 - uNight)); fillK *= 1.1;
} else {
  alb *= 0.95 + 0.1 * mac.r;
}
if (emode > 0) {
  float L = vMat.w;
  if (emode == 1) L *= mix(0.7, 1.0, uNight);
  else if (emode == 2) { alb *= 0.15; L *= uNight; }
  else if (emode == 3) { alb *= 0.6; L *= 0.6 + 0.4 * sin(uTime * 6.0 - (vW.x + vW.z) * 0.3); }
  else if (emode == 4) {
    float lamp = vExt.w;
    if (uStart < -0.5) { alb = vec3(0.1, 1.0, 0.35) * 0.4; em = vec3(0.1, 1.0, 0.3) * L; L = 0.0; }
    else { float lit0 = step(lamp + 0.5, uStart); L *= lit0; alb = mix(vec3(0.02), vec3(0.6, 0.02, 0.01), lit0); em = vec3(1.0, 0.03, 0.01) * L; L = 0.0; }
  } else if (emode == 5) L *= mix(0.8, 1.0, uNight);
  else if (emode == 6) { alb *= 0.5; L *= 0.3 + 0.7 * smoothstep(0.3, 0.5, fract(uTime * 1.2 + vExt.w)); }
  else if (emode == 7) { L *= uNight; alb *= 0.9 + 0.2 * step(0.5, fract(uv.y * 12.0)); }
  vec3 ec = vColor.rgb;
  // Gameplay glows keep their hue with less saturation.
  if (emode == 3 || emode == 5) { ec = mix(ec, vec3(dot(ec, vec3(0.333))), 0.4); alb = mix(alb, vec3(dot(alb, vec3(0.333))), 0.4); L *= 0.85; }
  if (emode == 5 && vExt.x > 0.5) {
    // Scuffed paint on ramp markings.
    float sc = smoothstep(0.45, 0.75, tsN(vec2(uv.x * 3.0, uv.y * 0.6)) * 0.6 + tsN(uv * 9.0) * 0.4 + grain);
    alb = mix(alb, vec3(0.07), sc * 0.4); L *= 1.0 - 0.3 * sc;
  }
  em += ec * L;
}
if (uWet > 0.0 && emode == 0) { rgh = mix(rgh, rgh * 0.55, uWet); alb *= 1.0 - 0.2 * uWet * (1.0 - met); }
`;

const SIGNV = /* glsl */ `
float wave = aExt.x;
if (wave > 0.0) {
  float ph = aExt.y + uTime * 4.0;
  transformed += normal * (sin(ph - aExt.z * 5.0) * 0.6 + sin(ph * 1.7 - aExt.z * 9.0) * 0.25) * wave;
}`;
// aMat: x glow at night, y retro, z dirt
const SIGN = /* glsl */ `
vec3 tex = texture(uAtlas, vUvT).rgb;
vec4 mac = texture(uMacro, vec2(vW.x + vW.z, vW.y) / 5.0);
vec4 g1 = texture(uGrain, vW.xy / 2.0 + vW.z);
// Weathered boards: faded print, vertical grime and scuffs.
vec3 faded = mix(tex, vec3(dot(tex, vec3(0.33))), 0.3) * 0.85;
float grime = smoothstep(0.45, 0.9, mac.g) * 0.3 + smoothstep(0.6, 0.9, mac.a) * 0.25;
if (vMat.z > 0.0) {
  // Aged sponsor vinyl: sun fade, soft glare, streaks and abrasion rising from the foot (vExt.w).
  float age = vMat.z, lum = dot(tex, vec3(0.3, 0.55, 0.15));
  faded = mix(tex, vec3(lum) * vec3(1.03, 1.0, 0.95), 0.25 + 0.3 * age);
  faded = vec3(0.03) + faded * (0.7 - 0.15 * age);
  vec2 sp = vec2(vW.x + vW.z * 0.8, vW.y);
  vec4 st = texture(uMacro, sp / vec2(3.0, 6.0));
  float runs = smoothstep(0.5, 0.9, st.g) * age;
  float lowDirt = 1.0 - smoothstep(0.0, 0.45 + 0.3 * age, vExt.w + (mac.a - 0.5) * 0.4);
  vec4 fine = texture(uGrain, sp / 2.1);
  float peel = smoothstep(0.75, 0.9, st.a * 0.55 + fine.a * 0.45 + age * 0.12);
  faded = mix(faded, vec3(0.2, 0.19, 0.18), peel * 0.3 * (1.0 - smoothstep(15.0, 50.0, dist)));
  faded *= mix(vec3(1.0), vec3(0.62, 0.58, 0.52), clamp(runs * 0.7 + lowDirt * (0.4 + age * 0.5), 0.0, 1.0));
  alb *= faded * (0.9 + 0.15 * mac.r);
  rgh = 0.75; retro = vMat.y * 0.5; bmp = vec2((st.g - 0.5) * 0.6, (mac.a - 0.5) * 0.3) * age;
  em = faded * vColor.rgb * (vMat.x * 0.8 * uNight);
} else {
alb *= faded * (0.88 + 0.2 * mac.r - grime) * (1.0 + (g1.r - 0.47) * 0.5);
rgh = 0.62 + (mac.r - 0.5) * 0.3; retro = vMat.y * 0.7; bmp = (g1.gb - 0.5) * 0.25;
em = faded * vColor.rgb * (vMat.x * 0.8 * uNight);
#ifdef TS_CIRCUIT
// Reflective boards follow the floodlight falling on them.
float lit1 = clamp(vLit.x, 0.0, 1.5);
em *= 0.35 + 0.6 * lit1; retro *= 0.4 + 0.5 * lit1;
#endif
}
#ifdef DOUBLE_SIDED
if (!gl_FrontFacing && vMat.w > 0.5) alb = vec3(0.18);
#endif
`;

/* Fence/glass: vMat.x 0 chain link, 1 glass, 2 scaffold netting/grille */
const FENCE = /* glsl */ `
vec2 uv = vUvT;
if (vMat.x < 0.5) {
  vec2 q = vec2(uv.x + uv.y, uv.x - uv.y) / 0.11;
  vec2 w = fwidth(q);
  vec2 g = abs(fract(q) - 0.5);
  vec2 wire = (1.0 - smoothstep(vec2(0.03), vec2(0.03) + w, g)) * clamp(0.12 / (w + 0.06), 0.0, 1.0);
  float cov = max(wire.x, wire.y);
  float avg = 0.055;
  cov = mix(cov * 0.8, avg, smoothstep(0.08, 0.4, max(w.x, w.y)));
  float cable = tsLine((fract(uv.y / 0.6 + 0.5) - 0.5) * 0.6, 0.006 + fw * 0.5, fw) * clamp(0.014 / (fw + 0.012), 0.08, 1.0) * (1.0 - smoothstep(0.08, 0.25, fw));
  alpha = clamp(max(cov, cable), 0.0, 1.0);
  rgh = 0.6; met = 0.3; fillK = 0.4;
} else if (vMat.x < 1.5) {
  float ndv0 = abs(dot(normalize(vNormal), normalize(vViewPosition)));
  float fr = 0.04 + 0.96 * pow(1.0 - ndv0, 5.0);
  float frost = tsLine(uv.y - 1.0, 0.04, fw);
  float edge = tsLine((fract(uv.x / 2.0 + 0.5) - 0.5) * 2.0, 0.012, fw);
  alpha = clamp(0.12 + fr * 0.7 + frost * 0.35 + edge * 0.4, 0.0, 0.9);
  alb = mix(alb, vec3(0.7, 0.8, 0.82), frost * 0.6);
  rgh = 0.06; met = 0.6;
  em = alb * 0.25 * uNight;
} else if (vMat.x > 2.5) {
  // Gapped horizontal slats.
  float sl = tsLine((fract(uv.y / 0.15) - 0.5) * 0.15, 0.05, fw * 0.7);
  alpha = mix(sl, 0.66, smoothstep(0.03, 0.1, fw));
  alb *= 0.9 + 0.2 * tsH2(vec2(floor(uv.x / 3.0), floor(uv.y / 0.15)));
  rgh = 0.8;
} else {
  float bars = tsLine((fract(uv.x / 0.14) - 0.5) * 0.14, 0.008, fw);
  bars = mix(bars, 0.12, smoothstep(0.02, 0.08, fw));
  alpha = max(bars, vMat.y);
  rgh = 0.5; met = 0.4;
}
if (alpha < 0.01) discard;
`;

/* Decal shapes in local metres. uv centred; vMat = (kind, halfW, halfL, strength). */
const DECAL = /* glsl */ `
int k = int(vMat.x + 0.5);
vec2 p = vUvT; vec2 h = vMat.yz;
vec4 g1 = texture(uGrain, vW.xz / 2.3);
vec4 mac = texture(uMacro, vW.xz / 11.0);
float a = 0.0; rgh = 0.6; retro = 0.5;
float wear = 0.4 + 0.6 * mix(smoothstep(0.45, 0.75, g1.a * 0.6 + mac.a * 0.6 + mac.r * 0.3), 0.8, smoothstep(20.0, 80.0, dist));
if (k == 0) {
  a = 1.0;
} else if (k == 1) {
  // Grid box: p.y forward.
  float front = tsLine(p.y - (h.y - 0.12), 0.12, fw);
  float sides = tsLine(abs(p.x) - (h.x - 0.1), 0.1, fw) * step(h.y - 2.2, p.y);
  a = max(front, sides);
  float burn = exp(-sq((abs(p.x) - 0.6) / 0.16)) * smoothstep(-h.y, 0.0, p.y) * (1.0 - smoothstep(0.2, 1.0, p.y)) * (0.3 + 0.6 * mac.a);
  if (a < 0.5) { alb = vec3(0.01); a = burn * 0.35; retro = 0.0; wear = 1.0; }
} else if (k == 2) {
  // Start line: two rows of slanted blocks between solid rules.
  vec2 q = vec2((p.x + p.y * 0.35) / 1.0, (p.y + h.y) / (h.y));
  float chk = mod(floor(q.x) + floor(q.y), 2.0);
  float inner = step(abs(p.y), h.y - 0.35);
  alb = mix(vec3(0.72), mix(vec3(0.015), vec3(0.75), chk), inner);
  retro = mix(0.8, chk * 0.7, inner);
  a = 1.0;
} else if (k == 3) {
  // Painted chevron arrow.
  float c = p.y + abs(p.x) * 0.9;
  a = tsLine(c - h.y * 0.6, 0.28, fw) * step(abs(p.x), h.x);
} else if (k == 6) {
  // Landing zone threshold bars.
  float bar = step(fract(p.x / 2.4), 0.5) * step(abs(p.y - (h.y - 6.0)), 5.0) ;
  float sides = tsLine(abs(p.x) - (h.x - 0.6), 0.2, fw) * step(0.4, fract(p.y / 6.0));
  float c = fract((p.y + abs(p.x) * 0.8) / 12.0) * 12.0;
  a = max(max(bar, sides), tsLine(c - 6.0, 0.5, fw) * step(abs(p.x), 3.0) * step(p.y, h.y - 14.0));
} else if (k == 7) {
  // Hazard hatching.
  a = step(fract((p.x + p.y) / 1.2), 0.5);
} else if (k == 9) {
  // Launch rubber trailing out of a grid slot.
  float t = (p.y + h.y) / (2.0 * h.y);
  float x = p.x + (mac.r - 0.5) * 0.3 * t;
  a = exp(-sq((abs(x) - 0.6) / 0.13)) * smoothstep(0.0, 0.12, t) * sq(1.0 - t) * (0.4 + 0.8 * mac.a) * 0.7;
  retro = 0.0; wear = 1.0; rgh = 0.8;
} else if (k == 10) {
  a = step(abs(p.y), h.y * 0.7) * step(abs(p.x), h.x);
  wear *= 0.35 + 0.65 * smoothstep(0.3, 0.6, mac.a + (g1.a - 0.5) * 0.5); retro = 0.3; rgh = 0.75;
} else if (k == 11) {
  // Worn hazard hatching: antialiased stripes with chipped paint.
  float f = (p.x + p.y) / 1.2;
  a = mix(tsLine(fract(f) - 0.5, 0.22, clamp(fwidth(f), 0.01, 0.25)), 0.44, smoothstep(0.2, 0.5, fwidth(f)));
  float n = tsN(p * 1.6) * 0.5 + tsN(p * 8.0) * 0.3 + tsN(p * 23.0) * 0.2;
  // Tyres scuff the paint along the direction of travel.
  float scuff = smoothstep(0.45, 0.8, tsN(vec2(p.x * 2.5, p.y * 0.35) + 4.0) * 0.7 + tsN(vec2(p.x * 14.0, p.y * 1.5)) * 0.3);
  float edgeW = 1.0 - smoothstep(0.0, 0.25, h.y - abs(p.y));
  wear = mix(0.5 + 0.5 * smoothstep(0.25, 0.45, n + (g1.r - 0.47) * 1.2 - edgeW * 0.12 - scuff * 0.15), 0.92, smoothstep(25.0, 80.0, dist));
  alb = mix(mix(alb, vec3(dot(alb, vec3(0.333))), 0.12), vec3(0.05), scuff * 0.3); retro = 0.35; rgh = 0.78;
} else if (k == 12) {
  // Ripples and a collar of froth around a float of radius h.y.
  float r = length(p), u = clamp((r - h.y) / (h.x - h.y), 0.0, 1.0);
  float n = texture(uMacro, vW.xz / 3.0 + uTime * 0.03).a;
  float ph = vW.x * 0.37 + vW.z * 0.21 - (p.x * 0.37 + p.y * 0.21);
  float wave = 0.5 + 0.5 * sin((u * 2.5 - uTime * 0.35 + ph) * 6.2832 + n * 3.0);
  float rings = smoothstep(0.75, 1.0, wave) * sq(1.0 - u) * (0.4 + n);
  float collar = (1.0 - smoothstep(0.0, 0.12 + 0.1 * n, u)) * (0.6 + 0.4 * g1.a);
  a = max(collar * 0.5, rings * 0.3) * step(h.y * 0.8, r) * (1.0 - smoothstep(60.0, 140.0, dist));
  alb *= 1.0 - 0.6 * uNight; retro = 0.0; wear = 1.0; rgh = 0.6;
} else if (k == 8) {
  float r = length(p);
  a = tsLine(r - h.x * 0.85, 0.15, fw);
  float inner = (1.0 - smoothstep(h.x * 0.5, h.x * 0.8, r)) * 0.35;
  a = max(a, inner);
}
alpha = a * wear * vMat.w;
if (alpha < 0.01) discard;
alb *= 0.95 + (g1.r - 0.47) * 0.5;
`;

/* Crowd: aPart selects body region. aInst = (seed, mood, light, 2 seated / 1 standing). */
const CROWDV = /* glsl */ `
{
  float part = aPart; float seed = aInst.x; float mood = aInst.y; float seated = step(1.5, aInst.w);
  float t = uTime * (4.0 + seed * 3.0) + seed * 40.0;
  float cheer = smoothstep(0.55, 0.9, uCheer * (0.5 + mood) + smoothstep(0.85, 1.0, sin(uTime * 0.4 + seed * 30.0)) * 0.6 * mood);
  vExt = vec4(position, cheer);
  float wide = 0.9 + 0.25 * fract(seed * 13.7);
  transformed.xz *= wide;
  if (part > 0.5 && part < 1.5 && seated > 0.5) {
    // Seated legs: thighs forward, shins down.
    float up = step(0.4, position.y) * step(position.y, 0.6), low = step(position.y, 0.4);
    transformed.z -= 0.38 * (up + low); transformed.y += 0.38 * (up + low);
  }
  if (part > 3.5 && part < 4.5) {
    // Arms swing up when cheering; some raise only one.
    float sideS = sign(position.x);
    float one = fract(seed * 5.1) < 0.3 ? step(0.0, sideS) : 1.0;
    vec2 piv = vec2(sideS * 0.2, 1.38);
    float ang = cheer * one * (2.5 + 0.25 * sin(t + sideS)) * sideS;
    vec2 r = transformed.xy - piv;
    transformed.xy = piv + mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * r;
    if (seated > 0.5 && cheer < 0.3) transformed.z -= (1.4 - position.y) * 0.35;
  }
  transformed.y += max(0.0, sin(t)) * 0.08 * cheer * step(0.6, mood) * (1.0 - seated);
  transformed.x += sin(uTime * 1.1 + seed * 20.0) * 0.02 * position.y;
  vLit = vec2(aInst.z, 1.0);
  vMat = vec4(part, seed, position.y, mood);
}`;
const CROWD = /* glsl */ `
float part = vMat.x; float seed = vMat.y; vec3 q = vExt.xyz;
vec3 skin = mix(vec3(0.55, 0.37, 0.26), vec3(0.16, 0.09, 0.05), fract(seed * 7.31));
float pk = fract(seed * 3.17);
vec3 pants = (pk < 0.45 ? vec3(0.04, 0.05, 0.08) : pk < 0.7 ? vec3(0.07, 0.1, 0.16) : pk < 0.88 ? vec3(0.28, 0.24, 0.18) : vec3(0.12)) * (0.8 + 0.4 * fract(seed * 5.3));
float hk = fract(seed * 11.0);
vec3 hair = hk > 0.88 ? vColor.rgb * 0.8 : hk > 0.7 ? vec3(0.09, 0.05, 0.03) : vec3(0.025, 0.02, 0.018);
#ifdef TS_CIRCUIT
vec3 shirtC = mix(vColor.rgb, vec3(dot(vColor.rgb, vec3(0.3, 0.55, 0.15))), 0.45) * 0.8;
#else
vec3 shirtC = mix(vColor.rgb, vec3(dot(vColor.rgb, vec3(0.3, 0.55, 0.15))), 0.3);
#endif
vec3 shirt = shirtC * (fract(seed * 17.3) > 0.8 ? 0.75 + 0.3 * step(0.5, fract(q.y * 9.0)) : 1.0);
if (part < 0.5) alb = q.y < 0.93 ? pants : shirt;
else if (part < 1.5) alb = q.y < 0.08 ? vec3(0.08) : (q.y < 0.5 && fract(seed * 2.3) > 0.8) ? skin : pants;
else if (part < 2.5) {
  alb = skin;
  float line = 1.69 - q.z * 0.9 - (fract(seed * 4.4) > 0.65 ? 0.03 + max(q.z, 0.0) * 1.5 : 0.0);
  if (q.z < -0.06 && abs(q.y - 1.635) < 0.012 && abs(abs(q.x) - 0.033) < 0.014) alb *= 0.45;
  if (q.y > line) alb = hair;
}
else if (part < 4.5) alb = q.y < (fract(seed * 8.1) > 0.3 ? 1.24 : 0.9) ? skin : shirt;
else if (part < 5.5) alb = q.y < 0.92 ? pants : vColor.rgb;
else alb = q.y > 1.66 ? hair : skin;
rgh = 0.85; ao = mix(0.55, 1.0, smoothstep(0.3, 1.4, q.y));
#ifdef TS_CIRCUIT
ao *= 0.7 + 0.3 * fract(seed * 23.1);
#endif
`;

/* FX (additive). vMat.x kind, y strength. */
const FXV = /* glsl */ `
varying vec2 vUvT; varying vec4 vMat; varying vec3 vCol; varying vec3 vW; varying float vFade;
attribute vec2 aUv; attribute vec4 aMat;
void main() {
  vUvT = aUv; vMat = aMat; vCol = color;
  vec3 w = (modelMatrix * vec4(position, 1.0)).xyz;
  vFade = 1.0;
  if (aMat.x > 1.5 && aMat.x < 2.5) {
    // Camera-facing glow around a lamp; minimum pixel-ish size far away.
    vec4 mv = viewMatrix * vec4(w, 1.0);
    float dist = -mv.z;
    float size = max(aMat.z, dist * 0.006);
    vFade = clamp(aMat.z / size * 1.5, 0.35, 1.0);
    vec3 n = mat3(modelMatrix) * normal;
    if (length(normal) > 0.1 && dot(normal, normal) > 0.5 && aMat.w > 0.5) vFade *= 0.25 + 0.75 * max(dot(normalize(n), normalize(cameraPosition - w)), 0.0);
    vFade *= mix(0.35, 1.0, smoothstep(4.0, 40.0, dist));
    mv.xyz += normalize(-mv.xyz) * min(aMat.z * 0.6, dist * 0.5);
    mv.xy += aUv * size;
    vW = w; gl_Position = projectionMatrix * mv; return;
  }
  if (aMat.x > 0.5 && aMat.x < 1.5) {
    vec3 V = normalize(cameraPosition - w);
    vFade = smoothstep(0.05, 0.7, abs(dot(normalize(mat3(modelMatrix) * normal), V)));
  }
  vW = w; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const FXF = /* glsl */ `
uniform float uTime, uNight, uInv, uGlow; uniform sampler2D uMacro;
varying vec2 vUvT; varying vec4 vMat; varying vec3 vCol; varying vec3 vW; varying float vFade;
void main() {
  int k = int(vMat.x + 0.5); float I = 0.0; vec3 c = vCol;
  if (k == 0) {
    // Pool of light on the ground.
    float r = length(vUvT); I = pow(max(1.0 - r, 0.0), 2.2) * uNight;
  } else if (k == 1) {
    // Updraft column.
    vec2 q = vec2(vUvT.x, vUvT.y * vMat.z / 20.0 - uTime * 0.7);
    float n = texture(uMacro, vec2(q.x * 2.0 + q.y * 0.1, q.y * 0.25)).g;
    float n2 = texture(uMacro, vec2(q.x * 3.0 - q.y * 0.5, q.y)).a;
    float streak = smoothstep(0.55, 0.85, n) * (0.4 + n2);
    float rings = smoothstep(0.9, 1.0, fract(vUvT.y * vMat.z / 10.0 - uTime * 0.7));
    streak = smoothstep(0.62, 0.95, n) * n2;
    I = (streak * 0.8 + rings * 0.06 + 0.025) * smoothstep(0.0, 0.15, vUvT.y) * (1.0 - smoothstep(0.6, 1.0, vUvT.y));
  } else if (k == 2) {
    float r = length(vUvT);
    float fall = max(1.0 - r, 0.0);
    I = (fall * fall * fall * 0.5 + exp(-r * r * 40.0) * 0.9) * uNight * smoothstep(0.0, 0.3, fall);
  } else if (k == 3) {
    // Soft halo, always on.
    float r = abs(vUvT.x); I = pow(max(1.0 - r, 0.0), 2.0) * mix(0.35, 1.0, uNight) * vUvT.y;
  } else if (k == 4) {
    float r = length(vUvT); I = pow(max(1.0 - r, 0.0), 1.5) * (0.8 + 0.2 * sin(uTime * 5.0 + vW.x)) * mix(0.15, 1.0, uNight);
  } else if (k == 5) {
    // Beam.
    I = pow(max(1.0 - abs(vUvT.x), 0.0), 2.0) * (1.0 - vUvT.y) * smoothstep(0.0, 0.1, vUvT.y) * uNight;
  }
  if (k == 4) c = mix(c, vec3(dot(c, vec3(0.333))), 0.4);
  float d = length(cameraPosition - vW);
  I *= vMat.y * vFade * (1.0 - smoothstep(900.0, 1800.0, d));
  I *= TS_FOG;
  gl_FragColor = vec4(c * I * uInv * uGlow, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface Materials {
  shared: Shared;
  road: THREE.Material; overlay: THREE.Material; decal: THREE.Material; shade: THREE.Material; solid: THREE.Material;
  sign: THREE.Material; fence: THREE.Material; crowd: THREE.Material; fx: THREE.Material;
}

export function buildMaterials(theme: Theme, noise: NoiseTextures, atlas: Atlas, extend?: (m: THREE.Material, r: MaterialRole) => THREE.Material, host?: TracksideHost, share = true): Materials {
  const col = (c: number) => ({ value: new THREE.Color(c) });
  const sh: Shared = {
    uTime: { value: 0 }, uNight: { value: 0 }, uInv: { value: 1 }, uFill: col(0), uGlow: { value: 1 }, uWet: { value: 0 },
    uStart: { value: 0 }, uCheer: { value: 0.3 }, uGrain: { value: noise.grain }, uMacro: { value: noise.macro },
    uBoost: col(SIGNALS.boost), uTrav: col(SIGNALS.traverse), uGlide: col(SIGNALS.glide), uLine: col(theme.edgeLine),
    uPaintA: col(theme.id === 'night-circuit' ? 0x3a424c : theme.id === 'garden' ? 0x6e6a64 : theme.accent), uPaintB: col(theme.id === 'night-circuit' ? 0x55585c : theme.kerb[1]),
  };
  const dec = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 };
  const overlay = lit(sh, dec, { id: 'overlay', surf: OVERLAY });
  const decP = { ...dec, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }, fenceP = { side: THREE.DoubleSide, transparent: true, depthWrite: false, forceSinglePass: true };
  const decalS: Patch = waterOn() ? { id: 'decal:water', head: FOAM_HEAD, vert: FOAM_VERT, surf: waterDecals(DECAL) } : { id: 'decal', surf: DECAL };
  const both = (kind: number): Patch => ({
    id: `shared-${decalS.id}+fence`, head: KIND_DECL + (decalS.head ?? ''), vhead: KIND_DECL, vert: decalS.vert ? `if (uTsKind == 0) {\n${decalS.vert}\n}` : '',
    surf: `if (uTsKind == 0) {\n${decalS.surf}\n} else {\n${FENCE}\n}`, uniforms: { uTsKind: { value: kind } },
  });
  const fxU: Record<string, THREE.IUniform> = { ...sh };
  host?.bindUniforms?.(fxU);
  const fog = host?.fxFog ? `${host.fxFog.glsl}\n#define TS_FOG ${host.fxFog.expr}\n` : '#define TS_FOG 1.0\n';
  const fx = new THREE.ShaderMaterial({ uniforms: fxU, vertexShader: FXV, fragmentShader: fog + FXF, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, fog: false });
  const m: Materials = {
    shared: sh,
    road: lit(sh, {}, { id: 'road', head: PLACE_HEAD, surf: ROAD }),
    overlay,
    shade: new THREE.ShaderMaterial({ uniforms: fxU, vertexShader: SHADEV, fragmentShader: fog + SHADEF, ...dec, polygonOffsetFactor: -3, polygonOffsetUnits: -6, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, fog: false }),
    decal: lit(sh, decP, share ? both(0) : decalS),
    solid: lit(sh, {}, { id: 'solid', surf: PROP }),
    sign: lit(sh, { side: THREE.DoubleSide }, { id: 'sign', head: 'uniform sampler2D uAtlas;', vert: SIGNV, surf: SIGN, uniforms: { uAtlas: { value: atlas.texture } } }),
    fence: lit(sh, fenceP, share ? both(1) : { id: 'fence', surf: FENCE }),
    crowd: lit(sh, {}, { id: 'crowd', attrs: false, vhead: 'attribute float aPart; attribute vec4 aInst;', vert: CROWDV, surf: CROWD }),
    fx,
  };
  if (share) for (const c of [m.decal, m.fence]) { const prev = c.onBeforeCompile; c.onBeforeCompile = (s, r) => { prev.call(c, s, r); s.fragmentShader = BOTH_SIDES + s.fragmentShader; }; }
  if (host?.leanLight) for (const c of [m.solid, m.sign, m.overlay]) host.leanLight(c);
  if (theme.id === 'night-circuit') for (const c of [m.road, m.solid, m.crowd, m.sign] as THREE.MeshStandardMaterial[]) {
    c.defines = { ...c.defines, TS_CIRCUIT: '', ...(c === m.road ? { TS_ROAD: '' } : {}) };
    const key = c.customProgramCacheKey; c.customProgramCacheKey = () => key() + ':circuit';
  }
  for (const c of [m.sign, m.fence, m.crowd, m.decal] as THREE.MeshStandardMaterial[]) c.defines = { ...c.defines, SR_SIMPLE_WET: '' };
  if (extend) {
    m.road = extend(m.road, 'surface'); m.overlay = extend(m.overlay, 'overlay'); m.decal = extend(m.decal, 'decal');
    m.solid = extend(m.solid, 'solid'); m.sign = extend(m.sign, 'sign'); m.fence = extend(m.fence, 'fence'); m.crowd = extend(m.crowd, 'crowd');
  }
  for (const [k, v] of Object.entries(m)) if (k !== 'shared') (v as THREE.Material).name = `trackside-${k}`;
  if (share) for (const c of [m.decal, m.fence]) joinGroup(c, [m.decal.name, m.fence.name]);
  return m;
}

export interface ScanLook { /** Below high: the road surfaces in use. */ lean?: { ids: ReadonlySet<number> }; ultra?: boolean; warm?: boolean; garden?: boolean; lib?: boolean; local?: boolean; high?: boolean; wear?: boolean; spill?: SpillSource[]; spillClock?: { value: number }; }

/** Materials of the scanned, pre-lit route. */
export function buildScanMaterials(sh: Shared, sc: Scans, bake: Record<string, THREE.IUniform>, host?: TracksideHost, gain = 1, look: ScanLook = {}) {
  const m = sc.meta.sets;
  const common = {
    uWear: { value: sc.wear }, uMean: { value: sc.meta.mean },
    uGroundA: { value: sc.ground?.a ?? sc.propsA }, uGroundD: { value: sc.ground?.d ?? sc.propsD }, uGroundTile: { value: sc.ground?.tile ?? new THREE.Vector4(2, 2, 1, 2) },
  };
  const maps = { ...common, ...bake, uScanA: { value: sc.tarmacA }, uScanD: { value: sc.tarmacD }, uTile: { value: m.tarmac!.metres }, uBakeGain: { value: gain } };
  const spill = (look.spill ?? []).slice(0, 18);
  const defs: Record<string, string> = { ...(look.local ? { TS_LOCAL: '' } : {}), ...(look.garden ? { TS_GARDEN: '' } : {}), ...(look.high ? { TS_HIGH: '' } : {}), ...(look.ultra ? { TS_ULTRA: '' } : {}), ...(look.warm ? { TS_WARM: '' } : {}), ...(spill.length ? { TS_SPILL: String(spill.length) } : {}) };
  const lib = look.lib === false ? undefined : host?.pbr, libHead = lib ? lib.glsl + '\n' : '', libU = lib?.uniforms ?? {};
  // The road only samples the library for non-tarmac surfaces and on the rich tiers.
  const roadLib = !!lib && (!!look.local || !!look.high);
  const chase = !look.local && chaseOn();
  const road = lit(sh, {}, {
    id: 'scan-road' + JSON.stringify(defs) + (roadLib ? ':pbr' : '') + (chase ? ':chase' : ''), head: (roadLib ? libHead : '') + RECEIVE_PARS + PLACE_HEAD + (chase ? chaseRoadHead(SCAN_ROAD_HEAD) : SCAN_ROAD_HEAD), surf: chase ? chaseRoad(SCAN_ROAD) : SCAN_ROAD, ...(spill.length ? { vhead: SCAN_SPILL_HEAD, vert: SCAN_SPILL_V } : {}), after: chase ? chaseRoadAfter(SCAN_ROAD_AFTER) : SCAN_ROAD_AFTER,
    uniforms: { ...maps, uSrRecv: receiveTune, ...(roadLib ? libU : {}), ...(spill.length ? { uSpill: { value: spill.map((s) => new THREE.Vector4(s.x, s.z, s.height, s.index)) }, uSpillT: look.spillClock ?? sh.uTime } : {}) },
  });
  road.defines = { ...road.defines, ...defs };
  const mark = 'if (pid == 19) pid = 13;\nif (pid == 20) { emode = 3; }\nif (pid == 22) pid = 15;\nif (pid == 23 || pid == 24) pid = 2;\n';
  const at = PROP.indexOf('#ifdef TS_CIRCUIT');
  const surf = PROP.slice(0, at).replace(mark, '') + (chase ? chaseProps(SCAN_PROP) : SCAN_PROP) + '{\n' + PROP.slice(at, PROP.indexOf('if (emode > 0)')) + '}\n' + PROP.slice(PROP.indexOf('if (emode > 0)'));
  const propLib = !!lib;
  const solid = lit(sh, {}, {
    id: `scan-solid${look.local ? '-local' : ''}${look.high ? '-high' : ''}${propLib ? ':pbr' : ''}${chase ? ':chase' : ''}`, head: (propLib ? libHead : '') + SCAN_PROP_HEAD, surf: surf + SCAN_PROP_AFTER,
    uniforms: { ...common, ...(propLib ? libU : {}), uPropA: { value: sc.propsA }, uPropD: { value: sc.propsD }, uPropTile: { value: new THREE.Vector4(m.concrete!.metres, m.kerb!.metres, m.metal!.metres, m.rubber?.metres ?? 0.6) } },
  });
  solid.defines = { ...solid.defines, TS_CIRCUIT: '', ...(look.high ? { TS_HIGH: '' } : {}) };
  // Keep an outside tarmac decorator from painting over the baked wear.
  road.userData.srmTarmac = false;
  // These carry their own scans.
  road.userData.pbr = 'own'; solid.userData.pbr = 'own';
  if (look.local) solid.defines = { ...solid.defines, TS_LOCAL: '' };
  const ext = host?.extendMaterial;
  let wear: THREE.Material | null = null;
  if (look.wear) {
    const u: Record<string, THREE.IUniform> = { ...sh, ...maps };
    host?.bindUniforms?.(u);
    const fog = host?.fxFog ? `${host.fxFog.glsl}\n#define TS_FOG ${host.fxFog.expr}\n` : '#define TS_FOG 1.0\n';
    wear = new THREE.ShaderMaterial({
      uniforms: u, vertexShader: SCAN_WEAR_V, fragmentShader: (look.high ? '#define TS_HIGH\n' : '') + (look.warm ? '#define TS_WARM\n' : '') + fog + COMMON + SCAN_ROAD_HEAD + SCAN_WEAR_F, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, fog: false,
    });
    wear.name = 'trackside-scan-wear';
  }
  const lean = look.high ? undefined : look.lean;
  // Masked at compile time, since other layers edit and extend the bins first.
  const own = bake.uBins?.value as THREE.DataTexture | undefined;
  const mask = (s: string, u: Record<string, THREE.IUniform>, skip?: (cell: number) => boolean) => {
    const t = u.uBins?.value as THREE.DataTexture | undefined, span = u.uSpan?.value as THREE.Vector4 | undefined, d = t?.image?.data;
    if (!own || !t || !span || !(d instanceof Float32Array) || t.image.width < BIN_CAP * 2 || t.image.height < own.image.height || !canMask(s)) return s;
    // The kit's own bins keep their decals, which layers attached later still read.
    maskBins(d, own.image.height, BIN_CAP, span.z, t === own ? undefined : skip, t.image.width * 4);
    t.needsUpdate = true;
    return maskLoop(s, BIN_CAP);
  };
  if (lean && wear) {
    const w = wear as THREE.ShaderMaterial;
    w.fragmentShader = mask(gateNoise(w.fragmentShader), w.uniforms);
  }
  const out = { road: ext ? ext(road, 'surface') : road, solid: ext ? ext(solid, 'solid') : solid, wear };
  host?.bakedLight?.(out.road, !!look.local);
  if (!look.high) host?.leanLight?.(out.solid);
  let release = () => {};
  if (lean) {
    const late: NonNullable<TracksideHost['lateShader']> = (m, id, f) => {
      if (host?.lateShader) { host.lateShader(m, id, f); return; }
      const prev = m.onBeforeCompile, key = m.customProgramCacheKey;
      m.onBeforeCompile = (s, r) => { prev.call(m, s, r); s.fragmentShader = f(s.fragmentShader, s.uniforms); };
      m.customProgramCacheKey = () => `${key.call(m)}|${id}`;
    };
    const ids = [...lean.ids].sort((a, b) => a - b);
    late(out.road, `trackside-lean:${ids.join('.')}`, (s, u) => mask(leanWords(pruneRoad(gateNoise(s), lean.ids)), u, !wear && skipsDecals(s) ? chaseSkips : undefined));
    // Without the shared library the ground atlas takes two samplers, freed when no surface reads it.
    const spare = !roadLib && ids.length > 0 && ids.every((i) => { const f = familyOf(i); return f === 0 || f === 4; });
    release = host?.leanRoadLight?.(out.road, !!look.local, spare) ?? release;
    late(out.solid, 'trackside-lean-props', leanProps);
  }
  out.road.name = 'trackside-scan-road'; out.solid.name = 'trackside-scan-solid';
  return { ...out, dispose: release };
}
