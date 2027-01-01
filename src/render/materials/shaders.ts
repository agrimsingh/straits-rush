import { inject, type CompileParams } from '../lighting/shared/shader';
import { glslInternal as glsl } from './glsl';

export type UvMode = 'world' | 'mesh' | 'triplanar' | 'object';
export type GlassKind = 'curtain' | 'window' | 'plain' | 'clear';
/** Shader variant. Each carries only the weathering code its surfaces use. */
export type Family = 'base' | 'laid' | 'wall' | 'wallLaid' | 'road' | 'grass' | 'prop';

const VERT_MODEL = /* glsl */ `
mat4 srmModel = modelMatrix;
#ifdef USE_BATCHING
srmModel = srmModel * batchingMatrix;
#endif
#ifdef USE_INSTANCING
srmModel = srmModel * instanceMatrix;
#endif
`;

const RECT_VERT_PARS = 'attribute vec4 srmRect; attribute vec4 srmAxis; varying vec4 vSrmRect; flat varying vec2 vSrmSeed;\nflat varying vec4 vSrmFace;\nfloat srmSeedOf(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }\n';
// vSrmRect: (x, y, W, H) metres. Walls: y up. Floors: y along the long side.
// vSrmFace: world direction of +y (xyz) and rectangle fill.
// vSrmSeed: per-face and per-neighbourhood seeds.
const RECT_VERT = /* glsl */ `{
${VERT_MODEL}
vSrmRect = vec4(0.0); vSrmFace = vec4(0.0); vSrmSeed = vec2(0.0);
if (srmRect.z > 0.0 && dot(normal, normal) > 0.1) {
  mat3 M = mat3(srmModel);
  vec3 n = normalize(normal), a = srmAxis.xyz, b = cross(n, a);
  vec3 wa = M * a, wb = M * b;
  vec2 sc = vec2(length(wa), length(wb));
  wa /= sc.x; wb /= sc.y;
  vec3 wn = normalize(cross(wa, wb));
  vec4 r = srmRect * sc.xyxy;
  vec3 wp = (srmModel * vec4(transformed, 1.0)).xyz;
  vec3 ctr = wp + wa * (r.z * 0.5 - r.x) + wb * (r.w * 0.5 - r.y);
  bool keep = abs(wn.y) < 0.7 ? abs(wb.y) >= abs(wa.y) : r.w >= r.z;
  if (!keep) { r = r.yxwz; vec3 t = wa; wa = wb; wb = t; }
  float s = abs(wn.y) < 0.7 ? wb.y : (abs(wb.z) > abs(wb.x) ? wb.z : wb.x);
  if (s < 0.0) { r.y = r.w - r.y; wb = -wb; r.x = r.z - r.x; }
  // keep x to the right of the viewer so windows and rooms are not mirrored
  if (abs(wn.y) < 0.7 && dot(wa, cross(vec3(0, 1, 0), wn)) < 0.0) r.x = r.z - r.x;
  vSrmRect = r;
  vSrmFace = vec4(wb, srmAxis.w);
  vec2 c = floor(ctr.xz * 0.5 + 0.25) + floor(ctr.y * 0.25);
  vSrmSeed.x = srmSeedOf(mod(c, 997.0) + 3.0);
  vec2 g = floor(ctr.xz / 23.0 + 0.37);
  vSrmSeed.y = srmSeedOf(mod(g, 997.0) + 71.0);
}
}`;
const RECT_FRAG_PARS = 'varying vec4 vSrmRect; flat varying vec2 vSrmSeed; flat varying vec4 vSrmFace;\n';

const OBJ_VERT_PARS = 'varying vec3 vSrmOP; varying vec3 vSrmON; flat varying vec3 vSrmOX; flat varying vec3 vSrmOY;\n';
const OBJ_VERT = /* glsl */ `{
${VERT_MODEL}
vec3 c0 = srmModel[0].xyz, c1 = srmModel[1].xyz, c2 = srmModel[2].xyz;
vec3 sc = max(vec3(length(c0), length(c1), length(c2)), vec3(1e-5));
vSrmOP = transformed * sc;
vSrmON = objectNormal / sc;
vSrmOX = c0 / sc.x; vSrmOY = c1 / sc.y;
}`;
const OBJ_FRAG_PARS = 'varying vec3 vSrmOP; varying vec3 vSrmON; flat varying vec3 vSrmOX; flat varying vec3 vSrmOY;\n';

const FRAME = /* glsl */ `
uniform vec4 srmA; // inverse tile size, normal strength, macro, streaks
uniform vec4 srmB; // texture mean roughness, stochastic, wet mask, porosity
uniform vec4 srmC; // 1 / texture mean albedo, puddle mask
uniform vec4 srmD; // night override (<0 none), desaturation, ground y, family param
uniform vec4 srmL; // lattice cols, rows, bond, tone variation
uniform float srmQ; // quality 0..3
#ifdef SRM_MESH
varying vec2 srmUv;
void srmFrame(vec3 P, vec3 N, out vec3 T, out vec3 B, out vec2 m) {
  vec3 dp1 = dFdx(P), dp2 = dFdy(P);
  vec2 d1 = dFdx(srmUv), d2 = dFdy(srmUv);
  float det = d1.x * d2.y - d2.x * d1.y;
  if (abs(det) < 1e-14) { // no usable uvs: fall back to a world projection
    T = abs(N.y) > 0.7 ? vec3(1, 0, 0) : normalize(vec3(N.z, 0.0, -N.x));
    T = normalize(T - N * dot(N, T)); B = cross(N, T);
    m = vec2(dot(P, T), dot(P, B));
    return;
  }
  m = srmUv;
  float s = sign(det);
  T = normalize((dp1 * d2.y - dp2 * d1.y) * s);
  B = normalize((dp2 * d1.x - dp1 * d2.x) * s);
}
#else
void srmFrame(vec3 P, vec3 N, out vec3 T, out vec3 B, out vec2 m) {
  // Floors use XZ. Flat walls and pitched roofs get a frame aligned to the face, so any bearing keeps true scale.
  // Curved surfaces fall back to the dominant axis, because a rotating frame is unstable far from the origin.
  vec3 dn = abs(dFdx(N)) + abs(dFdy(N));
  vec3 an = abs(N); float dp = length(abs(dFdx(P)) + abs(dFdy(P))) + 1e-6;
  vec3 A = N;
  if (length(dn) > max(4e-4, dp * 0.02)) {
    A = an.y > 0.7 ? vec3(0, sign(N.y), 0) : an.x > an.z ? vec3(sign(N.x), 0, 0) : vec3(0, 0, sign(N.z));
  }
  T = abs(A.y) > 0.94 ? vec3(A.y > 0.0 ? 1.0 : -1.0, 0.0, 0.0) : normalize(vec3(A.z, 0.0, -A.x));
  B = cross(A, T);
  m = vec2(dot(P, T), dot(P, B));
}
#endif
`;

const HEAD = /* glsl */ `
mat3 srmV2W = transpose(mat3(viewMatrix));
vec3 srmP = srmV2W * (-vViewPosition - viewMatrix[3].xyz);
vec3 srmN = normalize(srmV2W * normal);
`;

