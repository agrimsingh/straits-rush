import { MATERIALS } from '../core/types';
import { SCANS } from '../core/scans';
import { SCAN_PARS } from './glsl-scans';
import { ROOMS_BAY, ROOMS_FIT, ROOMS_FIT_PRE, ROOMS_PANE } from '../rooms/glsl';
import { LIGHTS, NOISE_LAYER, SURFACE } from './surfaces';

const surfTable = MATERIALS.map((m) => `vec4(${SURFACE[m].map((v) => v.toFixed(3)).join(',')})`).join(',\n');

export const VERT_PARS = /* glsl */ `
attribute vec2 bUv;
attribute vec4 bTint;
attribute vec4 bKind;
attribute float bSlot;
varying vec2 vBUv;
varying vec4 vBTint;
flat varying vec4 vBKind;
varying float vBGlow;
flat varying float vBSlot;
flat varying float vBTag;
varying vec3 vBWorld;
varying vec3 vBN;
#ifndef B_FAR
varying vec2 vBWear;
#endif
#ifdef B_FADE
attribute vec2 bFade;
uniform vec2 bClock;
flat varying vec2 vBFade;
#endif
`;
export const VERT_MAIN = /* glsl */ `
vBUv = bUv;
vBTint = vec4(pow(bTint.rgb, vec3(2.2)), bTint.a);
vBKind = bKind;
vBGlow = bKind.z;
vBSlot = floor(bSlot / 128.0 + 0.001);
vBTag = bSlot - vBSlot * 128.0;
vBWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
vBN = normalize(mat3(modelMatrix) * objectNormal);
#ifndef B_FAR
vBWear = vec2(0.0);
if (bKind.x > 4.5) {
  vBWear = vec2(objectNormal.y, clamp((1.0 - length(objectNormal.xz)) * 2.0, 0.0, 1.0));
  vBKind.x = bKind.x - 5.0;
  vBN = normalize(mat3(modelMatrix) * vec3(objectNormal.x, 0.0, objectNormal.z));
  // pull overlays toward the eye along the view ray so they win over their host
  vec3 te = cameraPosition - vBWorld; float tl = length(te);
  transformed += te / max(tl, 1e-3) * min(tl * 0.5, 0.01 + tl * 0.0012);
}
#endif
#ifdef B_FADE
{
  float p = clamp((bClock.x - bFade.x) * bClock.y, 0.0, 1.0);
  bool back = bFade.y > 2.5, outw = mod(bFade.y, 2.0) < 0.5;
  vBFade = vec2(outw ? 1.0 - p : p, back ? 1.0 : 0.0);
}
#endif
`;

export const FRAG_PARS = /* glsl */ `
uniform highp sampler2D bTable;
uniform mediump sampler2DArray bDetail;
vec4 bNz(vec2 p, vec2 dx, vec2 dy) { return textureGrad(bDetail, vec3(p, ${NOISE_LAYER}.0), dx, dy); }
vec4 bNzLod(vec2 p, float l) { return textureLod(bDetail, vec3(p, ${NOISE_LAYER}.0), l); }
uniform mediump sampler2DArray bLights;
uniform vec4 bEnv;   // night, wetness, emission scale, detail quality
uniform vec3 bSun;   // world dir to sun
varying vec2 vBUv;
varying vec4 vBTint;
flat varying vec4 vBKind;
varying float vBGlow;
flat varying float vBSlot;
flat varying float vBTag;
varying vec3 vBWorld;
varying vec3 vBN;
#ifndef B_FAR
varying vec2 vBWear;
#endif
#ifdef B_FADE
flat varying vec2 vBFade;
#endif
const vec4 B_SURF[${MATERIALS.length}] = vec4[${MATERIALS.length}](${surfTable});

vec4 bF(int slot, int i) { int k = slot * 12 + i; return texelFetch(bTable, ivec2(k % 1020, k / 1020), 0); }
float bH(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 bH3(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yxz + 33.33); return fract((p3.xxy + p3.yzz) * p3.zyx); }
float bH1(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float bLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float bBits(int v, int s, int n) { return float((v >> s) & ((1 << n) - 1)); }

float bPulse(float x, float a, float b, float w) {
  return clamp((min(x + w, b) - max(x - w, a)) / (2.0 * w), 0.0, 1.0);
}
float bLine(float d, float hw, float w) { return clamp((min(hw, d + w) - max(-hw, d - w)) / (2.0 * w), 0.0, 1.0); }

// Box-filtered periodic interval [a,b] within each unit period; w = half-width in periods.
float bPer(float x, float a, float b, float w) {
  float h = 0.5 * (b - a);
  float d = abs(fract(x - a - h + 0.5) - 0.5);
  float v = clamp((min(d + w, h) - max(d - w, -h)) / (2.0 * w), 0.0, 1.0);
  return mix(v, b - a, smoothstep(0.14, 0.36, w));
}
float bBar(float x, float hw, float w) { hw = min(hw, 0.5); return bPer(x, -hw, hw, w); }
// Half-width of the footprint filter: crisp while resolved, wider approaching Nyquist.
float bFW(float px) { return clamp(px * (0.6 + 0.4 * clamp(px * 5.0 - 0.4, 0.0, 1.0)), 1e-4, 1.0); }
// 1 while a pattern of this footprint (periods per pixel) can carry per-cell values.
float bRes(float px) { return clamp(1.55 - px * 2.2, 0.0, 1.0); }

// warm 0..1 spans about 5500 K to 3000 K, as a white-balanced camera records it
vec3 bLightCol(float warm, float r, float spread) {
  float t = clamp(warm + (r - 0.5) * spread, 0.0, 1.0);
  return t < 0.5 ? mix(vec3(0.88, 0.95, 1.05), vec3(1.07, 0.92, 0.76), t * 2.0) : mix(vec3(1.07, 0.92, 0.76), vec3(1.25, 0.84, 0.52), t * 2.0 - 1.0);
}

// Masonry, cladding and paint as street photos show them: pale and close to neutral.
// Deliberately coloured finishes keep their hue.
vec3 bTone(vec3 c, int mat) {
  if (!(mat <= 3 || mat == 5 || mat == 6 || mat == 16 || mat == 23)) return c;
  float l = bLum(c), mx = max(c.r, max(c.g, c.b)), ch = (mx - min(c.r, min(c.g, c.b))) / max(mx, 1e-3);
  float grey = 1.0 - smoothstep(0.3, 0.7, ch);
  c = mix(vec3(l), c, mix(1.0, 0.75, grey));
  c *= mix(vec3(1.0), vec3(0.96, 1.0, 1.06), grey);
  // lift mid-tones, hold dark finishes down and roll off toward white
  float lift = mix(1.0, mix(1.2, 1.4, grey), smoothstep(0.05, 0.25, l));
  float l2 = l * lift / (1.0 + max(lift - 1.0, 0.0) * min(l / 0.85, 1.0));
  return c * (l2 / max(l, 1e-4));
}

// Ease mirror-like finishes of opaque surfaces toward a broader sheen.
float bMatte(float r) { return r < 0.5 ? 0.5 - (0.5 - r) * 0.6 : r; }

// Baked window light. c = position in cells and floors, g = its derivatives. Returns light and warmth.
vec2 bBaked(vec2 c, vec4 g, float layer, float occ) {
  const vec2 inv = vec2(1.0 / ${LIGHTS.cols}.0, 1.0 / ${LIGHTS.rows}.0);
  vec4 t = textureGrad(bLights, vec3(c * inv, layer), g.xy * inv, g.zw * inv);
  const vec3 S = vec3(${LIGHTS.shares.map((v) => v.toFixed(3)).join(', ')});
  float l = occ < S.x ? t.r * occ / S.x : occ < S.y ? mix(t.r, t.g, (occ - S.x) / (S.y - S.x)) : occ < S.z ? mix(t.g, t.b, (occ - S.y) / (S.z - S.y)) : t.b * occ / S.z;
  return vec2(l * ${LIGHTS.max}.0, t.b > 0.004 ? clamp(t.a / t.b, 0.0, 1.0) : 0.5);
}

// Parallax room. p = entry point in room space (x right, y up, metres), d = ray dir (+z into room), S = room size.
vec3 bRoom(vec2 p, vec3 d, vec3 S, float seed, int kind) {
  vec3 o = vec3(p, 0.0);
  vec3 inv = 1.0 / (step(0.0, d) * 2.0 - 1.0) / max(abs(d), vec3(1e-5));
  vec3 tb = (step(0.0, d) * S - o) * inv;
  float t = max(min(min(tb.x, tb.y), tb.z), 0.0);
  vec3 h = o + d * t;
  float r1 = bH1(seed * 1.37), r2 = bH1(seed * 2.11 + 3.0), r3 = bH1(seed * 0.71 + 7.0);
  bool office = kind == 0, shop = kind == 3 || kind == 4, home = kind == 1 || kind == 2, park = kind == 7;
  vec3 wallC = office ? mix(vec3(0.62, 0.62, 0.6), vec3(0.5, 0.55, 0.58), r1) : mix(vec3(0.72, 0.66, 0.58), vec3(0.6, 0.62, 0.62), r1);
  if (shop) wallC = mix(vec3(0.7, 0.65, 0.58), mix(vec3(0.55, 0.3, 0.22), vec3(0.3, 0.42, 0.45), r2), step(0.5, r3) * 0.7);
  vec3 flr = office ? vec3(0.16, 0.17, 0.19) : park ? vec3(0.3) : mix(vec3(0.4, 0.27, 0.17), vec3(0.5, 0.48, 0.45), step(0.55, r2));
  if (kind == 5) flr = vec3(0.55, 0.52, 0.48);
  vec3 c;
  if (t == tb.y) {
    if (d.y > 0.0) {
      c = vec3(0.62) * (park ? 0.6 : 1.0);
      vec2 q = h.xz;
      if (office || kind == 6) { vec2 g = abs(fract(q / vec2(3.0, 2.4)) - 0.5) * vec2(3.0, 2.4); c = vec3(0.7) * (0.92 + 0.08 * step(0.03, fract(q.y / 1.2))); c += vec3(1.0, 0.98, 0.95) * (3.2 * (1.0 - smoothstep(0.08, 0.16, g.y)) * step(g.x, 1.15) + 0.35 * exp(-g.y * 2.5)); }
      else if (park) { float g = abs(fract(q.x / 6.0) - 0.5); c += vec3(3.0) * step(g, 0.02); }
      else if (shop || kind == 5) { vec2 g = abs(fract(q / 1.5) - 0.5); c += vec3(3.0) * (1.0 - smoothstep(0.05, 0.1, length(g))); }
      else { vec2 g = (q - S.xz * vec2(0.5, 0.55)); c += vec3(2.5) * exp(-dot(g, g) * 3.0); }
    } else {
      c = flr;
      if (!office && !park) c *= 0.85 + 0.15 * step(0.5, fract(h.x * 1.2));
      if (home && r3 > 0.5 && abs(h.x - S.x * 0.5) < S.x * 0.3 && abs(h.z - S.z * 0.5) < 1.1) c = mix(vec3(0.45, 0.3, 0.28), vec3(0.3, 0.35, 0.4), r1);
    }
  } else {
    bool back = t == tb.z;
    float u = back ? h.x : h.z, len = back ? S.x : S.z;
    c = wallC * (back ? 1.0 : 0.78);
    if (kind == 3) { // shelving
      vec2 g = vec2(u / 0.35, h.y / 0.45);
      float it = bH(floor(g) + seed);
      if (h.y > 0.3 && h.y < 2.3 && fract(u / 3.0 + r1) < 0.85) c = mix(vec3(it, bH(floor(g) + 5.0), bH(floor(g) + 9.0)) * 0.5, vec3(0.3, 0.26, 0.22), 0.65) * (0.5 + 0.5 * fract(g.y));
    } else if (kind == 4) {
      if (back && h.y > 1.7 && h.y < 2.5 && abs(u - len * 0.5) < len * 0.35) c = mix(vec3(0.12, 0.08, 0.06), vec3(0.9, 0.7, 0.45), 0.35 * step(0.15, fract(u / 0.8)) * (0.6 + 0.4 * step(0.5, fract(h.y * 8.0))));
      else if (back && h.y < 1.1) c = vec3(0.25, 0.16, 0.1);
      else if (!back && abs(h.y - 1.6) < 0.35 && fract(u / 2.2) < 0.35) c = wallC * 0.4 + vec3(0.2, 0.1, 0.0);
    } else if (park) {
      c = vec3(0.4) * (0.7 + 0.3 * step(0.1, fract(u / 8.0)));
    } else if (back && office) {
      // core wall with glazed meeting rooms and a service core
      float bu = fract(u / 6.0 + r1), sid = floor(u / 6.0 + r1);
      float sr = bH(vec2(sid, seed));
      c *= 0.8;
      if (sr < 0.5 && h.y < 2.7) c = h.y > 1.0 && h.y < 1.3 ? vec3(0.6) : vec3(0.22, 0.25, 0.28) * (0.7 + 0.5 * step(0.04, fract(u / 1.5)));
      else if (sr > 0.75 && bu > 0.2 && bu < 0.8 && h.y < 2.4) c = mix(vec3(0.42, 0.3, 0.2), vec3(0.25, 0.3, 0.36), r2);
      if (h.y > S.y - 0.35) c *= 0.7;
    } else if (back) {
      float du = len * (0.2 + 0.6 * r1);
      if (abs(u - du) < 0.45 && h.y < 2.1) c = home ? vec3(0.32, 0.22, 0.15) : vec3(0.25, 0.27, 0.3);
      float pu = len * (1.0 - (0.2 + 0.6 * r1));
      if (abs(u - pu) < 0.6 && abs(h.y - 1.55) < 0.35) c = office ? vec3(0.05) : mix(vec3(0.6, 0.35, 0.2), vec3(0.2, 0.35, 0.5), r2);
      if (kind == 5 && abs(u - S.x * 0.5) < 2.0) c = mix(c, vec3(0.5, 0.38, 0.25), 0.6);
    } else if (home && r2 > 0.4 && h.y < 2.0 && abs(u - S.z * 0.6) < 0.8) c = vec3(0.35, 0.27, 0.2);
    // corner darkening
    c *= 0.75 + 0.25 * smoothstep(0.0, 0.8, min(h.y, min(u, len - u)));
  }
  // light falloff from ceiling centre
  c *= 0.65 + 0.5 * clamp(h.y / S.y, 0.0, 1.0);
  c *= 1.0 - 0.35 * clamp(h.z / S.z, 0.0, 1.0) * (shop ? 0.5 : 1.0);
  // furniture cards
  for (int i = 0; i < 2; i++) {
    float z = S.z * (i == 0 ? 0.62 : 0.3) + r1 * 0.4;
    float tc = z / d.z;
    if (tc >= t) continue;
    vec2 q = (o + d * tc).xy;
    float cell = office ? 3.2 : kind == 4 ? 2.0 : 2.6;
    float id = floor(q.x / cell), fu = fract(q.x / cell);
    float rr = bH(vec2(id, seed + float(i) * 13.0));
    if (office) {
      if (q.y < 0.78 && fu > 0.08 && fu < 0.92) c = vec3(0.3, 0.29, 0.27) * (q.y > 0.72 ? 1.6 : 0.6);
      else if (q.y > 0.85 && q.y < 1.2 && abs(fu - 0.4 - rr * 0.2) < 0.1) c = vec3(0.12, 0.16, 0.22) * (1.0 + rr);
      else if (q.y < 1.25 && fu > 0.08 && fu < 0.92 && rr > 0.6) c = vec3(0.32, 0.33, 0.34);
      if (i == 0 && abs(q.x - floor(q.x / 9.0 + 0.5) * 9.0 - 0.3) < 0.4) c = wallC * (0.55 + 0.3 * step(q.x - floor(q.x / 9.0 + 0.5) * 9.0, 0.1));
    } else if (kind == 4) {
      if (q.y > 0.68 && q.y < 0.78 && abs(fu - 0.5) < 0.35) c = vec3(0.5, 0.36, 0.24);
      else if (q.y < 0.95 && (abs(fu - 0.12) < 0.08 || abs(fu - 0.88) < 0.08)) c = vec3(0.15, 0.1, 0.08);
      else if (rr > 0.55 && q.y < 1.35 && length((vec2(fu * cell, q.y) - vec2(0.3, 1.2))) < 0.14) c = vec3(0.12, 0.09, 0.08);
      if (q.y > S.y - 0.9 && q.y < S.y - 0.7 && abs(fu - 0.5) < 0.08) c = vec3(2.2, 1.6, 1.0);
    } else if (kind == 3) {
      float hh = 0.9 + rr * 0.8;
      if (rr > 0.35 && fu > 0.15 && fu < 0.75 && q.y < hh) c = mix(vec3(bH(floor(q / 0.4)), rr, 1.0 - rr) * 0.5, vec3(0.3, 0.28, 0.25), 0.7) * 0.8;
    } else if (kind == 5) {
      if (i == 0 && abs(q.x - S.x * 0.5) < 1.8 && q.y < 1.1) c = vec3(0.3, 0.25, 0.2) + (q.y > 1.0 ? 0.6 : 0.0);
      if (i == 1 && rr > 0.6 && length(vec2((fu - 0.5) * cell, (q.y - 1.2) * 0.6)) < 0.4) c = vec3(0.1, 0.2, 0.08);
    } else if (park) {
      if (rr > 0.4 && abs(fu - 0.5) < 0.36 && q.y < 1.0 + 0.4 * step(abs(fu - 0.5), 0.25)) c = vec3(0.15 + rr * 0.4);
    } else if (rr > (i == 0 ? 0.35 : 0.6)) {
      float hh = r3 > 0.8 ? 1.8 : 0.5 + rr * 0.5;
      vec2 e = vec2(abs(fu - 0.5) * cell, q.y);
      if (e.x < cell * 0.38 && q.y < hh) c = mix(vec3(0.35, 0.3, 0.26), vec3(0.22, 0.27, 0.32), rr) * (0.6 + 0.6 * q.y / hh);
    }
  }
  return c;
}

// Distant interior: ceiling or floor slab and a back wall. s = ray slope, y in [0,H], D depth. Returns brightness.
float bSlab(float x, float y, vec2 s, float H, float D, float seed, bool plan, float px) {
  float ty = ((s.y > 0.0 ? H : 0.0) - y) / (abs(s.y) > 1e-3 ? s.y : 1e-3);
  float z = clamp(ty, 0.0, D);
  float hy = y + s.y * z;
  float c;
  if (ty < D) {
    if (s.y > 0.0) c = plan ? 0.75 + 0.5 * (0.5 + 0.5 * sin(z * 2.6)) * clamp(1.0 - px * 4.0, 0.0, 1.0) + 0.25 * clamp(px * 4.0, 0.0, 1.0) : 0.8;
    else c = 0.22;
  } else {
    c = 0.3 + 0.4 * hy / H;
    if (plan) c *= 0.8 + 0.35 * step(0.5, fract((floor((x + s.x * z) / 6.0) + seed) * 0.618));
  }
  // furniture and columns at mid depth
  float zf = D * 0.4;
  if (zf < z && px < 0.6) {
    float mx = x + s.x * zf, my = y + s.y * zf;
    float hh = 0.55 + 0.6 * fract(sin(floor(mx / 2.4) * 12.9898 + seed) * 437.585);
    c = mix(c, 0.15, clamp((hh - my) / max(px, 0.02) + 0.5, 0.0, 1.0));
#ifndef B_FAR
    if (plan) c = mix(c, 0.4, bBar(mx / 9.0, 0.045, bFW(px / 9.0)));
#endif
  }
  return c * (1.25 - 0.6 * z / D);
}

vec3 bEnvAt(vec3 d, float r) {
#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
  return textureLod(envMap, envMapRotation * d, roughnessToMip(r)).rgb * envMapIntensity;
#else
  return mix(vec3(0.7, 0.77, 0.85), vec3(0.24, 0.4, 0.72), sqrt(max(d.y, 0.0))) * (1.0 - 0.97 * bEnv.x);
#endif
}
vec3 bSunCol() {
#ifdef SR_LIT
  return srLightColor * srLightIntensity * 0.318;
#else
  return mix(vec3(1.0, 0.92, 0.82), vec3(1.4, 0.85, 0.45), 1.0 - smoothstep(0.15, 0.5, bSun.y)) * 1.15 * (1.0 - smoothstep(0.15, 0.8, bEnv.x));
#endif
}
float bFill() {
#ifdef SR_LIT
  return srEnv[16].w > 0.5 ? srEnv[16].x : 1.0;
#else
  return 1.0;
#endif
}
// Density of tall neighbours around the downtown core and Marina Centre.
float bCity(vec2 xz) {
  vec2 q = (xz - vec2(-180.0, 120.0)) * vec2(1.0 / 750.0, 1.0 / 900.0);
  vec2 m = (xz - vec2(550.0, -1050.0)) * vec2(1.0 / 600.0, 1.0 / 450.0);
  return max(clamp(1.8 - dot(q, q) * 0.8, 0.0, 1.0), 0.7 * clamp(1.4 - dot(m, m) * 0.7, 0.0, 1.0));
}

// Neighbouring towers seen in reflections. The backdrop is a function of where the ray lands D metres out,
// continuous around curved facades.
vec4 bTowers1(vec3 P, vec3 R, bool ka, float D, float cellW, float hMax, float dens, float lod, float seed, vec3 amb, vec3 sunC) {
  vec2 rh = R.xz / max(length(R.xz), 0.2);
  vec3 H = P + vec3(rh.x, R.y / max(length(R.xz), 0.2), rh.y) * D;
  vec2 pt = ka ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec2 pn = ka ? vec2(0.0, sign(rh.y)) : vec2(sign(rh.x), 0.0);
  float sd = seed + (ka ? 0.0 : 17.0);
  float u = dot(H.xz, pt) / cellW + sd, id = floor(u);
  vec3 r = bH3(vec2(mod(id, 211.0), sd));
  float top = hMax * (0.3 + 0.75 * r.x);
  if (r.z > dens || H.y > top + lod) return vec4(0.0);
  vec3 r2 = fract(r.zxy * vec3(7.13, 5.71, 3.37) + r.yzx);
  float w = 0.45 + 0.4 * r.y;
  float x = (u - id - 0.5 - (r2.x - 0.5) * (0.94 - w)) / (w * 0.5);
  float aa = lod / (cellW * w * 0.5);
  float sx = r2.y < 0.5 ? x : -x;
  if (r2.z < 0.4) top -= (sx * 0.5 + 0.5) * cellW * w * 0.5;
  else if (r2.z < 0.7) top -= 22.0 * clamp((abs(x) - 0.62) / aa + 0.5, 0.0, 1.0);
  float cov = clamp((1.0 - abs(x)) / aa + 0.5, 0.0, 1.0) * clamp((top - H.y) / lod + 0.5, 0.0, 1.0);
  if (cov <= 0.0) return vec4(0.0);
  float fb = clamp((x - (r2.x - 0.5) * 1.3) / aa + 0.5, 0.0, 1.0);
  float sa = -dot(pn, bSun.xz) * 0.74, sb = dot(pt, bSun.xz) * 0.67;
  float lit = max(mix(sa - sb, sa + sb, fb), 0.0) * (1.0 - bEnv.x);
  float flr = bPer(H.y / 4.1, 0.25, 0.85, bFW(lod / 3.4));
  float shade = mix(1.0, 0.65, fb);
  vec3 col = r2.y > 0.3
    ? (amb * (0.08 + 0.27 * r2.x) * shade + sunC * lit * 0.04) * (1.3 - 0.55 * flr)
    : (amb * 0.7 + sunC * lit * 0.8) * vec3(0.38, 0.37, 0.35) * (1.0 - 0.6 * flr);
  col *= 0.6 + 0.5 * clamp(H.y / max(top, 1.0), 0.0, 1.0);
  if (bEnv.x > 0.1) col += vec3(1.0, 0.88, 0.75) * flr * 0.06 * bEnv.x * mix(0.25, step(0.75, fract(sin(dot(floor(vec2(x * 2.0, H.y / 8.2)), vec2(12.99, 78.23)) + id) * 437.585)), bRes(lod / 8.2));
  return vec4(col, cov);
}
// Two fixed projections, crossfaded only near the diagonal.
vec4 bTowers(vec3 P, vec3 R, float D, float cellW, float hMax, float dens, float lod, float seed, vec3 amb, vec3 sunC) {
  float wa = smoothstep(0.4, 0.6, abs(R.z) / (abs(R.x) + abs(R.z) + 1e-4));
  vec4 a = wa > 0.0 ? bTowers1(P, R, true, D, cellW, hMax, dens, lod, seed, amb, sunC) : vec4(0.0);
  if (wa >= 1.0) return a;
  vec4 b = bTowers1(P, R, false, D, cellW, hMax, dens, lod, seed, amb, sunC);
  float c = a.a * wa + b.a * (1.0 - wa);
  return vec4((a.rgb * a.a * wa + b.rgb * b.a * (1.0 - wa)) / max(c, 1e-4), c);
}

#ifndef B_FAR
// The far side of the street, seen in near glazing: a row of fronts and trees on a plane 28 m out.
vec4 bStreet(vec3 P, vec3 R, vec3 T, vec3 N, float lod, vec3 amb, vec3 sunC, float night) {
  float dn = max(dot(R, N), 0.12);
  vec3 H = P + R * (28.0 / dn);
  float u = dot(H, T) + dot(P, N) * 0.37;
  float y = H.y - 3.0;
  float id = floor(u / 14.0), x = u - id * 14.0;
  vec3 r = bH3(vec2(mod(id, 197.0), 7.0));
  float top = 9.0 + 26.0 * r.x * r.x + (r.y > 0.8 ? 30.0 : 0.0);
  float cov = clamp((top - y) / lod + 0.5, 0.0, 1.0);
  // low sun rarely reaches across a street
  float lit = max(-dot(N, bSun), 0.0) * (1.0 - night) * 0.6 * smoothstep(0.1, 0.6, bSun.y + y * 0.006);
  sunC = mix(vec3(bLum(sunC)), sunC, 0.5);
  vec3 wallC = mix(vec3(0.42, 0.4, 0.37), vec3(0.3, 0.33, 0.36), r.z);
  float win = bPer(y / 3.6, 0.3, 0.85, bFW(lod / 3.6)) * bPer(x / 2.8, 0.15, 0.85, bFW(lod / 2.8));
  vec3 col = (amb * 0.8 + sunC * lit) * wallC * (1.0 - 0.55 * win) * (0.55 + 0.45 * smoothstep(0.0, 14.0, y));
  col += vec3(1.0, 0.88, 0.75) * win * night * 0.05 * step(0.6, bH(floor(vec2(u / 2.8, y / 3.6))));
  // tree crowns in front
  float tid = floor(u / 9.0 + 0.3);
  vec3 t3 = bH3(vec2(mod(tid, 131.0), 3.0));
  vec2 tc = vec2((fract(u / 9.0 + 0.3) - 0.5) * 9.0, (y - 6.0 - t3.x * 3.0) * 1.2);
  float crown = t3.y < 0.55 ? clamp((3.6 - length(tc) + (bNzLod(vec2(u, y) / 6.0, 1.0).r - 0.5) * 3.0) / max(lod, 0.3), 0.0, 1.0) : 0.0;
  col = mix(col, (amb * 0.7 + sunC * lit * 0.6) * vec3(0.1, 0.16, 0.07), crown);
  return vec4(col, max(cov, crown) * step(-2.0, y));
}
#endif

${SCAN_PARS}
struct BOut {
  vec3 alb; float rough; float metal; vec3 n; vec3 emit; float ao;
  vec3 f0; float f0w; float sun; float skyVis;
  float gDeep; vec2 gT; float nb; float neutral; float probe; float street; float dim;
};
`;

