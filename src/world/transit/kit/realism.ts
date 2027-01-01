/** Shared finish for every transit surface: scanned detail, the shared wear layer fed by floor fields, and contact shading. */
import * as THREE from 'three';
import { env, QUALITY_TIERS } from '../../../render/lighting/shared/state';
import { wearGlsl } from '../../../render/materials/wear/glsl';
import { scanDefines } from './scans';
import { FIELD_REACH } from './wear';

/** 0 low, 1 medium, 2 high, 3 ultra. */
export const lookTier = () => Math.max(0, QUALITY_TIERS.indexOf(env.quality));

/** Live tuning shared by all transit materials. */
export const LOOK = {
  /** x scanned detail, y wear, z contact shading, w floor reflection. */
  uLook: { value: new THREE.Vector4(1, 1, 1, 1) },
  /** Cabin: x exposure, y directional light, z reflections, w lamp output. */
  uCabin: { value: new THREE.Vector4(0.8, 0.85, 1, 1) },
};
if (typeof window !== 'undefined') (window as unknown as { __transitLook?: unknown }).__transitLook = LOOK;

export const realismPars = (tier: number) => /* glsl */ `
#define TR_TIER ${tier}
${scanDefines}
uniform vec4 uLook; uniform vec4 uCabin;
uniform vec4 uField;  // x0, z0, 1/size x, first field
uniform vec4 uField2; // 1/size z
varying vec4 vWear;

struct TScan { vec3 rel; float dr; vec2 tilt; };

vec3 trHash3(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
float trLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 trSat(vec3 c, float s) { return max(mix(vec3(trLum(c)), c, s), 0.0); }

vec4 trMacro(vec2 uv, vec2 dx, vec2 dy) { return textureGrad(uAlb, vec3(uv, TS_MACRO), dx, dy) - 0.5; }
vec4 trWear(vec2 uv, vec2 dx, vec2 dy) { return textureGrad(uNrm, vec3(uv, TS_MACRO), dx, dy); }
// The shared wear layer reads its masks from the transit arrays, so it adds no sampler.
vec4 trMasks(vec2 uv, float fp) { return clamp(0.5 + (textureLod(uAlb, vec3(uv, TS_MACRO), log2(max(fp * 512.0, 1.0))) - 0.5) * 1.4, 0.0, 1.0); }
#define WEAR_HOST_MASKS trMasks
${tier < 2 ? '#define WEAR_LITE\n' : ''}${wearGlsl}
// One tap of a scan, shifted and turned by a seed.
vec4 trTap(int id, vec2 uv, vec2 dx, vec2 dy, vec3 h) {
  float i = tsInfo[id].y > 0.5 ? floor(h.z * 3.999) : 0.0;
  vec2 c = i < 0.5 ? vec2(1, 0) : i < 1.5 ? vec2(0, 1) : i < 2.5 ? vec2(-1, 0) : vec2(0, -1);
  mat2 R = mat2(c.x, c.y, -c.y, c.x);
  vec3 q = vec3(R * uv + h.xy * 5.3, TS_BASE + float(id / 2));
  vec4 A = (id & 1) == 0 ? textureGrad(uAlb, q, R * dx, R * dy) : textureGrad(uNrm, q, R * dx, R * dy);
  A.zw = transpose(R) * (A.zw * 2.0 - 1.0);
  return A;
}
// m in metres. With a cell seed each cell takes its own patch; otherwise patches are scattered to hide tiling.
TScan trScan(int id, vec2 m, vec2 dx, vec2 dy, vec3 seed, bool cell, float scatter) {
  float sc = tsInfo[id].x; vec2 uv = m * sc; dx *= sc; dy *= sc;
  float foot = sqrt(length(dx) * length(dy));
  float k = 1.0 - smoothstep(0.06, 0.2, foot * (TR_TIER >= 2 ? 0.65 : 1.0));
  TScan s; s.rel = vec3(1.0); s.dr = 0.0; s.tilt = vec2(0.0);
  if (k < 0.01) return s;
  vec4 A;
  if (cell || TR_TIER == 0) A = trTap(id, uv, dx, dy, seed);
  else {
    float v = scatter * 7.0 + 4.5, i = floor(v), t = fract(v);
    vec3 h0 = trHash3(vec2(i + 3.0, float(id) + 11.0));
    if (t < 0.42) A = trTap(id, uv, dx, dy, h0);
    else if (t > 0.58) A = trTap(id, uv, dx, dy, trHash3(vec2(i + 4.0, float(id) + 11.0)));
    else A = mix(trTap(id, uv, dx, dy, h0), trTap(id, uv, dx, dy, trHash3(vec2(i + 4.0, float(id) + 11.0))), (t - 0.42) / 0.16);
  }
#if TR_TIER >= 2
  // A second, finer octave keeps close views crisp.
  float near = 1.0 - smoothstep(0.002, 0.006, foot);
  if (near > 0.0) { vec4 B = trTap(id, uv * 3.1, dx * 3.1, dy * 3.1, vec3(0.37, 0.71, 0.3)); A.rg += (B.rg - 0.5) * 0.5 * near; A.zw += B.zw * 0.5 * near; }
#endif
  s.rel = vec3(max(1.0 + (A.r - 0.5) * 2.0 * k, 0.2));
  s.dr = (A.g - 0.5) * 0.5 * k; s.tilt = A.zw * k;
  return s;
}

// Floor field under a station-local point: x metres to the nearest obstacle, y traffic.
vec3 trField(vec2 p, float level) {
  float i = uField.w + level, l = TS_FIELD + floor(i * 0.25), j = mod(i, 4.0);
  vec3 q = vec3((p - uField.xy) * vec2(uField.z, uField2.x), l);
  vec4 f = j < 1.5 ? textureLod(uAlb, q, 0.0) : textureLod(uNrm, q, 0.0);
  vec2 v = mod(j, 2.0) < 0.5 ? f.rg : f.ba;
  return vec3(v.x * ${FIELD_REACH.toFixed(1)}, v.y, 0.0);
}

// Compresses highlights so lamps do not bloom into halos in reflections.
vec3 trSoft(vec3 c, float k) { float m = max(c.r, max(c.g, c.b)); return c / (1.0 + m * k); }
`;