// Surroundings reflected by glossy surfaces: sky gradient and a loose skyline.
const ENV_PARS = /* glsl */ `
// Returns rgb of an implied skyline and its coverage in a. R world reflection, lvl ambient radiance, sun incident.
// One row of implied neighbouring buildings.
vec4 srmRow(vec3 R, vec3 lvl, vec3 sun, float rough, float reach, float sectors, float seed) {
  float az = atan(R.z, R.x + 1e-6) / 6.2831853 * sectors + 100.0;
  float id = floor(az), f = az - id;
  vec3 h = srmHash32(vec2(id, seed));
  float top = reach * mix(0.2, 1.0, h.x * h.x) * step(0.12, h.z);
  float el = R.y / max(length(R.xz), 0.2);
  float blur = 0.006 + rough * rough * 1.2, hb = 0.02 + rough * 1.5;
  float edge = smoothstep(0.0, hb, f - 0.04) * smoothstep(0.0, hb, 0.97 - f);
  float cov = (1.0 - smoothstep(top - blur, top + blur, el)) * edge * step(0.001, top);
  cov = mix(cov, 1.0, 1.0 - smoothstep(-0.02 - blur, 0.03, el));
  float cornerA = f < 0.25 + 0.5 * h.y ? 1.0 : 0.0;
  float facing = clamp(0.5 - 0.6 * dot(normalize(R.xz + 1e-5), normalize(srSunDir.xz + 1e-5)) + (cornerA - 0.5), 0.0, 1.0);
  bool glassy = h.z > 0.55;
  vec3 body = glassy ? vec3(0.07, 0.085, 0.1) : vec3(0.2, 0.19, 0.175) * mix(0.7, 1.3, h.y);
  float detail = 1.0 - smoothstep(0.02, 0.12, rough);
  float fl = fract(el * 28.0 + h.x), cl = fract(az * 10.0);
  float win = step(0.4, fl) * step(0.25, cl);
  body *= mix(1.0, glassy ? 0.8 + 0.5 * win : mix(1.15, 0.55, win), detail * 0.7);
  vec3 c = body * (lvl * 1.4 + sun * (0.08 + 0.3 * facing));
  if (glassy) c += lvl * 0.15 * smoothstep(0.0, 0.5, el);
  if (srNight > 0.0) {
    float rows = step(0.6, srmHash12(vec2(id, floor(el * 28.0))));
    c += vec3(0.016, 0.011, 0.006) * srNight * mix(0.12, win * rows * step(0.5, srmHash12(floor(vec2(az * 10.0, el * 28.0)))), detail);
  }
  return vec4(c, cov);
}
vec4 srmSkyline(vec3 R, vec3 lvl, vec3 sun, float rough, float reach) {
  vec4 a = srmRow(R, lvl, sun, rough, reach * 1.5, 19.0, 7.0);
  vec4 b = srmRow(R, lvl, sun, rough, reach * 0.7, 31.0, 19.0);
  float cov = max(a.a, b.a) * (1.0 - smoothstep(0.18, 0.5, rough));
  return vec4(mix(mix(a.rgb, lvl, 0.25), b.rgb, b.a), cov);
}
vec3 srmLevel() {
#ifdef USE_ENVMAP
  return getIBLIrradiance(mat3(viewMatrix) * vec3(0, 1, 0)) * RECIPROCAL_PI;
#else
  vec3 up = mat3(viewMatrix) * vec3(0, 1, 0);
  return getIndirectLightRadiance(up, up, 1.0);
#endif
}
// ambient luminance-matched environment. reach = height of implied buildings.
vec3 srmReflect(vec3 base, vec3 R, float rough, float reach, float cover) {
  if (srIndoor > 0.5) return base;
  vec3 lvl = srmLevel();
#if NUM_DIR_LIGHTS > 0
  vec3 sun = directionalLights[0].color * (1.0 - srNight);
#else
  vec3 sun = srLightColor * srLightIntensity * (1.0 - srNight);
#endif
  vec3 c = base;
#ifndef USE_ENVMAP
  float w = 0.03 + rough * 0.5;
  vec3 sky = lvl * mix(vec3(1.45, 1.35, 1.25), vec3(0.85, 0.95, 1.15), smoothstep(0.0, 0.7, R.y));
  vec3 gnd = (lvl + sun * 0.15) * vec3(0.32, 0.30, 0.28);
  sky = mix(sky, vec3(dot(sky, vec3(0.33, 0.5, 0.17))) * 0.5, srNight * 0.8);
  c = mix(mix(gnd, sky, smoothstep(-w, w, R.y)), base, smoothstep(0.5, 0.9, rough));
#endif
  if (cover > 0.0 && rough < 0.6) {
    vec4 s = srmSkyline(R, lvl, sun, rough, reach);
    c = mix(c, s.rgb, s.a * cover);
  }
  return c;
}
`;

function reflectCode(strength: string, reach: string, cover: string) {
  return /* glsl */ `
#if defined(RE_IndirectSpecular) && !defined(SR_LOCAL_ENV)
{ float k = ${strength};
  if (k > 0.0) radiance = mix(radiance, srmReflect(radiance, transpose(mat3(viewMatrix)) * reflect(-geometryViewDir, geometryNormal), material.roughness, ${reach}, ${cover}), k); }
#endif`;
}