export const FRAG_MAIN = /* glsl */ `
#ifdef B_FADE
{
  float dz = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if ((dz < vBFade.x) == (vBFade.y > 0.5)) discard;
}
#endif
BOut bo;
bo.alb = vBTint.rgb; bo.rough = 0.8; bo.metal = 0.0; bo.emit = vec3(0.0); bo.ao = vBTint.a; bo.f0 = vec3(0.04); bo.f0w = 0.0; bo.sun = 1.0; bo.skyVis = 1.0;
bo.gT = vec2(0.0); bo.gDeep = 1.0; bo.nb = -1.0; bo.neutral = 0.3; bo.probe = 0.0; bo.street = 0.0; bo.dim = 1.0;
{
vec3 N = normalize(vBN);
bo.n = N;
int kind = int(vBKind.x + 0.5);
int slot = int(vBSlot + 0.5);
int tag = int(vBTag + 0.5);
vec2 uv = vBUv;
vec2 dux = dFdx(uv), duy = dFdy(uv);
#ifndef B_FAR
vec3 dpx3 = dFdx(vBWorld), dpy3 = dFdy(vBWorld);
vec2 dwx = dpx3.xz, dwy = dpy3.xz;
#if defined(B_CINE)
const float NK0 = 150.0, NK1 = 240.0;
#elif defined(B_ULTRA)
const float NK0 = 110.0, NK1 = 180.0;
#elif defined(B_HIGH)
const float NK0 = 90.0, NK1 = 150.0;
#else
const float NK0 = 70.0, NK1 = 120.0;
#endif
float nearK = bScanOn.x * (1.0 - smoothstep(NK0, NK1, length(cameraPosition - vBWorld)));
#else
vec2 dwx = dFdx(vBWorld.xz), dwy = dFdy(vBWorld.xz);
#endif
vec3 toEye = cameraPosition - vBWorld;
float dist = length(toEye);
vec3 V = toEye / max(dist, 1e-3);
vec3 T = abs(N.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(N.z, 0.0, -N.x));
vec3 Bt = cross(N, T);
vec2 pax = max(mix(sqrt(dux * dux + duy * duy), abs(dux) + abs(duy), 0.5), vec2(1e-4));   // metres per pixel on each axis
float pw = max(pax.x, pax.y);
float foot = min(pax.x, pax.y);
vec4 f4 = bF(slot, 4), f6 = bF(slot, 6), f7 = bF(slot, 7);
int gbits = int(f6.w + 0.5);
float wear = f4.w, hag = vBWorld.y - f7.x, topH = f7.y, seed = f7.z;
float grimeK = bBits(gbits, 4, 5) / 15.0;
#if defined(B_DAY)
const float night = 0.0;
#elif defined(B_NIGHT)
const float night = 1.0;
#else
float night = bEnv.x;
#endif
float wallMask = 1.0, streakBoost = 0.0;
int mat = 0;
int glowMode = gbits & 7;
if (kind == 0 && (gbits & 8) != 0) glowMode = 0;
#ifdef B_FAR
const bool cheap = true;
#else
bool cheap = bEnv.w < 0.5;
#ifdef SR_LIT
cheap = cheap || srSecondary > 0.5;
#endif
#endif
#if defined(B_CINE)
const float roomFar = 300.0;
#elif defined(B_ULTRA)
const float roomFar = 180.0;
#elif defined(B_HIGH)
const float roomFar = 120.0;
#else
const float roomFar = 80.0;
#endif

if (kind == 0) {
  mat = int(vBKind.y + 0.5);
  if (abs(N.y) > 0.7) { T = vec3(1, 0, 0); Bt = vec3(0, 0, 1); }
#ifndef B_FAR
  if (mat == 9 && tag == 0 && N.y > 0.3 && N.y < 0.995 && bScanOn.x > 0.5 && bScanMap[9].z < 0.5) {
    // scanned roof tiles run their courses along the eave
    uv = vec2(dot(vBWorld, T), dot(vBWorld, Bt));
    dux = vec2(dot(dpx3, T), dot(dpx3, Bt)); duy = vec2(dot(dpy3, T), dot(dpy3, Bt));
  } else if (abs(N.y) > 0.2 && nearK > 0.0) {
    // roofs and floors follow their authored uvs
    vec3 c1 = cross(dpy3, N), c2 = cross(N, dpx3), Tu = c1 * dux.x + c2 * duy.x, Bv = c1 * dux.y + c2 * duy.y;
    float tl = max(dot(Tu, Tu), dot(Bv, Bv));
    if (tl > 1e-20) { float iv = inversesqrt(tl); T = Tu * iv; Bt = Bv * iv; }
  }
#endif
${ROOMS_BAY}} else if (kind == 4) {
  float I = vBKind.z / 30.0;
  float on = vBKind.w > 0.5 ? 1.0 : smoothstep(0.15, 0.6, night);
  if (vBKind.w < 0.5) I = (I > 1.5 ? 1.5 + (I - 1.5) * 0.4 : I) * (hag > 40.0 ? 0.75 : 1.0);
  bo.alb = mix(vBTint.rgb * 0.32, vec3(0.16), 0.5); bo.rough = 0.45; bo.emit = vBTint.rgb * I * on;
  wallMask = -1.0;
}

if (kind == 1 || kind == 2) {
  vec4 f1 = bF(slot, 1), f5 = bF(slot, 5), f8 = bF(slot, 8), f9 = bF(slot, 9), f10 = bF(slot, 10);
  f4.rgb = bTone(f4.rgb, 6);
  vec3 Nr = N; float revT = 0.0; bool reveal = false;
#ifndef B_FAR
  if (kind == 1 && tag == 5) {
    // a modelled reveal is evaluated as the glazing it borders
    reveal = true;
    vec2 rv = pow(max(vBTint.rg, 0.0), vec2(1.0 / 2.2));
    revT = rv.x; float ang = rv.y * 6.2831853;
    N = vec3(cos(ang), 0.0, sin(ang)); T = vec3(N.z, 0.0, -N.x); Bt = vec3(0.0, 1.0, 0.0);
    pax = vec2(max(dist * 0.0012, 0.002)); dux = vec2(pax.x, 0.0); duy = vec2(0.0, pax.y);
    pw = foot = pax.x;
  }
#endif
  int inter = int(f8.y + 0.5);
  vec3 rd = vec3(-dot(V, T), -dot(V, Bt), max(dot(V, N), 0.04));
  vec2 slope = rd.xy / max(rd.z, 0.15);
  bool shopI = inter >= 3 && inter <= 5;
  float gl = dot(f5.rgb, vec3(0.3, 0.5, 0.2));
  vec3 hue = f5.rgb / max(gl, 0.004);
  vec3 trans = mix(vec3(1.0), f5.rgb / max(max(f5.r, max(f5.g, f5.b)), 0.004), inter >= 3 ? 0.25 : 0.65);
  float es = bEnv.z * (f10.x > 1.0 && !shopI ? 1.0 + (f10.x - 1.0) * 0.6 : f10.x);
#ifndef SR_LIT
  es *= 0.7; // the preview's bloom is stronger than the game's
#endif

  if (kind == 2) {
    vec2 S2 = max(vec2(vBKind.y, vBKind.z) / 8.0, vec2(0.1));
    vec2 p = uv * S2;
    float ps = floor(pow(max(vBTint.r, 0.0), 1.0 / 2.2) * 255.0 + 0.5) + seed;
    float pw2 = max(pax.x * S2.x, 1e-3);
    float lit = step(bH1(ps), f5.w + 0.001);
    vec3 S = vec3(max(S2.x, 2.5) + 0.6, max(S2.y, 2.6) + 0.4, f9.z);
    vec2 rp = vec2(p.x + (S.x - S2.x) * 0.5, p.y + max(0.0, (2.6 - S2.y) * 0.8));
${ROOMS_PANE}
    vec3 room = vec3(0.5, 0.47, 0.44);
    float roomK = 1.0;
#ifndef B_FAR
    if (dist < max(120.0, roomFar) && !cheap && !(night > 0.95 && lit < 0.5)) {
      int rc = (int(f10.y + 0.5) >> 15) & 15;
      room = bScanOn.y > 0.5 ? bRoomImg(rp.x, rp.y, S.x, S.y, normalize(rd), ps, inter == 8 && rc == 0 ? 1 : inter, rc, pw2) : vec3(-1.0);
      if (room.x < 0.0) room = bRoom(rp, normalize(rd), S, ps, inter == 8 ? 1 : inter);
      else roomK = 0.6;
    } else room = vec3(bSlab(rp.x, rp.y, slope, S.y, S.z, ps, true, pw2));
#endif
    if (inter == 8) room *= 0.3;
    if (f8.w > 0.0 && bH1(ps + 3.1) < f8.w) room = mix(room, vec3(0.7, 0.66, 0.6) * (0.9 + 0.1 * sin(p.x * 30.0) * clamp(1.0 - pw2 * 20.0, 0.0, 1.0)), step(min(uv.x, 1.0 - uv.x), 0.12 + 0.3 * bH1(ps + 8.0)));
    vec3 lc = bLightCol(f7.w, bH1(ps + 1.0), 0.5);
    bo.f0 = clamp(mix(vec3(1.0), hue, 0.6) * (shopI ? f9.y : min(f9.y, 0.2)), 0.02, 0.5);
    bo.f0w = 1.0; bo.gDeep = 0.6; bo.ao = 0.9 * vBTint.a; bo.alb = vec3(0.0); bo.rough = 0.4;
    bo.emit = room * mix(trans, vec3(1.0), 0.5) * lc * lit * smoothstep(0.1, 0.5, night) * 0.9 * es;
    if (roomK < 1.0) bo.emit /= 1.0 + max(bo.emit.r, bo.emit.g) * (shopI ? 0.9 : 0.4);
    if (shopI) bo.emit += room * lc * lit * 0.2 * roomK * (1.0 - night) * es;
    if (vBKind.w > 0.5) {
      vec2 sp = f1.zw * vec2(max(1.0, floor(S2.x / 1.5)), 1.0);
      vec2 dd = abs(fract(p / S2 * sp + 0.5) - 0.5) * S2 / sp;
      float bar = max(bLine(dd.x, 0.03 * f9.x, pw2 * 0.6), bLine(dd.y, 0.03 * f9.x, pw2 * 0.6));
      bo.alb = f4.rgb * bar; bo.emit *= 1.0 - bar; bo.f0w = 1.0 - bar;
    }
    bo.alb += min(room, vec3(1.0)) * trans * (shopI ? 0.5 : 0.2) * roomK * bo.f0w;
#ifndef B_FAR
    if (nearK > 0.0 && !cheap) {
      // recess shading and a livelier reflection on modelled windows
      float dh = S2.y - p.y, ds = min(p.x, S2.x - p.x);
      float occ = mix(0.45, 1.0, smoothstep(0.0, min(0.9, S2.y * 0.5), dh)) * mix(0.7, 1.0, smoothstep(0.0, 0.35, ds));
      occ = mix(1.0, occ, nearK);
      bo.alb *= mix(1.0, occ, bo.f0w);
      bo.f0 *= mix(1.0, occ, 0.7);
      bo.sun = mix(1.0, 0.5, nearK * bo.f0w);
      bo.gDeep = mix(0.6, 0.75, nearK);
      bo.street = nearK * 0.6;
      vec3 pr = bH3(vec2(ps, floor(p.x / 1.2)));
      bo.gT = ((pr.xy - 0.5) * 0.03 + (uv - 0.5) * 0.012) * nearK;
      bo.f0 = mix(bo.f0, max(bo.f0, vec3(shopI ? 0.045 : 0.055)), nearK);
      // grazing views turn reflective
      bo.emit *= mix(1.0, mix(0.45, 1.0, smoothstep(0.1, 0.6, rd.z)), nearK);
    }
#endif
    }
    wallMask = -1.0;
  } else {
  vec4 f0 = bF(slot, 0), f2 = bF(slot, 2), f3 = bF(slot, 3), f11 = bF(slot, 11);
  int abits = int(f11.w + 0.5), bbits = int(f10.z + 0.5), cbits = int(f10.y + 0.5);
  bool fSpg = (abits & 4) != 0, curtain = (abits & 8) != 0, openBay = (bbits & 1) != 0;
  float capD = bBits(abits, 4, 6) / 63.0, structN = bBits(abits, 10, 4), mechN = bBits(abits, 14, 5), nbc = bBits(abits, 19, 5);
  float gradK = bBits(bbits, 1, 5) / 15.0 - 1.0, relief = bBits(bbits, 6, 5) / 15.0;
  if (nbc > 0.5) bo.nb = (nbc - 1.0) / 30.0;
  mat = int(f3.w + 0.5);
  if (!fSpg) f2.rgb = bTone(f2.rgb, mat);
  f3.rgb = bTone(f3.rgb, mat);
  float sideSeed = (abits & 1) != 0 ? seed + 51.0 : floor(atan(N.z, N.x) * 4.0 + 0.5) * 17.0 + seed;
  int pat = int(f2.w + 0.5);
  vec2 C = f0.xy, W = f0.zw;
  if (pat == 1) W.x = max(W.x, 0.97);
  if (pat == 2) W.y = max(W.y, 0.94);
  if (pat == 4) W = max(W, vec2(0.93, (abits & 2) != 0 ? 0.3 : 0.8));
  if (pat == 5) W = max(W, vec2(0.96, 0.86));
  if (pat == 6) W = vec2(0.98, min(W.y, 0.5));
  if (pat == 10) W = vec2(0.0);
  float sill = min(f1.x, 1.0 - W.y);
  if (pat == 2 || pat == 4 || pat == 5) sill = (1.0 - W.y) * 0.5;
  vec2 fuv = uv, fpx = pax;
  if (pat == 8) {
    fuv = vec2(uv.x + uv.y * 0.6, uv.y - uv.x * 0.6); W = max(W, vec2(0.85)); sill = (1.0 - W.y) * 0.5;
    vec2 ra = vec2(dux.x + dux.y * 0.6, dux.y - dux.x * 0.6), rb = vec2(duy.x + duy.y * 0.6, duy.y - duy.x * 0.6);
    fpx = max(sqrt(ra * ra + rb * rb), vec2(1e-4));
  }
  bool flush = pat == 4 || pat == 5 || pat == 8;
  W = clamp(W, vec2(0.0), vec2(1.0));
  vec2 rid0 = floor(uv / C);
  if (mechN > 7.5 && !openBay && rid0.y > 0.5 && mod(rid0.y, mechN) == mechN - 1.0) { pat = 9; fSpg = false; }
  vec2 cc = fuv / C, cell = floor(cc), q = cc - cell;
  vec2 cpx = fpx / C;
  float resX = bRes(cpx.x), resY = bRes(cpx.y);
  vec2 fw = vec2(bFW(cpx.x), bFW(cpx.y));
  float towerV = bH1(seed * 0.731 + 5.0);
  float farV = smoothstep(250.0, 900.0, dist);

  // glass response
  float rec0 = max(f1.y, 0.0);
  float deep = curtain ? 0.0 : smoothstep(0.12, 0.55, rec0 + (pat >= 11 ? 1.0 : 0.0));
  float gF0 = f9.y * (1.0 + gradK * (clamp(hag / max(topH, 1.0), 0.0, 1.0) - 0.5) * 1.2) * mix(1.0, 0.7 + 0.6 * towerV, farV);
  // stretch the spread of glass values between towers
  float toneK = mix(0.5, 1.0, smoothstep(100.0, 600.0, dist)) * (shopI || inter == 8 ? 0.0 : 1.0);
  if (curtain) gF0 = mix(gF0, min(0.8, 0.3 * pow(max(gF0, 0.01) / 0.3, 1.8)), toneK);
  float chroma = max(hue.r, max(hue.g, hue.b)) - min(hue.r, min(hue.g, hue.b));
  bo.neutral = 1.0 - smoothstep(0.5, 1.3, chroma);
  bo.f0 = clamp(max(mix(vec3(1.0), hue, (curtain ? 0.62 : 0.55) + 0.35 * smoothstep(0.9, 1.7, chroma)), 0.08) * gF0, 0.005, 0.95);
  bo.gDeep = (curtain ? 1.0 : flush ? 0.85 : mix(0.65, 0.2, deep)) * (inter == 8 ? 0.4 : 1.0);
#ifndef B_FAR
  if (nearK > 0.0 && !curtain && !openBay && inter != 7 && inter != 8 && pat != 12) {
    // near glazing mirrors the street opposite
    bo.street = nearK * (1.0 - 0.7 * deep) * (shopI ? 0.45 : 0.7);
    bo.gDeep = mix(bo.gDeep, max(bo.gDeep, mix(0.85, 0.55, deep)), nearK);
    bo.f0 = mix(bo.f0, max(bo.f0, mix(vec3(1.0), hue, 0.4) * (shopI ? 0.05 : mix(0.075, 0.05, deep))), nearK);
  }
#endif

  // window rectangle
  float grp = f8.x;
  vec2 a = vec2(0.5 - W.x * 0.5, sill), b = vec2(0.5 + W.x * 0.5, sill + W.y);
  float sub = 0.0, covX = 0.0, covY = 0.0;
  bool open = W.x > 0.01 && W.y > 0.01 && pat != 9;
  vec2 duty = open ? W : vec2(0.0);
  if (open) {
    covX = bPer(q.x, a.x, b.x, fw.x);
    if (grp > 1.5) {
      float cw = W.x / grp, lx = (q.x - a.x) / cw;
      sub = clamp(floor(lx), 0.0, grp - 1.0);
      a.x += cw * sub + cw * 0.14; b.x = a.x + cw * 0.72;
      covX *= bPer(lx, 0.14, 0.86, bFW(cpx.x / cw));
      duty.x *= 0.72;
      resX = bRes(cpx.x / cw);
    }
    covY = bPer(q.y, a.y, b.y, fw.y);
  }
  vec2 wm = max((b - a) * C, vec2(0.01)), lp = (q - a) * C;
  if (pat == 7 && open) {
    float rad = wm.x * 0.5, cy = max(wm.y - rad, 0.0);
    if (lp.y > cy) covX *= mix(0.6, clamp((rad - length(lp - vec2(rad, cy))) / pw + 0.5, 0.0, 1.0), min(resX, resY));
  }
  float cov = covX * covY;
  // modelled facades: 1 wall only, 2 glass only, 3 glass with drawn bars, 4 modelled caps in front
  if (tag == 1) { cov = 0.0; covX = 0.0; }
  else if (tag == 2 || tag == 3 || tag == 5) { cov = 1.0; covX = 1.0; capD = 0.0; }
  else if (tag == 4) capD = 0.0;

  float finS = max(C.x / max(1.0, floor(C.x / 0.8 + 0.5)), 0.3);
  float finW = pat == 5 && tag != 4 ? min(0.1 + min(0.3, abs(slope.x) * (capD + 0.1)), finS * 0.8) : 0.0;
  // Beyond the near rooms, night windows come from the baked light map.
  float baked = 0.0;
  if (night > 0.05 && open && !openBay && f5.w > 0.0 && (inter <= 2 || inter == 6) && pat != 12 && pat != 13 && f11.x < 8.0) {
#ifdef B_FAR
    baked = 1.0;
#else
    baked = cheap ? 1.0 : smoothstep(roomFar * 0.6, roomFar, dist);
#endif
  }
  vec3 wall = pat == 0 ? mix(f2.rgb, f3.rgb, 0.35) : pat == 12 ? mix(f2.rgb, f3.rgb, 0.6) : pat == 6 ? f3.rgb : pat == 9 ? f4.rgb * 1.2 : f2.rgb;
  vec3 solA, inA;
  float inD = 1.0; // interior shading for baked light at mid range
#ifdef B_FAR
  {
#else
#ifdef B_HIGH
  if (cheap || dist > roomFar * 1.25) {
#else
  if (cheap || dist > roomFar * 1.15) {
#endif
  if (reveal) { cov = 0.0; covX = 0.0; baked = 0.0; }
#endif
  // Lean path for distant pixels: same averages, no parallax, reveals or per-room hashes.
  float frame = 0.0;
  if (open && !openBay) {
    vec2 spn = f1.zw;
    if (pat == 1 || pat == 6) spn.x = max(spn.x, floor(C.x / 1.6));
    if (pat == 2) spn.y = max(spn.y, 2.0);
    vec2 paneS = max(wm / spn, vec2(0.05));
    float fwid = (pat == 4 ? 0.03 : 0.035) * max(f9.x, 0.0) * (pat == 5 ? 0.5 : 1.0);
    vec2 capH = (fwid + 0.5 * min(abs(slope * capD * vec2(0.8, 0.45)), paneS * 0.25)) / paneS;
    vec2 mpx = fpx / paneS;
    if (pat == 5) frame = bPer(uv.x / finS, 0.0, finW / finS, bFW(pax.x / finS));
    else if (fwid > 0.0) {
      vec2 mq = clamp(lp / wm, 0.0, 1.0) * spn;
      float bx = bBar(mq.x, capH.x, bFW(mpx.x)), by = bBar(mq.y, capH.y, bFW(mpx.y));
      frame = bx + by - bx * by;
    }
    if (pat == 13) frame = 0.7;
  }
  float rev = 0.0;
  if (!flush && open) {
    float rec = pat == 11 ? max(rec0 * relief, 1.2 * min(relief, 1.0)) : pat == 12 ? 1.5 : rec0 * relief * (curtain ? 1.0 : 1.3);
    vec2 ar = min(abs(clamp(slope * rec, -4.0, 4.0)) / wm, vec2(1.0));
    if (pat == 1 || pat == 6 || pat == 12 || (W.x > 0.95 && grp < 1.5)) ar.x = 0.0;
    if (pat == 2) ar.y = 0.0;
    rev = ar.x + ar.y - ar.x * ar.y;
  }
  float bal = 0.0; bool gbal = false;
  if (pat == 11) {
    bal = clamp((1.15 - sill * C.y) / wm.y, 0.0, 1.0);
    int bc2 = cbits & 3; gbal = bc2 == 2 ? false : bc2 == 1 ? true : (mat == 6 || f4.w < 0.25);
  }
  float glz = (1.0 - frame) * (1.0 - rev) * (1.0 - f11.z * 0.35);
  vec3 gs = f4.rgb * frame * (1.0 - rev) + (pat >= 11 && pat <= 12 ? f2.rgb * 0.8 : f3.rgb * 0.85) * rev + f3.rgb * 0.26 * f11.z;
  if (pat == 12) { glz = 0.0; gs = f2.rgb * 0.6; }
  if (openBay) { glz = 0.0; gs = vec3(0.1); }
  if (bal > 0.0 && !gbal) { glz *= 1.0 - bal; gs = mix(gs, f3.rgb * 0.9, bal); }
  float cw = 1.0 - cov;
  vec3 wA = wall; float wG = 0.0;
  if (fSpg) { float cm = pat == 5 ? frame : 0.08; wA = mix(f2.rgb * 0.35, f4.rgb, cm); wG = 0.8 * (1.0 - cm); }
  else if (pat != 9) { vec4 sf = B_SURF[mat]; bo.rough = mix(pat == 4 || pat == 5 ? 0.42 : sf.y, 0.5, cov); bo.metal = (mat == 6 ? 0.3 : sf.z) * cw; }
  else bo.rough = 0.55;
  if (fSpg) bo.rough = 0.45;
  solA = wA * cw + gs * cov;
  float aoI = flush ? 1.0 : (1.0 - 0.2 * min(relief, 1.3)) * (1.0 - 0.15 * deep);
  float inK = shopI ? 0.42 : curtain ? 0.16 * clamp(0.5 + gl * 4.0, 0.6, 1.5) : 0.13;
  float bl = f8.w * (inter == 0 ? 0.16 : 0.3);
  inA = inter == 8 ? vec3(0.012) * glz * cov : mix(0.42 * trans * inK, vec3(0.5, 0.49, 0.46) * mix(vec3(1.0), trans, 0.7) * (inter == 0 ? 0.22 : 0.28), bl) * aoI * glz * cov;
  bo.f0w = wG * cw + glz * cov;
#ifndef B_FAR
#ifdef B_HIGH
  const float MIDF = 320.0;
#else
  const float MIDF = 240.0;
#endif
  if (baked > 0.0 && dist < MIDF && cov > 0.0) inD = 0.55 + 1.1 * bSlab(uv.x, clamp(q.y, 0.02, 0.86) * C.y, slope, C.y * 0.88, max(f9.z, 1.0), 3.0, true, pax.y);
#endif
  bo.f0 *= (flush ? 1.0 : mix(1.0, aoI, 0.8)) * (fSpg ? mix(0.8, 1.0, cov) : 1.0);
  if (curtain) bo.gT = sin(vec2(uv.y * 0.043 + uv.x * 0.021 + seed, uv.y * 0.031 - uv.x * 0.017 + seed * 1.3)) * 0.02 * (0.4 + f9.w);
  if (!curtain && !fSpg && open) bo.ao *= 1.0 - 0.07 * min(relief, 1.5);
  bo.ao *= 1.0 - 0.35 * rev * cov;
  bo.sun = 1.0 - (0.5 * deep * glz + 0.6 * rev) * cov;
  if (night > 0.05 && baked < 0.5 && open && inter != 8 && f5.w > 0.0) {
    bool civic = shopI || inter == 7;
    float occK = civic || inter == 0 ? f5.w : f5.w * 0.46;
    vec2 lc2 = vec2(floor(uv.x / (inter == 0 ? 12.0 : max(C.x, 3.0))), f11.x >= 8.0 ? floor(rid0.y / f11.x) : rid0.y);
    float on = mix(occK, step(bH(lc2 + sideSeed), occK), bRes(pax.y / C.y));
    bo.emit = bLightCol(f7.w, 0.5, 0.0) * on * 0.3 * (openBay ? 0.8 : glz) * cov * smoothstep(0.1, 0.5, night) * es;
  }
  if (pat == 12 && night > 0.05) bo.emit = vec3(0.85, 0.95, 1.0) * 0.12 * cov * night * es;
  wallMask = fSpg ? 0.0 : cw * (curtain ? 0.4 : 1.0);
  if (reveal) { solA = mix(wall, f3.rgb, 0.6); bo.f0w = 0.0; bo.emit = vec3(0.0); N = Nr; }
  }
#ifndef B_FAR
  else {
  // panes
  vec2 spn = f1.zw;
  if (pat == 1 || pat == 6) spn.x = max(spn.x, floor(C.x / 1.6));
  if (pat == 2) spn.y = max(spn.y, 2.0);
  vec2 paneS = max(wm / spn, vec2(0.05));
  vec2 mpx = fpx / paneS;
  float paneRes = bRes(max(mpx.x, mpx.y));
  vec2 pc0 = clamp(lp / paneS, vec2(0.0), spn - 0.001);
  vec3 pr3 = bH3(cell * spn + floor(pc0) + sub * 7.0 + sideSeed);
  float gK = 1.0 + (pr3.z - 0.5) * 0.8 * f11.y * paneRes;
  if (curtain) {
    vec2 tilt = ((pr3.xy - 0.5) * 0.024 + (fract(pc0) - 0.5) * 0.01) * f9.w * paneRes;
    vec2 wave = sin(vec2(uv.y * 0.043 + uv.x * 0.021 + seed, uv.y * 0.031 - uv.x * 0.017 + seed * 1.3)) * 0.02 * (0.4 + f9.w);
    bo.gT = tilt + wave;
  } else if (bo.street > 0.0) bo.gT = ((pr3.xy - 0.5) * 0.035 + (fract(pc0) - 0.5) * 0.012) * paneRes * nearK;
#ifdef B_HIGH
  // bowed, tempered panes
  vec2 bow = fract(pc0) - 0.5;
  bo.gT += (bow * (pr3.z - 0.3) * 0.035 + vec2(0.0, sin(bow.y * 12.0 + pr3.x * 6.0) * 0.003)) * paneRes;
#endif

  // wall
  vec3 wN = N; float wAO = 1.0; int wmat = mat;
  if (pat == 10) {
    vec2 pc = vec2(max(C.x, 1.5), max(C.y * 0.5, 0.6)), pq = uv / pc, ppx = pax / pc;
    float ln = max(bBar(pq.x, 0.022 / pc.x, bFW(ppx.x)), bBar(pq.y, 0.022 / pc.y, bFW(ppx.y)));
    wall *= (1.0 + (bH(floor(pq) + seed) - 0.5) * 0.1 * bRes(max(ppx.x, ppx.y)) * min(grimeK, 1.5)) * (1.0 - 0.35 * ln);
  } else if (pat == 11) wall = mix(wall, f3.rgb, 0.6 * bPer(q.y, 0.0, max(sill, 1e-3), fw.y));
  else if (pat == 3 || pat == 7 || pat == 13) {
    if (open && (pat != 3 || inter != 0)) {
      vec2 o2 = abs(lp - wm * 0.5) - wm * 0.5;
      float share = min(1.0, 0.2 * (wm.x + wm.y) / max(C.x * C.y * (1.0 - duty.x * duty.y), 0.5));
      wall = mix(wall, f3.rgb, (pat == 3 ? 0.5 : 1.0) * mix(share, 1.0 - smoothstep(0.1 - pw * 0.5, 0.1 + pw * 0.5, max(o2.x, o2.y)), min(resX, resY)));
    }
    if (inter == 6 || pat != 3) wall = mix(wall, f3.rgb, bBar(q.y, 0.12 / C.y, fw.y));
  } else if (pat == 9) { wmat = 19; wall = mechN > 7.5 ? mix(f4.rgb, f2.rgb, 0.5) * 0.8 : f4.rgb * 1.2; }
  if (!curtain && !fSpg) {
    // bays differ slightly in tone; painted render varies less than cladding
    wall *= 1.0 + (pr3.x - 0.5) * (mat == 1 ? 0.04 : 0.08) * paneRes * min(grimeK, 1.5);
    if (open) {
      float below = fract(a.y - q.y) * C.y, above = fract(q.y - b.y) * C.y, bandH = max((1.0 - W.y) * C.y, 0.05);
      float inx = mix(duty.x, step(a.x, q.x) * step(q.x, b.x), resX);
      streakBoost = inx * mix(0.35, exp(-below * 0.8), resY);
      if (nearK > 0.0) {
        // run-off gathers at the ends of each sill and differs from window to window
        float ends = 0.55 + 0.9 * (1.0 - smoothstep(0.0, 0.35, min(abs(lp.x), abs(lp.x - wm.x))));
        float wr2 = 0.3 + 1.4 * bH(vec2(cell.x + sub * 5.0, floor(cc.y - a.y) + 1.0) + sideSeed);
        streakBoost = mix(streakBoost, inx * exp(-below * 1.1) * ends * wr2, nearK * resY);
      }
      float rl = relief * clamp(0.35 + rec0 * 2.5, 0.0, 1.5) * (pat == 6 ? 1.3 : pat == 3 || pat == 7 || pat == 13 ? 0.6 : 1.0);
      float sh = clamp(1.0 - above / min(0.5, bandH * 0.6), 0.0, 1.0) * inx;
      float lip = clamp(1.0 - below / min(0.12 + pax.y, bandH * 0.4), 0.0, 1.0) * inx * resY;
      wAO = 1.0 - min(0.6, mix(0.07, 0.4 * sh, resY) * rl);
      if (tag == 0) {
      wall *= 1.0 + 0.12 * lip * rl;
      // softened arris around the opening
      vec2 od = max(max(-lp, lp - wm), 0.0);
      float bw = 0.04 + pw;
      vec2 bev = (1.0 - smoothstep(vec2(0.0), vec2(bw), od)) * step(vec2(1e-4), od) * sign(lp - wm * 0.5) * (1.0 - smoothstep(0.03, 0.1, pw));
      if (pat == 1 || pat == 6) bev.x = 0.0;
      wN = normalize(N + Bt * 0.7 * lip * min(rl, 1.0) - (T * bev.x + Bt * bev.y) * 0.5 * min(rl, 1.0));
      } else if (tag == 1) {
        // contact shade beneath modelled sills and around the opening
        float under = (1.0 - smoothstep(0.05, 0.45, below)) * inx;
        wAO *= 1.0 - 0.35 * under;
        wall *= 1.0 - 0.12 * under;
      }
    }
  }


  float fwid = openBay || tag == 2 || tag == 4 ? 0.0 : (pat == 4 ? 0.03 : 0.035) * max(f9.x, 0.0) * (pat == 5 ? 0.5 : 1.0);
  vec2 capS = fwid > 0.0 ? clamp(slope * capD * vec2(0.8, 0.45), -paneS * 0.25, paneS * 0.25) : vec2(0.0);
  vec2 capH = (fwid + 0.5 * abs(capS)) / paneS;
  vec3 gIn = vec3(0.0), gE = vec3(0.0), gSol = vec3(0.0), gN = N;
  float gG = 0.0, gAO = 1.0, gSun = 1.0, gMetal = 0.0;
  vec3 revE = vec3(0.0);
  if (cov > 0.001) {
    vec3 lt = vec3(dot(bSun, T), dot(bSun, Bt), dot(bSun, N));
    // rooms and tenants in metres, stable across widened far cells
    bool plan = inter == 0;
    float roomW = plan ? 2.4 : C.x * (pat == 11 || pat == 12 ? 1.0 : max(1.0, floor(4.5 / C.x + 0.5)));
    // office lighting cells follow the bays, so no window is split between two rooms
    if (plan && bScanOn.y > 0.5 && pat != 8) roomW = C.x < 1.8 ? C.x * floor(2.4 / C.x + 0.5) : C.x / max(1.0, floor(C.x / 2.4 + 0.5));
    vec2 rid = vec2(floor(uv.x / roomW), rid0.y);
    float rr = bH(rid + sideSeed);
    float zw = clamp(max(f10.w, 1.0) * 4.0, 5.0, 20.0);
    vec3 fh3 = vec3(0.5), zr = vec3(rr, fract(rr * 7.3), fract(rr * 3.1));
    float fl0 = rr, stackH = rr, cluster = bBits(bbits, 11, 4) / 15.0;
    if (plan || (night > 0.05 && baked < 1.0)) {
      float run = floor(rid.y / (f11.x > 0.5 ? f11.x : 3.0));
      fh3 = bH3(vec2(run, seed + 4.0));
      fl0 = bH(vec2(rid.y, seed + 61.0));
      vec2 zid = vec2(floor((rid.x + 0.5) * roomW / (zw * (0.8 + 0.6 * cluster)) + (fh3.z > 0.3 ? fh3.y : fl0) * 0.8), rid.y);
      zr = bH3(zid + sideSeed * 1.3);
      stackH = bH(vec2(zid.x, run + 40.0 + sideSeed));
    }
    float litRes = min(bRes(pax.y / C.y * 0.8), bRes(pax.x / (plan ? zw : roomW * 1.6)));
    vec3 eCol = vec3(0.0), lightAvg = vec3(0.0);
    float warm = plan ? 0.12 + f7.w * 0.6 : f7.w * 0.85;
    if (night > 0.05 || shopI) lightAvg = bLightCol(warm, 0.5, 0.0);
    if (night > 0.05 && inter != 8 && f5.w > 0.0 && baked < 1.0) {
      bool civic = shopI || inter == 7;
      float occK = civic || plan ? f5.w : f5.w * 0.46 * (0.75 + 0.5 * fract(towerV * 5.7));
      float lit, lr, lvl;
      if (plan) {
        float wb = cluster * 0.5 + (f11.x > 1.5 ? 0.15 : 0.0), wfl = 0.15 + cluster * 0.4, ws = cluster * 0.5, wz = 0.5, wr = mix(0.8, 0.14, cluster);
        float sum = fh3.x * wb + fl0 * wfl + stackH * ws + zr.x * wz + rr * wr;
        float z = (sum - 0.5 * (wb + wfl + ws + wz + wr)) / (0.2887 * sqrt(wb * wb + wfl * wfl + ws * ws + wz * wz + wr * wr));
        lit = step(1.0 / (1.0 + exp(-1.7 * z)), occK);
        lr = mix(fract(rr * 3.3), fract(fh3.y * 3.7 + stackH * 0.61 + zr.y * 0.25), 0.6 + 0.4 * cluster);
        lvl = clamp((0.4 * zr.z + 0.6 * fract(fl0 * 9.1) - 0.5) * 1.5 + 0.5, 0.0, 1.0);
      } else {
        // homes light by unit: a few rooms on one floor, or zone x floorRun when given
        vec2 us = vec2(max(f10.w, 1.0), max(f11.x, 1.0));
        vec2 uid = floor((rid + vec2(floor(fl0 * us.x), 0.0)) / us);
        float hc = bH(uid + sideSeed + 31.0), wc = civic ? 0.0 : cluster * 1.1;
        float z = (rr + hc * wc - 0.5 * (1.0 + wc)) / (0.2887 * sqrt(1.0 + wc * wc));
        lit = step(civic ? rr : 1.0 / (1.0 + exp(-1.7 * z)), occK);
        lr = mix(fract(rr * 17.31), fract(hc * 7.7), cluster * 0.7); lvl = fract(rr * 91.7) * 0.5 + fract(hc * 13.1) * 0.5;
        lvl = clamp((lvl - 0.5) * 1.4 + 0.5, 0.0, 1.0);
      }
      float spread = bBits(bbits, 15, 4) / 15.0 * (plan ? 2.4 : 1.4);
      vec3 lc = bLightCol(warm, lr, spread) * (civic ? 0.8 + 0.4 * lvl : 0.28 + 1.3 * lvl * lvl);
      // finer cells inside a lit tenancy, some of them dark
      float cellR = fract(rr * 5.17);
      if (!civic) lc *= mix(0.85, plan ? (cellR < 0.22 ? 0.08 : 0.45 + 1.1 * cellR) : 0.6 + 0.8 * cellR, bRes(pax.x / roomW));
      // past single floors, occupancy survives as coarser blocks before settling to a dim average
      vec3 farE = lightAvg * occK * (civic ? 1.0 : 0.5) * smoothstep(0.2, 0.55, night);
      if (litRes < 1.0 && !civic) {
        vec2 bs = vec2(max(zw, 14.0), max(C.y * 3.0, 11.0));
        float bres = bRes(max(pax.x / bs.x, pax.y / bs.y));
        if (bres > 0.0) {
          vec3 bh = bH3(floor(uv / bs) + sideSeed + 77.0);
          float share = clamp(occK * 1.3, 0.05, 0.9);
          farE = mix(farE, farE * step(bh.x, share) * (0.6 + 1.0 * bh.y) / share, bres);
        }
      }
      eCol = mix(farE, lc * lit * smoothstep(0.1 + lr * 0.35, 0.3 + lr * 0.35, night), litRes);
    }

    // reveal
    float rec = flush ? 0.0 : rec0 * relief * (curtain ? 1.0 : mix(1.4, 1.1, smoothstep(0.4, 1.2, rec0)));
    if (pat == 11) rec = max(rec0 * relief, 1.2 * min(relief, 1.0));
    if (pat == 12) rec = max(rec0, 1.5);
    if (tag == 2 || tag == 3 || reveal) rec = 0.0;
    bool contX = pat == 1 || pat == 6 || pat == 12 || (W.x > 0.95 && grp < 1.5), contY = pat == 2;
    vec2 shift = clamp(slope * rec, vec2(-4.0), vec2(4.0));
    vec2 gp = lp + shift;
    float rev = 0.0;
    if (rec > 0.01) {
      vec2 over = max(-gp, gp - wm) / fpx;
      vec2 avgR = min(abs(shift) / wm, vec2(1.0));
      float rx = contX ? 0.0 : mix(avgR.x, clamp(over.x + 0.5, 0.0, 1.0), resX);
      float ry = contY ? 0.0 : mix(avgR.y, clamp(over.y + 0.5, 0.0, 1.0), resY);
      rev = rx + ry - rx * ry;
    }
    vec2 pb = vec2(contX ? gp.x : clamp(gp.x, 0.0, wm.x), contY ? gp.y : clamp(gp.y, 0.0, wm.y));
    vec2 behind = uv + (pb - lp);

    if (pat == 12) {
      float cu = behind.x / 7.0, cf = fract(cu) * 7.0, ch = behind.y - rid.y * C.y, chr = bH(vec2(floor(cu), rid.y + seed));
      gSol = f2.rgb * 0.85; gAO = 0.55; gSun = 0.15;
      if (abs(cf - 2.0) < 0.5 && ch < 2.1) gSol = mix(vec3(0.25, 0.12, 0.06), vec3(0.3, 0.32, 0.33), step(0.5, chr));
      else if (abs(cf - 4.8) < 1.0 && ch > 1.2 && ch < 2.2) { gSol = vec3(0.08); gE = eCol * 0.8 * es; }
      gE += gSol * vec3(0.85, 0.95, 1.0) * 0.6 * night * es;
    } else {
      gG = 1.0;
      if (rev < 0.999) {
        float ceilH = max(contY || pat == 8 ? C.y * 0.88 : max(C.y * 0.88, b.y * C.y + 0.1), 1.0);
        float y0 = clamp(behind.y - rid.y * C.y, 0.02, ceilH - 0.02);
        float rs = (plan ? zr.x : rr) * 113.0 + 1.0;
        float rD = max(f9.z, 1.0) * (plan ? 1.2 : 1.0);
        float inK = shopI ? 0.42 : curtain ? 0.16 * clamp(0.5 + gl * 4.0, 0.6, 1.5) : 0.13;
        vec3 room = vec3(0.42);
        bool img = false;
        if (inter == 8) room = vec3(0.07);
        else if (reveal) room = vec3(0.4);
        else if (resY > 0.0) {
          vec3 near = vec3(0.0);
#ifdef B_FAR
          near = vec3(bSlab(behind.x, y0, slope, ceilH, rD, rs, plan || shopI || inter >= 6, pax.y));
#else
          float kFull = cheap ? 0.0 : 1.0 - smoothstep(roomFar * 0.75, roomFar, dist);
#ifndef B_HIGH
          // unlit rooms after dark and rooms behind strongly mirrored glass show too little to draw
          if ((night > 0.95 && eCol.g < 0.01 && !shopI) || (curtain && gF0 > 0.3 && night < 0.1 && dist > 30.0)) kFull = 0.0;
#endif
          if (kFull < 1.0) near = vec3(bSlab(behind.x, y0, slope, ceilH, rD, rs, plan || shopI || inter >= 6, pax.y));
          if (kFull > 0.0) {
            float RW = plan ? C.x * max(1.0, floor(13.5 / C.x + 0.5)) : roomW;
            vec2 rp = vec2(mod(behind.x, RW), y0);
            // one interior per run of rooms, independent of lighting cells
            float is = bH(vec2(floor(behind.x / RW), rid.y) + sideSeed + 9.0) * 113.0 + 1.0;
            vec3 full = bScanOn.y > 0.5 ? bRoomImg(rp.x, rp.y, RW, ceilH, normalize(rd), is, inter, (cbits >> 15) & 15, pax.x) : vec3(-1.0);
            img = full.x >= 0.0;
            if (!img) { RW = plan ? 13.5 : roomW; rp.x = mod(behind.x, RW); full = bRoom(rp, normalize(rd), vec3(RW, ceilH, rD), rs, inter); }
            near = mix(near, full, kFull);
          }
#endif
          room = mix(room, near, resY);
        }
        // blinds
        bool roller = plan || inter == 6;
        float blindP = openBay ? 0.0 : f8.w * (plan ? 0.5 : 0.7);
        float bc = blindP * (roller ? 0.32 : 0.45);
        float hy = clamp(pb.y / wm.y, 0.0, 1.0);
        if (blindP > 0.0 && litRes > 0.0) {
          float br = plan ? fract(zr.y * 5.3 + stackH * 0.5 * step(0.5, stackH)) : fract(rr * 7.77 + 0.13);
          float c1 = 0.0;
          if (br < blindP) {
            float lv = plan ? fract(zr.z * 3.1 + fl0 * 0.35) * 0.75 : fract(rr * 31.3) * 0.8;
            c1 = roller ? clamp((pb.y - (1.0 - lv * 0.9) * wm.y) / fpx.y + 0.5, 0.0, 1.0)
                        : clamp((abs(pb.x / wm.x - 0.5) - (0.4 - lv * 0.36)) * wm.x / fpx.x + 0.5, 0.0, 1.0);
          }
          bc = mix(bc, c1, litRes);
        }
        vec3 bcol = roller ? vec3(0.5, 0.495, 0.48) : vec3(0.64, 0.62, 0.58);
        if (nearK > 0.0 && bc > 0.0) bcol *= 1.0 + nearK * (roller ? 0.08 * (bPer(pb.y * 14.0, 0.0, 0.5, bFW(pax.y * 14.0)) - 0.5) : 0.22 * sin(pb.x * 38.0) * clamp(1.0 - pax.x * 25.0, 0.0, 1.0));
        float aoI = 1.0;
        if (tag == 2 || tag == 3) {
          float dh = contY ? 9.0 : wm.y - pb.y, ds = contX ? 9.0 : min(pb.x, wm.x - pb.x), rr0 = max(rec0, 0.2);
          aoI = mix(0.5, 1.0, smoothstep(0.0, 0.25 + rr0 * 1.6, dh)) * mix(0.65, 1.0, smoothstep(0.0, 0.15 + rr0, ds)) * (1.0 - 0.15 * deep) * mix(1.0, vBTint.a, 0.5);
          gSun = 1.0 - 0.5 * deep;
          if (night < 0.9 && lt.z > 0.05) {
            vec2 sp2 = pb + lt.xy / max(lt.z, 0.15) * min(rr0 * 1.35, 0.6);
            float sh = contY ? 1.0 : clamp((wm.y - sp2.y) / (pax.y + 0.03) + 0.5, 0.0, 1.0);
            if (!contX) sh *= clamp(min(sp2.x, wm.x - sp2.x) / (pax.x + 0.03) + 0.5, 0.0, 1.0);
            gSun = mix(gSun, mix(0.1, 1.0, sh), resY);
          }
          gK *= mix(1.0, aoI, 0.8);
        }
        else if (!flush) {
          float k = clamp(relief * (rec0 > 0.0 ? 1.0 : 0.6), 0.0, 1.3);
          float dh = contY ? 9.0 : wm.y - pb.y, ds = contX ? 9.0 : min(pb.x, wm.x - pb.x);
          float o = mix(0.45, 1.0, smoothstep(0.0, 0.25 + rec * 1.6, dh)) * mix(0.6, 1.0, smoothstep(0.0, 0.15 + rec, ds));
          aoI = mix(1.0 - 0.2 * k, mix(1.0, o, k), resY) * (1.0 - 0.15 * deep);
          gSun = 1.0 - 0.5 * deep;
          if (night < 0.9 && rec > 0.03 && lt.z > 0.05) {
            vec2 sp2 = pb + lt.xy / max(lt.z, 0.15) * rec;
            float sh = contY ? 1.0 : clamp((wm.y - sp2.y) / (pax.y + 0.03) + 0.5, 0.0, 1.0);
            if (!contX) sh *= clamp(min(sp2.x, wm.x - sp2.x) / (pax.x + 0.03) + 0.5, 0.0, 1.0);
            gSun = mix(gSun, mix(0.1, 1.0, sh), resY);
          }
          gK *= mix(1.0, aoI, 0.8);
        }
        if (img && !plan) inK *= 1.1;
        gIn = inter == 8 ? vec3(0.012) : mix(min(room, vec3(1.1)) * trans * inK, bcol * mix(vec3(1.0), trans, 0.7) * (plan ? 0.22 : 0.28), bc) * aoI;
        if (night > 0.05 && inter != 8 && f5.w > 0.0) {
          float fall = mix(1.0, plan || inter == 6 ? 0.12 + 2.3 * hy * hy * hy + 0.5 * hy : 0.4 + 1.0 * hy, resY);
          if (img) fall = mix(fall, 0.55 + 0.7 * hy, 0.5);
          if (plan && !img) {
            // partitions split a lit run into separate panes
            fall *= 0.15 + 0.85 * bPer(uv.x / 3.6, 0.1, 0.86, bFW(pax.x / 3.6));
          }
          vec3 e = mix(min(room, vec3(2.2)), bcol * 0.8, bc) * 0.8 * fall * eCol
                 + (img ? vec3(0.4) : min(room, vec3(0.8))) * lightAvg * 0.012 * smoothstep(0.3, 1.0, night);
          if (img) e *= mix(0.5, 1.0, smoothstep(0.1, 0.6, rd.z));
          gE = e * mix(trans, vec3(1.0), 0.75) * es * mix(0.7, 1.0, aoI);
          if (!shopI) gE /= 1.0 + max(gE.r, gE.g) * 0.6;
        }
        if (shopI) gE += min(room, vec3(1.5)) * lightAvg * step(rr, f5.w) * 0.12 * (1.0 - night) * es;

        if (openBay) { gSol = min(room, vec3(1.0)) * 0.3 * aoI; gIn = vec3(0.0); gG = 0.0; gSun = 0.1; }
        else {
          float bar = 0.0; vec3 fcol = f4.rgb;
          if (f11.z > 0.0) {
            float fc = mix(f11.z * 0.44, pr3.y < f11.z ? bPer(q.y * 6.0, 0.45, 1.0, bFW(cpx.y * 6.0)) * 0.8 : 0.0, paneRes);
            gIn *= 1.0 - fc; gE *= 1.0 - fc * 0.8; gSol = f3.rgb * 0.6 * fc; gG = 1.0 - fc * 0.8;
          }
          if (fwid > 0.0) {
            vec2 mq = clamp(pb / wm, 0.0, 1.0) * spn;
            vec2 md = (fract(mq + 0.5) - 0.5) * paneS;
            vec2 mc = (md - 0.5 * capS) / paneS;
            float bx = bBar(mc.x, capH.x, bFW(mpx.x)), by = bBar(mc.y, capH.y, bFW(mpx.y));
            bar = bx + by - bx * by;
            if (capD > 0.02 && paneRes > 0.0 && !cheap) {
              bool useX = bx >= by;
              float m1 = useX ? md.x : md.y, c1 = useX ? capS.x : capS.y, p1 = useX ? fpx.x : fpx.y;
              float sideF = (1.0 - clamp(bLine(m1, fwid, p1 * 0.55) / max(max(bx, by), 1e-3), 0.0, 1.0)) * paneRes;
              gN = normalize(mix(N, (useX ? T : Bt) * -sign(c1 + 1e-6), 0.7 * sideF * bar));
              fcol *= 1.0 - 0.3 * sideF;
              if (lt.z > 0.02 && night < 0.9) {
                vec2 cs = clamp(lt.xy / max(lt.z, 0.2) * capD, -paneS * 0.4, paneS * 0.4);
                vec2 s2 = (md + cs * 0.5) / paneS, h2 = (fwid + abs(cs) * 0.5) / paneS;
                float msh = max(bBar(s2.x, h2.x, bFW(mpx.x) + 0.01), bBar(s2.y, h2.y, bFW(mpx.y) + 0.01)) * paneRes;
                gIn *= 1.0 - 0.7 * msh; gK *= 1.0 - 0.25 * msh;
              }
              vec2 dm = max(abs(md) - fwid, 0.0);
              float ct = clamp(1.0 - min(dm.x, md.y > 0.0 ? dm.y * 2.0 : dm.y) / (0.1 + capD * 1.5), 0.0, 1.0) * paneRes * min(capD * 8.0, 1.0);
              gIn *= 1.0 - 0.4 * ct; gK *= 1.0 - 0.25 * ct; gE *= 1.0 - 0.2 * ct;
            }
          }
          if (pat == 7 || pat == 13) bar = max(bar, bLine(pb.y - wm.y * 0.72, fwid, pax.y * 0.6));
          if (pat == 13) {
            vec2 cp = clamp(pb / wm, 0.0, 1.0);
            float sr = bH(vec2(cell.x * 3.0 + sub, cell.y) + sideSeed);
            float closed = sr < 0.45 ? 1.0 : step(0.5 - sr * 0.25, abs(cp.x - 0.5));
            float slat = 0.75 + 0.25 * bPer(pb.y * 16.0, 0.35, 1.0, bFW(pax.y * 16.0));
            float stile = step(abs(fract(cp.x * 2.0) - 0.5), 0.42) * step(abs(fract(cp.y * 3.0) - 0.5), 0.45);
            bar = mix(0.7, max(bar, closed), min(resX, resY));
            fcol *= mix(1.0, slat, stile * bRes(pax.y * 2.0));
          } else gMetal = 0.15;
#ifdef B_HIGH
          if (nearK > 0.0 && foot < 0.03) {
            // dust in the lower corners and faint wipe marks
            vec2 fq = fract(pc0), eg = min(fq, 1.0 - fq) * paneS;
            float sm = bNz(uv / 1.7, dux / 1.7, duy / 1.7).r;
            float dust = (1.0 - smoothstep(0.0, 0.12 + sm * 0.15, min(eg.x, fq.y * paneS.y))) * 0.5 + smoothstep(0.55, 0.9, sm) * 0.25;
            dust *= nearK * (0.4 + wear);
            gIn += vec3(0.05, 0.048, 0.045) * dust; gK *= 1.0 - 0.3 * dust;
          }
#endif
          gIn *= 1.0 - bar; gG *= 1.0 - bar; gE *= 1.0 - bar * 0.95; gSol = mix(gSol, fcol, bar);
        }
      }
    }

    if (rev > 0.0) {
      vec2 lpc = clamp(lp, vec2(0.0), wm);
      float ex = !contX && abs(shift.x) > 1e-4 ? (shift.x < 0.0 ? -lpc.x : wm.x - lpc.x) / shift.x : 9.0;
      float ey = !contY && abs(shift.y) > 1e-4 ? (shift.y < 0.0 ? -lpc.y : wm.y - lpc.y) / shift.y : 9.0;
      bool side = ex < ey;
      float t1 = clamp(min(ex, ey), 0.0, 1.0);
      vec3 sn = side ? T * -sign(shift.x) : Bt * -sign(shift.y);
      vec3 rA = pat >= 11 && pat <= 12 ? f2.rgb * (!side && shift.y < 0.0 ? 0.6 : 0.9) : f3.rgb * 0.85;
      float rAO = mix(0.85, 0.45, t1) * (!side && shift.y > 0.0 ? 0.75 : 1.0);
      vec2 hp = lpc + shift * t1, exitP = hp + lt.xy / max(lt.z, 0.1) * t1 * rec;
      float rSun = lt.z > 0.0 && dot(sn, lt) > 0.0 ? 0.85 : 0.0;
      if (side && !contY) rSun *= clamp((wm.y - exitP.y) / (pax.y + 0.02) + 0.5, 0.0, 1.0);
      if (!side && !contX) rSun *= clamp(min(exitP.x, wm.x - exitP.x) / (pax.x + 0.02) + 0.5, 0.0, 1.0);
      vec3 rE = eCol * rA * (pat == 11 ? 0.4 : 0.06) * t1 * es;
      if (pat == 12) {
        float strip = step(abs(t1 * rec - rec * 0.5), 0.12) * step(0.7, fract(hp.x / 6.0));
        rE = vec3(0.85, 0.95, 1.0) * (!side && shift.y > 0.0 ? 0.12 + strip * 4.0 : 0.08) * night * es;
      }
      gIn *= 1.0 - rev; gSol = mix(gSol, rA, rev); gE = mix(gE, rE, rev); gG *= 1.0 - rev; gAO = mix(gAO, rAO, rev);
      gSun = mix(gSun, rSun, rev); gMetal *= 1.0 - rev; gN = normalize(mix(gN, normalize(N + sn * 1.5), rev * resY));
    }

    if (reveal) revE = eCol * es;
    if (pat == 11 && tag == 0) {
      float yb = lp.y + sill * C.y;
      float inb = bPulse(yb, -1.0, 1.15, pax.y * 0.6);
      inb = mix(clamp((1.15 - sill * C.y) / wm.y, 0.0, 1.0), inb, resY);
      int bal = cbits & 3;
      bool glassBal = bal == 2 ? false : bal == 1 ? true : (mat == 6 || f4.w < 0.25);
      if (glassBal) {
        float k = max(bLine(yb - 1.12, 0.04, pax.y * 0.6), bBar(lp.x / 1.5, 0.0133, bFW(pax.x / 1.5)) * inb);
        gIn *= (1.0 - 0.35 * inb) * (1.0 - k); gE *= 1.0 - 0.25 * inb; gG = max(gG, 0.6 * inb) * (1.0 - k);
        gSol = mix(gSol + vec3(0.05, 0.06, 0.06) * inb, f4.rgb + 0.1, k);
      } else {
        gSol = mix(gSol, f3.rgb * (0.85 + 0.12 * clamp(yb, 0.0, 1.0)), inb); gE *= 1.0 - inb; gG *= 1.0 - inb; gIn *= 1.0 - inb;
        gSun = mix(gSun, 1.0, inb); gAO = mix(gAO, 1.0, inb); gMetal *= 1.0 - inb; gN = normalize(mix(gN, N, inb));
      }
    }
    if (pat == 5 && tag != 4) {
      float fx = uv.x / finS, fpr = pax.x / finS, ff = fract(fx) * finS, fr1 = bRes(fpr);
      float fin = bPer(fx, 0.0, finW / finS, bFW(fpr));
      float edge = rd.x > 0.0 ? ff - 0.1 : finW - 0.1 - ff;
      float sideS = clamp(edge / pax.x + 0.5, 0.0, 1.0) * fr1;
      if (lt.z > 0.02 && night < 0.9) {
        float so = clamp(lt.x / max(lt.z, 0.2) * capD, -finS * 0.6, finS * 0.6);
        float fsh = bPer(fx + max(so, 0.0) / finS, 0.0, min(0.95, (0.1 + abs(so)) / finS), bFW(fpr) + 0.02);
        gIn *= 1.0 - 0.7 * fsh; gK *= 1.0 - 0.2 * fsh;
      }
      gIn *= 1.0 - fin; gE *= 1.0 - fin; gG *= 1.0 - fin; gMetal = 0.25; gSun = mix(gSun, 1.0, fin);
      gSol = mix(gSol, f4.rgb * mix(1.05, 0.75, sideS), fin);
      gN = normalize(mix(gN, normalize(N - T * sign(rd.x + 1e-5) * 1.2 * sideS), fin));
    }
  }

  // compose
  float cw = 1.0 - cov, wR = 0.45, wM = 0.0, wG = 0.0;
  vec3 wA = wall;
  if (fSpg) {
    float cm = pat == 5 ? bPer(uv.x / finS, 0.0, finW / finS, bFW(pax.x / finS)) : fwid > 0.0 ? bBar((clamp(lp.x, 0.0, wm.x) - 0.5 * capS.x) / paneS.x, capH.x, bFW(mpx.x)) : 0.0;
    wA = mix(f2.rgb * 0.35, f4.rgb, cm); wG = 0.8 * (1.0 - cm); wN = N;
    gK *= mix(0.8, 1.0, cov);
  } else if (cw > 0.001) {
    vec4 sf = B_SURF[wmat];
    wR = sf.y; wM = sf.z;
    int scode = wmat == mat ? ((cbits >> 10) & 31) | (((cbits >> 20) & 3) << 5) : 0;
    if (scode == 0 || scode > ${SCANS.length} || bScanOn.x < 0.5) { if (pat == 4 || pat == 5) { wR = 0.42; wM *= 0.6; } else if (wmat == 6) wM = 0.35; }
    if (!cheap) {
      vec3 rel; vec2 bn; float sao;
      if (bSurface(wmat, scode, uv, dux, duy, foot, 0.6 + 0.4 * min(grimeK, 1.5), rel, bn, wR, wM, sao)) {
        wN = normalize(wN + T * bn.x + Bt * bn.y);
        wA *= rel; wAO *= sao;
        wR = clamp(wR, 0.05, 1.0);
        if (scode == 0 && wmat != 14) wR = bMatte(wR);
      }
    }
  }
  solA = wA * cw + gSol * cov; inA = gIn * cov;
  inD = clamp(0.4 + 12.0 * bLum(gIn), 0.4, 1.8);
  bo.f0w = wG * cw + gG * cov;
  bo.f0 *= max(gK, 0.0);
  bo.rough = mix(wR, 0.5, cov);
  bo.metal = mix(wM, gMetal * (1.0 - gG), cov);
  bo.n = bo.f0w > 0.6 ? N : normalize(mix(wN, gN, cov));
  bo.emit = gE * cov;
  bo.ao *= mix(wAO, gAO, cov); bo.sun = mix(1.0, gSun, cov);
  wallMask = fSpg ? 0.0 : cw * (curtain ? 0.4 : 1.0);
  if (reveal) {
    vec3 rA = pat == 11 ? wall * 0.85 : mix(wall, f3.rgb, 0.6);
    vec4 sf = B_SURF[mat];
    bo.rough = sf.y; bo.metal = mat == 6 ? 0.35 : sf.z;
    vec2 ruv = abs(Nr.y) > 0.5 ? vec2(dot(vBWorld, T), dot(vBWorld, N)) : vec2(dot(vBWorld, N), vBWorld.y);
    if (!cheap && nearK > 0.0) {
      vec3 rel; vec2 bn; float sao;
      if (bSurface(mat, ((cbits >> 10) & 31) | (((cbits >> 20) & 3) << 5), ruv, dux, duy, foot, 0.8, rel, bn, bo.rough, bo.metal, sao)) rA *= rel;
    }
    solA = rA; inA = vec3(0.0); bo.f0w = 0.0; bo.n = Nr; bo.ao = vBTint.a; bo.sun = mix(1.0, 0.7, revT); bo.street = 0.0;
    bo.emit = min(revE, vec3(1.0)) * (rA + 0.06) * (pat == 11 ? 0.4 : 0.28) * (0.2 + 0.8 * revT);
    wallMask = 0.6;
    baked = 0.0;
    N = Nr;
  }
  }
#endif
  // dark cladding goes deeper, pale cladding holds; frames on dark glass follow the glass
  float solK = curtain ? clamp(0.25 + gF0 * 2.6, 0.35, 1.2) : clamp(0.6 + bLum(wall) * 1.3, 0.7, 1.15);
  solA *= mix(1.0, solK * (0.9 + 0.2 * fract(towerV * 3.17)), toneK);
  bo.alb = solA + inA * (1.15 - 0.8 * gF0) * mix(1.0, 0.45, toneK);
  if (baked > 0.0) {
    bool plan = inter == 0;
    float cluster = bBits(bbits, 11, 4) / 15.0;
    float tv2 = fract(towerV * 5.7), tv3 = fract(towerV * 11.3);
    float occK = plan ? f5.w * (0.65 + 0.7 * tv2) : f5.w * 0.46 * (0.7 + 0.6 * tv2);
    // offices: fine cells in metres; others: one cell per window
    float perM = plan ? 1.0 / clamp(1.2 + 0.1 * f10.w, 1.3, 1.9) : max(grp, 1.0) / C.x;
    float cx = uv.x * perM;
    // the lit band sits in the upper part of the opening and never fills the floor
    float bh = plan ? min(W.y, 0.45) : min(W.y, 0.6);
    float b0 = sill + (W.y - bh) * 0.75;
    float fy = fract(uv.y / C.y);
    float ty = clamp(0.25 + 0.5 * (fy - b0) / bh, 0.03, 0.97);
    vec2 sc = vec2(perM, mix(0.5 / bh, 1.0, 1.0 - resY) / C.y) * 0.7;
    vec2 off = floor(vec2(bH1(sideSeed * 0.37 + 1.0), bH1(sideSeed * 0.91 + 4.0)) * vec2(128.0, 64.0));
    int lay = (bbits >> 19) & 7;
    vec2 L = bBaked(vec2(cx, rid0.y + ty) + off, vec4(dux * sc, duy * sc), lay > 0 ? float(lay - 1) : plan ? (cluster < 0.4 || tv3 < 0.25 ? 1.0 : 0.0) : 2.0, occK);
    float warm = plan ? 0.12 + f7.w * 0.6 : f7.w * 0.85;
    float spread = bBits(bbits, 15, 4) / 15.0 * (plan ? 2.4 : 1.4);
    float gate = smoothstep(0.1 + L.y * 0.35, 0.3 + L.y * 0.35, night);
    // horizontal mask only; the baked band already carries the vertical extent
    float mask = plan ? (W.x > 0.9 && grp < 1.5 ? 1.0 : covX) * (pat == 5 ? 1.0 - 0.6 * finW / finS : 1.0) : covX * (1.0 - 0.3 * deep) * (pat == 11 && (cbits & 3) != 1 ? mix(0.6, step(1.15, fy * C.y), resY) : 1.0);
    float gain = (plan ? 1.5 : 1.1) * es;
#ifndef B_FAR
    // at mid range keep light inside the glazing, show the interior and hold peaks down
#ifdef B_HIGH
    float mid = 1.0 - smoothstep(140.0, 320.0, dist);
#else
    float mid = 1.0 - smoothstep(120.0, 240.0, dist);
#endif
    if (mid > 0.0) {
      mask = mix(mask, min(mask, bo.f0w), mid);
      float l0 = L.x * gain * inD;
      gain = mix(gain, gain * inD / (1.0 + l0 * 0.9), mid);
    }
#endif
    vec3 e = bLightCol(warm, L.y, spread) * L.x * gate * mask * gain * mix(trans, vec3(1.0), 0.8);
    bo.emit = mix(bo.emit, e, baked);
  }

  // piers every few bays keep vertical structure at range
  if (structN > 1.5 && open && pat != 8 && tag == 0) {
    float P = C.x * structN, sx = uv.x / P, spx = pax.x / P;
    float hw = (curtain ? 0.16 : 0.3) / P, bw = clamp(spx * 0.35, hw, max(hw, 0.08));
    float amt = bBar(sx, bw, bFW(spx)) * max(0.55, hw / bw) * (curtain ? 0.7 : 0.45);
    bo.alb = mix(bo.alb, curtain ? mix(f4.rgb, f3.rgb, 0.3) : f3.rgb, amt);
    bo.f0w *= 1.0 - amt; bo.emit *= 1.0 - amt;
  }
  if (cbits > 3 && open) {
    float strips = bBits(cbits, 2, 4) / 15.0, zig = bBits(cbits, 6, 4) / 15.0, amt = 0.0;
    if (strips > 0.0) {
      float L = max(C.x * 3.0, 7.0), row = floor(uv.y / C.y);
      float sx = uv.x / L + bH(vec2(row, seed));
      float len = 0.35 + 0.5 * bH(vec2(floor(sx), row + seed));
      float on = step(bH(vec2(floor(sx) + 9.0, row - seed)), min(strips * 1.6, 1.0));
      float mean = min(strips * 1.6, 1.0) * 0.6;
      amt = mix(mean, on * bPer(sx, 0.0, len, bFW(pax.x / L)), bRes(pax.x / L)) * bPer(uv.y / C.y, 0.0, 0.4, fw.y);
    }
    if (zig > 0.0) {
      float P = max(C.x * 2.0, 6.0), ph = abs(fract(uv.y / (C.y * 4.0)) - 0.5) * 2.0;
      float sx = uv.x / P + ph * 0.5 * zig, spx = pax.x / P + pax.y / (C.y * 4.0) * zig;
      amt = max(amt, bBar(sx, 0.22 / P + 0.02 * zig, bFW(spx)));
    }
    bo.alb = mix(bo.alb, f3.rgb, amt); bo.f0w *= 1.0 - amt; bo.emit *= 1.0 - amt;
    bo.ao = mix(bo.ao, vBTint.a, amt); bo.sun = mix(bo.sun, 1.0, amt);
  }
  if (bbits >= (1 << 22)) {
    // climbing plants rise from each floor line in clumps of uneven height
    float amt = bBits(bbits, 22, 2) / 3.0;
    vec2 cs = vec2(1.0 / 17.0, 1.0 / 37.0), ls = vec2(1.0 / 3.0, 1.0 / 5.0);
    vec4 cn = bNz(uv * cs + seed * 0.11, dux * cs, duy * cs);
    vec4 ln = bNz(uv * ls, dux * ls, duy * ls);
    float leaf = ln.b, clump = ln.r;
    vec3 rel = vec3(1.0); vec2 bn = (ln.rb - 0.5) * 0.8;
#if !defined(B_FAR) && !defined(B_NO_SHARED)
    float fk = (1.0 - smoothstep(0.04, 0.1, foot)) * pbrCover(vBWorld);
    if (fk > 0.01 && !cheap) {
      PbrSample fs = pbrSampleLod(PBR_FOLIAGE, uv * 1.6, dux * 1.6, duy * 1.6, fk);
      float fl = bLum(fs.rel);
      rel = clamp(1.0 + (mix(vec3(fl), fs.rel, 0.5) - 1.0) * 1.6, 0.25, 3.0); bn = mix(bn, fs.normal * 2.0, fk);
      leaf = mix(leaf, clamp(0.5 + (fl - 1.0) * 1.2 + (ln.b - 0.5), 0.0, 1.0), fk);
    }
#endif
    float rise = amt * 1.1 + (cn.g - 0.5) * 1.1 + (cn.r - 0.5) * 0.6 + (clump - 0.5) * 0.3 + (leaf - 0.5) * 0.35;
    float mean = clamp(amt * 1.1, 0.0, 0.95);
    float c = mix(mean, 1.0 - smoothstep(rise - 0.015, rise + 0.015, q.y), resY);
    vec3 green = mix(vec3(0.022, 0.042, 0.014), vec3(0.075, 0.105, 0.03), clamp(cn.b * 0.4 + clump * 0.8 - 0.1, 0.0, 1.0)) * rel * (0.7 + 0.6 * ln.b);
    // the clump shades what lies just above it
    bo.alb *= 1.0 - 0.35 * (1.0 - smoothstep(rise, rise + 0.12, q.y)) * resY;
    bo.alb = mix(bo.alb, green, c); bo.f0w *= 1.0 - c; bo.emit *= 1.0 - c * 0.85; bo.metal *= 1.0 - c;
    bo.rough = mix(bo.rough, 0.8, c); bo.ao = mix(bo.ao, vBTint.a * (0.75 + 0.3 * clump), c); bo.sun = mix(bo.sun, 1.0, c);
    if (c > 0.5) bo.n = normalize(N + T * bn.x + Bt * bn.y);
    wallMask *= 1.0 - c;
  }
  // coarser floor groups once single floors fall below a pixel
  if (open && topH > 30.0 && cpx.y > 0.2) {
    float m = ((bPer(uv.y / (C.y * 5.0), 0.0, 0.2, bFW(cpx.y / 5.0)) - 0.2) * 0.8 + (bH(vec2(floor(uv.y / (C.y * 6.0)), seed + 3.0)) - 0.5) * 0.3 * bRes(cpx.y / 6.0)) * (1.0 - bRes(cpx.y * 1.3));
    bo.f0w *= 1.0 - m * 0.6; bo.alb *= 1.0 + m * 0.8; bo.emit *= 1.0 - m;
  }
  }
}

if (kind == 0) {
${ROOMS_FIT_PRE}
  vec4 sf = B_SURF[mat];
  bool indoor = vBKind.w < 0.5;
  float ro = indoor ? 0.0 : (vBKind.w - 128.0) / 127.0 * 0.5;
  float pr = sf.y; bo.metal = sf.z;
  float gl1 = vBGlow;
  if (!indoor && gl1 < 12.0) bo.alb = bTone(bo.alb, mat);
#ifndef B_FAR
  if (!cheap) {
    vec3 rel; vec2 bn; float sao;
    if (bSurface(mat, tag, uv, dux, duy, foot, 0.6 + 0.4 * min(grimeK, 1.5), rel, bn, pr, bo.metal, sao)) {
      bo.n = normalize(N + T * bn.x + Bt * bn.y);
      bo.alb *= rel; bo.ao *= sao;
    }
  }
#endif
  bo.rough = clamp(pr + ro, 0.05, 1.0);
  if (!indoor && tag == 0 && mat != 13 && mat != 14 && mat != 17) bo.rough = bMatte(bo.rough);
  bo.emit = vBTint.rgb * (gl1 / 60.0) * smoothstep(0.1, 0.5, night) * bEnv.z;
  bo.emit = mix(vec3(bLum(bo.emit)), bo.emit, mix(0.7, 0.9, smoothstep(12.0, 40.0, gl1)));
  // low values stand in for floodlighting of whole walls; high ones are sign boards
  bo.emit *= mix(0.45, 1.0, smoothstep(12.0, 40.0, gl1));
  if (hag > 40.0 && topH > 50.0 && gl1 < 60.0) bo.emit *= 0.7;
  if (indoor) { bo.emit = bo.alb * vec3(1.0, 0.9, 0.78) * (gl1 / 60.0) * mix(0.26, 0.5, smoothstep(0.1, 0.5, night)) * bEnv.z; wallMask = 0.0; glowMode = 0; }
  if (mat == 13) { bo.emit += vBTint.rgb * vec3(0.3, 0.9, 1.0) * night * 0.5 * bEnv.z; wallMask = 0.0; glowMode = 0; }
  if (mat == 12 || mat == 22) wallMask = 0.0;
  if (mat == 15) wallMask = 0.3;
  if (mat == 14) {
    float l = max(bLum(vBTint.rgb), 0.02);
    bo.alb = vBTint.rgb * 0.15; bo.f0 = clamp(mix(vec3(1.0), vBTint.rgb / l, 0.8) * (0.15 + l), 0.04, 0.6); bo.f0w = 0.8; bo.metal = 0.0; bo.rough = 0.3; bo.gDeep = 0.8; wallMask = 0.0;
  }
${ROOMS_FIT}
}

if (wallMask > 0.01 && grimeK > 0.0 && !cheap) {
  bool horiz = abs(N.y) > 0.7;
  vec2 np = horiz ? vBWorld.xz : vec2(dot(vBWorld, T), vBWorld.y);
  vec2 gx = horiz ? dwx : dux, gy = horiz ? dwy : duy;
  vec4 n1 = bNz(np / 31.0 + seed * 0.13, gx / 31.0, gy / 31.0);
  float wr = 0.06 + wear * 0.75;
  float gk = grimeK * wallMask * (mat == 6 || mat == 16 || mat == 17 ? 0.4 : mat == 3 || mat == 5 ? 0.65 : 1.0);
  float macro = (n1.r - 0.5) * 0.18 + (n1.b - 0.5) * 0.09, g, brk = n1.b - 0.5;
  if (horiz) { g = smoothstep(0.4, 1.0, n1.b * 0.6 + n1.r * 0.4) * (0.12 + wear * 0.5); gk *= 0.7; }
  else {
    vec4 n2 = bNz(np / vec2(7.0, 17.0) + seed * 0.37, gx / vec2(7.0, 17.0), gy / vec2(7.0, 17.0));
    macro += (n2.b - 0.5) * 0.09;
    brk += (n2.b - 0.5) * 0.8 + (n2.g - 0.5) * 0.5;
    // run-off stays near sills, parapets and the wall foot
    float st = smoothstep(0.6, 0.95, n2.g);
    g = st * smoothstep(0.4, 0.85, n1.b) * wr * 0.3 + smoothstep(0.35, 0.9, n2.g) * streakBoost * wr * 0.85;
    g += (1.0 - smoothstep(0.0, 0.6 + n1.b * 0.8, hag)) * (0.2 + wear * 0.4);
    g += exp(-max(topH - hag, 0.0) * 0.35) * st * wr * 1.1 + smoothstep(0.65, 1.0, n1.r) * wr * 0.2;
    bo.alb *= mix(vec3(1.0), mix(vec3(1.015, 1.0, 0.985), vec3(0.985, 1.0, 1.015), n1.b), min(gk, 1.0));
  }
#ifndef B_FAR
  g += (max(0.5 - bCav, 0.0) * 0.6 + (1.0 - vBTint.a) * 0.3) * wr;
  if (nearK > 0.0 && !horiz) {
    // calm the even mottling so placed wear stands out
    macro *= 1.0 - 0.3 * nearK;
    g *= 1.0 - 0.3 * nearK * (1.0 - min(streakBoost * 4.0, 1.0));
    g += nearK * (1.0 - smoothstep(0.1, 0.5 + n1.b * 0.7, hag)) * 0.12;
#if !defined(B_NO_SHARED)
    if (foot < 0.05 && (hag < 1.0 || topH - hag < 2.6) && pbrCover(vBWorld) > 0.0)
      bDecals(np, hag, topH - hag, (0.35 + wear * 0.6) * min(gk, 1.2) * nearK * (1.0 - smoothstep(0.03, 0.05, foot)), seed, gx, gy, bo.alb, bo.rough);
#endif
  }
#endif
  g = clamp(g * gk, 0.0, 0.65);
  bo.alb *= max(1.0 + macro * min(gk, 1.5), 0.3) * mix(vec3(1.0), vec3(0.5, 0.495, 0.48), g);
  // broad breakup of sheen, strongest on smoother finishes
  bo.rough += brk * mix(0.22, 0.1, smoothstep(0.4, 0.9, bo.rough)) * min(wallMask * grimeK, 1.0) * (1.0 - bo.f0w);
  bo.rough = clamp(mix(bo.rough, 0.92, g * 0.5), 0.05, 1.0);
}
#ifndef B_FAR
if (vBWear.x + vBWear.y > 0.002) {
  // run-off and contact shade beneath ledges, sills and eaves
  vec2 wp = vec2(dot(vBWorld, T), vBWorld.y);
  vec4 n4 = bNz(wp / vec2(3.1, 9.0) + seed * 0.53, dux / vec2(3.1, 9.0), duy / vec2(3.1, 9.0));
  vec4 n5 = bNz(wp / vec2(11.0, 13.0) + seed * 0.29, dux / vec2(11.0, 13.0), duy / vec2(11.0, 13.0));
  float len = 0.45 + 0.55 * smoothstep(0.2, 0.8, n4.g * 0.7 + n5.b * 0.3);
  float s = sqrt(vBWear.x) * mix(0.35, 1.0, clamp((vBWear.x - (1.0 - len)) * 2.0, 0.0, 1.0)) * (0.75 + 0.5 * n5.r) * smoothstep(0.0, 0.15, vBWear.x);
  s *= clamp(0.75 + wear, 0.7, 1.2) * clamp(grimeK + 0.4, 0.6, 1.2);
  bo.alb *= mix(vec3(1.0), vec3(0.6, 0.595, 0.58), clamp(s, 0.0, 0.8));
  float sh = vBWear.y * sqrt(vBWear.y);
  bo.ao *= 1.0 - 0.55 * sh;
  bo.alb *= 1.0 - 0.2 * sh;
}
#endif
if (kind != 4) {
  // sky visibility falls toward the street, deeper among tall neighbours
  float dens = bCity(vBWorld.xz);
  float canyonT = clamp(hag / mix(25.0, 100.0, dens), 0.0, 1.0);
  bo.skyVis = mix(mix(0.76, mix(0.58, 0.34, smoothstep(80.0, 400.0, dist)), dens), 1.0, canyonT * (1.6 - 0.6 * canyonT));
  if (N.y > 0.7) bo.skyVis = mix(bo.skyVis, 1.0, 0.5);
  else bo.ao *= mix(0.7, 1.0, smoothstep(-0.2, 2.5, hag));
  float bakeC = 0.0;
#if defined(SR_BAKE_API) && defined(SR_LIT)
  // shared baked lighting and local probes replace these approximations where they apply
  bakeC = srBakeCover(vBWorld);
  bo.skyVis = mix(bo.skyVis, 1.0, bakeC);
#ifndef SR_PROBES
  if (bo.f0w > 0.0 && srSecondary < 0.5) bo.probe = srProbeCover(vBWorld);
#endif
#endif
  // unlit shafts sit darker against the night sky
  if (night > 0.5 && kind == 1) bo.skyVis *= 1.0 - 0.25 * smoothstep(0.5, 1.0, night) * smoothstep(8.0, 40.0, hag);
  if (night > 0.5 && abs(N.y) < 0.5 && kind < 2 && hag < 60.0)
    bo.emit += bo.alb * vec3(0.95, 0.9, 0.86) * 0.05 * exp(-max(hag, 0.0) / 12.0) * smoothstep(0.5, 1.0, night) * (1.0 - bakeC);
}
if (kind == 1 && gbits >= 32768) bo.dim = 1.0 - bBits(gbits, 15, 4) / 15.0 * smoothstep(0.1, 0.6, night);
if (glowMode > 0 && night > 0.2 && kind < 2) {
  float k = 0.0;
  if (glowMode == 1) k = hag > topH * 0.5 && abs(N.y) < 0.6 ? exp(-max(topH - hag, 0.0) / max(3.0, topH * 0.06)) * 0.8 : 0.0;
  else if (glowMode == 2 && abs(N.y) < 0.3) { float sp = mod(dot(vBWorld, T), 6.0) - 3.0; k = exp(-max(hag, 0.0) * (topH > 50.0 ? 0.2 : 0.12)) * 0.5 * mix(0.75, 0.55 + 0.45 * smoothstep(1.0 + hag * 0.5, 0.0, abs(sp)), bRes(pax.x / 6.0)); }
  else if (glowMode == 3 && kind == 1) { float bw = bF(slot, 0).x * 4.0; k = bBar(uv.x / bw, 0.25 / bw, bFW(pax.x / bw)) * 3.0; }
  else if (glowMode == 4 && kind == 1) { float fh = bF(slot, 0).y * 4.0; k = bBar(uv.y / fh, 0.22 / fh, bFW(pax.y / fh)) * 3.0; }
  else if (glowMode == 5) k = N.y < -0.5 ? 2.0 : 0.0;
  vec3 gl0 = mix(vec3(bLum(f6.rgb)), f6.rgb, 0.8) * k * (bo.alb + (glowMode == 2 || glowMode == 5 ? 0.0 : 0.04 * bo.f0w));
  // broad washes roll off so pale walls keep their shading
  if (glowMode <= 2 || glowMode == 5) gl0 /= 1.0 + max(max(gl0.r, gl0.g), gl0.b) * (glowMode == 2 ? 6.0 : 2.5);
  bo.emit += gl0 * bBits(gbits, 9, 6) / 20.0 * smoothstep(0.2, 0.7, night) * bEnv.z;
}
}
diffuseColor.rgb = max(bo.alb, 0.0) * mix(0.7, 1.0, bo.ao);
roughnessFactor = bo.rough;
metalnessFactor = bo.metal;
normal = normalize(mat3(viewMatrix) * bo.n);
if (bo.probe > 0.0 && bo.f0w > 0.5) {
  // let the probe lookup see smooth, slightly tilted glazing
  vec3 n0 = normalize(vBN), t0 = abs(n0.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(n0.z, 0.0, -n0.x));
  roughnessFactor = mix(bo.rough, 0.08, bo.probe);
  normal = normalize(mat3(viewMatrix) * normalize(n0 + t0 * bo.gT.x + cross(n0, t0) * bo.gT.y));
}
totalEmissiveRadiance = bo.emit;
#ifdef SR_LIT
srWetMask = bo.f0w > 0.5 ? 0.3 : 1.0;
srPorosity = bo.metal > 0.3 ? 0.1 : 0.6;
srPuddleMask = 0.5;
srSkyVis = bo.skyVis;
#ifdef SR_BAKE_API
srAO = bo.ao;
#endif
#endif
`;

