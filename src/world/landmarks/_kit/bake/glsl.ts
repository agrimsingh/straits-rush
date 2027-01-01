// Shader additions for the scanned and baked variant of the uber material.
import { SCAN_IDS, SCANS, scanConst } from './scans';

const N = SCAN_IDS.length;
const TILE = { shift: 0, fixed: 1, slide: 2 };

export const BAKE_VERT_PARS = /* glsl */`
attribute vec2 lmBake;
varying vec2 vLmBake;
`;
export const BAKE_VERT = 'vLmBake = lmBake;';

export const BAKE_PARS = /* glsl */`
precision highp sampler2DArray;
uniform sampler2DArray uLmScans;
uniform sampler2D uLmBakeMap;
uniform float uLmScanOn;
// x: fade-in, y: light gain * max, z: ao strength, w: kept vertex AO
uniform vec4 uLmBakeK;
// x: 1 for the split layout, otherwise (steadiness - 1). yzw: mean chromaticity, used to steady dim texels of older bakes.
uniform vec4 uLmBakeF;
uniform float uLmBakeE;
uniform float uLmBakeDebug;
varying vec2 vLmBake;
${SCAN_IDS.map((id, i) => `#define ${scanConst(id)} ${i}`).join('\n')}
const float LM_SCAN_TILE[${N}] = float[${N}](${SCAN_IDS.map((id) => TILE[SCANS[id].tile].toFixed(1)).join(', ')});

struct LmScan { float albedo; vec2 bump; float rough; float cavity; };

// Large-scale variation, continuous across separately built faces. The oblique projection ignores the
// exact normal, so curved and fluted surfaces stay coherent.
vec4 lmMacroAt(vec3 p, vec3 n) {
  vec2 q = abs(n.y) > 0.7 ? p.xz : vec2(p.x * 0.8 + p.z * 0.6, p.y);
  // Same footprint whatever the resolution of the array.
  return (textureLod(uLmScans, vec3(q / 90.0, ${N}.0), max(log2(float(textureSize(uLmScans, 0).x) / 512.0), 0.0)) - 0.5) * uLmScanOn;
}