const SURFACE_PARS = /* glsl */ `
uniform sampler2D srmAlbedo, srmNormal, srmData;
struct SrmSample { vec3 a; vec2 n; vec3 d; };
SrmSample srmTap(vec2 uv, vec2 gx, vec2 gy) {
  SrmSample s;
  s.a = textureGrad(srmAlbedo, uv, gx, gy).rgb;
  s.n = textureGrad(srmNormal, uv, gx, gy).xy * 2.0 - 1.0;
  s.d = textureGrad(srmData, uv, gx, gy).rgb;
  return s;
}
// Distant samples take a shorter footprint trade: fewer anisotropic taps where detail is sub-pixel.
void srmLod(inout vec2 gx, inout vec2 gy) {
  float lx = length(gx), ly = length(gy);
  float mn = mix(0.34, 0.25, step(1.5, srmQ)) * max(lx, ly);
  if (lx < mn) gx *= mn / max(lx, 1e-9);
  if (ly < mn) gy *= mn / max(ly, 1e-9);
}
// srmB.y: 0 plain, 1 offset and rotate, 2 offset only (keeps formwork lines level).
SrmSample srmTapK(float k, vec2 uv, vec2 gx, vec2 gy) {
  vec2 h = srmHash22(vec2(k + 3.0, 17.0));
  float i = srmB.y > 1.5 ? 0.0 : floor(h.x * 3.999);
  vec2 r = i < 0.5 ? vec2(1, 0) : i < 1.5 ? vec2(0, 1) : i < 2.5 ? vec2(-1, 0) : vec2(0, -1);
  mat2 R = mat2(r.x, r.y, -r.y, r.x);
  SrmSample s = srmTap(R * uv + h * 7.31, R * gx, R * gy);
  s.n = transpose(R) * s.n;
  return s;
}
SrmSample srmStochastic(vec2 uv, vec2 gx, vec2 gy) {
  float k = srmNoise(mat2(0.83, 0.55, -0.55, 0.83) * uv * 1.1 + 3.3) * 6.0 + srmNoise(uv * 3.7) * 0.6;
  float i = floor(k), f = fract(k);
  if (f < 0.42) return srmTapK(i, uv, gx, gy);
  if (f > 0.58) return srmTapK(i + 1.0, uv, gx, gy);
  SrmSample x = srmTapK(i, uv, gx, gy), y = srmTapK(i + 1.0, uv, gx, gy);
  float t = (f - 0.42) * 6.25;
  t = clamp(t + (y.d.b - x.d.b) * (1.0 - abs(2.0 * t - 1.0)), 0.0, 1.0);
  SrmSample s; s.a = mix(x.a, y.a, t); s.n = mix(x.n, y.n, t); s.d = mix(x.d, y.d, t);
  return s;
}
#ifdef SRM_LAID
// Re-deal masonry units, slabs or boards from anywhere in the tile.
SrmSample srmLaid(vec2 uv, vec2 gx, vec2 gy) {
  vec2 dim = srmL.xy;
  vec2 g = uv * dim;
  bool boardsV = dim.y < 1.5; // continuous vertical boards
  bool boardsH = dim.x < 1.5;
  float row = floor(g.y), fy = g.y - row;
  // Long boards get staggered butt joints.
  float shift = boardsH ? srmHash12(vec2(mod(row, 509.0), 3.0)) * srmD.w : fract(row * srmL.z);
  float u = g.x - shift, col = floor(u), fx = u - col;
  vec2 id = mod(vec2(col, boardsV ? 0.0 : row), 499.0);
  vec3 h = srmHash32(id + 0.5);
  float foot = max(length(gx * dim), length(gy * dim));
  if (foot > 0.6 || srmQ < 0.5) return srmTap(uv, gx, gy);
  vec2 src = floor(h.xy * dim * 0.999);
  vec2 fl = vec2(h.z < 0.5 ? -1.0 : 1.0, (fract(h.z * 7.0) < 0.5 && !boardsV && srmL.w >= 0.0) ? -1.0 : 1.0);
  vec2 f = vec2(fx, fy);
  f = mix(f, 1.0 - f, step(fl, vec2(0.0)));
  vec2 tuv = (src + f + vec2(fract(src.y * srmL.z), 0.0)) / dim;
  SrmSample s = srmTap(tuv, gx * fl, gy * fl);
  s.n *= fl;
  float amt = abs(srmL.w) * (1.0 - smoothstep(0.25, 0.6, foot));
  float v = (fract(h.z * 13.7 + h.x) - 0.5) * 2.0, w = (fract(h.y * 29.3) - 0.5);
  s.a *= (1.0 + v * amt) * vec3(1.0 + w * amt * 0.5, 1.0, 1.0 - w * amt * 0.5);
  if (foot > 0.3) { // ease back to the plain layout before units go sub-pixel
    SrmSample p = srmTap(uv, gx, gy); float t = (foot - 0.3) / 0.3;
    s.a = mix(s.a, p.a, t); s.n = mix(s.n, p.n, t); s.d = mix(s.d, p.d, t);
  }
  return s;
}
#endif
SrmSample srmSample(vec2 uv, vec2 gx, vec2 gy) {
  srmLod(gx, gy);
#ifdef SRM_LAID
  return srmLaid(uv, gx, gy);
#else
  if (srmB.y < 0.5 || srmQ < 0.5 || max(dot(gx, gx), dot(gy, gy)) > 0.04) return srmTap(uv, gx, gy);
  return srmStochastic(uv, gx, gy);
#endif
}
float srmBox(vec2 p, vec2 hs, float aa) { vec2 d = abs(p) - hs; float o = max(d.x, d.y); return 1.0 - smoothstep(-aa, aa, o); }
`;

const TRI = /* glsl */ `
#ifdef SRM_OBJ
  vec3 OZ = cross(vSrmOX, vSrmOY);
  mat3 o2w = mat3(vSrmOX, vSrmOY, OZ);
  vec3 oN = dot(vSrmON, vSrmON) > 1e-12 ? normalize(vSrmON) : srmN * o2w, oP = vSrmOP;
  oN *= dot(o2w * oN, srmN) < 0.0 ? -1.0 : 1.0;
  vec3 ox = dFdx(oP) * srmA.x, oy = dFdy(oP) * srmA.x;
#else
  mat3 o2w = mat3(1.0);
  vec3 oN = srmN, oP = srmP, ox = dpx * srmA.x, oy = dpy * srmA.x;
#endif
  vec3 w = abs(oN);
  if (srmQ < 0.5) w = vec3(w.x >= w.y && w.x >= w.z ? 1.0 : 0.0, w.y > w.x && w.y >= w.z ? 1.0 : 0.0, w.z > w.x && w.z > w.y ? 1.0 : 0.0);
  w *= w; w *= w; w *= w; w /= w.x + w.y + w.z;
  w = max(w - 0.08, 0.0); w /= w.x + w.y + w.z;
  s.a = vec3(0.0); s.d = vec3(0.0); s.n = vec2(0.0);
  vec3 pert = vec3(0.0), q = oP * srmA.x;
  SrmSample t;
  if (w.x > 0.0) { t = srmSample(q.zy, ox.zy, oy.zy); s.a += t.a * w.x; s.d += t.d * w.x; pert += vec3(0.0, t.n.y, t.n.x) * w.x; }
  if (w.y > 0.0) { t = srmSample(q.xz, ox.xz, oy.xz); s.a += t.a * w.y; s.d += t.d * w.y; pert += vec3(t.n.x, 0.0, t.n.y) * w.y; }
  if (w.z > 0.0) { t = srmSample(q.xy, ox.xy, oy.xy); s.a += t.a * w.z; s.d += t.d * w.z; pert += vec3(t.n.x, t.n.y, 0.0) * w.z; }
  wn = normalize(srmN + o2w * pert * srmA.y);
  vec2 mm = w.y > 0.5 ? oP.xz : vec2(oP.x + oP.z, oP.y);
  vec2 wm = vec2(dot(srmP.xz, srmT.xz), srmP.y);
`;

const PLANAR = /* glsl */ `
  vec2 uv = srmM * srmA.x;
#ifdef SRM_MESH
  vec2 gx = dFdx(uv), gy = dFdy(uv);
  vec2 mm = abs(srmN.y) > 0.7 ? srmP.xz : vec2(srmP.x - srmP.z, srmP.y);
  vec2 wm = vec2(srmP.x - srmP.z, srmP.y);
#else
  vec2 gx = vec2(dot(dpx, srmT), dot(dpx, srmBt)) * srmA.x;
  vec2 gy = vec2(dot(dpy, srmT), dot(dpy, srmBt)) * srmA.x;
  vec2 mm = srmM, wm = vec2(srmM.x, srmP.y);
#endif
  s = srmSample(uv, gx, gy);
  vec2 nt = s.n * srmA.y;
  wn = normalize(srmT * nt.x + srmBt * nt.y + srmN * sqrt(max(1.0 - dot(nt, nt), 0.05)));
`;

const MACRO = /* glsl */ `
  if (ms > 0.0) {
    float mA = srmNoise(mat2(0.8, 0.6, -0.6, 0.8) * mm * 0.06);
    float mB = srmNoise(mat2(0.28, -0.96, 0.96, 0.28) * mm * 0.41 + 19.0);
    alb *= 1.0 + ((mA - 0.5) * 0.2 + (mB - 0.5) * 0.1) * ms;
    rough += (mB - 0.5) * 0.08 * ms;
  }`;

