// GLSL for the distant layer. Lighting mirrors the shared sun and sky fill at a fraction of the cost.

/** Sun and sky terms, computed per vertex from the shared environment. */
const LIGHT = /* glsl */ `
struct SkLight { vec3 sun; vec3 sky; vec3 bounce; };
SkLight skLight() {
  SkLight L;
  L.sun = srLightColor * srLightIntensity * 0.31831;
  vec3 s = srSkyColor;
  float l = dot(s, vec3(0.2126, 0.7152, 0.0722)) + 1e-5;
  float sat = (1.0 - smoothstep(0.05, 0.35, srSunDir.y)) * (1.0 - smoothstep(0.3, 0.8, srNight));
  float pull = (0.3 + 0.4 * sat) * (1.0 - srNight);
  vec3 gain = clamp(1.0 + (l / max(s, vec3(1e-5)) - 1.0) * pull, 0.7, 1.6);
  float sunny = smoothstep(0.02, 0.3, srSunDir.y) * (1.0 - smoothstep(0.15, 0.75, max(srOvercast, srRain)));
  float fill = (1.0 - 0.38 * sunny) * uSkAmb;
  vec3 g = L.sun * max(srLightDir.y, 0.0);
  float cn = srNight * srNight;
  L.sky = s * gain * fill;
  L.bounce = ((s * gain * 0.7 + g * 0.35) * vec3(0.42, 0.4, 0.38) + 0.02 * cn) * fill;
  return L;
}
`;

const VERT_COMMON = /* glsl */ `
uniform float uSkFar;
uniform float uSkAmb;
varying vec3 vSkFogT;
varying vec3 vSkFogA;
${LIGHT}
// Squeeze depth into the end of the range so nothing is cut by the far plane.
vec4 skClip(vec3 wp) {
  vec4 c = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  float A = -projectionMatrix[2].z, B = projectionMatrix[3].z;
  float knee = uSkFar * 0.85, span = uSkFar * 0.14;
  if (srSecondary < 0.5 && c.w > knee && B < 0.0) {
    float e = c.w - knee;
    c.z = (A + B / (knee + span * e / (e + span))) * c.w;
  }
  return c;
}
void skFog(vec3 wp) {
  vSkFogA = srApplyFog(vec3(0.0), wp);
  vSkFogT = srApplyFog(vec3(1.0), wp) - vSkFogA;
}
`;

const FRAG_COMMON = /* glsl */ `
varying vec3 vSkFogT;
varying vec3 vSkFogA;
float skHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec4 skOut(vec3 c) { return vec4(c * vSkFogT + vSkFogA, 1.0); }
`;
const ENCODE = /* glsl */ `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;

const lightColor = /* glsl */ `
vec3 skLamp(float t) { return mix(vec3(1.0, 0.84, 0.66), vec3(1.0, 0.56, 0.25), t); }
`;

// ---------------------------------------------------------------- blocks
// position: x, y in -1..1 across the face, z face index. Only the three faces toward the eye exist.
export const blockVert = (shared: string) => /* glsl */ `
${shared}
${VERT_COMMON}
attribute vec4 aC;  // x, z, cos, sin
attribute vec4 aE;  // half w, half d, y0, y1
attribute vec4 aS;  // style, seed, surrounding roof, tint
varying vec4 vUv;   // metres across and up, half width, top
varying vec4 vFace; // style, seed, tint, face seed
varying vec3 vSun;
varying vec3 vAmb;
varying vec3 vEnv;
varying vec4 vOcc;  // ground height, neighbourhood roof, fresnel, half depth

