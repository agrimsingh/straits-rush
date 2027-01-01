import { DECAL, WIDE, PLATE, DEST, TW, TH, DEST_SPLIT, DOTS } from './text';
import { ALT_REACH } from './spec';
import { NM_END, NM_FAN, NM_W } from './normals';
import { MIRROR_PARS } from './mirror';
import { WEAR_PARS } from './wear';
import { SEAM_MIN, SPREAD } from './atlas';
import { SEAM_REACH } from './seams';
import { FAR_ROW0, FAR_ROWS, LIVERY_ROW0 } from './layout';

const common = /* glsl */ `
attribute vec4 aNrm;
attribute vec4 aCol;
attribute vec4 aMeta;
attribute vec4 iA; // position, heading
attribute vec4 iB; // pitch, roll, dive, steer
attribute vec4 iC; // odometer (wrapped), brake, dither lo, dither hi
attribute vec4 iD; // livery, bits, plate + 64*dest, doors
attribute vec4 iE; // scale xyz, model (+ 32*lod + 128*surroundings slot)
uniform highp sampler2D uData;
vec4 flData(int i, int row) { return texelFetch(uData, ivec2(i, row), 0); }
vec3 rotX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
vec3 rotY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }
vec3 rotZ(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z); }

int flModel; int flBits; vec4 flDims;
void flPose(inout vec3 p, inout vec3 n) {
  flModel = int(iE.w + 0.5) & 31;
  flBits = int(iD.y + 0.5);
  flDims = flData(0, flModel);
  int part = int(aMeta.y + 0.5);
  bool two = flDims.w < 0.0;
  if (part >= 1 && part <= 6) {
    vec4 w = flData(10 + part, flModel);
    float r = abs(w.w);
    vec3 q = p - w.xyz;
    float spin = -mod(iC.x / r, 6.2831853);
    q = rotX(q, spin); n = rotX(n, spin);
    float st = two ? clamp(iB.w, -0.3, 0.3) : iB.w;
    if (two && w.w > 0.0) {
      vec3 piv = vec3(0.0, w.y, w.z + 0.22);
      p = rotY(q + w.xyz - piv, st) + piv; n = rotY(n, st);
    } else {
      if (w.w > 0.0) { q = rotY(q, st); n = rotY(n, st); }
      p = q + w.xyz;
    }
  } else if (part == 10) {
    vec4 w = flData(11, flModel);
    vec3 piv = vec3(0.0, w.y, w.z + 0.22);
    float st = clamp(iB.w, -0.3, 0.3);
    p = rotY(p - piv, st) + piv; n = rotY(n, st);
  } else {
    if (!two) {
      vec3 piv = vec3(0.0, flDims.w, 0.0);
      p = rotX(rotZ(p - piv, -iB.y), -iB.z) + piv;
      n = rotX(rotZ(n, -iB.y), -iB.z);
    }
  }
  p *= iE.xyz;
  if (two) { p = rotZ(p, -iB.y); n = rotZ(n, -iB.y); }
  p = rotY(rotX(p, iB.x), iA.w) + iA.xyz;
  n = rotY(rotX(n, iB.x), iA.w);
}
bool flHidden() { int grp = int(aMeta.z + 0.5); return grp > 0 && ((int(iD.y + 0.5) >> (grp + 7)) & 1) == 0; }
`;

export const VERT_PARS = common + /* glsl */ `
attribute vec2 aUv;
varying vec3 vLocal; varying vec3 vLocalN; varying vec3 vRay; varying vec2 vUv; varying vec4 vCol;
flat varying vec4 vMeta;   // material, model, lod, bits
flat varying vec4 vState;  // brake, lo, hi, plate+dest
flat varying vec4 vA; flat varying vec4 vB; flat varying vec4 vC; flat varying vec4 vD;
flat varying vec4 vRot; flat varying float vSink; flat varying float vSpin; flat varying float vSlot;
bool flGone;
vec4 flFar(int i) { int k = (int(aMeta.w + 0.5) + int(position.x + 0.5) * 256) * 3 + i; return flData(k & 63, ${FAR_ROW0} + (int(iE.w + 0.5) & 31) * ${FAR_ROWS} + (k >> 6)); }
`;

export const DEPTH_PARS = common;

export const VERT_MAIN = /* glsl */ `
vec3 flP = position;
vec3 flN = aNrm.xyz;
vUv = aUv; vCol = vec4(aCol.rgb * aCol.rgb, aCol.a);
int flM = int(aMeta.x + 0.5);
flGone = flHidden();
int flCode = int(iE.w + 0.5), flLod = (flCode >> 5) & 3;
vSlot = float(flCode >> 7);
if (flLod == 3) {
  vec4 f0 = flFar(0), f1 = flFar(1), f2 = flFar(2);
  flP = f0.xyz; flN = f1.xyz; flM = int(f0.w + 0.5);
  int code = int(f1.w + 0.5), grp = code & 15;
  flGone = grp > 0 && ((int(iD.y + 0.5) >> (grp + 7)) & 1) == 0;
  vUv = f2.xy; vCol = vec4(f2.zzz, f2.w);
}
vLocal = flP; vLocalN = flN; vSink = 0.0; vSpin = 0.0;
if (flLod < 3) { int pt = int(aMeta.y + 0.5); if (pt >= 1 && pt <= 6) vSpin = -mod(iC.x / abs(flData(10 + pt, int(iE.w + 0.5) & 31).w), 6.2831853); }
if (flLod < 3 && aMeta.w > 0.5) { vSink = 1.0; vLocal = flP + flN * (aMeta.w * 0.001); }
vec3 flL = flP;
flPose(flP, flN);
vMeta = vec4(float(flM), float(flModel), float(flLod), iD.y);
vState = vec4(iC.y, iC.z, iC.w, iD.z);
int lr = ${LIVERY_ROW0} + int(iD.x + 0.5);
vA = flData(0, lr); vB = flData(1, lr); vC = flData(2, lr); vD = flData(3, lr);
vRot = vec4(iA.w, iB.x, iD.w, iB.w);
vec3 camL = rotX(rotY(cameraPosition - iA.xyz, -iA.w), -iB.x) / iE.xyz;
vRay = flL - camL;
`;

const f = (n: number) => n.toFixed(4);