const WALL = /* glsl */ `

  if (ms > 0.0) {
    float mA = srmNoise(mat2(0.8, 0.6, -0.6, 0.8) * mm * 0.11);
    alb *= 1.0 + (mA - 0.5) * 0.1 * ms;
    float st = srmA.w * min(ms, 2.0);
    float side = 1.0 - smoothstep(0.3, 0.6, abs(srmN.y));
    float aa = length(dpx) + length(dpy);
    float near = 1.0 - smoothstep(0.04, 0.25, aa);
    if (st > 0.0 && side > 0.0) {
      float streak = 0.0, damp = 0.0;
      float above = -1.0;
      bool face = vSrmRect.z > 0.4;
      float off = vSrmSeed.x * 97.0;
      if (face) {
        float below = vSrmRect.w - vSrmRect.y, bottom = srmP.y - vSrmRect.y;
        above = abs(bottom - srmD.z) < 1.2 ? max(vSrmRect.y - max(srmD.z - bottom, 0.0), 0.0) : -1.0;
        // Runoff from the top edge of this face, in irregular clusters.
        if (below < 3.0 && vSrmRect.w > 1.0) {
          float x = vSrmRect.x + off;
          float thr = mix(0.55, 0.4, clamp((ms - 0.5) / 0.8, 0.0, 1.0));
          float cl = smoothstep(thr, thr + 0.3, srmNoise(vec2(x * 0.6, off)));
          if (cl > 0.0) {
            float xw = x + (srmNoise(vec2(x * 2.0, below * 1.5)) - 0.5) * 0.12;
            float len = 0.3 + 2.4 * pow(srmNoise(vec2(xw * 2.2, off + 9.0)), 1.5);
            float cols = srmNoise(vec2(xw * 5.0, below * 0.8 + off)) * 0.6 + srmNoise(vec2(xw * 13.0, below * 1.6)) * 0.4;
            float fall = 1.0 - smoothstep(0.0, len, below);
            streak = cl * fall * mix(0.45, 0.15 + 0.9 * smoothstep(0.35, 0.9, cols + fall * 0.2), near);
            // keep clear of the face ends
            streak *= smoothstep(0.0, 0.3, min(vSrmRect.x, vSrmRect.z - vSrmRect.x));
          }
        }
      } else {
        above = srmP.y - srmD.z;
        if (above < -0.3) above = -1.0;
        streak = mix(0.03, srmRainStreaks(wm), 0.3 + 0.7 * near) * 0.8;
      }
      // Aged render also gathers faint runoff at storey intervals.
      if (srmA.w > 0.8 && near > 0.0) streak = max(streak, srmRainStreaks(wm + off) * 0.4 * near);
      if (above >= 0.0 && above < 1.4) {
        float e = 0.25 + 0.6 * srmNoise(vec2(wm.x * 1.3 + off, 1.0)) + 0.15 * srmNoise(vec2(wm.x * 9.0, above * 5.0));
        damp = (1.0 - smoothstep(e * 0.3, e + 0.3, above)) * smoothstep(-0.05, 0.0, above);
      }
      float k = clamp(st, 0.0, 1.6) * side;
      alb *= mix(vec3(1.0), vec3(0.58, 0.57, 0.53), clamp(streak * k * 0.8, 0.0, 0.7));
      alb *= mix(vec3(1.0), vec3(0.60, 0.60, 0.52), clamp(damp * (0.35 + 0.55 * k) * side * min(ms, 1.0), 0.0, 0.85));
      rough += (damp * -0.08 + streak * 0.05) * k;
    }
    if (srmN.y < -0.6) alb *= 0.97;
  }`;

// srmD.w: 0 asphalt, 1 worn asphalt, 2 road paint. srmL.x: lane width override.
const ROAD = /* glsl */ `
  float up = smoothstep(0.85, 0.95, srmN.y);
  float aa = sqrt(length(dpx) * length(dpy)) + 0.002;
  float near = 1.0 - smoothstep(0.03, 0.3, aa);
  float worn = srmD.w;
  if (ms > 0.0 && up > 0.0) {
    float k = min(ms, 2.0) * up;
    if (worn > 1.5) {
      // Scuffed thermoplastic: chipped over stone tops, greyed along the strip.
      vec2 p = srmP.xz;
      float along = srmNoise(p * 0.35 + 5.0) * 0.6 + srmNoise(p * 2.3) * 0.4;
      float chip = smoothstep(0.62, 0.75, hgt * 0.8 + along * 0.75 - 0.25);
      chip = mix((0.08 + 0.25 * smoothstep(0.4, 0.8, along)), chip, near);
      alb *= 0.9 + 0.12 * along;
      alb = mix(alb, vec3(0.13, 0.13, 0.125), chip * 0.75 * min(k, 1.3));
      rough += chip * 0.2;
    } else {
      // Lane frame: c.x across, c.y along.
      vec2 c = srmP.xz; float lanes = 0.0, lw = srmL.x > 0.0 ? srmL.x : 3.6, width = 0.0, sd = 0.0;
      bool frame = false;
#ifdef SRM_MESH
      if (srmL.x > 0.0) { c = srmUv; frame = true; lanes = 1.0; width = 1e4; }
#else
      if (vSrmRect.z > 2.4 && vSrmFace.w > 0.7 && vSrmRect.w > vSrmRect.z * 1.3) {
        c = vSrmRect.xy; width = vSrmRect.z; frame = true; sd = vSrmSeed.x * 311.0;
        lanes = max(1.0, floor(width / lw + 0.5)); lw = width / lanes; c.y += sd;
      }
#endif
      float wear = k * (1.0 + worn * 0.6);
      float nLong = srmNoise(vec2(c.x * 0.5 + 3.0, c.y * 0.06));
      float nMid = srmNoise(vec2(c.x * 2.1, c.y * 0.45 + 17.0));
      float tone = 1.0 + (srmNoise(c * vec2(0.05, 0.025) + 40.0) - 0.5) * 0.16 * k;
      if (frame) {
        float x = c.x;
        float lane = floor(x / lw), lx = x - (lane + 0.5) * lw;
        float lh = srmHash12(vec2(lane + 50.0, floor(sd)));
        float drift = (srmNoise(vec2(c.y * 0.05, lane * 3.1)) - 0.5) * 0.3;
        lx -= drift;
        // wheel tracks, polished and slightly lighter or rubber-darkened by section
        float tr = abs(abs(lx) - 0.85);
        float track = (1.0 - smoothstep(0.05, 0.5, tr + (nMid - 0.5) * 0.15));
        float oil = (1.0 - smoothstep(0.0, 0.5, abs(lx) + (nMid - 0.5) * 0.25));
        float drips = near > 0.0 ? mix(0.1, smoothstep(0.7, 0.9, srmNoise(c * vec2(11.0, 7.0))), near) : 0.1;
        float sec = smoothstep(0.25, 0.85, nLong * 0.75 + lh * 0.4);
        tone *= 1.0 + track * (0.06 + 0.08 * sec) * wear;
        tone *= 1.0 - oil * min(0.45, (0.05 + 0.12 * sec + drips * 0.12) * wear);
        rough += (-0.1 * track - 0.05 * oil) * min(wear, 1.2);
        wn = normalize(mix(wn, srmN, track * 0.35));
        // paver seam on lane lines and dust toward the kerb
        float seam = 1.0 - smoothstep(0.0, 0.05 + aa, abs(abs(lx + drift) - lw * 0.5 - 0.0));
        tone *= 1.0 - seam * 0.18 * min(1.0, 0.06 / aa) * min(k, 1.2);
        srmWetC = vec3(c, track);
        float edge = min(x, width - x);
        tone *= 1.0 + (1.0 - smoothstep(0.1, 0.9, edge + nMid * 0.3)) * 0.12 * k;
      } else {
        // Unknown orientation: broad uneven wear only.
        float o = srmNoise(c * 0.7);
        tone *= 1.0 + (o - 0.5) * 0.12 * wear;
        rough += (o - 0.5) * 0.1;
      }
      // Resurfaced stretches and saw-cut repair patches.
      vec2 cellSz = frame ? vec2(lw, 19.0) : vec2(9.0, 11.0);
      vec2 cc = c / cellSz;
      if (!frame) cc.x += floor(cc.y) * 0.37;
      vec2 ci = floor(cc), cf = (cc - ci) * cellSz;
      vec3 h = srmHash32(mod(ci, 503.0) + 11.0);
      float chance = mix(0.3, 0.5, worn);
      if (h.x < chance) {
        bool slab = h.y > 0.75;
        vec2 hs = slab ? cellSz * vec2(0.62, 0.2 + 0.2 * h.z) : vec2(0.4 + 0.9 * fract(h.y * 7.0), 0.5 + 2.0 * h.z * h.z + 0.3);
        hs = min(hs, cellSz * (slab ? vec2(0.5, 0.4) : vec2(0.45, 0.4)));
        vec2 ctr = hs + fract(h.yz * 13.1) * (cellSz - 2.0 * hs);
        vec2 d = cf - ctr + (nMid - 0.5) * 0.04;
        float inside = srmBox(d, hs, aa);
        float rim = inside - srmBox(d, hs - 0.045, aa);
        float fresh = fract(h.z * 5.3 + h.x * 3.1) < 0.7 ? mix(0.8, 0.9, slab ? 1.0 : 0.0) : 1.1;
        tone *= mix(1.0, fresh, inside * min(k, 1.2));
        tone *= 1.0 - rim * 0.35 * min(1.0, 0.08 / aa) * min(k, 1.0);
        rough += (fresh < 1.0 ? -0.06 : 0.03) * inside - rim * 0.2 * near;
      }
      alb *= max(tone, 0.3);
    }
  }`;