/** Outputs of the finish that later stages read. Every transit material declares them, baked ones included. */
export const realismOutputs = 'float trAO = 1.0, trSmudge = 0.0, trSpec = 1.0, trStone = 0.0, trSoftFloor = 0.0, trPolish = 0.0, trCeil = 0.0; vec3 trTilt = vec3(0.0); vec2 trJit = vec2(0.0);';

/** Runs after every pattern, stock or custom. Expects `tGn` (geometric normal) and `tDp1`, `tDp2` (derivatives of vTPos). */
export const realismBody = /* glsl */ `
${realismOutputs}
{
  vec3 an = abs(tGn);
  // Metre coordinates from position, independent of how a pattern lays out its uvs.
  vec2 M, Mx, My; vec3 T, Bt;
  if (an.y >= an.x && an.y >= an.z) { M = vTPos.xz; Mx = tDp1.xz; My = tDp2.xz; T = vec3(1, 0, 0); Bt = vec3(0, 0, 1); }
  else if (an.x > an.z) { M = vTPos.zy; Mx = tDp1.zy; My = tDp2.zy; T = vec3(0, 0, 1); Bt = vec3(0, 1, 0); }
  else { M = vTPos.xy; Mx = tDp1.xy; My = tDp2.xy; T = vec3(1, 0, 0); Bt = vec3(0, 1, 0); }
  bool up = tGn.y > 0.7;
  vec2 tilt = vec2(0.0);

  WearIn wi = wearInput(WEAR_AUTO, vTPos, tGn);
  wi.pos = vTW; wi.k = uLook.y; wi.indoor = smoothstep(0.1, 0.6, vTLight.a);
#ifdef TR_CAR
  wi.above = max(vTPos.y, 0.0); wi.indoor = 1.0; wi.zones = 0.0;
#else
  bool known = vWear.z > 0.99;
  float above = known ? vTPos.y - vWear.x : 1.2;
  vec3 F = vec3(1.5, 0.3, 0.0);
  bool hasF = known && uField.z > 0.0 && vWear.y > -0.01 && abs(vWear.y - floor(vWear.y + 0.5)) < 0.01;
  if (hasF) F = trField(vTPos.xz + tGn.xz * 0.35, floor(vWear.y + 0.5));
  bool onFloor = up && known && abs(above) < 0.08;
  wi.above = known ? max(above, 0.0) : -1.0;
#ifdef USE_INSTANCING
  wi.touch = 0.5;
#endif
  if (onFloor) {
    wi.walk = F.y;
    wi.corner = (1.0 - smoothstep(0.05, 0.6, F.x)) * 0.6;
    trAO = 0.42 * exp(-F.x * 4.0) + 0.12 * exp(-F.x * 1.2);
  } else if (known && an.y <= 0.7) trAO = 0.3 * exp(-max(above, 0.0) * 3.5);
  else if (tGn.y < -0.7 && hasF) trAO = 0.15 * exp(-F.x * 1.2);
  else trAO = 0.0;
  trAO = 1.0 - uLook.z * trAO;
#endif

#ifdef TR_GLASS
  wi.cls = WEAR_GLASS;
#ifdef TR_CAR
  trCarWear(wi, pat, 0.0, vTPos, tGn, vTCol.rgb, tAlb, tR, trAO);
#endif
  tR = 0.05;
  WearOut wo = wearApply(wi, tAlb, tR, tM);
  trSmudge = wo.haze; trSpec = wo.spec; trTilt = wo.tilt;
#else
  bool leafy = pat == 19 || pat == 25 || (pat >= 64 && tAlb.g > tAlb.r * 1.25 && tAlb.g > tAlb.b * 1.3);
  bool lamp = tE > 1.2 || pat == 17;
  if (lamp) {
    trAO = 1.0;
#ifndef TR_CAR
    // Slight differences between fittings.
    vec4 h = trMacro((vTPos.xz + vTPos.y * 0.37) / 7.0, vec2(0.0), vec2(0.0));
    float v = clamp(h.b * 0.6, -0.15, 0.12), t = clamp(h.a * 0.3, -0.06, 0.06);
    tE *= 1.0 + v; tAlb *= vec3(1.0 + t, 1.0, 1.0 - t);
#endif
  } else if (pat == 16) {
    trAO = 1.0; tR = tE > 0.3 ? 0.3 : max(tR, 0.38);
  } else if (pat == 24) {
    tR = 0.06;
  } else if (leafy || tE >= 0.3) {
    trAO = 1.0;
  } else {
    float r0 = vTSurf.y, metal = smoothstep(0.25, 0.6, tM);
    bool custom = pat >= 64;
    // Share of the shared variation and wear; custom finishes often author their own.
    float share = 1.0; bool keep = false;
    int id = TS_PAINT; float k = 0.6, nk = 0.5; vec2 cell = vec2(0.0); float stag = 0.0; float vary = 1.0;
    vec2 G = vTUv; // grid space of the stock patterns
    wi.cls = metal > 0.5 ? WEAR_METAL : WEAR_PAINT;
    if (pat == 1) { id = TS_GRANITE; k = 0.5; nk = 0.15; cell = vec2(1.2); wi.cls = WEAR_STONE; wi.satin = 1.9; }
    else if (pat == 2) { id = TS_GRANITE; k = 0.6; nk = 0.4; cell = vec2(1.2, 0.6); wi.cls = WEAR_STONE; wi.satin = 1.4; }
    else if (pat == 3) { id = TS_ALU; k = 0.8; cell = vec2(1.2); }
    else if (pat == 4) { id = TS_ALU; k = 0.8; nk = 0.5; cell = vec2(1.6); }
    else if (pat == 5) { id = TS_STEEL; k = 0.25; nk = 0.05; wi.cls = WEAR_METAL; }
    else if (pat == 6) { id = up ? TS_FLOOR : TS_CONCRETE; k = 1.2; nk = 1.2; wi.cls = WEAR_CONCRETE; }
    else if (pat == 7) { id = TS_MARBLE; k = 0.6; nk = 0.2; cell = vec2(0.3); wi.cls = WEAR_TILE; }
    else if (pat == 8 || pat == 9 || pat == 12) { id = TS_ALU; k = 0.8; nk = 0.3; wi.cls = WEAR_METAL; }
    else if (pat == 11) { id = TS_ALU; k = 0.8; nk = 0.3; wi.cls = WEAR_PLASTIC; }
    else if (pat == 10) { id = TS_FLOOR; k = 0.3; nk = 0.15; wi.cls = WEAR_PLASTIC; }
    else if (pat == 13) { id = TS_GRANITE; k = 0.6; nk = 0.2; cell = vec2(0.6); wi.cls = WEAR_STONE; wi.satin = 1.9; }
    else if (pat == 14) { id = TS_CONCRETE; k = 0.9; nk = 0.8; cell = vec2(1.2, 0.6); stag = 0.5; wi.cls = WEAR_STONE; wi.satin = 1.6; }
    else if (pat == 15) { id = TS_GRANITE; k = 1.0; nk = 0.8; wi.cls = WEAR_STONE; wi.satin = 1.6; }
    else if (pat == 18) { id = TS_ALU; k = 0.0; nk = 0.0; wi.cls = WEAR_GLASS; }
    else if (pat == 20) { id = TS_GRANITE; k = 0.6; nk = 0.2; wi.cls = WEAR_STONE; wi.satin = 1.9; }
    else if (pat == 21) { id = TS_ALU; k = 0.2; nk = 0.1; wi.cls = WEAR_GLASS; }
    else if (pat == 22) { id = TS_ALU; k = 0.6; nk = 0.25; cell = vec2(1.2); if (metal > 0.5) wi.cls = WEAR_METAL; share = 0.6; }
    else if (pat == 23) { id = TS_MARBLE; k = 1.2; nk = 0.5; cell = vec2(1.2, 0.6); stag = 0.5; wi.cls = WEAR_STONE; wi.satin = 1.6; }
    else if (pat == 40) { id = TS_CONCRETE; k = 1.3; nk = 1.4; wi.cls = WEAR_CONCRETE; }
    else if (pat == 41) { id = TS_PAINT; k = 1.0; }
    else if (custom) {
      // Custom finishes without a hint get faint, neutral detail and no guessed module.
      share = 0.4;
      if (metal > 0.5) { id = TS_STEEL; k = 0.4; nk = 0.15; }
      else if (up && r0 < 0.6) { id = TS_GRANITE; k = 0.25; nk = 0.1; wi.cls = WEAR_STONE; wi.satin = 1.3; }
      else { id = TS_ALU; k = 0.4; nk = 0.15; }
    }
    else if (metal > 0.5) { id = TS_STEEL; k = 0.6; nk = 0.2; }
    else if (r0 > 0.72) { id = up ? TS_FLOOR : TS_PLASTER; k = up ? 0.8 : 0.35; nk = up ? 0.7 : 0.3; wi.cls = up ? WEAR_CONCRETE : WEAR_PAINT; }
    else if (up && r0 < 0.3) { id = TS_MARBLE; k = 0.8; nk = 0.2; wi.cls = WEAR_STONE; wi.satin = 1.3; }

    //TR_HINTS
    if (!keep) {
      wi.k *= share * (1.0 - clamp(tE * 4.0, 0.0, 1.0));
      vec3 seed = vec3(0.5); bool isCell = cell.x > 0.0;
      if (isCell) {
        vec2 g = G / cell; g.x += mod(floor(g.y), 2.0) * stag; seed = trHash3(floor(g) + 0.5);
        wi.m = G; wi.panel = vec3(cell, stag);
        if (G == vTUv) { wi.dx = tdx; wi.dy = tdy; } else { wi.dx = Mx; wi.dy = My; }
      }
#ifdef TR_CAR
      trCar(pat, metal, r0, vTPos, tGn, vTCol.rgb, id, k, nk);
      trCarWear(wi, pat, metal, vTPos, tGn, vTCol.rgb, tAlb, tR, trAO);
#endif
      if (uMirror.z < 0.5 && k > 0.0) {
        float scatter = isCell || TR_TIER == 0 ? 0.0 : trMacro(M / 9.0, Mx / 9.0, My / 9.0).a;
        TScan s = trScan(id, M, Mx, My, seed, isCell, scatter);
        tAlb *= max(1.0 + (s.rel - 1.0) * k * uLook.x, vec3(0.3));
        tilt = s.tilt * nk * uLook.x;
        tR = clamp(tR + s.dr * 0.5 * uLook.x * mix(1.0, 0.3, metal), 0.04, 1.0);
      }
#ifndef TR_CAR
      if (up && (pat == 1 || pat == 13 || pat == 20)) {
        // Speckled granite: coarser grey flecks and a soft sheen.
        trSoftFloor = 1.0;
        vec2 o = isCell ? seed.xy : vec2(0.37);
        float a = textureGrad(uAlb, vec3(M / 3.6 + o, 1.0), Mx / 4.4, My / 4.4).r / 0.6;
        float b = textureGrad(uAlb, vec3(M.yx / 2.0 + o.yx, 2.0), Mx.yx / 2.4, My.yx / 2.4).r / 0.6;
        float fleck = clamp(1.0 + ((a - 1.0) * 1.2 + (b - 1.0) * 1.6) * 0.5 * uLook.x, 0.55, 1.45);
        tAlb = trSat(tAlb, 0.85) * 1.1 * fleck;
        tR = max(tR, 0.24);
      } else if (metal > 0.5 && pat == 22 && tGn.y < -0.5) {
        // Only ceilings authored as metal; matte panels that share the grid stay matte.
        trCeil = 1.0; tM = max(tM, 0.92); tR = 0.32;
      } else if (pat == 5) wi.k *= 0.25; // clean brushed cladding
      // Mirror-polished custom stone; honed floors keep the reflections their stations tuned.
      else if (custom && up && wi.cls == WEAR_STONE) trPolish = 1.0 - smoothstep(0.1, 0.17, r0);
#endif
      WearOut wo = wearApply(wi, tAlb, tR, tM);
      trSpec = wo.spec; trTilt = wo.tilt;
      trJit = vec2(dot(wo.tilt, wi.T), dot(wo.tilt, wi.B));
      if (wi.cls == WEAR_STONE) trStone = clamp(wi.k * wearState.x, 0.0, 1.0);
      // Terrazzo chips break up highlights.
      if ((pat == 1 || pat == 13 || pat == 20) && wo.dRough != 0.0) {
        float chip = clamp((dot(tAlb, vec3(0.3333)) / max(dot(vTCol.rgb, vec3(0.3333)), 1e-3) - 1.0) * 4.0, -1.0, 1.0) * trStone;
        trSpec *= 1.0 + chip * 0.12;
      }
      tAlb = min(tAlb, vec3(0.92));
    }
  }
  trTilt += T * tilt.x + Bt * tilt.y;
#endif
}
`;