// Sample scan id at uv (in tiles) with explicit gradients. Neutral until the scans have loaded.
LmScan lmScanGrad(int id, vec2 uv, vec2 dx, vec2 dy, float strength, vec4 mac) {
  LmScan s = LmScan(1.0, vec2(0.0), 0.0, 1.0);
  float k = strength * uLmScanOn * (1.0 - smoothstep(0.1, 0.35, max(length(dx), length(dy))));
  if (k <= 0.0) return s;
  vec2 o = uv;
  float mode = LM_SCAN_TILE[id];
  if (mode != 1.0) {
    // Each region takes its own offset along a wandering boundary.
    vec2 c = floor(uv * 0.55 + 0.12 * sin(uv.yx * 5.0) + 0.05 * sin(uv.yx * 13.0));
    o += vec2(lmH(c + 3.1), mode == 2.0 ? 0.0 : lmH(c + 7.9));
  }
  vec4 t = textureGrad(uLmScans, vec3(o, float(id)), dx, dy);
  s.albedo = max(1.0 + (t.r * 2.0 - 1.0) * k, 0.0);
  s.cavity = clamp(1.0 - max(0.0, 0.97 - t.r * 2.0) * 1.5 * k, 0.3, 1.0);
  s.bump = (t.ag * 2.0 - 1.0) * k;
  s.rough = (t.b - 0.5) * 0.5 * k;
  return s;
}
// Convenience for extendUber code. Call it outside divergent branches.
LmScan lmScan(int id, vec2 uv, float strength) { return lmScanGrad(id, uv, dFdx(uv), dFdy(uv), strength, vec4(0.0)); }
`;

/** Neutral stand-ins so extendUber code that uses the bake inputs still compiles without them (lmbake=0, glass). */
export const BAKE_OFF_PARS = /* glsl */`
${SCAN_IDS.map((id, i) => `#define ${scanConst(id)} ${i}`).join('\n')}
const float uLmScanOn = 0.0;
const vec4 uLmBakeK = vec4(0.0);
struct LmScan { float albedo; vec2 bump; float rough; float cavity; };
vec4 lmMacroAt(vec3 p, vec3 n) { return vec4(0.0); }
LmScan lmScanGrad(int id, vec2 uv, vec2 dx, vec2 dy, float strength, vec4 mac) { return LmScan(1.0, vec2(0.0), 0.0, 1.0); }
LmScan lmScan(int id, vec2 uv, float strength) { return LmScan(1.0, vec2(0.0), 0.0, 1.0); }
`;
export const BAKE_OFF_PRE = /* glsl */`
// Spelled out: render's scan decorator reads the usual form as a sign that this material has its own scans.
vec4 lmS0 = texelFetch(uLmTable, ivec2(12, lmRow), 0), lmS1 = texelFetch(uLmTable, ivec2(13, lmRow), 0);
float lmScanMask = 1.0 - clamp(lmGlass, 0.0, 1.0);
vec3 lmBakeLight = vec3(0.0);
float lmBakeSky = 1.0, lmBakeOn = 0.0;
`;

/** Declared before extendUber code so that code may read or steer them. */
export const BAKE_PRE = /* glsl */`
vec4 lmS0 = lmT(12, lmRow), lmS1 = lmT(13, lmRow);
// Coverage of the scan; set it in extendUber code to mask custom glass.
float lmScanMask = 1.0 - clamp(lmGlass, 0.0, 1.0);
// Baked sky visibility and night irradiance (before the per-surface weights, after BakeSpec.exposure).
vec3 lmBakeLight = vec3(0.0);
float lmBakeSky = 1.0, lmBakeOn = 0.0;
if (uLmBakeK.x > 0.0 && vLmBake.x > 0.0) {
  vec4 bk = textureLod(uLmBakeMap, vLmBake, 0.0);
  if (uLmBakeF.x > 0.5) {
    vec3 ch = vec3(bk.r, max(1.0 - bk.r - bk.b, 0.0), bk.b);
    lmBakeLight = ch / max(max(ch.r, ch.g), max(ch.b, 1e-3)) * (bk.a * bk.a * bk.a) * uLmBakeK.y;
    lmBakeSky = bk.g;
  } else {
    vec3 l = bk.rgb * bk.rgb;
    // Dim texels of 5:6:5 light drift in hue; hold them near the atlas's mean hue.
    float s = l.r + l.g + l.b, pk = max(bk.r, max(bk.g, bk.b));
    l = mix(l, uLmBakeF.yzw * s, (1.0 + uLmBakeF.x) * (1.0 - smoothstep(0.1, 0.4, pk)));
    lmBakeLight = l * uLmBakeK.y;
    lmBakeSky = bk.a;
  }
  if (uLmBakeE > 0.0) lmBakeLight *= lmExposure(uLmBakeE, 4.0);
  lmBakeOn = uLmBakeK.x;
}
`;

export const BAKE_POST = /* glsl */`
float lmBakeCav = 1.0;
if (lmS0.x > 0.5 && uLmScanOn > 0.0 && lmScanMask > 0.0) {
  float m = min(lmScanMask, 1.0);
  vec4 mac = lmMacroAt(vLmWorld, lmWorldN);
  LmScan sc = lmScanGrad(int(lmS0.x + 0.5) - 1, vLmUv * lmS0.y, lmDu1 * lmS0.y, lmDu2 * lmS0.y, lmS0.z * m, mac);
  float wallK = smoothstep(0.3, 0.8, lmVert);
  float mv = (mac.r * 0.5 + mac.b * 0.6 + mix(mac.a * 0.5, mac.g * 0.5, wallK)) * lmS0.w * m;
  float alb = sc.albedo * max(1.0 + mv * 0.6, 0.3);
  diffuseColor.rgb *= alb;
  roughnessFactor = clamp(roughnessFactor + sc.rough + mv * 0.3, 0.05, 1.0);
  normal = normalize(normal + lmTg * sc.bump.x + lmBt * sc.bump.y);
  lmBakeCav = sc.cavity;
  lmOcc *= sc.cavity;
  // Flood-style emission follows the same variation.
  if (lmMode == 2 || lmS1.y < 1.0) totalEmissiveRadiance *= alb;
}
if (lmBakeOn > 0.0) {
  float sky = mix(1.0, lmBakeSky, clamp(uLmBakeK.z * lmS1.z, 0.0, 1.5));
  sky = clamp(sky, 0.03, 1.0) * mix(1.0, lmS1.w, uLmNight);
  float vis = mix(vLmColor.a, sky * mix(1.0, vLmColor.a, uLmBakeK.w), lmBakeOn);
  totalEmissiveRadiance *= mix(1.0, lmS1.y, lmBakeOn);
  vec3 irr = lmBakeLight * lmS1.x * uLmNight * lmBakeOn * mix(1.0, lmBakeCav, 0.8) * lmCalmGain();
  lmAO = clamp(vis * lmOcc, 0.0, 1.0);
#ifdef SR_BAKE_API
  srAO *= vis;
  // Outside render's bake, keep part of the authored approximation of large-scale visibility.
  srSkyVis = mix(mix(vLmColor.a, 1.0, 0.5), 1.0, srBakeCover(vLmWorld));
  srOwnFixtures = 1.0;
  srLocalIrradiance += irr;
#elif defined(SR_LIT)
  srSkyVis = vis;
  srLocalIrradiance += irr;
#else
  totalEmissiveRadiance += diffuseColor.rgb * (1.0 - 0.7 * metalnessFactor) * irr * RECIPROCAL_PI;
#endif
}
`;

export const BAKE_LIT = /* glsl */`
if (uLmBakeDebug > 0.5) {
  reflectedLight.directDiffuse = vec3(0.0); reflectedLight.directSpecular = vec3(0.0);
  reflectedLight.indirectDiffuse = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0);
  totalEmissiveRadiance = lmBakeOn <= 0.0 ? vec3(0.3, 0.0, 0.3) : uLmBakeDebug < 1.5 ? vec3(0.6 * lmBakeSky * lmBakeSky) : lmBakeLight * 0.3;
}
`;