const GRASS = /* glsl */ `
  if (ms > 0.0) {
    vec2 p = mm;
    float foot = max(length(dpx), length(dpy));
    float mid = 1.0 - smoothstep(0.08, 0.5, foot);
    float broad = srmNoise(mat2(0.8, 0.6, -0.6, 0.8) * p * 0.07);
    float tuft = srmNoise(mat2(0.28, -0.96, 0.96, 0.28) * p * 0.8 + 7.0);
    float clump = mid > 0.0 ? mix(0.5, srmNoise(mat2(0.6, 0.8, -0.8, 0.6) * p * 3.3 + 3.0) * 0.65 + srmNoise(p * 8.1) * 0.35, mid) : 0.5;
    float dry = smoothstep(0.45, 0.85, broad * 0.6 + tuft * 0.4);
    float lush = smoothstep(0.5, 0.2, tuft * 0.6 + broad * 0.4);
    vec3 g = alb * (0.84 + 0.32 * tuft) * (0.7 + 0.6 * clump);
    g *= mix(vec3(1.0), vec3(1.3, 1.1, 0.85), dry * 0.7);
    g *= mix(vec3(1.0), vec3(0.82, 0.95, 0.9), lush);
    // tropical lawns wear through to soil in small patches
    float bare = smoothstep(0.77, 0.84, tuft * 0.45 + broad * 0.4 + clump * 0.25 + (0.5 - hgt) * 0.15);
    g = mix(g, vec3(0.16, 0.11, 0.07) * (0.7 + 0.6 * hgt), bare * 0.75);
    alb = mix(alb, g, min(ms, 1.5) / 1.3);
    rough = mix(rough, 0.75 + 0.2 * clump, 0.5);
  }`;

const PROP = /* glsl */ `
  rough = roughnessFactor + (s.d.g - srmB.x) * clamp(roughnessFactor / srmB.x, 0.3, 1.2);
#ifdef SRM_OBJ
  if (srmD.w > 0.0) {
    // Stretch the highlight across the brushing direction.
    vec3 across = normalize(cross(abs(oN.x) > abs(oN.z) && abs(oN.x) > abs(oN.y) ? OZ : vSrmOX, wn) + 1e-5);
    vec3 V = normalize(srmV2W * vViewPosition);
    vec3 an = cross(cross(across, V), across);
    vec3 bent = normalize(mix(wn, an, srmD.w * smoothstep(0.1, 0.35, roughnessFactor) * metalnessFactor));
    srmBent = bent;
  }
#endif`;

const WET = /* glsl */ `
  {
    // Self-contained wet look; the masks are cleared so the weather hook does not apply it twice.
    vec2 pm = srmWetC.xy * vec2(1.5, 0.55);
    float pn = srmNoise(pm * 0.5) * 0.6 + srmNoise(pm * 1.9 + 4.0) * 0.28 + srmNoise(pm * 6.1) * 0.12;
    float pud = smoothstep(0.6, 0.72, pn + srmWetC.z * 0.07 + (0.5 - hgt) * 0.08) * smoothstep(0.8, 0.95, srmN.y);
    alb *= mix(0.5, 0.44, pud);
    rough = mix(clamp(rough * 0.36 - (0.5 - hgt) * 0.25 + (0.5 - pn) * 0.6, 0.16, 0.5), 0.07, pud);
    wn = normalize(mix(wn, srmN, 0.45 + 0.55 * pud));
    srmAO = mix(srmAO, 1.0, pud * 0.7);
    srWetMask = 0.0; srPuddleMask = 0.0;
  }`;

export function usesRects(f: Family | GlassKind, mode: UvMode) {
  return mode === 'world' && (f === 'wall' || f === 'wallLaid' || f === 'road' || f === 'curtain' || f === 'window');
}

function surfaceBody(mode: UvMode, fam: Family, wet: boolean): string {
  const tri = mode === 'triplanar' || mode === 'object';
  const fx = { base: MACRO, laid: MACRO, wall: WALL, wallLaid: WALL, road: ROAD, grass: GRASS, prop: PROP }[fam];
  return /* glsl */ `${HEAD}
vec3 srmT, srmBt; vec2 srmM;
srmFrame(srmP, srmN, srmT, srmBt, srmM);
float srmAO; vec3 srmBent;
{
  vec3 dpx = dFdx(srmP), dpy = dFdy(srmP);
  vec3 wn; SrmSample s;
${tri ? TRI : PLANAR}
  vec3 det = s.a * srmC.rgb;
  vec3 alb = mix(det, vec3(dot(det, vec3(0.3333))), srmD.y) * diffuseColor.rgb;
  float rough = roughnessFactor + (s.d.g - srmB.x) * clamp(roughnessFactor / max(srmB.x, 0.05), 0.25, 1.5);
  float hgt = s.d.b;
  float ms = srmA.z;
  srmBent = vec3(0.0);
  vec3 srmWetC = vec3(srmP.xz, 0.0);
${fx}
  srmAO = s.d.r;
  srPorosity = srmB.w;
  srSurfaceHeight = hgt;
  srWetMask *= srmB.z;
  srPuddleMask *= srmC.w;
${wet ? WET : ''}
  diffuseColor.rgb = clamp(alb, 0.0, 1.0) * mix(1.0, srmAO, 0.3);
  roughnessFactor = clamp(rough, 0.04, 1.0);
  normal = normalize(mat3(viewMatrix) * wn);
}
`;
}