vec3 palette(float style, float t) {
  float i = floor(t * 6.0);
#ifdef SK_REFINE
  // Housing estates are mostly off-white with pastel or earth accents.
  if (style < 1.5) {
    return i < 1.0 ? vec3(0.66, 0.65, 0.62) : i < 2.0 ? vec3(0.62, 0.56, 0.46) : i < 3.0 ? vec3(0.50, 0.54, 0.58)
      : i < 4.0 ? vec3(0.60, 0.47, 0.40) : i < 5.0 ? vec3(0.52, 0.57, 0.52) : vec3(0.42, 0.41, 0.40);
  }
#endif
  if (style < 1.5) {
    return i < 1.0 ? vec3(0.56, 0.55, 0.52) : i < 2.0 ? vec3(0.56, 0.47, 0.35) : i < 3.0 ? vec3(0.38, 0.41, 0.45)
      : i < 4.0 ? vec3(0.52, 0.38, 0.30) : i < 5.0 ? vec3(0.40, 0.47, 0.43) : vec3(0.24, 0.23, 0.22);
  }
  if (style < 2.5) {
    return i < 1.0 ? vec3(0.40, 0.39, 0.37) : i < 2.0 ? vec3(0.46, 0.42, 0.35) : i < 3.0 ? vec3(0.30, 0.31, 0.32)
      : i < 4.0 ? vec3(0.44, 0.44, 0.43) : i < 5.0 ? vec3(0.33, 0.28, 0.24) : vec3(0.22, 0.23, 0.24);
  }
  if (style < 3.5) {
    return i < 1.0 ? vec3(0.10, 0.15, 0.20) : i < 2.0 ? vec3(0.11, 0.17, 0.16) : i < 3.0 ? vec3(0.16, 0.17, 0.18)
      : i < 4.0 ? vec3(0.07, 0.09, 0.12) : i < 5.0 ? vec3(0.17, 0.15, 0.12) : vec3(0.13, 0.18, 0.22);
  }
  return mix(vec3(0.26, 0.25, 0.23), vec3(0.46, 0.42, 0.36), fract(t * 5.0));
}
varying vec3 vCol;

void main() {
  vec2 ax = aC.zw, az = vec2(-ax.y, ax.x);
  vec3 eye = cameraPosition;
  vec2 rel = eye.xz - aC.xy;
  vec2 sg = vec2(dot(rel, ax) < 0.0 ? -1.0 : 1.0, dot(rel, az) < 0.0 ? -1.0 : 1.0);
  vec2 q = position.xy;
  vec3 lp; vec3 n; float hw;
  float face = position.z;
#ifdef SK_CARD
  // One quad across the silhouette, shaded as the dominant face.
  vec2 dir = normalize(rel), side = vec2(-dir.y, dir.x);
  vec2 lr = vec2(dot(dir, ax), dot(dir, az));
  bool fx = abs(lr.x) * aE.y > abs(lr.y) * aE.x;
  n = fx ? vec3(sg.x, 0.0, 0.0) : vec3(0.0, 0.0, sg.y);
  hw = abs(dot(side, ax)) * aE.x + abs(dot(side, az)) * aE.y;
  face = fx ? 0.0 : 1.0;
  vec3 wp = vec3(aC.x + side.x * q.x * hw, q.y > 0.0 ? aE.w : aE.z, aC.y + side.y * q.x * hw);
#else
  if (position.z < 0.5) { lp = vec3(sg.x, q.y, q.x); n = vec3(sg.x, 0.0, 0.0); hw = aE.y; }
  else if (position.z < 1.5) { lp = vec3(q.x, q.y, sg.y); n = vec3(0.0, 0.0, sg.y); hw = aE.x; }
  else { lp = vec3(q.x, 1.0, q.y); n = vec3(0.0, 1.0, 0.0); hw = aE.x; }
  vec2 o = lp.xz * aE.xy;
  float y = lp.y > 0.0 ? aE.w : aE.z;
  vec3 wp = vec3(aC.x + ax.x * o.x + az.x * o.y, y, aC.y + ax.y * o.x + az.y * o.y);
#endif
  vec3 N = vec3(ax.x * n.x + az.x * n.z, n.y, ax.y * n.x + az.y * n.z);
  gl_Position = skClip(wp);
  skFog(wp);
  SkLight L = skLight();
  float roof = step(1.5, face), style = aS.x;
  float seed = aS.y;
  vUv = vec4(q.x * hw, mix(wp.y, q.y * aE.y, roof), hw, aE.w);
  vFace = vec4(style + roof * 16.0, seed, aS.w, mod(floor(seed * 997.0) + face * 31.0 + (sg.x + sg.y * 2.0) * 7.0, 512.0));
  float ndl = max(dot(N, srLightDir), 0.0);
  vSun = L.sun * ndl;
  vAmb = mix(mix(L.bounce, L.sky, 0.62), L.sky, roof);
  vec3 V = normalize(eye - wp);
  float fr = pow(1.0 - max(dot(N, V), 0.0), 4.0);
  // Coated glass mirrors a blurred sky; low reflections see neighbours below.
  float bright = mix(0.75, 1.25, fract(seed * 7.31 + face * 0.37));
  vEnv = mix(L.sky / max(uSkAmb, 0.1), srHorizonColor, 0.45) * (0.55 + 0.6 * fr) * bright;
  // Glint when the sun mirrors toward the eye.
  vEnv += L.sun * 0.5 * pow(max(dot(reflect(-V, N), srLightDir), 0.0), 24.0) * (0.3 + 0.7 * fract(seed * 3.7));
  vOcc = vec4(aE.z + 4.0, aS.z, fr, aE.y);
  float val = mix(0.62, 1.3, fract(seed * 13.17));
#ifdef SK_REFINE
  if (style < 1.5) val = mix(0.82, 1.15, fract(seed * 13.17));
#endif
  vCol = palette(style, aS.w) * val;
  if (style > 4.5) vCol = vec3(val);
}
`;

export const blockFrag = (shared: string) => /* glsl */ `
${shared}
${FRAG_COMMON}
${lightColor}
varying vec4 vUv;
varying vec4 vFace;
varying vec3 vSun;
varying vec3 vAmb;
varying vec3 vEnv;
varying vec4 vOcc;
varying vec3 vCol;