const FRAG_PARS_A = /* glsl */ `
precision highp int;
uniform highp sampler2D uData;
uniform highp sampler2DArray uMarks;
uniform sampler2D uText;
uniform vec2 uMarksInv;
uniform vec4 uEnv;    // time, night, emission gain, lamp level (0 day .. 1 on)
uniform vec4 uSky;    // sky radiance, fallback flag
uniform vec4 uHor;    // horizon radiance, wetness
uniform vec3 uGnd;
uniform vec3 uSun;    // direction toward the sun in world space
uniform sampler2D uGrain;
uniform vec4 flFill;  // night fill, w = 1 on the high tiers
varying vec3 vLocal; varying vec3 vLocalN; varying vec3 vRay; varying vec2 vUv; varying vec4 vCol;
flat varying vec4 vMeta; flat varying vec4 vState;
flat varying vec4 vA; flat varying vec4 vB; flat varying vec4 vC; flat varying vec4 vD;
flat varying vec4 vRot; flat varying float vSink; flat varying float vSpin; flat varying float vSlot;
int flSlot = 0; int flNear = 0; bool flItems = false; float flHaze = 0.0; float flNeutral = 0.0; float flCarGlass = 0.0; float flSideGlass = 0.0;
vec3 flNrm = vec3(0.0); float flPaint = 0.0;

float flBend = 0.0; // tilts the shading normal upward
float flTint = 0.0; float flCoat = 0.0; float flAO = 1.0; float flGlass = 0.0; float flF0 = 1.0; float flCoatA = 0.0;
vec3 flThru = vec3(0.0);
float flMetal = 0.0;   // share of metallic flake under the coat
float flFlake = 0.0;   // per-pixel flake variation, -1..1
float flSpec = 1.0;    // scales the dielectric specular of the base layer
float flFoot = 0.0;    // change of the normal across one pixel
vec3 flTilt = vec3(0.0); // local-space offset added to the shading normal
float flCoatR = 0.0;   // extra softness of the coat

vec4 D(int i) { return texelFetch(uData, ivec2(i, int(vMeta.y + 0.5)), 0); }
float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p) {
  vec3 i = floor(p), u = fract(p); u = u * u * (3.0 - 2.0 * u);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), u.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), u.x), u.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), u.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), u.x), u.y), u.z);
}
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float sat(float x) { return clamp(x, 0.0, 1.0); }
bool bit(int v, int b) { return (v & b) != 0; }

vec2 cellUv(vec2 uv, float i, float cols, vec2 size, float y0) {
  vec2 c = vec2(mod(i, cols), floor(i / cols)) * size + vec2(0.0, y0);
  vec2 t = c + clamp(vec2(uv.x, 1.0 - uv.y) * size, vec2(1.0), size - 1.0);
  return t / vec2(${f(TW)}, ${f(TH)});
}
float decalAt(vec2 uv, float i, float lod) { return textureLod(uText, cellUv(uv, i, ${f(DECAL.cols)}, vec2(${f(DECAL.w)}, ${f(DECAL.h)}), ${f(DECAL.y)}), lod).r; }

/** Coverage of lettering painted into the body. gx, gy are uv changes per pixel. */
float letterAt(vec2 uv, vec2 gx, vec2 gy, bool wide, float cell) {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;
  vec2 size = wide ? vec2(${f(WIDE.w)}, ${f(WIDE.h)}) : vec2(${f(DECAL.w)}, ${f(DECAL.h)});
  vec2 inv = 1.0 / vec2(${f(TW)}, ${f(TH)});
  vec2 at = wide ? (vec2(${f(WIDE.x)}, ${f(WIDE.y)}) + vec2(uv.x, 1.0 - uv.y) * size) * inv : cellUv(uv, cell, ${f(DECAL.cols)}, size, ${f(DECAL.y)});
  vec2 a = gx * size, b = gy * size;
  float la = length(a), lb = length(b);
  float tpp = max(min(la, lb), max(la, lb) * 0.25);
  float k = min(1.0, 10.0 / max(max(la, lb), 1e-3));
  float t = textureGrad(uText, at, a * k * inv, b * k * inv).r;
  float w = clamp(tpp * (wide ? 0.2 : 0.4), 0.06, 0.5);
  return mix(smoothstep(0.5 - w, 0.5 + w, t), sat(t * 1.1), sat(tpp - 1.2));
}

#define PAINT_METAL 0.7
/** Metallic paint is bright face-on and deepens toward grazing angles. */
vec3 paintShade(vec3 c, float pm, float nv) {
  vec3 deep = c * c / max(max(c.r, max(c.g, c.b)), 0.02);
  return mix(c, mix(deep * 0.42, c * 1.12, smoothstep(0.05, 0.95, nv)), pm);
}
/** Noise over the body, projected along the dominant axis. */
vec4 grainAt(vec3 p, vec3 n, float scale, float px) {
  vec2 uv = (abs(n.y) > 0.7 ? p.zx : vec2(p.z + p.x, p.y)) * scale;
  return textureLod(uGrain, uv, max(log2(px * scale * 128.0), 0.0));
}
vec2 markUv(vec4 r, vec2 t) { return (r.xy + clamp(t + 8.0, vec2(0.5), r.zw - 0.5)) * uMarksInv; }
float inRect(vec2 p, vec4 r) { return step(r.x, p.x) * step(p.x, r.z) * step(r.y, p.y) * step(p.y, r.w); }
float sdBox(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float aa(float d, float w) { return 1.0 - smoothstep(-w, w, d); }

#ifndef FL_FAR
/** Coverage of shut lines from two signed distances s in texels and their change per pixel. */
float seamLine(vec2 s, vec2 w, float hw, float most) {
  vec2 c = clamp((min(s + w * 0.5, hw) - max(s - w * 0.5, -hw)) / w, 0.0, 1.0);
  // a steep change marks the end of a stroke
  c *= step(w, vec2(most));
  return max(c.x, c.y);
}
#endif
/** Coachwork after dark: full colour that eases off a little between the street lamps. */
vec3 nightCoat(vec3 c, vec3 p, float night) {
  if (night <= 0.0) return c;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  vec3 w = transpose(mat3(viewMatrix)) * (-vViewPosition - viewMatrix[3].xyz);
  float pool = 0.5 + 0.5 * sin((w.x * 0.8 + w.z * 0.6) * 0.7 + p.x * 0.8);
  float fall = mix(0.85, 1.2, pool * pool) * mix(0.95, 1.1, smoothstep(0.3, 2.6, p.y));
  return mix(c, max(mix(vec3(l), c, 1.08), 0.0) * fall, night);
}
/** Pair of slanted bands 0.16 m wide and gap apart; the first one's left edge starts at x0, y0. */
float slants(vec2 p, float x0, float y0, float y1, float k, float gap, float w) {
  float x = p.x - x0 - k * (p.y - y0) - 0.08;
  x -= gap * step(gap * 0.5, x);
  return aa(max(abs(x) - 0.08, max(y0 - p.y, p.y - y1)), w);
}
/** Police stripes: blue in x, red in y. */
vec2 policeStripes(vec2 p, bool top, bool rearE, float eu, float w) {
  if (top) return vec2(aa(max(abs(p.y - 0.52) - 0.06, p.x - 1.3), w), aa(max(abs(p.y - 0.36) - 0.06, p.x - 1.3), w));
  if (rearE && eu < 1.0) return vec2(slants(vec2(eu, p.y), 0.22, 0.42, 0.7, 0.714, 0.35, w), slants(vec2(eu, p.y), 0.05, 0.42, 0.7, 0.714, 0.35, w));
  if (p.x < 2.5) return vec2(0.0, slants(p, 0.92, 0.15, 0.86, -0.62, 0.36, w));
  return vec2(slants(p, 3.62, 0.72, 1.12, -0.4, 0.35, w), slants(p, 3.85, 0.15, 0.72, -0.4, 0.35, w));
}
// ---------- surroundings for reflections ----------
/** Filtered stripe of duty d in a unit period; w is the filter width in periods. */
float stripe(float x, float d, float w) {
  w = max(w, 0.01);
  float c = abs(fract(x) - 0.5);
  return mix(1.0 - smoothstep(d * 0.5 - w, d * 0.5 + w, c), d, sat(w * 2.5 - 0.3));
}
`;
const FRAG_PARS_B = /* glsl */ `
// ---------- interiors ----------
float hitEll(vec3 o, vec3 d, vec3 c, vec3 r) {
  vec3 q = (o - c) / r, e = d / r;
  float a = dot(e, e), b = dot(q, e), cc = dot(q, q) - 1.0, k = b * b - a * cc;
  if (k < 0.0) return 1e5;
  float t = (-b - sqrt(k)) / a;
  return t > 0.0 ? t : 1e5;
}
/** Ray against a capsule from a to b. */
float hitCap(vec3 o, vec3 d, vec3 a, vec3 b, float r) {
  vec3 ba = b - a, oa = o - a;
  float bb = dot(ba, ba), bd = dot(ba, d), bo = dot(ba, oa), od = dot(oa, d), oo = dot(oa, oa);
  float A = bb - bd * bd, B = bb * od - bo * bd, C = bb * oo - bo * bo - r * r * bb, k = B * B - A * C;
  if (k < 0.0) return 1e5;
  float t = (-B - sqrt(k)) / max(A, 1e-6), y = bo + t * bd;
  if (y > 0.0 && y < bb) return t > 0.0 ? t : 1e5;
  vec3 oc = y <= 0.0 ? oa : o - b;
  B = dot(d, oc); C = dot(oc, oc) - r * r; k = B * B - C;
  t = -B - sqrt(max(k, 0.0));
  return k > 0.0 && t > 0.0 ? t : 1e5;
}
float hitBox(vec3 o, vec3 d, vec3 c, vec3 b, out vec3 n) {
  vec3 inv = 1.0 / (d + vec3(1e-5));
  vec3 t0 = (c - b - o) * inv, t1 = (c + b - o) * inv;
  vec3 lo = min(t0, t1), hi = max(t0, t1);
  float tn = max(max(lo.x, lo.y), lo.z), tf = min(min(hi.x, hi.y), hi.z);
  n = -sign(d) * step(lo.yzx, lo) * step(lo.zxy, lo);
  return (tn < tf && tn > 0.0) ? tn : 1e5;
}
vec3 skinTone(float s) { return mix(vec3(0.62, 0.42, 0.3), vec3(0.28, 0.17, 0.11), s); }
vec3 shirt(float s) {
  if (s < 0.25) return vec3(0.24, 0.24, 0.235); if (s < 0.5) return vec3(0.06, 0.065, 0.085); if (s < 0.65) return vec3(0.12, 0.16, 0.24);
  if (s < 0.8) return vec3(0.18); if (s < 0.9) return vec3(0.24, 0.11, 0.1); return vec3(0.14, 0.2, 0.16);
}

// Returns interior radiance multiplier in rgb (albedo lit by cabin light); thru = share of outside light.
vec3 person(vec3 o, vec3 d, vec3 head, float seed, inout float best, vec3 col) {
  vec3 hr = vec3(0.075, 0.105, 0.095);
  float t = hitEll(o, d, head, hr);
  if (t < best) {
    best = t; vec3 n = normalize((o + d * t - head) / hr);
    bool hair = n.y > 0.3 - 0.5 * max(n.z, 0.0) || n.z > 0.1;
    float fh = smoothstep(0.1, 0.35, n.y); col = mix(skinTone(h11(seed * 7.1)) * 0.8, vec3(0.025, 0.022, 0.02), hair ? 1.0 : fh) * (0.7 + 0.3 * n.y);
  }
#ifdef FL_NEAR
  vec3 nc = head - vec3(0.0, 0.12, -0.01);
  float tn = hitEll(o, d, nc, vec3(0.05, 0.08, 0.05));
  if (tn < best) { best = tn; col = skinTone(h11(seed * 7.1)) * 0.5; }
#endif
  vec3 tc = head - vec3(0.0, 0.37, -0.03), tr = vec3(0.21, 0.24, 0.13);
  t = hitEll(o, d, tc, tr);
  if (t < best) { best = t; vec3 n = normalize((o + d * t - tc) / tr); col = shirt(h11(seed * 3.3)) * (0.7 + 0.4 * n.y); }
  return col;
}

vec3 carInside(vec3 o, vec3 d, out float thru) {
#ifdef FL_BUS
  thru = 0.0; return vec3(0.0);
#else
  vec4 c0 = D(6), c1 = D(7), c2 = D(8); // c0: halfW, dash, seat, rear ; c1: end, belt, roof, kind ; c2: extra, deck2, floor
  float hw = c0.x, belt = c1.y, roof = c1.z;
  int bits = int(vMeta.w + 0.5);
  float seed = float(bits >> 16) * 0.37 + 1.0;
  thru = 0.0;
  // exit of the cabin volume
  vec3 dd = d + vec3(1e-5);
  float tx = ((d.x > 0.0 ? hw : -hw) - o.x) / dd.x;
  float ty = ((d.y > 0.0 ? roof : belt - 0.45) - o.y) / dd.y;
  float tz = ((d.z > 0.0 ? c1.x : c0.y - 0.1) - o.z) / dd.z;
  float te = max(min(min(tx, ty), tz), 0.0);
  vec3 e = o + d * te;
  vec3 col;
  float up = sat((e.y - belt + 0.45) / (roof - belt + 0.45));
  if (te == ty && d.y > 0.0) col = vec3(0.14, 0.135, 0.13);
  else if (e.y > belt + 0.04 && (c1.w < 1.5 || (e.z < c0.z && tz > tx))) {
    col = vec3(0.05); thru = 0.08;
    if (abs(e.z - c0.z) < 0.06 && te == tx) { thru = 0.0; }
  } else col = mix(vec3(0.03), vec3(0.08), up * up);
#ifdef FL_FAR
  thru *= 0.6; return col + 0.03;
#else
  float best = te + 0.2;
  vec3 n; float t;
  float hy = min(roof - 0.2, belt + 0.17);
  float sx = hw * 0.5;
  // dashboard
  t = hitBox(o, d, vec3(0.0, belt - 0.2, c0.y + 0.12), vec3(hw, 0.22, 0.28), n);
  if (t < best) { best = t; col = vec3(0.05) * (1.0 + n.y); thru = 0.0; }
#ifdef FL_NEAR
  // steering wheel
  t = hitEll(o, d, vec3(sx, belt - 0.0, c0.y + 0.45), vec3(0.17, 0.16, 0.03));
  if (t < best) { best = t; col = vec3(0.03); thru = 0.0; }
  if (d.z > 0.0 && flItems) {
    float pick = h11(seed * 3.7), pick2 = h11(seed * 9.1);
    bool taxi = bit(bits, 256);
    float top = belt + 0.02;
    // rear-view mirror
    vec3 mc = vec3(0.0, roof - 0.1, c0.y + (c1.w > 1.5 ? 0.3 : 0.55));
    t = hitBox(o, d, mc, vec3(0.11, 0.032, 0.015), n);
    if (t < best) { best = t; col = vec3(0.025); thru = 0.0; }
    if (pick2 > 0.6) { // something hanging from it
      t = hitEll(o, d, mc - vec3(0.0, 0.1, 0.0), vec3(0.022, 0.035, 0.015));
      if (t < best) { best = t; col = pick2 > 0.8 ? vec3(0.4, 0.1, 0.06) : vec3(0.4, 0.32, 0.12); thru = 0.0; }
    }
    // phone on a mount
    if (taxi || pick < 0.5) {
      t = hitBox(o, d, vec3(0.08, top + 0.08, c0.y + 0.36), vec3(0.038, 0.07, 0.008), n);
      if (t < best) { best = t; col = vec3(0.02); thru = 0.0; }
    }
    // road-pricing unit low in the corner of the screen
    t = hitBox(o, d, vec3(hw - 0.16, top + 0.025, c0.y + 0.02), vec3(0.05, 0.025, 0.03), n);
    if (t < best) { best = t; col = vec3(0.08, 0.08, 0.09) * (1.0 + n.y); thru = 0.0; }
    if (pick > 0.3 || c1.w > 1.5) {
      // tissue box or papers on the passenger side
      vec3 bc = vec3(-sx, top + (pick2 < 0.5 ? 0.04 : 0.008), c0.y + 0.15);
      t = hitBox(o, d, bc, pick2 < 0.5 ? vec3(0.11, 0.04, 0.06) : vec3(0.14, 0.008, 0.1), n);
      if (t < best) { best = t; col = (pick2 < 0.25 ? vec3(0.3, 0.36, 0.42) : pick2 < 0.5 ? vec3(0.42, 0.36, 0.28) : vec3(0.45)) * (0.8 + 0.4 * n.y); thru = 0.0; }
    }
    if (taxi) {
      t = hitBox(o, d, vec3(-0.1, top + 0.04, c0.y + 0.3), vec3(0.08, 0.04, 0.05), n);
      if (t < best) { best = t; col = vec3(0.04); thru = 0.0; }
    }
  }
#endif
  for (int i = 0; i < 2; i++) {
    float x = i == 0 ? sx : -sx;
    vec3 hb = vec3(x, belt - 0.15, c0.z);
    t = hitBox(o, d, hb, vec3(0.23, 0.24, 0.06), n);
    if (t < best) { best = t; col = vec3(0.07) * (1.0 + 0.8 * n.y + 0.3 * n.x); thru = 0.0; }
    t = hitEll(o, d, vec3(x, hy, c0.z + 0.04), vec3(0.13, 0.09, 0.06));
    if (t < best) { best = t; col = vec3(0.09); thru = 0.0; }
    if (i == 0 ? !bit(bits, 32768) : bit(bits, 16)) { float b0 = best; col = person(o, d, vec3(x, hy + 0.01, c0.z - 0.2), seed + float(i), best, col); if (best < b0) thru = 0.0; }
  }
  if (c1.w < 1.5) {
    t = hitBox(o, d, vec3(0.0, belt - 0.15, c0.w), vec3(hw * 0.9, 0.24, 0.06), n);
    if (t < best) { best = t; col = vec3(0.07) * (1.0 + 0.8 * n.y); thru = 0.0; }
    for (int i = 0; i < 2; i++) {
      float x = i == 0 ? sx : -sx;
      t = hitEll(o, d, vec3(x, hy - 0.03, c0.w + 0.04), vec3(0.12, 0.08, 0.06));
      if (t < best) { best = t; col = vec3(0.09); thru = 0.0; }
#ifdef FL_NEAR
      if (bit(bits, i == 0 ? 32 : 64)) { float b0 = best; col = person(o, d, vec3(x, hy - 0.02, c0.w - 0.2), seed + 5.0 + float(i), best, col); if (best < b0) thru = 0.0; }
#endif
    }
    t = hitBox(o, d, vec3(0.0, belt - 0.05, (c0.w + c1.x) * 0.5 + 0.05), vec3(hw, 0.04, max((c1.x - c0.w) * 0.5, 0.05)), n);
    if (t < best) { best = t; col = vec3(0.06); thru = 0.0; }
#ifdef FL_NEAR
    float pk3 = h11(seed * 5.3);
    if (pk3 < 0.5 && d.z < 0.0) {
      // a bag or box left on the parcel shelf
      t = hitBox(o, d, vec3((pk3 - 0.25) * 1.6, belt + 0.04, (c0.w + c1.x) * 0.5 + 0.08), vec3(0.13, 0.05, 0.08), n);
      if (t < best) { best = t; col = (pk3 < 0.25 ? vec3(0.3, 0.24, 0.17) : vec3(0.16, 0.2, 0.28)) * (0.8 + 0.4 * n.y); thru = 0.0; }
    }
#endif
  }
  return col;
#endif
#endif
}

vec3 shirt2(float s) {
  // muted commuter clothing
  if (s < 0.22) return vec3(0.42, 0.42, 0.41); if (s < 0.42) return vec3(0.05, 0.055, 0.07); if (s < 0.56) return vec3(0.13, 0.19, 0.3);
  if (s < 0.66) return vec3(0.22, 0.22, 0.23); if (s < 0.74) return vec3(0.3, 0.12, 0.1); if (s < 0.82) return vec3(0.36, 0.3, 0.22);
  if (s < 0.9) return vec3(0.14, 0.22, 0.17); if (s < 0.96) return vec3(0.36, 0.26, 0.27); return vec3(0.38, 0.3, 0.12);
}
vec3 hairC(float s) { return s < 0.8 ? vec3(0.025, 0.022, 0.02) : s < 0.92 ? vec3(0.1, 0.06, 0.035) : vec3(0.28); }

// Seated passenger in 3D. base is the seat centre on the floor; the figure faces -z.
bool seated(vec3 o, vec3 d, vec3 base, float r, inout float best, inout vec3 col, inout float glow) {
  float r1 = fract(r * 17.31), r2 = fract(r * 41.7), r3 = fract(r * 91.3), r4 = fract(r * 7.77), r5 = fract(r * 131.9);
  float sc = 0.9 + 0.14 * r1;
  // poses: upright, leaning on the window, looking down at a phone, turned aside
  float lean = r5 < 0.3 ? 0.07 : 0.0;
  float side = r5 > 0.75 ? sign(base.x) * 0.06 : (r3 - 0.5) * 0.04;
  float turn = r5 > 0.55 && r5 < 0.75 ? (r2 - 0.5) * 1.6 : (r4 - 0.5) * 0.4;
  vec3 head = base + vec3(side, 1.2 * sc - lean * 0.5, -0.13 - lean);
  vec3 skin = skinTone(r2) * 0.8;
  bool scarf = r4 > 0.93;
  vec3 hair = scarf ? shirt2(r3) : hairC(r4);
  vec3 top = shirt2(fract(r * 23.3));
  bool hit = false;
  vec3 hr = vec3(0.072, 0.1, 0.09) * sc;
  float t = hitEll(o, d, head, hr);
  if (t < best) {
    best = t; hit = true;
    vec3 n = normalize((o + d * t - head) / hr);
    float c = cos(turn), s = sin(turn);
    vec3 f = vec3(c * n.x - s * n.z, n.y, s * n.x + c * n.z);
    float line = 0.45 - 0.9 * smoothstep(-0.5, 0.5, f.z);
    float hm = smoothstep(line - 0.08, line + 0.08, f.y);
    if (scarf) hm = smoothstep(0.55, 0.7, length(vec2(f.x, f.y + 0.1))) + step(0.0, f.z);
    vec3 face = skin;
    float eye = 1.0 - smoothstep(0.08, 0.2, length(vec2(abs(f.x) - 0.35, (f.y - 0.05) * 1.4)));
    float mouth = 1.0 - smoothstep(0.06, 0.16, length(vec2(f.x * 0.5, (f.y + 0.5) * 1.5)));
    face *= 1.0 - (0.55 * eye + 0.25 * mouth) * step(f.z, 0.0);
    if (r3 > 0.8 && f.z < -0.4 && abs(f.y - 0.05) < 0.1 && abs(f.x) < 0.65) face *= 0.35; // glasses
    col = mix(face, hair, sat(hm)) * (0.6 + 0.5 * sat(n.y * 0.6 + 0.5));
    glow = 0.8 + 0.5 * n.y;
  }
  if (scarf || r1 > 0.7) {
    vec3 hc = head + vec3(0.0, -0.08, 0.05);
    t = hitEll(o, d, hc, vec3(0.08, 0.12, 0.06) * sc);
    if (t < best) { best = t; hit = true; col = hair * 0.8; glow = 0.7; }
  }
  vec3 nc = head + vec3(0.0, -0.11, 0.015);
  t = hitEll(o, d, nc, vec3(0.042, 0.07, 0.045));
  if (t < best) { best = t; hit = true; col = (scarf ? hair : skin) * 0.55; glow = 0.6; }
  vec3 tc = base + vec3(side * 0.5, head.y - base.y - 0.36 * sc, -0.12 - lean * 0.4);
  vec3 tr = vec3(0.17 + 0.03 * r2, 0.25, 0.11) * sc;
  t = hitEll(o, d, tc, tr);
  if (t < best) {
    best = t; hit = true;
    vec3 n = normalize((o + d * t - tc) / tr);
    col = top * (0.55 + 0.6 * sat(n.y * 0.7 + 0.45));
    if (r2 < 0.25 && abs(n.x - n.y * 0.7) < 0.1) col = vec3(0.04); // bag strap
    if (n.y > 0.85 && n.z < 0.2) col = skin * 0.6;
    glow = 0.5 + 0.8 * sat(n.y * 0.5 + 0.5);
  }
  for (int i = 0; i < 2; i++) {
    float sx = i == 0 ? -1.0 : 1.0;
    vec3 ac = tc + vec3(sx * tr.x * 0.95, -0.06, -0.05 - lean);
    vec3 ar = vec3(0.05, 0.17, 0.07);
    t = hitEll(o, d, ac, ar);
    if (t < best) { best = t; hit = true; vec3 n = normalize((o + d * t - ac) / ar); col = (n.y < -0.2 && r1 < 0.6 ? skin * 0.7 : top * 0.8) * (0.7 + 0.4 * n.y); glow = 0.6 + 0.3 * n.y; }
  }
  return hit;
}

#ifndef FL_CAR
/** Hips, thighs, shins and shoes of a seated figure whose hips are at hip. */
bool legs(vec3 o, vec3 d, vec3 hip, float floorY, float r, inout float best, inout vec3 col, inout float glow) {
  vec3 cloth = r < 0.4 ? vec3(0.07, 0.1, 0.18) : r < 0.65 ? vec3(0.07) : r < 0.88 ? vec3(0.18, 0.18, 0.19) : vec3(0.27, 0.22, 0.15);
  bool hit = false;
  float t = hitEll(o, d, hip, vec3(0.16, 0.11, 0.13));
  if (t < best) { best = t; hit = true; col = cloth; glow = 0.5; }
  for (int i = 0; i < 2; i++) {
    float sx = i == 0 ? -0.09 : 0.09;
    vec3 a = hip + vec3(sx, -0.02, -0.04), knee = hip + vec3(sx * 1.2, 0.0, -0.42), foot = vec3(knee.x, floorY + 0.08, knee.z - 0.05);
    t = hitCap(o, d, a, knee, 0.075);
    if (t < best) { best = t; hit = true; float up = sat((o.y + d.y * t - hip.y) * 6.0 + 0.5); col = cloth * (0.7 + 0.6 * up); glow = 0.4 + 0.4 * up; }
    t = hitCap(o, d, knee, foot, 0.058);
    if (t < best) { best = t; hit = true; col = cloth * 0.8; glow = 0.45; }
    t = hitEll(o, d, foot + vec3(0.0, -0.03, -0.06), vec3(0.055, 0.05, 0.12));
    if (t < best) { best = t; hit = true; col = vec3(0.02); glow = 0.4; }
  }
  return hit;
}
#endif
vec3 busInside(vec3 o, vec3 d, out float thru, out float glow) {
#ifdef FL_CAR
  thru = 0.0; glow = 0.0; return vec3(0.0);
#else
  vec4 c0 = D(6), c1 = D(7), c2 = D(8);
  float hw = c0.x, z0 = c0.y, z1 = c1.x, pitch = c2.x;
  bool upper = c2.y > 0.0 && o.y > c2.y + 0.1;
  float fl = upper ? c2.y : c2.z, ce = upper || c2.y <= 0.0 ? c1.z : c2.y - 0.1;
  vec3 dd = d + vec3(1e-5);
  float tx = max(((d.x > 0.0 ? hw : -hw) - o.x) / dd.x, 0.0);
  float ty = max(((d.y > 0.0 ? ce : fl) - o.y) / dd.y, 0.0);
  float tz = max(((d.z > 0.0 ? z1 : z0) - o.z) / dd.z, 0.0);
  float te = min(min(tx, ty), tz);
  vec3 e = o + d * te;
  float hgt = e.y - fl;
  thru = 0.0; glow = 0.35 + 0.75 * sat(hgt / 1.8);
  vec3 col = vec3(0.3, 0.3, 0.29);
  vec3 seatC = upper || c2.y <= 0.0 ? vec3(0.05, 0.17, 0.38) : vec3(0.42, 0.07, 0.06);
  bool entry = !upper && e.z < c0.z + 1.0;
  if (te == ty) {
    if (d.y > 0.0) {
      float ax = abs(e.x), s = 1.0 - smoothstep(0.06, 0.1, abs(ax - 0.5));
      float panel = 0.85 + 0.15 * step(0.04, fract(e.z / 1.2));
      col = mix(vec3(0.42) * panel, vec3(1.0), s);
      glow = (1.3 + 0.8 * exp(-abs(ax - 0.5) * 3.0)) * panel + s * 2.2;
      if (entry) { col *= 0.6; glow *= 0.6; }
    }
    else { col = vec3(0.07, 0.075, 0.08) * (0.8 + 0.4 * step(0.5, fract(e.z * 6.0))); glow = 0.45; }
  } else {
    float wy = upper ? 0.62 : 0.9;
    bool pillar = te == tx && abs(fract(e.z / 1.45) - 0.5) > 0.45;
    if (hgt > wy && e.y < ce - 0.12 && !pillar && (te == tx || d.z < 0.0)) { thru = 0.12; col = mix(vec3(0.06), vec3(0.12, 0.12, 0.13), uEnv.y); glow = mix(0.3, 0.7, uEnv.y); }
    else if (e.y >= ce - 0.12) { col = vec3(0.4); glow = 1.4; }
    else if (entry) { col = vec3(0.1, 0.1, 0.11); glow = 0.5; }
  }
#ifdef FL_FAR
  // too small for figures: seats and heads on a plane just inside the glass
  vec3 sp = o + d * min(te, 0.5 / max(abs(d.x), 0.25));
  float sy = sp.y - fl, su = (sp.z + sp.x) / pitch, sh = h21(vec2(floor(su), float(int(vMeta.w + 0.5) >> 16)));
  float sx = abs(fract(su) - 0.5) * pitch;
  float head = step(0.45, sh) * (1.0 - smoothstep(0.1, 0.16, length(vec2(sx, sy - 1.22))));
  float rows = max(1.0 - smoothstep(0.9, 1.08, sy), max(head, step(0.45, sh) * step(sx, 0.2) * step(sy, 1.12)));
  thru *= 1.0 - rows; glow = mix(glow, 0.5, rows);
  return mix(col, mix(seatC, vec3(0.2), 0.5), rows);
#else
  float best = te;
  int bits = int(vMeta.w + 0.5);
  float seed = float(bits >> 16);
  float load = 0.35 + 0.35 * h11(seed * 1.7 + 0.3) + (upper ? 0.1 : 0.0);
  float start = upper ? z0 + 0.5 : c0.z + 0.9;
  vec3 n;
  if (!upper) {
    float t = hitBox(o, d, vec3(0.0, fl + 0.4, z0 + 0.3), vec3(hw, 0.42, 0.2), n);
    if (t < best) { best = t; col = vec3(0.06) * (1.0 + n.y); thru = 0.0; glow = 0.25; }
    // cab screen, partition, wheel-arch boxes and card readers
    t = hitBox(o, d, vec3(0.2, fl + 0.5, c0.z + 0.1), vec3(0.03, 0.5, 0.55), n);
    if (t < best) { best = t; col = vec3(0.09, 0.09, 0.1) * (1.0 + n.y); thru = 0.0; glow = 0.5; }
    t = hitBox(o, d, vec3(0.7, fl + 0.85, c0.z + 0.6), vec3(0.48, 0.85, 0.03), n);
    if (t < best) { best = t; vec3 hp = o + d * t; float yy = hp.y - fl;
      col = yy > 1.05 ? vec3(0.05, 0.06, 0.065) : vec3(0.11, 0.11, 0.12);
      if (abs(yy - 1.05) < 0.03 || abs(hp.x - 0.25) < 0.03) col = vec3(0.2);
      if (abs(hp.x - 0.7) < 0.2 && abs(yy - 1.35) < 0.12) col = vec3(0.3, 0.32, 0.3) * (0.7 + 0.3 * step(0.5, fract(yy * 20.0)));
      thru = 0.0; glow = 0.55; }
    t = hitBox(o, d, vec3(-0.85, fl + 0.35, c0.z + 1.5), vec3(0.33, 0.35, 0.6), n);
    if (t < best) { best = t; col = vec3(0.1, 0.1, 0.11) * (1.0 + 0.6 * n.y); thru = 0.0; glow = 0.5; }
    for (int i = 0; i < 2; i++) {
      float pz = i == 0 ? z0 + 0.75 : c0.z + 0.7, px2 = i == 0 ? -0.1 : -0.45;
      t = hitBox(o, d, vec3(px2, fl + 0.9, pz), vec3(0.022, 0.9, 0.022), n);
      if (t < best) { best = t; col = vec3(0.6, 0.4, 0.03) * (0.8 + 0.3 * n.z); thru = 0.0; glow = 0.9; }
      t = hitBox(o, d, vec3(px2 - 0.08, fl + 1.1, pz), vec3(0.06, 0.15, 0.1), n);
      if (t < best) { best = t; vec3 hp = o + d * t - vec3(px2 - 0.08, fl + 1.1, pz);
        bool scr = n.x < -0.5 && abs(hp.y - 0.04) < 0.07 && abs(hp.z) < 0.07;
        col = scr ? vec3(0.1, 0.35, 0.6) : vec3(0.05, 0.12, 0.25); thru = 0.0; glow = scr ? 2.0 : 0.8; }
    }
    // overhead rail
    t = hitBox(o, d, vec3(-0.4, ce - 0.25, (z0 + z1) * 0.5), vec3(0.018, 0.018, (z1 - z0) * 0.5), n);
    if (t < best) { best = t; col = vec3(0.6, 0.4, 0.03); thru = 0.0; glow = 1.2; }
    float b0 = best; col = person(o, d, vec3(0.65, fl + 1.25, c0.z), seed, best, col);
    if (best < b0) { thru = 0.0; glow = 0.6; }
    if (legs(o, d, vec3(0.65, fl + 0.62, c0.z + 0.02), fl, 0.5, best, col, glow)) thru = 0.0;
    t = hitBox(o, d, vec3(0.65, fl + 0.3, c0.z + 0.05), vec3(0.24, 0.3, 0.24), n);
    if (t < best) { best = t; col = vec3(0.06) * (1.0 + n.y); thru = 0.0; glow = 0.4; }
  }
  // seat rows stepped along z; passengers are solid figures, seat backs are cut-outs
  float dirz = d.z >= 0.0 ? 1.0 : -1.0;
  float dzs = dirz * max(abs(d.z), 0.03);
  // walk the rows the ray crosses, nearest first
  float zA = o.z, zB = o.z + d.z * min(best, 8.0);
  float kA = floor((min(zA, zB) - 0.1 - start) / pitch + 0.5), kB = floor((max(zA, zB) + 0.4 - start) / pitch + 0.5);
  float k = dirz > 0.0 ? kA : kB;
  int steps = vMeta.z > 1.5 ? 2 : vMeta.z > 0.5 ? (flFill.w > 0.5 ? 6 : 4) : 7;
  float kMax = floor((z1 - 0.2 - start) / pitch);
  vec4 door = D(20); float halfL = D(0).x * 0.5;
  bool low = o.y - fl < 1.45 || d.y < 0.0;
  if (dirz > 0.0) k = max(k, 0.0); else k = min(k, kMax);
  for (int i = 0; i < 7; i++) {
    if (i >= steps || k < max(kA, 0.0) || k > min(kB, kMax)) break;
    float kk = k; k += dirz;
    float z = start + kk * pitch;
    float t = (z - o.z) / dzs;
    for (int j = 0; j < 4; j++) {
      // banks in the order the ray meets them
      int jj = d.x > 0.0 ? j : 3 - j;
      float cx = (jj < 2 ? -1.0 : 1.0) * (0.565 + 0.45 * float(jj == 0 || jj == 3 ? 1 : 0));
      // no seats in the exit doorway
      if (!upper && cx < 0.0 && z + halfL > door.x - 0.1 && z + halfL < door.z + 0.6) continue;
      float rowH = h21(vec2(kk + seed, float(jj) * 3.0 + (upper ? 17.0 : 1.0)));
      // keep the front row of the upper deck mostly free
      float occ = upper && kk < 0.5 ? load * 0.6 : load;
      if (rowH < occ) {
        vec3 sb = vec3(cx, fl + (upper ? 0.0 : 0.1), z);
        // cheap bound before the full figure
        vec3 bc = sb + vec3(0.0, 0.98, -0.15);
        float tb = dot(bc - o, d);
        if (tb > -0.3 && tb < best + 0.5 && length(o + d * tb - bc) < 0.5) {
          if (seated(o, d, sb, rowH / occ, best, col, glow)) thru = 0.0;
        }
        if (low && !upper) {
          vec3 lc = sb + vec3(0.0, 0.4, -0.35);
          float tl = dot(lc - o, d);
          if (tl > -0.3 && tl < best + 0.5 && length(o + d * tl - lc) < 0.5) {
            if (legs(o, d, sb + vec3(0.0, 0.55, -0.14), fl, fract(rowH * 57.3), best, col, glow)) thru = 0.0;
          }
        }
      }
    }
    if (abs(d.z) > 0.02 && t > 0.0 && t < best) {
      vec3 p = o + d * t;
      float ax = abs(p.x), y = p.y - fl;
      bool gap = !upper && p.x < 0.0 && z + halfL > door.x - 0.1 && z + halfL < door.z + 0.6;
      if (gap) { }
      else if (!upper && abs(ax - 0.33) < 0.018 && mod(kk, 2.0) < 0.5) { best = t; col = vec3(0.65, 0.43, 0.04); thru = 0.0; glow = 0.6 + 0.5 * sat(y / 1.8); }
      else if (ax > 0.34 && ax < hw) {
        float sx = (fract((ax - 0.34) / 0.45) - 0.5) * 0.45;
        float back = sdBox(vec2(sx, y - 0.72), vec2(0.15, 0.25)) - 0.06;
        if (back < 0.0 || (y < 0.5 && y > 0.0 && abs(sx) < 0.2)) {
          best = t; float up = sat((y - 0.4) / 0.63);
          col = y < 0.42 ? vec3(0.07) : seatC * (0.6 + 0.7 * up);
          if (y > 0.97) col = vec3(0.35);
          thru = 0.0; glow = 0.35 + 0.9 * up;
        }
      }
    }
  }
  if (abs(d.x) > 0.15 && vMeta.z < 2.5) for (int i = 0; i < 2; i++) {
    float px_ = (i == 0 ? -1.0 : 1.0) * sign(d.x) * 1.0;
    float t = (px_ - o.x) / d.x;
    if (t <= 0.0 || t > best) continue;
    vec3 p = o + d * t;
    float kq = floor((p.z - start) / pitch + 0.5), z = start + kq * pitch;
    if (z < start - 0.01 || z > z1 - 0.2) continue;
    if (!upper && px_ < 0.0 && z + halfL > door.x - 0.1 && z + halfL < door.z + 0.6) continue;
    float y = p.y - fl, lz = p.z - z;
    if (abs(lz - (y - 0.5) * 0.15) < 0.045 && y > 0.4 && y < 1.03 || (abs(y - 0.45) < 0.05 && lz < 0.0 && lz > -0.42)) { best = t; col = seatC * (0.7 + 0.6 * sat(y - 0.4)); thru = 0.0; glow = 0.5 + 0.6 * sat(y - 0.3); break; }
  }
  return col;
#endif
#endif
}

// ---------- wheel face ----------
// tilt rounds the spokes in uv space; behind is the uv shift to the brake disc behind them.
// still is q without the wheel's spin, so the caliper stays put.
void rimFace(vec2 q, vec2 behind, vec2 still, float dust, float style, float px, inout vec3 alb, inout float rough, inout float metal, out vec2 tilt, out float cav) {
  float r = length(q), a = atan(q.y, q.x);
  float w = max(px, 0.006);
  float far = sat(px * 5.0 - 0.3);
  vec3 silver = vec3(0.78, 0.79, 0.81), darkM = vec3(0.04, 0.042, 0.046);
  vec3 face = silver; float cover; float spokes = 5.0;
  vec3 back = vec3(0.01); float bRough = 0.7, bMetal = 0.0;
  vec2 rad = q / max(r, 1e-3), tan2 = vec2(-rad.y, rad.x);
  float bev = 0.0, fRough = 0.32, fMetal = 0.85;
  cav = 1.0;
#ifndef FL_DETAIL
  if (r > 0.4 && r < 0.72 && style < 2.5) back = vec3(0.03);
#else
  if (style < 2.5 && px < 0.08) {
    // brake disc, caliper and the barrel wall behind the spokes
    vec2 b = q + behind; float br = length(b);
    float disc = aa(br - 0.74, w * 1.5) * smoothstep(0.42, 0.46, br);
    float score = 0.9 + 0.1 * sin(br * 160.0) * (1.0 - far);
    vec2 sb = still + behind;
    float sa = atan(sb.y, sb.x);
    // turned steel shows a pair of sheen lobes across the disc
    float lobe = pow(abs(cos(sa - 1.0)), 4.0);
    back = mix(back, vec3(0.1, 0.098, 0.095) * score * mix(0.6, 1.1, smoothstep(0.45, 0.7, br)) * (0.6 + 1.6 * lobe), disc);
    bRough = mix(0.7, 0.45, disc); bMetal = disc * 0.5;
    float cal = aa(max(abs(br - 0.68) - 0.08, (abs(sa - 0.35) - 0.3) * br) - 0.03, w * 1.5);
    back = mix(back, style > 0.5 && style < 1.5 ? vec3(0.3, 0.03, 0.02) : vec3(0.045, 0.045, 0.05), cal);
    bRough = mix(bRough, 0.5, cal); bMetal *= 1.0 - cal;
    cav = mix(mix(0.2, 0.45, disc), 0.6, cal);
  } else if (style < 2.5 && r > 0.4 && r < 0.72) back = vec3(0.03);
#endif
  float lip = smoothstep(0.91 - w, 0.91 + w, r);
  if (style > 4.5) { // bicycle / motorcycle
    spokes = style > 5.5 ? 12.0 : 5.0;
    float s = abs(fract(a / 6.2831853 * spokes) - 0.5) * (6.2831853 / spokes) * r;
    cover = aa(s - (style > 5.5 ? 0.012 : 0.045), w);
    if (style < 5.5 && r < 0.6 && r > 0.38) { back = vec3(0.45); }
    face = style > 5.5 ? silver * 0.7 : vec3(0.3, 0.3, 0.32);
    lip = smoothstep(0.92 - w, 0.92 + w, r);
    back *= 0.5;
  } else if (style > 3.5) { // bus steel
    float s = (fract(a / 6.2831853 * 10.0) - 0.5) * 0.628 * r;
    cover = 1.0 - aa(length(vec2(s, r - 0.72)) - 0.07, w);
    float nut = (fract(a / 6.2831853 * 10.0 + 0.5) - 0.5) * 0.628 * r;
    face = silver * (0.75 + 0.4 * aa(length(vec2(nut, r - 0.45)) - 0.04, w)) * mix(0.6, 1.0, smoothstep(0.3, 0.6, r));
    fRough = 0.42; fMetal = 0.55;
  } else if (style > 2.5) { // hubcap
    float s = (fract(a / 6.2831853 * 7.0) - 0.5) * 0.8976 * r;
    float hole = sdBox(vec2(s, r - 0.66), vec2(0.06, 0.1)) - 0.03;
    cover = 1.0 - aa(hole, w);
    face = vec3(0.42, 0.43, 0.44); fRough = 0.4; fMetal = 0.5;
    bev = -sign(s) * (1.0 - smoothstep(0.0, 0.04, hole)) * 0.5;
  } else {
    bool twin = style < 0.5 || style > 1.5;
    float seg = 6.2831853 / spokes;
    float ss = (fract(a / seg + 0.5) - 0.5) * seg * r, s = abs(ss);
    float c, hw;
    if (twin) { c = 0.04 + 0.13 * r; hw = mix(0.075, 0.05, r); }
    else { c = 0.0; hw = mix(0.15, 0.1, r); }
    float e = (s - c) / hw; // -1..1 across the spoke
    cover = aa(abs(s - c) - hw, w);
    // flat machined face with a narrow chamfer; the flank of the spoke shows darker beside it
    bev = sign(ss) * sign(e) * smoothstep(0.7, 0.95, abs(e)) * 0.5;
    float flank = aa(abs(s - c) - hw - 0.035, w) * (1.0 - cover);
    vec3 flankC = vec3(0.07, 0.07, 0.075);
    if (style > 1.5) { float cutF = aa(abs(s - c) - hw * 0.6, w); face = mix(darkM * 1.5, silver, cutF); fRough = mix(0.38, 0.28, cutF); }
    else if (style > 0.5) { face = mix(vec3(0.2, 0.2, 0.21), vec3(0.035), aa(s - mix(0.02, 0.045, r), w) * step(0.45, r)); fRough = 0.36; fMetal = 0.75; }
    else { face = silver * mix(0.8, 1.05, smoothstep(0.3, 0.9, r)) * mix(1.0, 0.7, smoothstep(0.6, 1.0, abs(e))); fRough = 0.22; fMetal = 1.0; }
    face = mix(face, flankC, flank * (1.0 - lip) * step(0.25, r));
    cover = max(cover, flank);
  }
  float hub = aa(r - (style > 3.5 && style < 4.5 ? 0.32 : 0.25), w);
  cover = max(max(cover, hub), lip);
#ifndef FL_DETAIL
  if (style < 3.5) face *= mix(1.0, 0.3, aa(r - 0.11, w));
#else
  if (style < 3.5) {
    // lug nuts around a plain centre cap
    float ls = (fract(a / 1.2566371) - 0.5) * 1.2566371 * r;
    float nut = aa(length(vec2(ls, r - 0.185)) - 0.028, w) * (1.0 - far);
    face *= mix(1.0, 0.3, max(aa(r - 0.11, w), nut * 0.8));
  }
#endif
  // brake dust settles heaviest around the hub and in the barrel
  float bd = dust * (style > 4.5 ? 0.2 : 1.0) * mix(0.32, 0.12, smoothstep(0.25, 0.95, r));
  face = mix(face, vec3(0.16, 0.13, 0.105), bd);
  fRough = mix(fRough, 0.55, bd); fMetal *= 1.0 - bd * 0.4;
  back = mix(back, vec3(0.06, 0.05, 0.042), dust * 0.3);
  cover = mix(cover, style > 2.5 && style < 4.5 ? 0.85 : (style > 4.5 ? 0.3 : 0.5), far);
  alb = mix(back, face, cover);
  rough = mix(bRough, fRough, cover);
  metal = mix(bMetal, fMetal, cover);
  cav = mix(cav, 1.0, cover);
  float lipE = clamp((r - 0.955) / 0.045, -1.0, 1.0) * lip;
  tilt = (tan2 * bev * 0.6 * (1.0 - max(hub, lip)) + rad * (lipE * 0.6 - 0.3 * (1.0 - lip) * (1.0 - r * 0.6))) * cover * (1.0 - far);
}

// ---------- per-pixel body normals ----------
#ifndef FL_FAR
uniform sampler2D uNorm;
uniform float uNormInv;
/** c: core z0, z1, y0, y1. k: lowest elevation, first row, rows. */
vec3 bakedN(vec3 p, vec4 c, vec4 k) {
  float zc = clamp(p.z, c.x, c.y), yc = clamp(p.y, c.z, c.w);
  vec3 d = vec3(abs(p.x), p.y - yc, p.z - zc);
  float az = atan(abs(d.z), max(d.x, 1e-5)) / 1.5707963;
  float u = d.z < 0.0 ? ${f(NM_END)} * (1.0 - az) : d.z > 0.0 ? 1.0 - ${f(NM_END)} * (1.0 - az) : mix(${f(NM_END)}, ${f(1 - NM_END)}, (zc - c.x) / (c.y - c.x));
  float el = atan(d.y, length(d.xz)), level = c.w - c.z;
  float v = sat(level > 0.0 ? (yc - c.z + max(el, 0.0) / 1.5707963 * ${f(NM_FAN)}) / (level + ${f(NM_FAN)}) : (el - k.x) / (1.5707963 - k.x));
  vec2 e = textureLod(uNorm, vec2((u * ${f(NM_W - 1)} + 0.5) / ${f(NM_W)}, (k.y + v * (k.z - 1.0) + 0.5) * uNormInv), 0.0).xy;
  vec3 n = vec3(1.0 - abs(e.x) - abs(e.y), e);
  if (n.x < 0.0) n.yz = (1.0 - abs(e.yx)) * vec2(e.x < 0.0 ? -1.0 : 1.0, e.y < 0.0 ? -1.0 : 1.0);
  n.x *= p.x < 0.0 ? -1.0 : 1.0;
  return normalize(n);
}
#endif
vec3 toViewDir(vec3 n) {
  float c = cos(vRot.y), s = sin(vRot.y); n = vec3(n.x, c * n.y - s * n.z, s * n.y + c * n.z);
  c = cos(vRot.x); s = sin(vRot.x); n = vec3(c * n.x + s * n.z, n.y, -s * n.x + c * n.z);
  return mat3(viewMatrix) * n;
}
vec3 toView(vec3 n) { return normalize(toViewDir(n)); }

`;
export const FRAG_PARS = FRAG_PARS_A + MIRROR_PARS + WEAR_PARS + FRAG_PARS_B;