const GLASS_PARS = /* glsl */ `
// Coverage of a line of half width w at signed offset d, filtered by footprint aa.
float srmBar(float d, float w, float aa) {
  float e = max(aa, 1e-4);
  return clamp((min(d + e, w) - max(d - e, -w)) / (2.0 * e), 0.0, 1.0);
}
float srmGrid(float x, float pitch, float w, float aa) {
  float d = (fract(x / pitch + 0.5) - 0.5) * pitch;
  return mix(srmBar(d, w, aa), 2.0 * w / pitch, smoothstep(pitch * 0.2, pitch * 0.45, aa));
}
`;

function glassInterior(curtain: boolean): string {
  return /* glsl */ `
  float sc = srmA.x;
  // Layout coordinates in design metres.
  vec2 m, ext; bool face = false; float bseed;
#ifdef SRM_RECT
  if (vSrmRect.z > 0.0 && vSrmFace.w > 0.6 && abs(srmN.y) < 0.7) {
    face = true; m = vSrmRect.xy * sc; ext = vSrmRect.zw * sc; bseed = vSrmSeed.y;
  }
#endif
  if (!face) {
    m = srmM * sc; ext = vec2(0.0);
    vec2 g = floor((srmP.xz - srmN.xz * 6.0) / 48.0);
    bseed = srmHash12(mod(g, 499.0));
  }
  vec3 fwx = dFdx(srmP), fwy = dFdy(srmP);
  vec2 aa2 = (abs(vec2(dot(fwx, srmT), dot(fwx, srmBt))) + abs(vec2(dot(fwy, srmT), dot(fwy, srmBt)))) * 0.5 * sc + 1e-4;
  float aa = max(aa2.x, aa2.y);
  vec3 bh = srmHash32(vec2(floor(bseed * 4000.0), 5.0));
  // grid layout
  float floorH = ${curtain ? '4.0' : '3.4'}, paneW = ${curtain ? 'mix(1.35, 1.6, bh.x)' : '3.6'};
  float perRoom = ${curtain ? '3.0' : '1.0'};
  vec2 q = m;
  if (face) {
    float nf = max(1.0, floor(ext.y / floorH + 0.45));
    floorH = ext.y / nf;
    float np = max(1.0, floor(ext.x / paneW + 0.5));
    paneW = ext.x / np;
    ${curtain ? 'perRoom = min(perRoom, np);' : ''}
  } else {
#ifndef SRM_MESH
    q.y -= mod(srmD.z * sc, floorH);
#endif
  }
  vec2 pcell = floor(q / vec2(paneW, floorH));
  vec2 pf = q - pcell * vec2(paneW, floorH);
  float rc = floor(pcell.x / perRoom);
  // Separate panes cut into a wall each need their own seed; the neighbourhood seed only sets the building's style.
  vec2 faceSeed = ${curtain ? '(ext.x < 12.0 ? floor(vec2(vSrmSeed.x * 250.0, fract(vSrmSeed.x * 250.0) * 250.0)) : vec2(0.0))' : 'floor(vec2(vSrmSeed.x * 250.0, fract(vSrmSeed.x * 250.0) * 250.0))'};
  vec2 rid = mod(vec2(rc, pcell.y) + floor(bh.xy * 200.0) + faceSeed, 499.0);
  vec2 pid = mod(pcell + floor(bh.yx * 200.0) + faceSeed.yx, 499.0);
  float warm = ${curtain ? 'mix(0.4, 0.95, fract(bh.y * 3.7))' : 'mix(0.65, 1.0, bh.y)'};
  float occRate = ${curtain ? 'mix(0.2, 0.4, bh.z)' : '0.42'};
  vec3 rh = srmHash32(rid + 0.25), ph = srmHash32(pid + 71.5);

  float frameMask = 0.0, spandrel = 0.0, spandrelH = 0.0;
  vec2 edgeD = face ? min(q, ext - q) : vec2(1e3);
${curtain ? /* glsl */ `
  spandrelH = floorH * (face && ext.y < floorH * 1.5 ? 0.0 : mix(0.2, 0.28, bh.z));
  float bw = 0.024;
  float sharpX = 1.0 - smoothstep(paneW * 0.2, paneW * 0.45, aa2.x);
  frameMask = max(srmGrid(q.x, paneW, bw, aa2.x), srmGrid(q.y, floorH, bw * 1.3, aa2.y));
  if (spandrelH > 0.0) {
    frameMask = max(frameMask, srmGrid(q.y - spandrelH, floorH, bw, aa2.y));
    float y = pf.y - spandrelH * 0.5; y -= floorH * step(floorH * 0.5, y);
    spandrel = mix(srmBar(y, spandrelH * 0.5, aa2.y), spandrelH / floorH, smoothstep(0.6, 1.8, aa2.y));
  }
  frameMask = max(frameMask, max(srmBar(edgeD.x, 0.06, aa2.x), srmBar(edgeD.y, 0.06, aa2.y)));
  if (face && min(ext.x, ext.y) < 0.4) frameMask = 1.0;
` : /* glsl */ `
  float sharpX = 1.0 - smoothstep(0.6, 1.4, aa2.x);
  if (face && min(ext.x, ext.y) < 0.25) spandrel = 1.0;
`}
  // Occupancy: whole floors or tenants, broken up per office and per pane.
  float fseed = srmHash12(vec2(rid.y, 13.0 + floor(bh.x * 50.0)));
  float tenant = srmHash12(vec2(floor(rc / 3.0 + fseed * 3.0), rid.y) + 29.0);
  float score = ${curtain ? 'fseed * 0.45 + tenant * 0.5 + rh.x * 0.25 + (ph.x - 0.5) * 0.16' : 'rh.x * 1.1 + (tenant - 0.5) * 0.2'};
  float occ = step(score, ${curtain ? '0.22 + occRate * 0.6' : '0.45'});
  float night = srmD.x < 0.0 ? srNight : srmD.x;
  float on = occ * srmNightGateAt(fract(tenant * 0.7 + rh.y * 0.3), night);
  float level = 0.1 + 0.8 * pow(fract(rh.z * 0.45 + tenant), 2.0);
  level *= mix(0.55, 1.2, ph.y);
  ${curtain ? '' : 'level = 0.18 + 0.6 * rh.z * rh.z;'}
  vec3 light = srmRoomLight(warm + (fract(tenant * 7.3) - 0.5) * 0.55, ph.z * 0.4 + 0.3);
  // blind drop, shared loosely within a room
  float dropAmt = ${curtain ? 'fract(rh.y * 3.1 + ph.x * 0.37)' : 'fract(rh.y * 5.7)'};
  float drop = dropAmt < 0.55 ? 0.0 : min(1.0, (dropAmt - 0.55) * 2.0) * 0.9;

  // Room volume. The opening sits between sill and head inside a full-height room.
  float clear = floorH - spandrelH;
  float rw = paneW * perRoom;
  vec2 rloc = vec2(q.x - rc * rw, pf.y - spandrelH);
  float ceil = clear, lift = 0.0, wide = 0.0;
  ${curtain ? 'ceil = min(clear, 3.0); wide = 1.0;' : `
  float over = max(3.0 - clear, 0.0) ; lift = min(over * 0.65, 1.0); ceil = min(clear + over, max(clear, 3.0));
  wide = rw < 2.5 ? (3.4 - rw) * 0.5 + rh.x * 0.3 : 0.3;`}
  vec3 size = vec3(rw + 2.0 * wide, ceil, ${curtain ? '9.0' : '4.5'});
  float lod = smoothstep(0.18, 0.7, aa);
  float yRel = rloc.y / clear;
  vec3 inside = vec3(0.28 + 0.5 * yRel * yRel * yRel) * (0.75 + 0.4 * cos(rloc.x * 1.7 + rh.x * 6.0) * sharpX);
  vec3 ray = vec3(dot(V, srmT), dot(V, srmBt), -dot(V, srmN));
  if (lod < 1.0) {
    vec3 r = srmInterior(vec2((rloc.x + wide) / size.x, clamp((rloc.y + lift) / size.y, 0.0, 0.999)), ray, size, rh.z * 0.97 + rh.y * 0.02, ${curtain ? '0.2' : '0.8'});
    ${curtain ? 'if (rloc.y > ceil) r = vec3(0.35);' : ''}
    inside = mix(r, inside, lod);
  }
  float blind = 0.0; vec3 fabric = vec3(0.55, 0.53, 0.5);
${curtain ? `
  blind = drop > 0.0 ? smoothstep(-aa2.y, aa2.y, rloc.y - clear * (1.0 - drop)) : 0.0;
  blind = mix(blind, 0.2, lod);
  fabric = mix(vec3(0.62, 0.6, 0.56), vec3(0.4, 0.42, 0.44), step(0.5, bh.z));
` : `
  // Curtains, blinds or bare glass, different per window.
  float kind = srmHash12(pid + 301.0);
  float xr = pf.x / paneW;
  if (kind < (ext.x > 6.0 || !face ? 0.12 : 0.3)) {
    float open = 0.12 + 0.3 * rh.y;
    float e = mix(min(xr, 1.0 - xr), xr, step(0.75, rh.z));
    blind = 1.0 - smoothstep(open - 0.01 - aa2.x / paneW, open + 0.01 + aa2.x / paneW, e);
    fabric = mix(vec3(0.6, 0.55, 0.47), vec3(0.42, 0.45, 0.46), rh.y) * (0.92 + 0.08 * sin(rloc.x * 34.0) * (1.0 - smoothstep(0.01, 0.04, aa)));
  } else if (kind < 0.55) {
    blind = smoothstep(0.0, 0.02 + aa2.y, rloc.y - clear * mix(0.2, 0.75, rh.y));
    fabric = vec3(0.55, 0.52, 0.47);
    blind *= 0.85;
  } else if (kind < 0.65) { blind = 0.6; fabric = vec3(0.6); }
  blind = mix(blind, 0.3, lod);
`}
  vec2 tilt = (ph.xy - 0.5) * ${curtain ? '0.022' : '0.012'};
  ${curtain ? 'tilt += (pf / vec2(paneW, floorH) - 0.5) * (ph.z - 0.4) * 0.02;' : ''}
  tilt *= sharpX;
  vec3 nd = normalize(srmN + srmT * tilt.x + srmBt * tilt.y);
  float ndv = max(dot(-V, nd), 0.0);
  srmF0 = min(min(tint, vec3(0.3)) * ${curtain ? '1.25' : '1.4'}, vec3(0.45));
  vec3 trans = (1.0 - srmFresnel(srmF0, ndv)) * mix(vec3(1.0), hue, ${curtain ? '0.35' : '0.2'});

  // Daylight inside the room is far dimmer than outdoors.
  vec3 amb = srmLevel() * ${curtain ? '0.26' : '0.32'} * (1.0 - 0.85 * night);
  vec3 dayIn = mix(min(inside, vec3(0.75)) * amb, fabric * ${curtain ? 'amb * 0.6' : 'amb * (0.9 + 1.2 * max(dot(srmN, srSunDir), 0.0) * (1.0 - srOvercast))'}, blind);
  // Keep windows readable when no sky system raises exposure.
  float gain = clamp(pow(6.0 / max(srExposure, 1.0), 0.5), 0.9, 2.4);
  float dist = length(vViewPosition);
  float farDim = mix(1.0, 0.5, smoothstep(120.0, 900.0, dist));
  vec3 roomLit = mix(inside, fabric * 0.5, blind);
${curtain ? `  // Desks, columns and unlit bays cut down the lit area of each pane.
  float bay = mod(pcell.x, 2.0 + floor(fract(bh.x * 7.1) * 3.0));
  float pier = mix(1.0, mix(0.55, 1.0, step(0.5, bay)), step(0.6, fract(bh.z * 5.3)));
  float lowBand = mix(0.35, 1.0, smoothstep(0.15 - aa2.y / clear, 0.32 + aa2.y / clear, yRel));
  roomLit *= lowBand * mix(pier, 0.85, 1.0 - sharpX);` : ''}
  vec3 lit = roomLit * light * on * level * 1.0;
  lit /= 1.0 + 0.6 * max(lit.r, max(lit.g, lit.b));
  float avg = smoothstep(1.2, 4.0, aa);
  vec3 mean = srmRoomLight(warm, 0.5) * ${curtain ? '(0.03 + occRate * 0.16) * mix(0.3 + 1.8 * fseed * fseed, 0.9, smoothstep(1.5, 3.0, aa2.y))' : '0.08'} * smoothstep(0.15, 0.85, night);
  lit = mix(lit, mean, avg) * gain * farDim;
  float see = (1.0 - spandrel) * (1.0 - frameMask) * (1.0 - smoothstep(0.7, 0.9, abs(srmN.y)));
  totalEmissiveRadiance += (dayIn * trans + lit * mix(trans, vec3(0.8), 0.6) * ${curtain ? '0.8' : '1.0'}) * see;

  diffuseColor.rgb = mix(tint * 0.25 * spandrel, vec3(0.07, 0.073, 0.078), frameMask);
  roughnessFactor = mix(max(roughnessFactor, 0.045), 0.4, frameMask);
  metalnessFactor = frameMask * 0.6;
  srmGlass = 1.0 - frameMask;
  nd = normalize(mix(nd, srmN, frameMask));
`;
}