// Exactly box-filtered periodic pulse of duty d on [0, d) with footprint w (in periods).
float skInt(float x, float d) { return floor(x) * d + clamp(fract(x), 0.0, d); }
float skPulse(float x, float d, float w) { w = max(w, 1e-3); return (skInt(x + 0.5 * w, d) - skInt(x - 0.5 * w, d)) / w; }

void main() {
  float packed = floor(vFace.x + 0.5), roof = step(15.5, packed), style = packed - 16.0 * roof, seed = vFace.y, tint = vFace.z, fs = floor(vFace.w + 0.5);
  vec2 p = vUv.xy;
  vec2 fw = max(fwidth(p), vec2(1e-3));
  float night = smoothstep(0.1 + seed * 0.25, 0.45 + seed * 0.3, srNight);
  vec3 col;
  if (style > 5.5) {
    vec3 alb;
    if (style > 6.5) alb = vec3(0.5, 0.49, 0.46);
    else if (tint > 0.99) { float k = skHash(floor(p / vec2(24.0, 8.0)) + fs); alb = mix(vec3(0.16, 0.15, 0.15), mix(vec3(0.25, 0.09, 0.06), vec3(0.08, 0.13, 0.2), k), 0.7); }
    else alb = tint < 0.4 ? vec3(0.06, 0.065, 0.07) : tint < 0.65 ? vec3(0.2, 0.07, 0.05) : tint < 0.85 ? vec3(0.06, 0.09, 0.14) : vec3(0.2, 0.21, 0.2);
    col = alb * (vAmb + vSun);
    col += alb * vec3(1.0, 0.7, 0.4) * night * (style > 6.5 ? 0.12 : 0.04);
  } else if (roof > 0.5) {
    vec2 e = vec2(vUv.z, vOcc.w) - abs(p);
    float rim = 1.0 - smoothstep(0.5, 1.5 + fw.x, min(e.x, e.y));
    float k = fract(seed * 5.13);
    vec3 alb = k < 0.12 && style > 3.5 ? vec3(0.26, 0.12, 0.08) : k < 0.25 ? vec3(0.30, 0.29, 0.28) : k < 0.33 ? vec3(0.08, 0.11, 0.05) : mix(vec3(0.13, 0.13, 0.13), vec3(0.23, 0.22, 0.21), k);
    col = alb * (1.0 + rim * 0.3) * (vAmb + vSun);
  } else {
    float h = p.y - vOcc.x, top = vUv.w - p.y, edge = vUv.z - abs(p.x);
    // Sky occlusion toward the street and wherever neighbours crowd the face.
    float crowd = max(vOcc.y - vOcc.x, 10.0);
    float open = smoothstep(-6.0, crowd * 1.3 + 10.0, h);
    float ao = mix(0.38, 1.0, open) * mix(0.75, 1.0, smoothstep(0.0, 30.0, h));
    float shade = mix(0.35, 1.0, smoothstep(crowd * 0.3, crowd * 1.15 + 6.0, h));
    vec2 size; vec2 duty; float occ, warm, gloss;
    float r = fract(seed * 3.91);
    if (style < 0.5) { size = vec2(3.2 + r, 3.0); duty = vec2(0.55, 0.5); occ = 0.24; warm = 0.6 + 0.35 * r; gloss = 0.22; }
    else if (style < 1.5) { size = vec2(4.5 + 2.0 * r, 3.2); duty = vec2(0.75, 0.62); occ = 0.22; warm = 0.8; gloss = 0.35; }
    else if (style < 2.5) { size = vec2(3.0, 4.0); duty = vec2(r < 0.5 ? 0.95 : 0.6, r < 0.5 ? 0.45 : 0.85); occ = 0.25; warm = 0.25 + 0.3 * r; gloss = 0.6; }
    else if (style < 3.5) { size = vec2(3.0, 4.1); duty = vec2(0.9, 0.72); occ = 0.28; warm = 0.2 + 0.35 * r; gloss = 1.0; }
    else { size = vec2(3.6, 3.4); duty = vec2(0.5, 0.45); occ = 0.15; warm = 0.55 + 0.4 * r; gloss = 0.2; }
    occ *= 0.3 + 1.3 * fract(seed * 11.3);
    vec2 g = vec2(p.x, h) / size;
    vec2 w = fw / size;
    float cov = skPulse(g.x, duty.x, w.x) * skPulse(g.y, duty.y, w.y);
    // Solid returns at the slab ends and a parapet.
    float margin = style < 1.5 ? 1.5 + 2.5 * r : 0.8;
    bool narrow = style < 1.5 && vUv.z < 9.0;
    float solid = narrow ? 0.8 : 0.0;
    solid = max(solid, 1.0 - smoothstep(margin - fw.x, margin + fw.x, edge));
    solid = max(solid, 1.0 - smoothstep(1.5 - fw.y, 1.5 + fw.y, top));
    if (style > 2.5 && style < 3.5) solid *= 0.6;
    cov *= 1.0 - solid;
    // Larger scale structure survives minification: stair cores and plant floors.
    float bays = 3.0 + floor(r * 4.0);
    float band = style < 0.5 ? 1.0 - 0.85 * skPulse(g.x / (bays * 3.0) + r, 0.14, w.x / (bays * 3.0)) : 1.0;
    if (style > 1.5 && style < 3.5) band = 1.0 - 0.8 * skPulse(g.y / 12.0 + r, 0.08, w.y / 12.0);
    cov *= band;
    vec3 glass = style > 2.5 && style < 3.5 ? vCol : vec3(0.10, 0.12, 0.13);
    vec3 wall = style > 2.5 && style < 3.5 ? vCol * 1.3 + 0.04 : vCol;
    float fine = smoothstep(1.4, 0.4, max(w.x, w.y));
    // Per-flat variation in lit curtains and blinds.
    float v1 = mix(1.0, 0.6 + 0.8 * skHash(floor(g / vec2(2.0, 1.0)) + fs), fine);
#ifdef SK_REFINE
    if (style < 1.5) {
      // Accent colour on the stair cores and a painted band under the roof.
      float j = fract(tint * 7.3 + 0.31);
      vec3 acc = j < 0.25 ? vec3(0.42, 0.16, 0.10) : j < 0.5 ? vec3(0.16, 0.26, 0.40) : j < 0.75 ? vec3(0.50, 0.36, 0.14) : vec3(0.20, 0.21, 0.22);
      float per = 5.0 + floor(r * 4.0);
      float coreM = skPulse(g.x / per + r, 0.16, w.x / per);
      float capM = 1.0 - smoothstep(3.0 - fw.y, 3.0 + fw.y, top);
      float accM = max(coreM, r > 0.5 ? capM : 0.0) * (narrow ? 0.6 : 1.0);
      wall = mix(wall, acc * 1.1 + wall * 0.35, accM * 0.55);
      cov *= 1.0 - 0.7 * coreM;
      // Recessed common corridors every few floors on older slabs.
      if (style < 0.5 && r < 0.6) wall *= 1.0 - 0.3 * skPulse(g.y / 4.0, 0.25, w.y / 4.0);
    }
#endif
    vec3 lightDiff = vAmb * ao + vSun * shade;
    vec3 env = vEnv * glass * mix(2.6, 1.6, gloss) * mix(0.35, 1.0, open) * v1;
    vec3 inside = (glass * 0.4 + 0.015) * lightDiff * v1;
    vec3 win = mix(inside * (style < 1.5 ? 0.8 : 1.2), env + inside * 0.6, gloss);
    col = mix(wall * lightDiff, win, cov);
    if (night > 0.0) {
      // Offices switch by tenant zone, homes window by window. The lattice coarsens in octaves
      // with distance so lit groups stay a pixel or two wide instead of dissolving or shimmering.
      bool office = style > 1.5 && style < 3.5;
      // Whole buildings differ in how busy they are.
      float busy = fract(seed * 21.7);
      occ *= mix(0.35, 1.25, busy);
      vec2 zs = office ? vec2(3.0, 1.0) : vec2(1.0, 1.0);
      float lod = max(0.0, log2(max(w.x / zs.x, w.y / zs.y) * 1.3));
      float l0 = floor(lod), lf = smoothstep(0.3, 1.0, fract(lod));
      vec3 em = vec3(0.0);
      for (int i = 0; i < 2; i++) {
        float wt = i == 0 ? 1.0 - lf : lf;
        if (wt <= 0.0) continue;
        float sc = exp2(l0 + float(i));
        vec2 zc = g / (zs * vec2(sc, max(1.0, sc * 0.75)));
        zc.x += skHash(vec2(floor(zc.y), fs)) * 5.0;
        vec2 zi = floor(zc) + fs * 1.37 + (l0 + float(i)) * 17.0;
        // Coarser cells average several windows, so contrast eases off.
        float ease = clamp((l0 + float(i)) / 4.0, 0.0, 0.7);
        float hh = skHash(zi);
        float on = mix(step(hh, occ), occ * (0.2 + 2.4 * hh * hh), ease);
        float v = 0.25 + 1.2 * skHash(zi + 3.1);
        em += skLamp(clamp(warm + (skHash(zi + 9.7) - 0.5) * 0.6, 0.0, 1.0)) * on * v * wt;
      }
      em *= cov * mix(0.4, 0.24, gloss) * night;
      // A few crowns carry accent lighting.
      if (seed > 0.9 && style > 1.5 && style < 3.5 && vUv.w - vOcc.x > 70.0) em += skLamp(r) * 0.3 * night * (1.0 - smoothstep(2.0, 4.0 + fw.y, top));
      // City glow on the mass between lit windows.
      em += vec3(1.0, 0.68, 0.42) * wall * night * (0.012 + 0.04 * exp(-max(h, 0.0) / 14.0));
      col = col * (1.0 - 0.15 * night) + em;
    }
  }
  gl_FragColor = skOut(col);
  ${ENCODE}
}
`;

// ---------------------------------------------------------------- land
export const landVert = (shared: string) => /* glsl */ `
${shared}
${VERT_COMMON}
varying vec3 vWP;
varying vec3 vSun;
varying vec3 vAmb;
void main() {
  vec3 wp = position;
  vWP = wp;
  gl_Position = skClip(wp);
  skFog(wp);
  SkLight L = skLight();
  vSun = L.sun * max(dot(normal, srLightDir), 0.0);
  vAmb = L.sky;
}
`;

export const landFrag = (shared: string) => /* glsl */ `
${shared}
${FRAG_COMMON}
uniform sampler2D uSkNoise;
uniform sampler2D uSkMap;
uniform vec4 uSkRect;   // x0, z0, 1/w, 1/h
uniform vec4 uSkCore;
uniform vec3 uSkHide;   // x, z, radius inside which real ground is streamed
varying vec3 vWP;
varying vec3 vSun;
varying vec3 vAmb;
void main() {
  vec2 p = vWP.xz;
  vec2 dx = dFdx(p), dy = dFdy(p);
  vec4 m = texture2D(uSkMap, (p - uSkRect.xy) * uSkRect.zw);
  vec4 n1 = textureGrad(uSkNoise, p / 900.0, dx / 900.0, dy / 900.0);
  vec2 q = mat2(0.8, 0.6, -0.6, 0.8) * p;
  vec2 qx = mat2(0.8, 0.6, -0.6, 0.8) * dx, qy = mat2(0.8, 0.6, -0.6, 0.8) * dy;
  vec4 n2 = textureGrad(uSkNoise, q / 260.0, qx / 260.0, qy / 260.0);
  bool inner = p.x > uSkCore.x && p.x < uSkCore.z && p.y > uSkCore.y && p.y < uSkCore.w;
  if (inner && distance(p, uSkHide.xy) < uSkHide.z) discard;
  if (m.r + (n2.r - 0.5) * 0.25 < 0.5) discard;
  float fpx = max(length(dx), length(dy));
  // Canopy clumps and gaps.
  float tree = smoothstep(0.3, 0.7, m.g + (n1.r - 0.5) * 0.5 + (n2.g - 0.5) * 0.5);
  if (inner) tree *= 0.4;
  vec3 leaf = mix(vec3(0.035, 0.052, 0.02), vec3(0.075, 0.095, 0.035), n2.r) * (0.75 + 0.5 * n1.g);
  vec3 grass = mix(vec3(0.085, 0.10, 0.045), vec3(0.12, 0.105, 0.07), n1.b) * (0.85 + 0.3 * n2.g);
  // Parcels: roofs, yards and service roads on a staggered lattice.
  vec2 lat = mat2(0.906, 0.423, -0.423, 0.906) * p / vec2(40.0, 28.0);
  lat.x += skHash(vec2(floor(lat.y), 3.0)) * 7.0;
  vec2 ci = floor(lat), cf = fract(lat);
  float k = skHash(ci);
  float aa = clamp(fpx / 34.0, 0.02, 1.0);
  vec2 ef = abs(cf - 0.5) - vec2(0.22 + 0.22 * fract(k * 7.0), 0.2 + 0.2 * fract(k * 13.0));
  float parcel = 1.0 - smoothstep(-aa * 0.5, aa * 0.5, max(ef.x, ef.y));
  float blur = smoothstep(0.25, 1.0, fpx / 34.0);
  parcel = mix(parcel, 0.4, blur);
  vec3 roofc = k < 0.16 ? vec3(0.30, 0.14, 0.09) : k < 0.4 ? vec3(0.36, 0.35, 0.33) : k < 0.75 ? vec3(0.24, 0.24, 0.23) : vec3(0.15, 0.16, 0.17);
  roofc = mix(roofc, vec3(0.26, 0.235, 0.215), blur);
  vec3 yard = mix(vec3(0.12, 0.12, 0.11), vec3(0.07, 0.09, 0.04), n2.r);
  float urb = smoothstep(0.15, 0.8, m.b * 1.3 + (n1.g - 0.5) * 0.5);
  vec3 open = mix(grass, mix(yard, roofc, parcel), urb);
  vec3 alb = mix(open, leaf, tree);
  alb = mix(alb, vec3(0.10, 0.10, 0.10), smoothstep(0.4, 0.9, m.a) * 0.6);
  alb = mix(vec3(0.2, 0.19, 0.17), alb, smoothstep(0.5, 0.75, m.r));
  // Self shadowing between crowns and low roofs.
  float sh = (0.75 + 0.3 * n2.b) * mix(1.0, 0.7, tree);
  sh *= mix(1.0, mix(0.7, 1.0, parcel), urb * (1.0 - tree));
  vec3 col = alb * (vAmb * (0.75 + 0.3 * n2.g) + vSun * sh);
  float night = smoothstep(0.15, 0.7, srNight) * (inner ? 0.0 : 1.0);
  if (night > 0.0) {
    // Lit roads plus scattered lamps.
    vec3 lamp = vec3(1.0, 0.62, 0.32);
    float dens = (m.b * 0.8 + m.a) * (1.0 - tree * 0.85);
    vec4 sp = textureGrad(uSkNoise, p / 700.0, dx / 700.0, dy / 700.0);
    float dots = max(sp.a - 0.5, 0.0) * 2.0;
    float glint = smoothstep(0.75, 1.0, k) * parcel * urb;
    col += lamp * night * (dens * dots * 0.25 + m.a * 0.012 + mix(glint, 0.1 * urb, blur) * 0.04 * (1.0 - tree) + dens * 0.005);
  }
  gl_FragColor = skOut(col);
  ${ENCODE}
}
`;

// ---------------------------------------------------------------- tree masses
export const treeVert = (shared: string) => /* glsl */ `
${shared}
${VERT_COMMON}
attribute vec4 aC;
attribute vec4 aE;
attribute vec4 aS;
varying vec3 vLo;
varying vec3 vHi;
varying vec4 vTp;
void main() {
  vec2 dir = normalize(cameraPosition.xz - aC.xy), side = vec2(-dir.y, dir.x);
  float v = position.y * 0.5 + 0.5;
  vec2 o = side * position.x * aE.x;
  vec3 wp = vec3(aC.x + o.x, mix(aE.z, aE.w, v), aC.y + o.y);
  gl_Position = skClip(wp);
  skFog(wp);
  SkLight L = skLight();
  vec3 alb = mix(vec3(0.04, 0.062, 0.022), vec3(0.08, 0.10, 0.035), aS.w);
  float facing = clamp(dot(dir, normalize(srLightDir.xz + 1e-4)) * 0.5 + 0.5, 0.0, 1.0);
  vec3 amb = mix(L.bounce, L.sky, 0.7);
  vLo = alb * (amb * 0.55 + L.sun * 0.12 * facing);
  vHi = alb * (L.sky + L.sun * mix(0.3, 0.75, facing));
  vTp = vec4(position.x, v, aS.y * 50.0, aE.x * 2.0 / (aE.w - aE.z));
}
`;
export const treeFrag = /* glsl */ `
${FRAG_COMMON}
uniform sampler2D uSkNoise;
varying vec3 vLo;
varying vec3 vHi;
varying vec4 vTp;
void main() {
  vec2 uv = vec2(vTp.x * 0.5 * vTp.w, vTp.y);
  vec4 n = texture2D(uSkNoise, uv * 0.35 + vTp.z);
  // A row of overlapping crowns.
  float k = max(1.0, floor(vTp.w * 0.8 + 0.5));
  float x = (vTp.x * 0.5 + 0.5) * k, c = floor(x);
  float r = skHash(vec2(c, floor(vTp.z * 10.0)));
  float lx = (fract(x) - 0.5) * 2.0;
  float top = (0.62 + 0.33 * r) * (1.0 - 0.35 * lx * lx) * (1.0 - 0.5 * pow(abs(vTp.x), 4.0)) + (n.g - 0.5) * 0.3;
  if (vTp.y > top) discard;
  float lit = smoothstep(0.1, 1.0, vTp.y / max(top, 0.05)) * (0.5 + n.r);
  gl_FragColor = skOut(mix(vLo, vHi, clamp(lit, 0.0, 1.3)));
  ${ENCODE}
}
`;

// ---------------------------------------------------------------- lights
export const glowVert = (shared: string) => /* glsl */ `
${shared}
${VERT_COMMON}
${lightColor}
attribute vec4 aL;  // x, y, z, kind
attribute vec3 aP;  // power, seed, pull toward the eye
uniform float uSkMinPx;
varying vec3 vGlow;
varying vec2 vQ;
void main() {
  vec3 toEye = cameraPosition - aL.xyz;
  float dist = length(toEye);
  vec3 wp = aL.xyz + toEye / dist * aP.z;
  float kind = aL.w, seed = aP.y, on = smoothstep(0.1 + seed * 0.3, 0.4 + seed * 0.35, srNight);
  vec3 c; float size;
  if (kind < 0.5) { c = skLamp(0.55 + 0.45 * fract(seed * 9.1)) * 1.0; size = 5.0; }
  else if (kind < 1.5) {
    float pulse = seed < 0.5 ? 1.0 : 0.25 + 0.75 * smoothstep(0.2, 0.5, fract(srTime * 0.5 + seed));
    c = vec3(1.0, 0.02, 0.01) * 2.2 * pulse; size = 3.0;
  } else if (kind < 2.5) { c = vec3(1.0, 0.7, 0.4) * 1.8; size = 12.0; }
  else { c = skLamp(fract(seed * 5.3)) * 0.3; size = 5.0; }
  vec4 clip = skClip(wp);
  // Keep a minimum footprint and trade the excess area for brightness.
  float px = size * projectionMatrix[1][1] * 0.5 * srViewport.y / max(clip.w, 1.0);
  float minPx = uSkMinPx * (kind > 0.5 && kind < 1.5 ? 1.5 : 1.0);
  float drawn = max(px, minPx);
  float energy = mix(px * px / (drawn * drawn), 1.0, kind < 0.5 || kind > 2.5 ? 0.3 : 0.65);
  skFog(wp);
  // Point sources punch through haze further than surfaces do.
  vec3 T = pow(clamp(vSkFogT, 0.0, 1.0), vec3(0.6)) * (1.0 - smoothstep(uSkFar * 0.8, uSkFar * 1.05, dist));
  float near = kind < 0.5 || kind > 2.5 ? smoothstep(300.0, 900.0, dist) : 1.0;
  vGlow = c * aP.x * energy * on * near * T;
  vQ = position.xy;
  clip.xy += position.xy * drawn * srViewport.zw * clip.w;
  gl_Position = on * energy * aP.x > 1e-4 ? clip : vec4(2.0, 2.0, 2.0, 1.0);
}
`;
export const glowFrag = /* glsl */ `
varying vec3 vGlow;
varying vec2 vQ;
void main() {
  float r = max(1.0 - dot(vQ, vQ), 0.0);
  gl_FragColor = vec4(vGlow * r * r * 2.5, 0.0);
  ${ENCODE}
}
`;

/** Shared with the authored far towers in `sky/farside-a`. */
export const SK_COMMON = { vert: VERT_COMMON, frag: FRAG_COMMON, encode: ENCODE };