export const FRAG_PHYS = /* glsl */ `
// A trace of diffuse under glass lets the shadowed sun reaching it be read back.
float bProbe = 0.0;
if (bo.f0w > 0.0) {
  material.diffuseContribution += vec3(0.02);
  bProbe = bo.probe;
  // under local probes the standard specular path carries the glass reflection
  float own = bo.f0w * (1.0 - bProbe);
  float keep = 1.0 - own * (1.0 - material.metalness);
  material.specularColor *= 1.0 - own;
  material.specularColorBlended *= keep;
  material.specularF90 *= keep;
  if (bProbe > 0.0) { material.specularColorBlended = mix(material.specularColorBlended, bo.f0, bo.f0w * bProbe); material.specularColor = mix(material.specularColor, bo.f0, bo.f0w * bProbe); }
}
`;

export const FRAG_AO = /* glsl */ `
{
  float sunK = bo.sun * mix(1.0, bo.skyVis, 0.5) * (1.0 - 0.65 * bo.f0w);
  vec3 dd = reflectedLight.directDiffuse;
#if !(defined(SR_BAKE_API) && defined(SR_LIT))
  reflectedLight.indirectDiffuse *= bo.ao;
#endif
#ifndef SR_LIT
  reflectedLight.indirectDiffuse *= bo.skyVis;
#endif
  reflectedLight.directDiffuse = dd * sunK;
  // daylight bounced off the street and facing walls lifts shaded walls and soffits
  if (bEnv.x < 0.9 && bo.f0w < 1.0) {
    float up = clamp(0.4 - normalize(vBN).y * 0.6, 0.0, 1.0);
    vec3 sc0 = bSunCol();
    vec3 bounce = mix(vec3(bLum(sc0)), sc0, 0.6) * max(bSun.y, 0.0) * 0.05 * up * (1.0 - bEnv.x);
#if defined(SR_BAKE_API) && defined(SR_LIT)
    bounce *= 1.0 - srBakeCover(vBWorld);
#endif
    reflectedLight.indirectDiffuse += material.diffuseContribution * bounce * bo.ao * bo.ao;
  }
  vec3 dsp = reflectedLight.directSpecular * bo.sun * (1.0 - 0.8 * bo.f0w) * (1.0 - bEnv.x * 0.8);
  reflectedLight.directSpecular = dsp / (1.0 + max(max(dsp.r, dsp.g), dsp.b) * mix(0.2, 1.0, bo.f0w));
#if defined(SR_BAKE_API) && defined(SR_LIT)
  reflectedLight.indirectSpecular *= 1.0 - 0.7 * bo.f0w * (1.0 - bProbe);
#else
  reflectedLight.indirectSpecular *= bo.ao * (1.0 - 0.7 * bo.f0w * (1.0 - bProbe));
#endif
  reflectedLight.indirectSpecular *= mix(1.0, bo.dim, bo.f0w);
  if (bo.f0w > 0.0) {
    vec3 idc = 1.0 / max(material.diffuseContribution, vec3(1e-3));
    vec3 E = dd * idc;
    reflectedLight.directDiffuse = max(reflectedLight.directDiffuse - E * 0.02 * sunK, 0.0);
    reflectedLight.indirectDiffuse *= 1.0 - 0.02 * idc;
    vec3 amb = irradiance * RECIPROCAL_PI / max(bFill() * bo.skyVis, 0.2);
    vec3 N0 = normalize(vBN);
    vec3 toE = cameraPosition - vBWorld;
    float dist = length(toE);
    vec3 Vv = toE / dist;
    vec3 T0 = abs(N0.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(N0.z, 0.0, -N0.x));
    vec3 off = T0 * bo.gT.x + cross(N0, T0) * bo.gT.y;
    vec3 R = reflect(-Vv, normalize(N0 + off));
    float foot = dist * 0.0013;
    float mirror = 0.0;
#if defined(B_DAY)
const float night = 0.0;
#elif defined(B_NIGHT)
const float night = 1.0;
#else
float night = bEnv.x;
#endif
#ifdef SR_LIT
    mirror = step(0.5, srSecondary);
#endif
    vec3 env = amb * 0.45;
    float sv = 0.0;
    vec3 sc = bSunCol();
    if (bProbe < 0.99 && bo.gDeep > 0.3 && (night < 0.98 || bLum(amb) > 0.02)) {
      float el = R.y;
      vec2 rh = R.xz + vec2(1e-5, 0.0);
#ifdef SR_LIT
      vec3 sky = bEnvAt(normalize(vec3(rh.x, max(el, 0.0) * 0.9 + 0.13 * length(rh), rh.y)), 0.08);
      float cover = clamp(srCloudCover, 0.2, 0.7), over = srOvercast;
#else
      vec3 sky = bEnvAt(normalize(vec3(rh.x, max(el, 0.04), rh.y)), 0.05);
      float cover = 0.4, over = 0.0;
#endif
      sky = max(mix(vec3(bLum(sky)), sky, mix(1.05 - bo.neutral * 0.5, 0.75, night)), 0.0) * mix(1.2, 0.75, smoothstep(0.02, 0.5, el));
      vec4 tw = vec4(0.0);
      if (mirror < 0.5) {
        if (night < 0.95) {
          vec3 cp = vBWorld + R * (500.0 / (0.7 + max(el, 0.0)));
          vec4 cn = bNzLod((cp.xz + vec2(cp.y * 0.6, -cp.y * 0.5)) / 1400.0, clamp(log2(max(foot * 3.0, 1.0)), 0.7, 6.0));
          float cd = cn.r * 0.75 + cn.b * 0.25, th = 0.7 - cover * 0.3;
          vec3 ccol = mix(amb * 1.1 + sc * 0.8, amb * 0.8, smoothstep(th, th + 0.3, cd) * 0.6);
          sky = mix(sky, ccol, smoothstep(th - 0.08, th + 0.14, cd) * 0.5 * (1.0 - over * 0.7) * (1.0 - night)) * (0.8 + 0.4 * cn.b);
        }
        float city = bo.nb < 0.0 ? bCity(vBWorld.xz) : bo.nb;
        float dens = bo.nb < 0.0 ? mix(0.3, 0.9, city) : bo.nb;
        if (dens > 0.01 && bo.gDeep > 0.5 && bo.probe < 0.99 && (bo.street < 0.6 || el > 0.25)) {
          vec3 Rs = reflect(-Vv, normalize(N0 + off * 0.4));
          float lod = max(foot, 0.12) * (1.0 + 80.0 / max(dist, 30.0)) + (1.0 - bo.gDeep) * 3.0;
          float hMax = mix(40.0, 230.0, city);
          vec3 ambN = amb * bFill();
          tw = bTowers(vBWorld, Rs, 180.0, 60.0, hMax, dens * 0.9, lod, 13.0, ambN, sc);
          tw.a *= 1.0 - bo.probe;
        }
      }
      sky = sky * (1.0 + 0.4 * night) + vec3(0.012, 0.011, 0.012) * exp(-max(el, 0.0) * 4.0) * night;
      float below = 1.0 - smoothstep(-0.03, 0.07, el);
      sky = mix(sky, amb * bFill() * vec3(0.36, 0.35, 0.34) + sc * 0.04, below);
      sv = (1.0 - tw.a) * (1.0 - below);
#ifndef B_FAR
      if (bo.street > 0.0 && mirror < 0.5) {
        vec4 st = bStreet(vBWorld, R, T0, N0, max(foot * 3.0, 0.15), amb * bFill(), sc, night);
        tw = vec4(mix(tw.rgb, st.rgb, st.a), max(tw.a, st.a * bo.street));
        sv *= 1.0 - st.a * bo.street;
      }
#endif
      env = mix(env, mix(sky, tw.rgb, tw.a), smoothstep(0.3, 0.8, bo.gDeep));
    }
    float pk = 0.0;
#ifdef SR_PROBES
    // Local probes carry the real surroundings.
    if (SR_PR0.x > 0.5) {
      vec4 pr = srProbeSample(vBWorld, N0, R, clamp(bo.rough, 0.08, 0.3));
      pk = pr.a * 0.85;
      env = mix(env, pr.rgb, pk);
      sv *= 1.0 - 0.5 * pk;
    }
#endif
    float c1 = 1.0 - clamp(dot(N0, Vv), 0.0, 1.0), c2 = c1 * c1;
    vec3 F = bo.f0 + max(vec3(0.9) - bo.f0, 0.0) * (c2 * c2 * c1) * mix(mix(0.25, 0.5, bo.gDeep), 0.5, bo.street);
    vec3 refl = env * F;
    float ndl = dot(N0, bSun), sd = dot(R, bSun);
    if (sd > 0.9 && ndl > 0.0 && sv > 0.0) {
      float vis = clamp(E.g / max(sc.g * max(ndl, 0.05), 1e-3), 0.0, 1.0) * smoothstep(0.0, 0.15, ndl);
      refl += mix(sc, vec3(bLum(sc)), 0.5) * (pow(sd, 40.0) * 1.3 + pow(sd, 300.0) * 2.2) * vis * sv * bo.gDeep * (0.3 + F);
    }
#if defined(B_ULTRA) && !defined(B_FAR)
    // the inner pane of double glazing returns a faint offset image
#ifdef SR_PROBES
    if (pk > 0.5 && mirror < 0.5 && dist < 80.0 && bo.gDeep > 0.5) {
      vec4 pr2 = srProbeSample(vBWorld, N0, normalize(R + T0 * 0.02 + vec3(0.0, 0.012, 0.0)), 0.15);
      refl = mix(refl, pr2.rgb * F, 0.3 * pr2.a);
    }
#endif
    if (bo.street > 0.0 && pk < 0.5 && mirror < 0.5 && dist < 80.0) {
      vec3 R2 = normalize(R + T0 * 0.02 + vec3(0.0, 0.012, 0.0));
      vec4 st2 = bStreet(vBWorld, R2, T0, N0, 0.15, amb * bFill(), sc, night);
      refl = mix(refl, mix(env, st2.rgb, st2.a) * F, 0.3 * bo.street);
    }
#endif
    refl /= 1.0 + max(refl.g - 1.5, 0.0) * 0.6;
    float occ = mix(1.0, vBTint.a, 0.7);
    pk = max(pk, bo.street * 0.7); refl *= 1.0 - bProbe;
    reflectedLight.indirectSpecular += refl * bo.f0w * bo.dim * occ * mix(bo.skyVis, 1.0, pk);
    // the low-resolution water pass keeps lit windows energetic
    totalEmissiveRadiance *= mix(vec3(1.0), 1.0 - F * 0.6, bo.f0w) * (1.0 + 0.6 * mirror * night);
  }
}
`;