function glassBody(kind: GlassKind): string {
  const inner = kind === 'curtain' || kind === 'window' ? glassInterior(kind === 'curtain') : /* glsl */ `
  vec3 nd = srmN;
  ${kind === 'clear'
    ? 'srmF0 = 0.06 * mix(vec3(1.0), hue, 0.5); diffuseColor.rgb = tint * 0.4;'
    : 'srmF0 = min(tint * 1.8, vec3(0.6)); diffuseColor.rgb = tint * 0.1;'}
`;
  return /* glsl */ `${HEAD}
vec3 srmT, srmBt; vec2 srmM;
srmFrame(srmP, srmN, srmT, srmBt, srmM);
vec3 srmF0 = vec3(0.04); float srmGlass = 1.0;
{
  srPorosity = srmB.w; srSurfaceHeight = 0.5; srPuddleMask = 0.0; srWetMask *= srmB.z;
  vec3 tint = diffuseColor.rgb;
  vec3 hue = tint / max(max(tint.r, tint.g), max(tint.b, 1e-3));
  vec3 V = normalize(srmV2W * -vViewPosition);
${inner}
  normal = normalize(mat3(viewMatrix) * nd);
}
`;
}

function common(sh: CompileParams, mode: UvMode, rects: boolean, pars: string, extra = '') {
  let def = extra, vp = '', vb = '', fp = '';
  if (mode === 'mesh') { def += '#define SRM_MESH\n'; vp += 'varying vec2 srmUv;\n'; vb += 'srmUv = uv;\n'; }
  if (mode === 'object') {
    def += '#define SRM_OBJ\n'; vp += OBJ_VERT_PARS; fp += OBJ_FRAG_PARS;
    vb += OBJ_VERT;
  }
  if (rects) { def += '#define SRM_RECT\n'; vp += RECT_VERT_PARS; vb += RECT_VERT; fp += RECT_FRAG_PARS; }
  else fp += 'const vec4 vSrmRect = vec4(0.0); const vec4 vSrmFace = vec4(0.0); const vec2 vSrmSeed = vec2(0.0);\n';
  if (vp) sh.vertexShader = vp + inject(sh.vertexShader, 'project_vertex', vb);
  sh.fragmentShader = def + inject(sh.fragmentShader, 'clipping_planes_pars_fragment', glsl + fp + FRAME + ENV_PARS + pars);
}