export const FRAG_MAIN = /* glsl */ `
{
  if (vState.y > 0.0 || vState.z < 1.0) { float ig = ign(gl_FragCoord.xy); if (ig < vState.y || ig >= vState.z) discard; }
  int slotCode = int(vSlot + 0.5);
  flSlot = slotCode & 15; flNear = slotCode >> 4;
  int mat = int(vMeta.x + 0.5);
  int bits = int(vMeta.w + 0.5);
  int lflags = int(vC.w + 0.5);
  float lod = vMeta.z;
  vec3 V = normalize(vViewPosition);
  float nv = sat(dot(normal, V));
  vec3 alb = vCol.rgb; float rough = 0.55, metal = 0.0; vec3 em = vec3(0.0);
  float lamp = uEnv.w, gain = uEnv.z, night = uEnv.y;
  if (bit(bits, 32768)) { lamp = 0.0; gain = 0.0; } // parked
  float brake = vState.x;
  float left = vLocal.x < 0.0 ? 1.0 : 0.0;
  float blink = left > 0.5 ? float(bits & 1) : float((bits >> 1) & 1);
  float seed = float(bits >> 16) / 128.0;
  vec3 Lp = vLocal, Ln = normalize(vLocalN);
  vec3 dpx = dFdx(Lp), dpy = dFdy(Lp);
  float px = max(length(dpx) + length(dpy), 1e-4) * 0.7;
  vec2 duvx = dFdx(vUv), duvy = dFdy(vUv);
  float uvp = max(length(duvx) + length(duvy), 1e-5) * 0.7;
  vec3 warm = vec3(1.0, 0.93, 0.84), amber = vec3(1.0, 0.42, 0.07), red = vec3(1.0, 0.012, 0.006);
#ifndef FL_FAR
  vec3 dnx = dFdx(Ln), dny = dFdy(Ln);
  flFoot = min(max(length(dnx), length(dny)), 0.3);
#endif
  float pxMin = max(min(length(dpx), length(dpy)), 1e-4);
  vec2 uvTilt = vec2(0.0);
  float close = 1.0 - smoothstep(0.004, 0.012, pxMin); // fine surface detail fades out by about ten metres
  float wear = wearOf(seed);
  flItems = pxMin < 0.008 || flFill.w > 0.5;

  if (mat == 0) {
    vec4 A = vec4(0.0), B = vec4(0.0);
    vec4 dims = D(0), wr = D(3), ax = D(9), m18 = D(18); // wr: cx, r, arc, off ; ax: ppm, s0, y0, t0
    float s = Lp.z + dims.x * 0.5;
    bool isRear = Lp.z > 0.0;
    bool cab = vUv.y > 0.5;
    float axx = abs(Lp.x);
    float dEnd = isRear ? dims.x - s : s;
    float rk = cab ? 0.0 : vUv.x;
    float dd = dEnd - rk * (1.0 - smoothstep(wr.y * 0.6, wr.y * 1.2, dEnd - rk));


    float eu = dd >= wr.y ? dd - wr.w : (axx <= wr.x ? axx : wr.x + wr.y * atan(axx - wr.x, max(wr.y - dd, 1e-4)));
    float sig = cab ? s : (isRear ? dims.x - wr.w - eu : eu + wr.w);
    // metres per pixel along the strip, from derivatives of position only
    float tpp = px * ax.x;
    vec2 g1 = vec2(tpp, 0.0) * uMarksInv, g2 = vec2(0.0, tpp) * uMarksInv;
    vec4 covA, covB;
    vec4 m27 = D(27);
    vec4 altI = D(25);
    bool altOn = altI.y > 0.5 && bit(bits, 128);
    vec2 q = vec2(eu, Lp.y);
    bool onTop = false;
    float lodK = sat((tpp - 1.5) / 5.0);
    if (mat == 0) {
      float topW = cab ? smoothstep(m18.y - 0.06, m18.y + 0.06, 1.0 - abs(Ln.x)) : smoothstep(m18.x - 0.05, m18.x + 0.05, Ln.y);
      if (ax.w > 50.0) topW = 0.0;
      if (topW < 1.0) {
        vec4 rect = D(Lp.x < 0.0 ? 2 : 1); float su = sig;
        if (altOn && !cab && dEnd < ${ALT_REACH.toFixed(2)}) { rect = D(24); if (isRear) su -= altI.x; }
        vec2 u = markUv(rect, vec2(su - ax.y, Lp.y - ax.z) * ax.x);
        A = textureGrad(uMarks, vec3(u, 0.0), g1, g2); B = textureGrad(uMarks, vec3(u, 1.0), g1, g2);
        if (!cab && m18.w < 0.5) A.x = 0.0;
      }
      if (topW > 0.0) {
        float tu = s;
        if (cab && isRear) tu += (dims.z - Lp.y) * D(10).y;
        vec2 u = markUv(D(5), vec2(tu - ax.w, axx) * ax.x);
        vec4 A2 = textureGrad(uMarks, vec3(u, 0.0), g1, g2), B2 = textureGrad(uMarks, vec3(u, 1.0), g1, g2);
        if (!cab) A2.x = 0.0;
        float keepM = cab ? B.x * (1.0 - step(0.99, topW)) : 0.0;
        float keepS = max(A.w, A2.w) * (1.0 - step(0.99, topW));
        A = mix(A, A2, topW); B = mix(B, B2, topW);
        A.w = max(A.w, keepS);
        B.x = max(B.x, keepM);
      }
      onTop = topW > 0.5;
      if (onTop) q = vec2(s, axx);
      float w = clamp(tpp / 6.0, 0.05, 0.5), wg = clamp(tpp / 12.0, 0.02, 0.5);
      covA = smoothstep(0.5 - w, 0.5 + w, A);
      covB = smoothstep(vec4(0.5 - w, 0.5 - w, 0.5 - wg, 0.5 - w), vec4(0.5 + w, 0.5 + w, 0.5 + wg, 0.5 + w), B);
      covB.zw = mix(covB.zw, clamp(vec2(B.z * mix(2.2, 3.2, lamp) - mix(0.2, 0.05, lamp), B.w * 2.6), 0.0, 1.0), lodK);
      covA.x = mix(covA.x, clamp((A.x - 0.2) * 1.8, 0.0, 1.0), lodK);
      // shut lines: a gap a few millimetres wide, filtered over the pixel
      float sdT = ${f(SEAM_MIN - 0.45)} - (A.w - 0.5) * ${f(2 * SPREAD)}; // texels from the centre
      float fw = max(tpp * 0.6, 0.2);
      float gap = (1.0 - smoothstep(0.0, 0.2 + fw, sdT)) * clamp(0.0105 * ax.x / (0.65 + fw), 0.3, 0.7);
#ifdef FL_NEAR
      vec2 sf = (vec2(A.z, B.y) - 0.5) * ${f(2 * SEAM_REACH)}, sw2 = max(fwidth(sf), 0.02);
      if (m27.w > 0.5 && tpp < 1.6) {
        float line = A.w > 0.35 ? seamLine(sf, sw2, 0.003 * ax.x, (length(dpx) + length(dpy)) * ax.x * 1.5 + 0.1) : 0.0;
        gap = mix(min(line, 0.92), gap, smoothstep(0.9, 1.6, tpp));
      }
#endif
      if (m27.w > 0.5) {
        vec2 ps = bit(lflags, 8) ? policeStripes(onTop ? q : vec2(sig, Lp.y), onTop, isRear, eu, max(px, 0.002)) : vec2(0.0);
        covA.z = ps.x; covB.y = ps.y;
      }
      covA.w = A.w > 0.02 ? mix(gap, sat((A.w - 0.1) * 1.2) * 0.6, lodK) : 0.0;
      #ifdef FL_LET
      if (m27.w > 0.5 && m18.w > 0.5 && Ln.z > 0.3) {
        // rectangular window framed in the back wall of a short cab
        vec4 bp = D(63);
        if (bp.x > 0.0 && s > bp.x - 0.12) {
          float pd = sdBox(vec2(axx, Lp.y - (bp.z + bp.w) * 0.5), vec2(bp.y, (bp.w - bp.z) * 0.5) - 0.04) - 0.04;
          float pw = max(px, 0.002);
          covA = vec4(aa(pd, pw), aa(pd - 0.03, pw), 0.0, 0.0);
          A.x = 0.5 - pd * ax.x / 6.0;
        }
      }
#endif
    }

#ifdef FL_NEAR
    bool near = !cab;
    bool cutBody = m27.x > 0.5;
    if (near) {
      if (cutBody && vSink < 0.5 && !onTop && dEnd < 1.2 && (A.y > 0.5 || B.z > 0.5 || B.w > 0.5)) {
        vec2 cq = vec2(eu + (isRear ? 10.0 : 0.0), Lp.y);
        for (int i = 0; i < 6; i++) {
          vec4 cb = D((altOn ? 34 : 28) + i);
          bool isLamp = cb.w > 5.0;
          if (isLamp) cb.w -= 10.0;
          if (cb.w > 0.0 && inRect(cq, cb) > 0.5) {
            if (isLamp ? (B.z > 0.5 || B.w > 0.45) : (A.y > 0.5 && B.x < 0.5)) discard;
          }
        }
      }
      vec4 nk = D(49);
      if (nk.z > 0.0) Ln = bakedN(Lp, D(48), nk);
    } else Ln = bakedN(Lp, D(50), D(51));
    flNrm = toView(Ln);
    nv = sat(dot(flNrm, V));
#elif !defined(FL_FAR)
    // one-piece bodies keep smooth corners on their nearest level
    if (lod < 0.5 && !cab) {
      vec4 nk = D(49);
      if (nk.z > 0.0) { Ln = bakedN(Lp, D(48), nk); flNrm = toView(Ln); nv = sat(dot(flNrm, V)); }
    }
#endif
    vec3 paint = vA.rgb;
    float pm = vA.a;
    if (bit(lflags, 2)) {
      // legacy operator livery: purple sweeping up toward the tail, red-orange over the upper rear
      float u = sat(s / dims.x), yy = Lp.y / dims.z, e = max(px / dims.z, 0.002);
      bool dd2 = dims.z > 4.0;
      float lo = dd2 ? aa(yy - mix(0.42, 0.08, smoothstep(0.0, 0.9, u)), e) : aa(abs(yy - 0.21) - mix(0.13, 0.05, smoothstep(0.0, 0.5, u)), e) ;
      float hi = dd2 ? aa(mix(1.05, 0.55, smoothstep(0.3, 0.8, u)) - yy, e) : aa(mix(0.95, 0.25, smoothstep(0.55, 0.8, u)) - yy, e);
      if (!dd2) lo = max(lo, aa(yy - (0.42 - u * 1.2), e));
      paint = mix(paint, vC.rgb, hi);
      paint = mix(paint, vB.rgb, lo);
    } else {
      vec3 pb = vB.rgb, pc = vC.rgb;
      if (bit(lflags, 1)) {
        vec2 cq = onTop ? q : vec2(sig, Lp.y);
        vec2 cg = cq / 0.07;
        float chk = mod(floor(cg.x) + floor(cg.y), 2.0);
        vec3 ck2 = vec3(0.45, 0.03, 0.02);
        pc = mix(mix(vC.rgb, ck2, chk), (ck2 + vC.rgb) * 0.5, sat(px * 20.0 - 0.3));
      }
      if (bit(lflags, 4)) {
        // two-tone: contrast roof above the belt
        if (cab && Lp.y > D(7).z - 0.08) { paint = vB.rgb; pb = vB.rgb; pc = vB.rgb; }
      }
      paint = mix(mix(paint, pb, covA.z), pc, covB.y);
    }
#ifdef FL_LET
    int nLet = int(m27.y + 0.5);
    for (int i = 0; i < 4; i++) {
      if (i >= nLet) break;
      vec4 lr4 = D(40 + i * 2), li = D(41 + i * 2);
      vec2 lp, lx, ly;
      if (li.x < 0.5) { // bonnet, mirrored so it reads correctly in the mirrors of drivers ahead
        if (s > 1.2) continue;
        lp = vec2(Lp.x, s); lx = dpx.xz; ly = dpy.xz;
      } else if (li.x < 1.5) {
        if (dEnd > 0.6 || !isRear) continue;
        lp = Lp.xy; lx = dpx.xy; ly = dpy.xy;
      } else if (li.x > 2.5 && li.x < 3.5) {
        if (dEnd > 0.8 || isRear) continue;
        lp = vec2(-Lp.x, Lp.y); lx = dpx.xy; ly = dpy.xy;
      } else {
        if (axx < dims.y * 0.35 || (li.x > 3.5 && (li.x > 4.5) != (Lp.x < 0.0))) continue;
        float sg = Lp.x < 0.0 ? 1.0 : -1.0;
        lp = vec2((s - lr4.x) * sg + lr4.x, Lp.y); lx = vec2(dpx.z * sg, dpx.y); ly = vec2(dpy.z * sg, dpy.y);
      }
      vec2 luv = (lp - lr4.xy) / lr4.zw + 0.5;
      bool wide = li.y < 1.5;
      float cell = li.y < 2.5 ? 8.0 : li.y < 3.5 && !bit(lflags, 2) ? 7.0 : vD.w;
      float lt = letterAt(luv, lx / lr4.zw, ly / lr4.zw, wide, cell);
      vec3 ink = li.y > 2.5 ? vD.rgb : li.y < 0.5 ? vec3(0.55, 0.01, 0.01) : li.y < 1.5 ? vC.rgb : luv.y > 0.42 ? vec3(0.01, 0.03, 0.25) : vec3(0.55, 0.01, 0.01);
      paint = mix(paint, ink, lt);
    }
#endif
    alb = paintShade(paint, pm, nv);
    bool longBody = dims.x > 8.0;
    float grime = 0.0, scuff = 0.0, mottle = 0.0, panelV = 0.0;
    vec4 gn = vec4(0.5);
    vec4 pnl = D(52);
    float above = Lp.y - pnl.w; // height over the lower edge
    // each vehicle's finish differs a little
    float finish = fract(seed * 3.17 + 0.4);
#if !defined(FL_DETAIL) && !defined(FL_FAR)
    grime = (1.0 - smoothstep(0.0, 0.4, above)) * (longBody ? 0.6 : 0.25) * wear;
    if (flFill.w > 0.5) { gn = grainAt(Lp + seed * 7.0, Ln, 0.45, px); grime *= 0.5 + gn.g; mottle = (gn.a - 0.5) * 1.4; }
#elif defined(FL_NEAR)
    // cars and vans are kept clean: a faint, uneven film low down and behind each wheel
    if (above < 0.6) {
      vec4 w0 = D(11), w1 = D(13);
      float dz0 = Lp.z - w0.z, dz1 = Lp.z - w1.z, dz = abs(dz0) < abs(dz1) ? dz0 : dz1;
      float spray = dz > 0.0 ? sat(1.0 - (dz - abs(w0.w)) * 0.8) : sat(1.0 + dz * 2.0);
      float low = 1.0 - above / 0.6;
      float uneven = 0.75 + 0.25 * sin((Lp.z + Lp.x) * 2.3 + seed * 40.0 + sin(Lp.y * 5.0 + Lp.z));
      grime = (0.3 + 0.7 * spray) * low * low * uneven * wear * 0.5;
    }
#elif defined(FL_DETAIL)
    // road film gathers low on the body and fans out behind each wheel
    float reach = longBody ? 1.3 : 0.75;
    gn = grainAt(Lp + seed * 7.0, Ln, longBody ? 0.22 : 0.45, px);
    mottle = longBody ? (gn.a - 0.5) * 1.4 + (gn.g - 0.5) * 0.6 : (gn.a - 0.5) * 0.4;
    if (above < reach || longBody) {
      vec4 w0 = D(11), w1 = D(13);
      float dz0 = Lp.z - w0.z, dz1 = Lp.z - w1.z, dz = abs(dz0) < abs(dz1) ? dz0 : dz1;
      float wr0 = abs(w0.w);
      float spray = (dz > 0.0 ? exp(-max(dz - wr0 * 0.8, 0.0) * (longBody ? 0.7 : 1.4)) : exp(dz * 3.0)) * (1.0 - smoothstep(w0.y, w0.y + wr0 * 1.5, Lp.y));
      float arch = 1.0 - smoothstep(wr0, wr0 + 0.25, length(vec2(dz, Lp.y - w0.y)));
      float low = 1.0 - smoothstep(0.0, reach * (0.45 + 0.5 * gn.r), above);
      float tail = isRear ? (1.0 - smoothstep(0.0, 0.5, dEnd)) * (1.0 - smoothstep(0.1, reach, above)) : 0.0;
      grime = sat((low * 0.7 + spray * 0.6 + arch * 0.3 + tail * 0.4) * (0.6 + 0.8 * gn.g)) * wear * 0.6;
      {
        // faint rain streaks running down the panels
        float st = textureLod(uGrain, vec2((Lp.z + Lp.x) * 0.9 + seed, Lp.y * 0.06), max(log2(px * 110.0), 0.0)).g;
        grime = max(grime, smoothstep(0.5, 0.85, st) * 0.22 * wear * (1.0 - smoothstep(1.0, 3.0, Lp.y)));
      }
      // scuffs on bumper corners and sills
      float zone = max((1.0 - smoothstep(0.3, 0.9, dEnd)) * smoothstep(0.3, 0.6, axx) * (1.0 - smoothstep(0.25, 0.5, above)), (1.0 - smoothstep(0.05, 0.2, above)) * 0.8);
      if (longBody && zone > 0.0 && close > 0.0 && pxMin < 0.006) scuff = scuffs(vec2(sig + seed * 3.0, Lp.y), pxMin) * zone * close * wear;
    }
    // panels: bonnet or boot, wings, doors and roof each sit and weather slightly differently
    float pid = Ln.y > 0.75 || (cab && onTop) ? (cab ? 9.0 : isRear ? 8.0 : 7.0) : (s < pnl.x ? 1.0 : s < pnl.y ? 2.0 : s < pnl.z ? 3.0 : 4.0) + left * 10.0;
    if (longBody && !onTop) pid = floor(s / 1.5) + step(1.4, Lp.y) * 20.0 + left * 40.0;
    float ph1 = h11(pid * 1.37 + seed * 91.0), ph2 = h11(pid * 2.71 + seed * 57.0);
    panelV = ph1 - 0.5;
    flTilt += vec3(ph2 - 0.5, ph1 - 0.5, ph2 - 0.5) * (longBody ? 0.02 : 0.005 * smoothstep(0.6, 1.2, dEnd));
    // faint waviness in the pressing
    flTilt += vec3(0.0, gn.r - 0.5, gn.a - 0.5) * 0.012;
#endif
    float film = grime * 0.5;
    alb *= 1.0 + panelV * 0.04 + (finish - 0.5) * 0.05;
    alb = mix(alb, DUST, film);
    alb = mix(alb, vec3(0.3, 0.29, 0.28), scuff * 0.2);
    rough = mix(0.5, 0.3, pm) + grime * 0.3 + mottle * 0.06;
    metal = pm * PAINT_METAL * (1.0 - grime * 0.6);
    flMetal = pm * (1.0 - grime);
    flCoat = (0.86 + 0.14 * finish - panelV * 0.12) * (1.0 - grime * 0.65) * (1.0 - scuff * 0.6);
    flPaint = 1.0;
    flCoatR = grime * 0.012 + (1.0 - finish) * 0.004 + scuff * 0.03;
#ifdef FL_NEAR
    float fk = 1.0 - smoothstep(0.0015, 0.004, px);
    if (flFill.w > 0.5 && close > 0.0) {
      // orange peel in the clear coat
      vec2 op = grainAt(Lp, Ln, 3.0, pxMin).gb - 0.5;
      flTilt += vec3(op.x, op.y, op.x - op.y) * 0.006 * close;
    }
    if (pm > 0.05 && fk > 0.0) {
      flFlake = (h31(floor(Lp * 300.0)) - 0.5) * 2.0 * fk;
      alb *= 1.0 + flFlake * 0.05 * pm;
    }
#endif
#if defined(FL_BUS) || defined(FL_FAR)
    if (longBody) {
      // coachwork: glossy enamel over gently crowned panels
      flCoat *= mix(0.65, 0.55, night); flPaint = 0.5; rough = 0.5 + grime * 0.2; flCoatR += 0.006;
      alb *= mix(0.86, 1.04, smoothstep(0.3, 2.2, Lp.y)) * (1.0 + mottle * 0.06);
      alb = nightCoat(alb, Lp, night);
      // the nose catches light from the traffic and lamps ahead
      flThru += alb * vec3(1.0, 0.95, 0.9) * (sat(-Ln.z) * night * uEnv.z * 0.09);
#ifndef FL_FAR
      float flank = smoothstep(0.7, 0.95, abs(Ln.x));
      float bow = (clamp((Lp.y - 0.85) / 0.6, -1.0, 1.0)) * 0.07 * (1.0 - smoothstep(1.4, 1.8, Lp.y));
      flTilt += flank * vec3(0.0, bow + (gn.r - 0.5) * 0.05, (gn.a - 0.5) * 0.05);
      flTilt.x += (1.0 - flank) * (1.0 - abs(Ln.y)) * Lp.x * 0.05;
#endif
    }
#endif

    float doorThru = 0.0, doorGlow = 0.0;
    float gs = covA.x, dk = covA.y, sm = covA.w, mt = covB.x, gl = covB.z, bl = covB.w;
#ifdef FL_BUS
    if (isRear && dEnd < 0.5) { gl = 0.0; mt = 0.0; if (eu > 0.9 && Lp.y > 0.7 && Lp.y < 1.5) dk = 0.0; } // modelled lamps stand here
#endif
#if defined(FL_BUS) || defined(FL_FAR)
    if (vRot.z > 0.01 && left > 0.5 && abs(Ln.x) > 0.8 && !cab) {
      // plug doors: the leaves slide apart and uncover the step well
      for (int i = 0; i < 2; i++) {
        vec4 dr = D(19 + i);
        if (inRect(Lp.zy + vec2(dims.x * 0.5, 0.0), dr) > 0.5) {
          float hw2 = (dr.z - dr.x) * 0.5, c = abs(s - (dr.x + hw2)), openW = hw2 * vRot.z * 0.85;
          if (c < openW) {
            gs = 0.0; dk = 0.0; sm = 0.0; mt = 0.0; flCoat = 0.0; flTilt = vec3(0.0); metal = 0.0; rough = 0.8;
            vec3 rd0 = normalize(vRay);
            vec3 in0 = busInside(Lp + rd0 * 0.05, rd0, doorThru, doorGlow);
            // top step edge in safety yellow
            float rim = smoothstep(0.0, 0.25, openW - c) * smoothstep(dr.w, dr.w - 0.3, Lp.y);
            vec3 lit = in0;
            alb = in0 * (0.35 + 0.4 * rim);
            if (Lp.y < dr.y + 0.05) { alb = vec3(0.6, 0.42, 0.04); lit = alb; doorThru = 0.0; }
            else if (Lp.y < dr.y + 0.1) { alb = vec3(0.03); lit = alb; doorThru = 0.0; }
            if (c < 0.02) { alb = vec3(0.6, 0.4, 0.03); lit = alb; doorThru = 0.0; doorGlow = 0.8; }
            flAO = 0.6;
            em += lit * vec3(1.0, 0.95, 0.88) * doorGlow * night * gain * 0.6;
            flThru = uSky.rgb * doorThru * 0.5;
          } else { gs = 0.0; dk = 1.0; }
        }
      }
    }
#endif
    vec4 cr = D(23);
    if (cr.z > 0.0 && lod < 1.5 && !cab) {
      float dy = Lp.y - (cr.x + cr.y * s);
      float k = smoothstep(0.75, 0.95, abs(Ln.x)) * smoothstep(0.6, 1.2, s) * (1.0 - smoothstep(dims.x - 0.9, dims.x - 0.4, s)) * (1.0 - dk) * (1.0 - gl);
      float e2 = max(px, 0.02);
      flBend = k * cr.z * 0.6 * (smoothstep(-0.3, 0.0, dy) * (1.0 - smoothstep(-e2, e2 + 0.01, dy)) * -1.0 + 0.5 * smoothstep(-e2, e2 + 0.01, dy) * (1.0 - smoothstep(0.0, 0.12, dy)));
      // lower door sculpting
      float dl = Lp.y - (cr.x - 0.42 + cr.y * s * 1.3);
      flBend += k * cr.z * 0.6 * smoothstep(1.3, 1.7, s) * (1.0 - smoothstep(dims.x - 1.8, dims.x - 1.4, s)) * (smoothstep(-0.06, 0.0, dl) - smoothstep(0.0, 0.2, dl));
    }
    alb *= 1.0 - sm * 0.92; flCoat *= 1.0 - sm * 0.9; metal *= 1.0 - sm; flMetal *= 1.0 - sm;
    if (dk > 0.0) {
      float matte = (cab ? 0.0 : 1.0 - step(m18.z, Lp.y));
      // piano black above, grained unpainted plastic below
      vec3 tc = mix(vec3(0.008), vec3(0.03, 0.03, 0.031), matte);
      float tr = mix(0.4, 0.72, matte), tcoat = 0.7 * (1.0 - matte), tmet = 0.0, tspec = mix(1.0, 0.45, matte);
      tc = mix(tc, DUST * 0.6, matte * grime * (longBody ? 0.4 : 0.2));
#ifdef FL_DETAIL
#ifdef FL_BUS
      if (matte > 0.5) {
        float fine = close > 0.0 ? grainAt(Lp, Ln, 6.0, pxMin).b - 0.5 : 0.0;
        tc *= 1.0 + fine * 0.5 * close + (gn.r - 0.5) * (longBody ? 0.3 : 0.08);
        tc = mix(tc, vec3(0.1), scuff * 0.35);
        tr += fine * 0.2 * close + mottle * 0.1;
        flTilt += matte * dk * vec3(0.0, fine * 0.25 * close, 0.0);
      }
#endif
#endif
      if (!onTop && !cab && dEnd < 1.0) {
        vec4 gr = D(isRear ? 22 : altOn ? 26 : 21);
        bool louvred = false;
#ifdef FL_BUS
        if (isRear && inRect(q, gr) > 0.5) {
          louvred = true;
          // fine dark louvres set back into the panel
          float pitch = 0.05, ly = fract(Lp.y / pitch), lw = px / pitch;
          float blade = stripe(Lp.y / pitch, 0.55, lw);
          float inset = min(min(gr.z - q.x, q.y - gr.y), gr.w - q.y);
          float mull = aa(abs(mod(q.x + 0.2, 0.4) - 0.2) - 0.012, max(px, 0.004));
          tc = mix(vec3(0.004), vec3(0.045, 0.045, 0.047), max(blade, mull));
          tr = 0.6; tcoat = 0.0; tspec = 0.6 * blade;
          flTilt.y += dk * blade * (0.9 - ly) * 0.7 * (1.0 - sat(lw * 2.0 - 0.3));
          flAO *= mix(1.0, 0.6 + 0.4 * smoothstep(0.0, 0.08, inset) * smoothstep(0.5, 1.0, A.y), dk);
        }
#endif
        if (louvred) {}
        else if (vSink > 0.5) { tc = vec3(0.006); tr = 0.7; tcoat = 0.0; tspec = 0.3; }
        else if (inRect(q, gr) > 0.5) {
          float sty = isRear ? 1.0 : altOn ? D(10).w : D(10).z;
          float sc = 30.0;
          vec2 g = q * sc;
          float pat;
          float gw = clamp(px * sc, 0.02, 0.2);
          if (sty > 3.5 && sty < 4.5) { pat = 1.0 - smoothstep(0.2 - gw, 0.2 + gw, abs(fract(g.y * 0.6) - 0.5)); }
          else if (sty > 4.5) { vec2 dg = vec2(g.x + g.y, g.x - g.y) * 0.7; vec2 df = abs(fract(dg) - 0.5); pat = smoothstep(0.36 - gw, 0.36 + gw, max(df.x, df.y)); }
          else if (sty < 0.5 || sty > 2.5) {
            vec2 rr = vec2(1.0, 1.732);
            vec2 a = mod(g, rr) - rr * 0.5, b = mod(g - rr * 0.5, rr) - rr * 0.5;
            vec2 hx = abs(dot(a, a) < dot(b, b) ? a : b);
            pat = smoothstep(0.39 - gw * 0.5, 0.39 + gw * 0.5, max(hx.x, dot(hx, vec2(0.5, 0.866))));
          } else if (sty < 1.5) pat = 1.0 - smoothstep(0.23 - gw * 0.5, 0.23 + gw * 0.5, abs(fract(g.y * 0.9) - 0.5));
          else pat = 1.0 - smoothstep(0.2 - gw * 0.5, 0.2 + gw * 0.5, abs(fract(g.x * 0.9) - 0.5));
          pat = mix(pat, 0.35, sat(px * sc * 1.1 - 0.35));
          // recess: darker just inside the upper rim
          float inner = smoothstep(0.5, 1.0, A.y);
          bool chromed = sty > 2.5 && sty < 4.5;
          tc = mix(vec3(0.004), chromed ? vec3(0.45) : vec3(0.06), pat);
          tmet = chromed ? pat : 0.0; tr = chromed ? mix(0.6, 0.18, pat) : 0.5; if (chromed) flNeutral = 0.7 * dk; tcoat = chromed ? 0.0 : 0.4 * pat; tspec = 0.3 + 0.7 * pat;
#ifdef FL_DETAIL
          if (sty > 0.5 && sty < 1.5 || sty > 3.5 && sty < 4.5) flTilt.y += dk * pat * (fract(g.y * (sty > 3.5 ? 0.6 : 0.9)) - 0.5) * 1.2 * (1.0 - sat(px * sc * 1.1 - 0.35));
#endif
          flAO *= mix(1.0, (0.5 + 0.5 * pat) * (0.6 + 0.4 * inner), dk);
        }
      }
      if (dims.x > 8.0 && matte < 0.5) { flTint = max(flTint, dk * 0.8); tcoat = 0.3; flTilt *= 1.0 - dk; }
      flMetal *= 1.0 - dk; flSpec = mix(flSpec, tspec, dk); flCoatR *= 1.0 - dk;
      alb = mix(alb, tc, dk); rough = mix(rough, tr, dk); metal = mix(metal, tmet, dk); flCoat = mix(flCoat, tcoat, dk);
    }
    float mtOnly = mt * (1.0 - gl) * (1.0 - vSink);
    if (mtOnly > 0.0) {
      vec3 mc = vec3(0.78, 0.79, 0.8); float mr = 0.13 + grime * 0.2, mm = 1.0;
      // thin trim is shaded as one smooth strip, with a broader lobe and no per-texel bending
      float bendM = 0.15;
      mr = cab ? 0.28 : max(mr, 0.2); mm = cab ? 0.85 : 1.0;
#ifdef FL_DETAIL
      if (!onTop && !cab && axx < 0.12 && dEnd < 0.8) {
        vec4 bg = D((altOn ? 57 : 55) + (isRear ? 1 : 0));
        vec2 bq = vec2(Lp.x, Lp.y - bg.x) / max(bg.yz, vec2(0.01));
        if (bg.w > 0.5 && length(bq) < 1.15) {
          float em1 = emblem(bq, vMeta.y, max(px / bg.z, 0.03));
          mc = mix(vec3(0.015, 0.02, 0.03), mc, em1); mm = em1; mr = mix(0.3, 0.16, em1); bendM = bq.y * 0.3;
        }
      }
#endif
      alb = mix(alb, mc, mtOnly); rough = mix(rough, mr, mtOnly); metal = mix(metal, mm, mtOnly); flCoat *= 1.0 - mtOnly;
      flMetal *= 1.0 - mtOnly; flSpec = mix(flSpec, 1.0, mtOnly); flNeutral = max(flNeutral, 0.7 * mtOnly);
      // round off the strip so it catches both sky and road
      flBend += mtOnly * bendM;
    }
    if (gs > 0.0) {
      vec3 rd = normalize(vRay);
      vec4 c1 = D(7);
      bool bus = c1.w > 0.5 && c1.w < 1.5;
      float thru, lumi = 0.0; vec3 inside;
      vec3 o = Lp + rd * 0.01;
      if (bus) inside = busInside(o, rd, thru, lumi); else inside = carInside(o, rd, thru);
      float trans = bus ? mix(0.2, 0.26, night) : mix(0.12, 0.16, night);
      if (bus) trans *= mix(1.0, 0.75, smoothstep(0.5, 0.9, abs(Ln.x)) * (1.0 - night));
      if (!bus && Lp.z > D(6).z + 0.05) trans *= 1.0 - 0.65 * D(8).x;
      float sideG = bus ? 0.0 : cab ? 1.0 - smoothstep(0.3, 0.45, 1.0 - abs(Ln.x)) : smoothstep(0.5, 0.8, abs(Ln.x));
      float Fr = (bus ? 0.06 : mix(0.1, 0.05, sideG)) + (bus ? 0.6 : 0.9) * pow(1.0 - nv, 5.0);
      float keep = trans * (1.0 - Fr);
      // solar-control glass: a faint green-grey cast, deeper toward the header of the windscreen
      vec3 cast3 = bus ? vec3(0.86, 1.0, 0.98) : vec3(0.84, 0.95, 0.95);
      // the cabin is dim and low in contrast
      if (!bus) inside = mix(vec3(0.06), inside, 0.75) * (1.0 - 0.35 * sideG);
      float haze = 0.0, stick = 0.0; vec3 stickC = vec3(0.0);
#ifdef FL_DETAIL
      bool screenG = cab ? onTop : abs(Ln.z) > 0.6 && dEnd < 1.6;
      haze = smoothstep(0.45, 0.8, gn.a * 0.7 + gn.g * 0.3) * 0.5 * wear;
      if (screenG && flItems) {
        float len; vec2 gq = onScreen(Lp, dims.x * 0.5, D(isRear ? 54 : 53), len);
        float sw = D(8).w;
        if (!isRear) {
          // dust stays where the wipers do not reach, with faint arcs inside
          float R0 = min(len * 0.92, sw * 0.95);
          vec2 p0 = vec2(sw * 0.62, 0.0), p1 = vec2(-sw * 0.12, 0.0);
          float sw0 = swept(gq, p0, R0, 0.015), sw1 = swept(gq, p1, R0, 0.015);
          float clean = max(sw0, sw1);
          float rr = length(gq - (sw0 > 0.5 ? p0 : p1));
          float arcs = smoothstep(0.55, 0.8, textureLod(uGrain, vec2(rr * 1.7 + seed, 0.21), max(log2(pxMin * 220.0), 0.0)).g);
          haze = mix(0.55 + 0.4 * gn.g, haze * 0.5 + arcs * 0.35, clean) * wear;
        } else haze += (1.0 - smoothstep(0.0, 0.2, gq.y)) * 0.3 * wear;
        if (!bus) stick = glassSticker(gq, sw, len, isRear, seed, max(px, 0.002), stickC);
      }
      if (!bus) {
        float frit = onTop ? 1.0 - smoothstep(0.55, 0.95, A.x) : 1.0 - smoothstep(0.5, 0.7, A.x);
        float hdr = onTop && !isRear ? smoothstep(c1.z - 0.12, c1.z + 0.02, Lp.y) : 0.0;
        keep *= (1.0 - frit) * (1.0 - 0.6 * hdr);
        stick *= 1.0 - frit * 0.5;
      }
#endif
      vec3 seen = inside * keep * 1.5 * cast3;
#ifdef FL_NEAR
      if (onTop && isRear && close > 0.0) {
        // heater lines in the rear screen
        float hl = stripe(q.x / 0.035, 0.06, pxMin / 0.035);
        seen += vec3(0.03, 0.02, 0.015) * hl * close;
      }
#endif
      haze *= 0.5 - 0.3 * sideG;
      seen += DUST * haze * 0.035;
      alb = mix(alb, mix(seen + vec3(0.003), stickC * 0.6, stick), gs);
      rough = mix(rough, mix(0.05, 0.5, stick), gs); metal *= 1.0 - gs; flCoat *= 1.0 - gs;
      flMetal *= 1.0 - gs; flSpec = mix(flSpec, 1.0 - 0.6 * stick, gs); flTilt *= 1.0 - gs;
      flGlass = gs * (1.0 - stick); flHaze = haze * gs * 0.4;
      if (bus) { flTint = gs * 0.65; flF0 = 1.0 + 0.6 * gs * (1.0 - night); }
      else { flCarGlass = gs * (1.0 - stick) * (1.0 - sideG); flSideGlass = gs * (1.0 - stick) * sideG; flF0 = 1.0 + 0.5 * flCarGlass * (1.0 - 0.6 * night) - 0.6 * flSideGlass; }
      flThru = mix(uSky.rgb, uGnd, sat(0.5 - rd.y * 3.0)) * cast3 * thru * keep * gs * (1.0 - stick);
      if (bus) {
        // from further off the cabin keeps its light through raking glass; the ceiling is held back
        float off2 = smoothstep(0.015, 0.08, pxMin);
        vec3 cabC = (inside + 0.02 + 0.015 * off2) * mix(lumi, min(lumi, 1.4), off2);
        em += cabC * vec3(0.95, 0.97, 1.0) * night * mix(0.8, 1.15, off2) * gain * gs * (1.0 - Fr * mix(1.0, 0.5, off2));
      }
    }
    if (gl > 0.0) {
      float depth = sat(B.z * 2.0 - 1.0); // 0 at the rim, 1 deep inside
      float crisp = 1.0 - sat(tpp * 0.8 - 0.3);
      float bezel = (1.0 - smoothstep(0.1, 0.25, depth)) * crisp;
      vec3 lc, le; float lr, lm, lcoat = 1.0;
      float lg = D(10).x;
      if (!isRear) {
        float guide = mt;
        // smoked housing packed with small, varied reflector facets under a clear cover
        vec2 cellS = vec2(0.014, 0.012);
        vec2 fg = q / cellS; fg.x += floor(fg.y) * 0.5;
        vec2 fid = floor(fg), ff = fract(fg) - 0.5;
        float fk = crisp * (1.0 - sat(px / cellS.y * 1.8 - 0.4));
        float fh = h21(fid + 3.0);
        // each facet is a small dish; groups of them share a tone
        float group = h21(floor(q / vec2(0.07, 0.036)) + 11.0);
        float facet = mix(1.0, (0.88 + 0.22 * fh) * (0.9 + 0.2 * (ff.y + 0.5)), fk) * mix(1.0, 0.7 + 0.6 * group, crisp);
        float lensIn = smoothstep(0.3, 0.9, depth);
        lc = mix(vec3(0.05, 0.052, 0.058), vec3(0.42, 0.44, 0.47), lensIn * 0.85) * facet;
        lc = mix(lc, vec3(0.012), bezel); lc = mix(lc, vec3(0.62, 0.64, 0.66), guide);
        lr = 0.24; lm = 0.95 * (1.0 - guide) * (1.0 - bezel);
#ifdef FL_DETAIL
        float ftilt = gl * fk * (1.0 - guide) * (1.0 - bezel);
        flTilt += (cross(Ln, vec3(0.0, 1.0, 0.0)) * (ff.x * 0.4 + (fh - 0.5) * 0.3) + vec3(0.0, ff.y * 0.4 + (group - 0.5) * 0.7, 0.0)) * 0.4 * ftilt;
#endif
        flF0 = mix(flF0, 1.8, gl);
        float beam = mix(0.45, lensIn, crisp) * (1.0 - guide);
        // up close the light sits in small intense points and the housing stays dim
        float nearL = 1.0 - sat(tpp * 0.5 - 0.25);
        float coreL = smoothstep(0.5, 0.8, B.x);
        // by night the guides burn as broad white strips
        float lit = max(guide, lamp * smoothstep(0.4, 0.55, B.x));
        float hot = lit * mix(1.1, mix(2.5, 8.0 + 8.0 * coreL, nearL), lamp);
        float focus = 0.5;
#ifdef FL_NEAR
        if (lamp > 0.0) {
          vec4 hc4 = D(altOn ? 61 : 59);
          vec2 hq = (q - hc4.xy) / max(hc4.zw * vec2(2.6, 1.2), vec2(0.05));
          focus = exp(-dot(hq, hq) * 1.2);
        }
#endif
        // a row of small emitters for housings without their own lenses
        vec2 eg = vec2(fract(q.x / 0.09) - 0.5, 0.0);
        float pts = (1.0 - smoothstep(0.05, 0.2, abs(eg.x))) * smoothstep(0.6, 0.95, depth);
        float fill = lamp * mix(beam * 4.0 + 1.8 * (1.0 - bezel), ((0.6 + 3.0 * focus) * (0.5 + 0.5 * beam) + pts * 6.0 * focus + 0.12) * (1.0 - bezel) * facet, nearL);
        le = mix(warm, vec3(0.93, 0.96, 1.0), lamp) * gain * lg * (hot + fill * mix(0.9, 1.4, nv * nv));
      } else {
        float guide = mt;
        vec4 tz = D(altOn ? 4 : 17);
        // red lens over a ribbed reflector
        float rk2 = crisp * (1.0 - sat(px * 60.0 - 0.4));
        float rib = sin(q.x * 300.0);
        float facet = mix(1.0, 0.75 + 0.25 * rib, rk2);
        float inner = mix(0.6, smoothstep(0.15, 0.7, depth), crisp);
        lc = vec3(0.3, 0.012, 0.012) * facet * (0.4 + 0.6 * inner) + vec3(0.2, 0.02, 0.02) * guide;
        lc = mix(lc, vec3(0.05, 0.003, 0.004), bezel * 0.8);
        lr = 0.28; lm = 0.45 * inner; lcoat = 0.9;
#ifdef FL_DETAIL
        flTilt += cross(Ln, vec3(0.0, 1.0, 0.0)) * rib * 0.18 * rk2 * gl;
#endif
        if (Lp.y < tz.x) {
          // unlit bumper reflector
          float prism = mix(1.0, 0.7 + 0.6 * step(0.5, fract((q.x + q.y) * 90.0)), crisp);
          lc = vec3(0.22, 0.008, 0.008) * prism; le = vec3(0.0); lm = 0.3;
        } else {
          // braking lights one compact cell of the cluster, with a hotter core
          float zw = max(px, 0.03);
          // a negative half width marks a tall lamp, whose cell is a band across it
          float off = abs((tz.z < 0.0 ? Lp.y : eu) - tz.y), hwz = abs(tz.z);
          float dz = off - hwz;
          float zone = aa(dz, zw);
          vec4 tc4 = D(altOn ? 62 : 60);
          vec2 tq = (q - tc4.xy) / clamp(tc4.zw * vec2(1.1, 1.4), vec2(0.1, 0.05), vec2(0.18, 0.1));
          float core = tc4.x > 0.0 ? exp(-dot(tq, tq) * 1.2) * mix(0.85, 0.4 + 0.6 * smoothstep(0.0, 0.2, depth), crisp) : (1.0 - smoothstep(0.0, hwz * 0.8, off));
          if (tc4.x > 0.0) zone = max(zone * 0.5, sat(core * 2.5));
          float cell = zone * (0.35 + 0.65 * max(mix(0.6, smoothstep(0.05, 0.35, depth), crisp), guide));
          float day = 1.0 - lamp;
          float run = lamp * (0.9 + 0.5 * inner + 1.1 * guide);
          float stop = brake * (cell * mix(1.0, 1.0, lamp) + core * mix(1.1, 1.2, lamp) + (1.0 - zone) * guide * 0.25 * lamp);
          le = red * gain * lg * (1.0 + tz.w * lamp) * (run * (1.0 - 0.7 * brake * zone) + stop);
          // By night the lens body holds a deep red and only a small core burns toward orange.
          float boost = 1.0 + tz.w * 0.5;
          float chk = 0.0, chamber = 0.8;
#ifdef FL_NEAR
          // chambers of the reflector
          chk = crisp * (1.0 - sat(px / 0.03 * 2.5 - 0.5));
          vec2 cf = abs(fract(q / vec2(0.06, 0.03)) - 0.5);
          chamber = mix(0.8, 1.5 - 1.3 * smoothstep(0.25, 0.5, max(cf.x, cf.y)), chk);
#endif
          float body = (0.22 + 0.2 * inner * chamber + 0.5 * guide) * (1.0 - 0.6 * brake * zone) + brake * (cell * 0.4 * chamber + guide * 0.3);
          float burn = brake * sat(core * 1.4) * mix(1.0, 0.8 + 0.3 * chamber, chk);
          le = mix(le, vec3(1.0, 0.0, 0.0) * gain * boost * (body * facet + burn * 3.5) + vec3(0.0, 0.28, 0.14) * gain * burn * burn * burn * 3.0, lamp);
          le += vec3(0.0, 0.03, 0.012) * gain * brake * core * 0.5 * day;
          lc = mix(lc, vec3(0.3, 0.0, 0.0), brake * zone * day);
          lcoat = mix(mix(0.9, 0.15, brake * zone), 0.08, lamp); lc *= 1.0 - 0.5 * lamp;
        }
      }
      alb = mix(alb, lc, gl); rough = mix(rough, lr, gl); metal = mix(metal, lm, gl); flCoat = mix(flCoat, lcoat * (1.0 - bezel * 0.5), gl);
      flGlass *= 1.0 - gl; flCarGlass *= 1.0 - gl; flSideGlass *= 1.0 - gl; flHaze *= 1.0 - gl; flThru *= 1.0 - gl; flMetal *= 1.0 - gl; flSpec = mix(flSpec, 1.0, gl); flCoatR *= 1.0 - gl; flTint *= 1.0 - gl;
      em = em * (1.0 - gl) + le * gl;
    }
#ifdef FL_NEAR
    if (lamp > 0.0 && B.z > 0.02 && !cab && !onTop && vSink < 0.5 && dEnd < 1.2) {
      // light spilling from the lens onto the body right around it
      float halo = sat(B.z * 2.0); halo *= halo * (1.0 - gl) * lamp * gain;
      if (!isRear) em += vec3(0.93, 0.96, 1.0) * halo * 0.06;
      else if (brake > 0.0) {
        vec4 tc4 = D(altOn ? 62 : 60);
        vec2 tq = (q - tc4.xy) / (tc4.zw * 1.6 + 0.06);
        em += vec3(1.0, 0.01, 0.005) * halo * brake * exp(-dot(tq, tq)) * 0.35;
      }
    }
#endif
    if (bl > 0.0) {
      float ribB = mix(1.0, 0.88 + 0.12 * sin(q.x * 400.0), close);
      vec3 bc = (isRear ? vec3(0.4, 0.1, 0.02) : vec3(0.42, 0.3, 0.18)) * ribB;
      alb = mix(alb, bc, bl); rough = mix(rough, 0.2, bl); metal = mix(metal, 0.7, bl); flCoat = mix(flCoat, 1.0, bl);
      flMetal *= 1.0 - bl; flSpec = mix(flSpec, 1.0, bl); flTint *= 1.0 - bl;
      em = mix(em, amber * blink * gain * mix(3.6, 2.2, lamp), bl);
    }
    if (lod > 1.5 && !cab && abs(Ln.x) > 0.6) {
      vec4 w0 = D(11), w1 = D(13), w2 = D(15);
      float da = min(min(length(Lp.zy - w0.zy), length(Lp.zy - w1.zy)), w2.w != 0.0 ? length(Lp.zy - w2.zy) : 9.0) - abs(w0.w) - 0.05;
      float k = aa(da, px);
      alb = mix(alb, vec3(0.01), k); flCoat *= 1.0 - k; metal *= 1.0 - k; em *= 1.0 - k; flMetal *= 1.0 - k;
    }
  } else if (mat == 1) {
    float pm = vA.a;
    alb = paintShade(vA.rgb, pm, nv);
#ifdef FL_NEAR
    if (vUv.y > 1.5 && abs(Ln.x) > 0.5) {
      // arch lips follow the smooth body around them
      Ln = normalize(mix(Ln, bakedN(Lp, D(48), D(49)), 0.7)); flNrm = toView(Ln); nv = sat(dot(flNrm, V));
      alb = paintShade(vA.rgb, pm, nv);
    }
#endif
    float finish = fract(seed * 3.17 + 0.4);
    float lowG = (1.0 - smoothstep(0.2, 0.7, Lp.y)) * 0.2 * wear;
    alb = mix(alb * (1.0 + (finish - 0.5) * 0.05), DUST, lowG * 0.5);
    rough = mix(0.5, 0.3, pm) + lowG * 0.3; metal = pm * PAINT_METAL * (1.0 - lowG * 0.6); flCoat = (0.86 + 0.14 * finish) * (1.0 - lowG * 0.65); flMetal = pm; flPaint = 1.0;
    flCoatR = lowG * 0.012 + (1.0 - finish) * 0.004;
#ifdef FL_BUS
    rough = 0.5; flCoat *= mix(0.65, 0.55, night); flPaint = 0.5; flCoatR += 0.006;
    alb *= mix(0.86, 1.04, smoothstep(0.3, 2.2, Lp.y));
    if (bit(lflags, 2)) alb = Lp.y > 2.9 ? vC.rgb : vA.rgb;
    alb = nightCoat(alb, Lp, night);
    flThru += alb * vec3(1.0, 0.95, 0.9) * (sat(-Ln.z) * night * uEnv.z * 0.09);
#endif
  } else if (mat == 2) {
    // moulded plastic and other dull fittings
    rough = 0.72; flSpec = 0.45;
    float lowG = (1.0 - smoothstep(0.15, 0.8, Lp.y)) * wear * 0.5;
    alb = mix(alb, DUST * 0.6, lowG * 0.35);
  }
  else if (mat == 30) {
    // lorry bodywork: duller enamel, scuffed and streaked by loading
    alb = vB.rgb; rough = 0.55; flCoat = 0.25; flCoatR = 0.01;
    float lowG = 1.0 - smoothstep(0.9, 1.5, Lp.y);
#ifdef FL_DETAIL
    vec4 g2 = grainAt(Lp + seed * 5.0, Ln, 0.5, px);
    float along = Lp.z + Lp.x;
    float st = textureLod(uGrain, vec2(along * 1.3 + seed, Lp.y * 0.08), max(log2(px * 160.0), 0.0)).g;
    float pid = h11(floor(along / 0.5) + seed * 40.0) - 0.5;
    alb *= 0.93 + 0.14 * g2.r + pid * 0.06;
    float sc = close > 0.0 ? scuffs(vec2(along + seed, Lp.y), pxMin) : 0.0;
    alb = mix(alb, DUST, sat(lowG * (0.3 + 0.6 * g2.g) + smoothstep(0.55, 0.85, st) * 0.3) * wear * 0.6);
    alb = mix(alb, vec3(0.35), sc * 0.3 * wear);
    rough += (g2.g - 0.5) * 0.25; flCoat *= 1.0 - sc;
    flTilt += vec3(0.0, pid * 0.02 + (g2.a - 0.5) * 0.03, (g2.r - 0.5) * 0.03);
#else
    alb = mix(alb, DUST, lowG * 0.3 * wear);
#endif
  }
  else if (mat == 31) {
    // small round bus lamp
    float kind = floor(sqrt(vCol.r) * 255.0 + 0.5), r = length(vUv), w = max(uvp, 0.03);
    float lens = aa(r - 0.86, w), inner = 1.0 - smoothstep(0.2, 0.85, r);
    float rings = mix(1.0, 0.85 + 0.15 * sin(r * 30.0), close);
    vec3 lc = kind < 0.5 ? vec3(0.4) : kind < 1.5 ? vec3(0.3, 0.012, 0.01) : vec3(0.45, 0.16, 0.02);
    alb = mix(vec3(0.01), lc * rings, lens); rough = 0.25; flCoat = 0.8 * lens; metal = 0.3 * lens;
    flBend = vUv.y * 0.5 * lens;
    if (kind > 1.5) em = amber * blink * gain * mix(3.4, 2.4, lamp) * lens;
    else if (kind > 0.5) em = mix(red * gain * brake * 3.0 * (0.6 + 0.8 * inner), vec3(1.0, 0.0, 0.0) * gain * (0.45 + 0.3 * inner + brake * (0.4 + 3.0 * inner * inner)), lamp) * lens;
  }
  else if (mat == 32) {
    vec3 sc; float k = stickerArt(vUv, floor(sqrt(vCol.r) * 255.0 + 0.5), max(uvp * 2.0, 0.02), sc);
    alb = mix(vA.rgb, sc, k); rough = 0.5;
  }
  else if (mat == 29) {
    // bus headlamp: three projector units in a dark housing, a running-light strip and an indicator
    vec2 q = vUv * vec2(2.6, 1.0); float w = max(uvp * 1.6, 0.01);
    float edge = min(min(vUv.x, 1.0 - vUv.x) * 2.6, min(vUv.y, 1.0 - vUv.y));
    float bez = aa(edge - 0.07, w);
    float unit = 0.0, core = 0.0, ring = 0.0;
    for (int i = 0; i < 3; i++) {
      vec2 c = vec2(0.6 + float(i) * 0.5, 0.58);
      float r = length(q - c);
      unit = max(unit, aa(r - 0.23, w)); core = max(core, aa(r - 0.13, w)); ring = max(ring, aa(abs(r - 0.2) - 0.025, w));
    }
    float strip = aa(sdBox(q - vec2(1.1, 0.2), vec2(0.7, 0.04)), w);
    float ind = aa(sdBox(q - vec2(2.17, 0.52), vec2(0.12, 0.2)) - 0.05, w);
    float facets = 0.75 + 0.25 * step(0.5, fract(q.x * 14.0));
    alb = mix(vec3(0.01), vec3(0.16, 0.17, 0.19) * facets, unit);
    alb = mix(alb, vec3(0.03, 0.04, 0.07), core); alb = mix(alb, vec3(0.45), ring); alb = mix(alb, vec3(0.7), strip);
    alb = mix(mix(alb, vec3(0.45, 0.22, 0.06) * facets, ind), vec3(0.01), bez);
    metal = 0.9 * unit * (1.0 - core); rough = 0.2; flCoat = 0.9 * (1.0 - bez);
    em = mix(warm, vec3(0.9, 0.95, 1.0), lamp) * gain * (strip * mix(1.1, 7.0, lamp) + ring * 3.0 * lamp + core * (0.08 + 20.0 * lamp) + unit * 4.0 * lamp);
    em = mix(em, amber * blink * gain * mix(3.4, 2.2, lamp), ind) * (1.0 - bez);
  }
  else if (mat == 3) { rough = 0.4; flCoat = 0.75; flCoatR = 0.004 * wear; }
  else if (mat == 4) { alb = vec3(0.8, 0.81, 0.82) * vCol.rgb; rough = 0.13; metal = 1.0; flNeutral = 0.7; }
  else if (mat == 5) {
    rough = 0.38; metal = 0.9; flNeutral = 0.5;
  }
  else if (mat == 6) {
    // tyre: satin sidewall with a moulded marking, duller tread with grooves
    float r = length(vUv), w = max(uvp, 0.004);
    float wall = smoothstep(0.25, 0.65, abs(Ln.x));
    float tread = 1.0 - wall;
    alb = vec3(0.02, 0.02, 0.021); rough = mix(0.85, 0.68, wall); flSpec = mix(0.45, 0.6, wall);
#ifdef FL_DETAIL
    float ang = atan(vUv.y, vUv.x);
    vec4 w0 = D(11);
    float across = abs(Lp.x) - abs(w0.x);
    if (tread > 0.0) {
      // fine grooves running around the tyre and close-set angled cuts across the shoulders
      float tk = abs(w0.w) / 0.32, ax2 = abs(across) / tk;
      float gw2 = max(px / tk, 0.0015);
      float groove = max(aa(abs(ax2 - 0.022) - 0.0045, gw2), aa(abs(ax2 - 0.058) - 0.004, gw2)) * min(1.0, 0.012 / gw2);
      float lat = ang * 14.324 + ax2 * 14.0 + (across < 0.0 ? 0.5 : 0.0); // 90 cuts a turn
      float sipe = stripe(lat, 0.14, uvp * 16.0) * mix(0.25, 1.0, smoothstep(0.05, 0.07, ax2)) * (1.0 - groove);
      float cut = max(groove, sipe * 0.7);
      alb = mix(alb, vec3(0.03, 0.0295, 0.029) * (1.0 - 0.85 * cut), tread);
      flTilt.x += sign(across) * groove * 0.15 * tread;
    }
    if (wall > 0.0) {
      // one faint band of moulded lettering and a protector rib by the rim
      float rimR = D(0).x > 8.0 ? 0.58 : 0.66;
      float band = (r - rimR) / (1.0 - rimR);
      float rib = aa(abs(band - 0.12) - 0.04, w * 3.0);
      float arc = step(0.6, fract(ang / 3.14159 + 0.1)) * aa(abs(band - 0.5) - 0.1, w * 3.0);
      float glyph = arc * stripe(ang * 40.0, 0.6, uvp * 48.0) * step(0.3, h11(floor(ang * 40.0)));
      alb *= 1.0 + (glyph * 0.3 + rib * 0.1) * wall; rough -= glyph * 0.08 * wall;
      uvTilt = vUv / max(r, 1e-3) * rib * 0.15 * wall;
    }
    alb = mix(alb, vec3(0.075, 0.068, 0.06), wear * (0.12 + 0.25 * tread) * smoothstep(0.008, 0.02, alb.r));
#endif
  } else if (mat == 7) {
    float sty = floor(sqrt(vCol.r) * 255.0 + 0.5);
    if (sty < 0.5) sty = vB.a;
    // parallax to the disc: solve the view ray in uv space
    vec2 behind = vec2(0.0), still = vUv;
#ifdef FL_DETAIL
    vec3 rd = normalize(vRay);
    float cs = cos(vSpin), sn = sin(vSpin);
    behind = vec2(-sn * rd.y + cs * rd.z, cs * rd.y + sn * rd.z) * 0.22 / max(abs(rd.x), 0.35);
    still = vec2(sn * vUv.y + cs * vUv.x, cs * vUv.y - sn * vUv.x);
#endif
    float cav;
    // front brakes do most of the work
    rimFace(vUv, behind, still, wear * (Lp.z < 0.0 ? 1.0 : 0.7), sty, uvp * 0.7, alb, rough, metal, uvTilt, cav);
    flAO *= cav; flNeutral = 0.5;
  } else if (mat == 8 || mat == 24) { alb = vec3(0.012); rough = 0.9; flSpec = 0.4; }
  else if (mat == 9) { alb = vec3(0.6); rough = 0.15; metal = 0.6; em = warm * gain * (0.7 + 1.9 * lamp); }
  else if (mat == 28) { alb = vec3(0.55, 0.57, 0.6); rough = 0.3; em = vec3(0.92, 0.96, 1.0) * gain * (0.45 + 9.0 * lamp); }
  else if (mat == 19) {
    // projector lens inside a faceted reflector bowl, ringed by a running light
    float r = length(vUv), w = max(uvp, 0.02);
    float ring = aa(abs(r - 0.84) - 0.07, w), proj = aa(r - 0.42, w);
    float ang = atan(vUv.y, vUv.x), seg = fract(ang * 1.90986) - 0.5;
    float fk = 1.0 - sat(uvp * 6.0);
    vec2 rd2 = vUv / max(r, 1e-3);
    alb = mix(vec3(0.6, 0.62, 0.65) * (0.8 + 0.4 * (seg + 0.5) * fk), vec3(0.02, 0.025, 0.04), proj);
    alb = mix(alb, vec3(0.45), ring);
    uvTilt = mix((-rd2 * 0.9 + vec2(-rd2.y, rd2.x) * seg * 1.2 * fk), rd2 * r * 1.8, proj) * (1.0 - ring);
    metal = 1.0 * (1.0 - proj) * (1.0 - ring); rough = mix(0.14, 0.05, proj); flCoat = 1.0;
    flF0 = 1.0 + 1.5 * proj;
    em = mix(warm, vec3(0.93, 0.96, 1.0), lamp) * gain * (ring * mix(0.25, 4.0, lamp) + proj * (0.2 + 20.0 * lamp) * (1.0 - r) + (1.0 - proj) * lamp * 1.5);
  }
  else if (mat == 21) {
    // full-face helmet: shell, dark visor and its seal
    vec3 hn = normalize(vec3(vUv.x, vUv.y, Ln.z));
    float w = max(uvp, 0.01);
    float vis = sdBox(vec2(hn.x, hn.y - 0.02 + hn.x * hn.x * 0.1), vec2(0.72, 0.12)) - 0.18;
    if (Ln.z > -0.15) vis = 1.0;
    float vm = aa(vis, w), seal = aa(vis - 0.06, w);
    vec3 shell = mix(vCol.rgb, vB.rgb, aa(abs(hn.x) - 0.22, w) * step(-0.2, hn.y)) * mix(0.25, 1.0, smoothstep(-0.75, -0.6, hn.y));
    alb = mix(mix(shell, vec3(0.02), seal), vec3(0.01), vm); rough = mix(0.25, 0.05, vm); flCoat = 0.9 * (1.0 - vm); flF0 = 1.0 + 2.5 * vm;
  }
  else if (mat == 10) { alb = vec3(0.35, 0.01, 0.01); rough = 0.25; metal = 0.4; flCoat = 1.0 - 0.8 * brake; em = mix(red * gain * brake * 1.5, vec3(1.0, 0.0, 0.0) * gain * (0.8 + brake * 1.8) + vec3(0.0, 0.05, 0.02) * gain * brake, lamp); flCoat *= 1.0 - 0.8 * lamp; }
  else if (mat == 11) { alb = vec3(0.5, 0.36, 0.22); rough = 0.18; metal = 0.7; flCoat = 0.8; em = amber * blink * gain * mix(3.2, 2.0, lamp); }
  else if (mat == 12) {
    bool rearP = vUv.x > 1.5;
    vec2 uv = vec2(rearP ? vUv.x - 2.0 : vUv.x, vUv.y);
    float tpx = max(min(length(duvx), length(duvy)) * 1.4, max(length(duvx), length(duvy)) * 0.5) * ${f(PLATE.w)};
    float tl = max(log2(max(tpx, 1.0)) - 0.5, 0.0);
    float t = textureLod(uText, cellUv(uv, mod(vState.w, 64.0), ${f(PLATE.cols)}, vec2(${f(PLATE.w)}, ${f(PLATE.h)}), ${f(PLATE.y)}), tl).r;
    float tw = clamp(tpx * 0.25, 0.08, 0.5);
    t = mix(smoothstep(0.45 - tw, 0.45 + tw, t), sat(t * 1.15), sat(tl - 0.5));
    bool yel = bit(bits, 8);
    vec3 bg = !yel ? vec3(0.01) : rearP ? vec3(0.8, 0.52, 0.03) : vec3(0.8);
    vec3 fg = !yel ? vec3(0.85, 0.86, 0.88) : vec3(0.01);
    alb = mix(bg, fg, t); rough = 0.45;
    // pressed rim around the plate
    vec2 pe = min(uv, 1.0 - uv) * vec2(4.3, 1.0);
    float rimP = aa(min(pe.x, pe.y) - 0.035, 0.015);
    alb = mix(alb, fg * 0.6, rimP * 0.5);
    // retro-reflective sheeting lifts the characters in shade
    // by night only a soft pool from the lamp above the rear plate
    vec2 pq = vec2((uv.x - 0.5) * 2.2, (1.0 - uv.y) * 1.1);
    float pool = rearP ? 0.25 + 0.75 * exp(-dot(pq, pq) * 1.6) : 0.0;
    em = alb * gain * mix(0.1, 0.07 * pool + 0.008 + (0.12 + 0.1 * pool) * smoothstep(0.012, 0.04, pxMin), lamp) * mix(vec3(1.0), vec3(1.0, 0.93, 0.82), lamp);
    alb *= mix(1.0, 0.6, lamp);
  } else if (mat == 13) {
    // u offset: 0 full display, 2 route only, 4 route on the left
    float mode = floor(vUv.x * 0.5 + 0.1);
    vec2 uv = vec2(vUv.x - mode * 2.0, vUv.y);
    float di = floor(vState.w / 64.0) - 1.0;
    float sp = ${f(DEST_SPLIT)};
    vec2 du = uv;
    if (mode > 0.5 && mode < 1.5) du.x = sp + uv.x * (1.0 - sp);
    else if (mode > 1.5) du.x = uv.x < 1.0 - sp ? sp + uv.x : uv.x - (1.0 - sp);
    vec2 dots = vec2(${f(DOTS[0])}, ${f(DOTS[1])});
    float kx = mode > 0.5 && mode < 1.5 ? 1.0 - sp : 1.0;
    float tpx = max(min(length(duvx * vec2(kx, 1.0 / 6.4)), length(duvy * vec2(kx, 1.0 / 6.4))) * 1.3, 1e-5) * ${f(DEST.w)};
    float t = 0.0, off = 0.0;
    if (di >= 0.0) {
      vec2 sz = vec2(${f(DEST.w)}, ${f(DEST.h)});
      float dpp = tpx * dots.x / ${f(DEST.w)}; // dots per pixel
      float near = 1.0 - smoothstep(0.25, 0.6, dpp);
      float tl = max(log2(max(tpx, 1.0)) - 0.6, 0.0);
      float soft = textureLod(uText, cellUv(du, di, ${f(DEST.cols)}, sz, ${f(DEST.y)}), tl).r;
      float tw = clamp(dpp * 0.3, 0.1, 0.5);
      t = mix(smoothstep(0.42 - tw, 0.42 + tw, soft), sat(soft * mix(1.2, 2.0, night)), sat(tl - 0.5));
      if (near > 0.0) {
        vec2 g = du * dots, cell = (floor(g) + 0.5) / dots;
        float on = step(0.45, textureLod(uText, cellUv(cell, di, ${f(DEST.cols)}, sz, ${f(DEST.y)}), 0.0).r);
        float disc = aa(length(fract(g) - 0.5) - 0.4, max(dpp, 0.05));
        t = mix(t, on * disc * 1.5, near);
        off = (1.0 - on) * disc * near;
      }
    }
    alb = vec3(0.008) + off * 0.012; rough = 0.6;
    em = mix(vec3(1.0, 0.5, 0.06), vec3(1.0, 0.55, 0.02), night) * t * gain * mix(1.7, 4.0, night);
  } else if (mat == 14) {
    float ph = fract(uEnv.x * 1.6 + seed);
    bool sideB = vLocal.x > 0.0;
    float p2 = fract(ph + (sideB ? 0.5 : 0.0));
    float on = bit(bits, 4) ? step(p2, 0.36) * step(0.35, fract(p2 * 8.0) + 0.2) : 0.0;
    alb = vCol.rgb * 0.6; rough = 0.15; flCoat = 1.0;
    em = mix(vCol.rgb, vec3(0.5), 0.12) * on * gain * mix(4.0, 2.6, lamp);
  } else if (mat == 15) {
    float t = decalAt(vUv, 0.0, log2(max(uvp * ${f(DECAL.w)}, 1.0)));
    bool hired = bit(bits, 16);
    vec3 c = hired ? vec3(1.0, 0.14, 0.08) : vec3(0.22, 1.0, 0.45);
    alb = mix(vec3(0.02), c * 0.5, t); rough = 0.2; flCoat = 1.0;
    em = c * t * gain * mix(2.0, 1.8, lamp);
  } else if (mat == 16 || mat == 25) {
    // lettering over paint
#ifdef FL_NEAR
    if (mat == 16 && abs(Ln.x) > 0.7) {
      vec4 dm = D(0), cr = D(23);
      Ln = bakedN(Lp, D(48), D(49)); flNrm = toView(Ln); nv = sat(dot(flNrm, V));
      float dy = Lp.y - (cr.x + cr.y * (Lp.z + dm.x * 0.5)), e2 = max(px, 0.02);
      flBend = cr.z * 0.6 * (smoothstep(-0.3, 0.0, dy) * (1.0 - smoothstep(-e2, e2 + 0.01, dy)) * -1.0 + 0.5 * smoothstep(-e2, e2 + 0.01, dy) * (1.0 - smoothstep(0.0, 0.12, dy)));
      flPaint = 1.0;
    }
#endif
    float di = vD.w; float pm = vA.a;
    vec3 under = mat == 25 ? vC.rgb : paintShade(vA.rgb, pm, nv);
    float tl = log2(max(uvp * ${f(DECAL.w)}, 1.0));
    float t = di > 0.5 ? decalAt(vUv, di, tl) : 0.0;
    t = mix(smoothstep(0.25, 0.75, t), t, sat(tl));
    vec3 ink = vD.rgb;
    if (mat == 25) pm = 0.0;
    float fin = fract(seed * 3.17 + 0.4); if (mat == 16) under *= 1.0 + (fin - 0.5) * 0.05;
    alb = mix(under, ink, t); rough = mat == 25 ? 0.8 : mix(0.5, 0.3, pm); metal = pm * PAINT_METAL * (1.0 - t); flMetal = pm * (1.0 - t); flCoat = mat == 25 ? 0.0 : 0.86 + 0.14 * fin; flCoatR = (1.0 - fin) * 0.004;
  } else if (mat == 17 || mat == 26 || mat == 27) {
    rough = 0.9;
    if (mat == 26) alb = vB.rgb; if (mat == 27) alb = vC.rgb;
    if (lod < 0.5) {
      alb *= 0.88 + 0.24 * vnoise(Lp * 30.0);
      if (mat != 27) {
        // cloth folds
        float fo = vnoise(Lp * vec3(7.0, 18.0, 9.0)) + 0.5 * vnoise(Lp * vec3(14.0, 34.0, 16.0));
        alb *= 0.82 + 0.25 * fo;
        flBend = (fo - 0.75) * 0.4;
      }
    }
    if (mat == 26 && vCol.r < 0.5) { alb = vec3(0.6); rough = 0.4; }

  } else if (mat == 22 || mat == 23) {
    // riding jacket and jeans: panel seams, zip, reflective bands and soft creases
    bool jk = mat == 22;
    alb = jk ? vB.rgb * 0.9 : vec3(0.045, 0.06, 0.1);
    rough = jk ? 0.7 : 0.9;
    float ax = abs(Lp.x);
    if (jk) {
      bool torso = ax < 0.17 && Lp.y > 0.85 && Lp.z > -0.05;
      float zc = 0.25 - (Lp.y - 0.92) * 0.4 + 0.035 * sin((Lp.y - 0.92) * 6.5);
      float band = torso ? aa(abs(Lp.y - 1.17) - 0.018, px) : aa(abs(vUv.y - 0.72) - 0.03, 0.01);
      float panel = torso ? smoothstep(0.11, 0.13, ax) * (1.0 - smoothstep(1.1, 1.14, Lp.y)) : 0.0;
      if (!torso) panel = 0.6 * smoothstep(0.48, 0.5, vUv.y) * (1.0 - smoothstep(0.58, 0.6, vUv.y));
      alb = mix(alb, vec3(0.03), panel * 0.85);
      if (torso && Lp.z < zc) alb = mix(alb, vec3(0.02), aa(ax - 0.006, px));
      alb = mix(alb, vec3(0.55), band); rough = mix(rough, 0.4, band);
    }
    if (lod < 0.5) {
      float along = vUv.y * 13.0 + vnoise(Lp * 7.0) * 3.0;
      float cr = sin(along * 3.14159) * smoothstep(0.35, 0.8, vnoise(Lp * 11.0));
      alb *= 0.95 + 0.1 * cr + 0.08 * (vnoise(Lp * 60.0) - 0.5);
      flBend = cr * 0.1;
    }
  } else if (mat == 18) { alb = vec3(0.62, 0.64, 0.66); rough = 0.05; metal = 1.0; }
  else if (mat == 20) { alb = vec3(0.01); rough = 0.06; flF0 = 3.0; }

#ifdef FL_DETAIL
  if (uvTilt != vec2(0.0)) {
    if (mat == 19) {
      vec3 T = normalize(vec3(Ln.z, 0.0, -Ln.x) + 1e-5) * (left > 0.5 ? -1.0 : 1.0);
      flTilt += T * uvTilt.x + cross(Ln, T) * uvTilt.y * (left > 0.5 ? -1.0 : 1.0);
    } else {
      float cs = cos(vSpin), sn = sin(vSpin);
      flTilt += vec3(0.0, cs * uvTilt.y - sn * uvTilt.x, sn * uvTilt.y + cs * uvTilt.x);
    }
  }
#endif
  // wheels sit in the shade of their arches
  flAO *= vCol.a;
  // the underside and the lowest edges lose sky to the road and the body above
  flAO *= mix(0.8, 1.0, smoothstep(0.0, 0.4, Lp.y)) * mix(1.0, 0.8, sat(-Ln.y * 1.5));
  // further off, a deeper gradient down the flanks keeps small bodies solid
  float solid = smoothstep(0.015, 0.06, pxMin) * (1.0 - flGlass);
  alb *= mix(1.0, mix(0.62, 1.08, smoothstep(0.15, 1.0, Lp.y)), solid);
  float wet = uHor.w;
  rough = mix(rough, rough * 0.6, wet * (mat == 6 || mat == 2 ? 1.0 : 0.0));
  diffuseColor.rgb = alb; roughnessFactor = rough; metalnessFactor = metal;
  totalEmissiveRadiance = em;
}
`;