export function patchSurface(sh: CompileParams, mode: UvMode, wet: boolean, fam: Family = 'base') {
  const laid = fam === 'laid' || fam === 'wallLaid';
  common(sh, mode, usesRects(fam, mode), SURFACE_PARS, laid ? '#define SRM_LAID\n' : '');
  let f = inject(sh.fragmentShader, 'emissivemap_fragment', surfaceBody(mode, fam, wet));
  const refl = reflectCode('smoothstep(0.6, 0.35, material.roughness) * max(metalnessFactor, smoothstep(0.3, 0.15, material.roughness))', '0.35', '0.8');
  if (fam === 'prop') {
    f = inject(f, 'lights_fragment_maps', 'vec3 srmKeepN = geometryNormal;\nif (dot(srmBent, srmBent) > 0.5) geometryNormal = normalize(mat3(viewMatrix) * srmBent);', 'before');
    f = inject(f, 'lights_fragment_maps', refl + '\ngeometryNormal = srmKeepN;');
  } else f = inject(f, 'lights_fragment_maps', refl);
  f = inject(f, 'aomap_fragment', 'reflectedLight.indirectDiffuse *= srmAO;\nreflectedLight.indirectSpecular *= mix(1.0, srmAO, 0.7);');
  sh.fragmentShader = f;
}

export function patchGlass(sh: CompileParams, mode: UvMode, kind: GlassKind) {
  common(sh, mode, usesRects(kind, mode), GLASS_PARS);
  let f = inject(sh.fragmentShader, 'emissivemap_fragment', glassBody(kind));
  f = inject(f, 'lights_physical_fragment', `
material.specularColor = mix(material.specularColor, srmF0, srmGlass);
material.specularColorBlended = mix(material.specularColorBlended, mix(srmF0, diffuseColor.rgb, metalnessFactor), srmGlass);`);
  f = inject(f, 'lights_fragment_maps', reflectCode('max(srmGlass, 0.6)', kind === 'curtain' ? '0.45' : '0.6', kind === 'clear' ? '0.5' : '0.9'));
  if (kind === 'clear') {
    // Premultiplied output in which reflections are not faded by opacity.
    f = inject(f, 'opaque_fragment', `#ifdef PREMULTIPLIED_ALPHA
{
float srmAlpha = max(mix(opacity, 1.0, srmFresnel(vec3(0.0), dot(normal, normalize(vViewPosition))).x), 1e-3);
outgoingLight = (totalDiffuse * opacity + totalSpecular + totalEmissiveRadiance) / srmAlpha;
diffuseColor.a = srmAlpha;
}
#endif`, 'before');
  }
  sh.fragmentShader = f;
}

// ---------- emissive ----------

const EMISSIVE_KIND: Record<string, string> = {
  window: `{ float y = fract(E.y / 3.5); e *= 0.6 + 0.55 * y + 0.15 * (srmNoise(vec2(E.x + E.z, E.y) * 0.8) - 0.5);
    srmSeed = srmHash12(mod(floor(vec2(E.x, E.z) / 8.0), 509.0)); }`,
  lamp: `{ e *= 0.85 + 0.3 * pow(abs(dot(normal, normalize(vViewPosition))), 2.0); srmSeed *= 0.5; }`,
  neon: `{ e = mix(e, vec3(max(e.r, max(e.g, e.b))), 0.25 * pow(abs(dot(normal, normalize(vViewPosition))), 4.0)); }`,
  sign: `{ e *= 0.9 + 0.15 * srmNoise(vec2(E.x + E.z, E.y) * 2.0); }`,
  signal: '',
};

export function patchEmissive(sh: CompileParams) {
  // kind is a uniform so every emissive shares one program
  let f = inject(sh.fragmentShader, 'clipping_planes_pars_fragment', `${glsl}\nuniform vec3 srmE; // x kind, y night-gated, z base on level by day`);
  const kinds = Object.values(EMISSIVE_KIND).map((c, i) => (c ? `if (abs(srmE.x - ${i}.0) < 0.5) ${c}` : '')).join('\n');
  f = inject(f, 'emissivemap_fragment', `{
  vec3 E = transpose(mat3(viewMatrix)) * (-vViewPosition - viewMatrix[3].xyz);
  vec3 e = totalEmissiveRadiance;
#if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
  e *= vColor.rgb;
#endif
  float srmSeed = srmHash12(mod(floor(vec2(E.x + E.z * 0.37, E.y) / 25.0), 509.0));
  ${kinds}
  float g = srmE.y > 0.5 ? mix(srmE.z, 1.0, srmNightGate(srmSeed)) : 1.0;
  totalEmissiveRadiance = e * g;
  srWetMask *= 0.3; srPorosity = 0.0; srPuddleMask = 0.0;
}`);
  sh.fragmentShader = f;
}

export const EMISSIVE_KINDS = Object.keys(EMISSIVE_KIND);

// ---------- hooks for foreign materials ----------

export function patchHooks(sh: CompileParams) {
  let f = inject(sh.fragmentShader, 'clipping_planes_pars_fragment', `${glsl}\nuniform vec4 srmH; // wet, porosity (<0 keep), macro, night emissive`);
  f = inject(f, f.includes('#include <lights_physical_fragment>') ? 'lights_physical_fragment' : 'lights_fragment_begin', `{
  srWetMask *= srmH.x; srPuddleMask *= srmH.x;
  if (srmH.y >= 0.0) srPorosity = srmH.y;
  if (srmH.w > 0.5) totalEmissiveRadiance *= srmNightGate(0.4);
  if (srmH.z > 0.0) {
    mat3 R = transpose(mat3(viewMatrix));
    vec3 P = R * (-vViewPosition - viewMatrix[3].xyz);
    vec3 N = R * nonPerturbedNormal;
    bool fl = abs(N.y) > 0.8;
    vec2 m = fl ? P.xz : vec2(dot(P.xz, normalize(vec2(N.z, -N.x) + 1e-5)), P.y);
    float a = srmNoise(m * 0.05), b = srmNoise(m * 0.31 + 13.0);
    diffuseColor.rgb *= 1.0 + ((a - 0.5) * 0.3 + (b - 0.5) * 0.18) * srmH.z;
    roughnessFactor = clamp(roughnessFactor + (b - 0.5) * 0.14 * srmH.z, 0.04, 1.0);
    if (!fl) diffuseColor.rgb *= mix(vec3(1.0), vec3(0.65, 0.65, 0.6), clamp(srmRainStreaks(m) * srmH.z * 0.6, 0.0, 0.8));
  }
}`, 'before');
  sh.fragmentShader = f;
}
