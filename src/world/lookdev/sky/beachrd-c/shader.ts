// One facade program for the whole cluster. Grids, colours and lit shares were read from photographs of each tower.

import { SHAW } from './model';

const n1 = (x: number) => x.toFixed(4);

export const VERT_PARS = /* glsl */ `
attribute vec4 aF;
attribute vec4 aS;
attribute vec4 aC;
varying vec4 vF;
varying vec4 vS;
varying vec4 vC;
varying vec3 vW;
varying vec3 vN;
`;
export const VERT_MAIN = /* glsl */ `
vF = aF; vS = aS; vC = aC; vW = (modelMatrix * vec4(position, 1.0)).xyz; vN = normal;
`;

export const FRAG_PARS = /* glsl */ `
varying vec4 vF;
varying vec4 vS;
varying vec4 vC;
varying vec3 vW;
varying vec3 vN;
uniform vec4 kDay;    // glass gain, wall gain, contrast, haze kept
uniform vec4 kNight;  // window gain, accent gain, body gain, strength of the photo fit
uniform vec4 kMisc;   // saturation, night haze kept, detail keep, peak limit

struct KOut { vec3 alb; vec3 f0; float glass; vec3 emit; float ao; float sun; float rough; float metal; vec2 tilt; float clean; float fill; };

float kH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float kLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float kNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(kH(i), kH(i + vec2(1, 0)), f.x), mix(kH(i + vec2(0, 1)), kH(i + vec2(1, 1)), f.x), f.y);
}
// Box-filtered coverage of [0, d) in each unit period.
float kInt(float x, float d) { return floor(x) * d + clamp(fract(x), 0.0, d); }
float kPulse(float x, float d, float w) { w = max(w, 1e-3); return (kInt(x + 0.5 * w, d) - kInt(x - 0.5 * w, d)) / w; }
float kBand(float x, float a, float b, float w) { return kPulse(x - a, b - a, w); }
float kBox(float x, float a, float b, float w) { w = max(w, 1e-3); return clamp((min(x + 0.5 * w, b) - max(x - 0.5 * w, a)) / w, 0.0, 1.0); }
float kLine(float d, float h, float w) { float W = max(h, w * 0.6); return (1.0 - smoothstep(W - w * 0.5, W + w * 0.5, abs(d))) * mix(1.0, h / W, 0.55); }
// Storey lines filtered a little tighter than a full pixel so the rhythm survives at distance.
float kRows(float x, float a, float b, float w) {
  float k = kMisc.z * smoothstep(0.15, 0.4, w) * (1.0 - smoothstep(0.6, 1.0, w));
  return kBand(x, a, b, w * mix(1.0, 0.6, k));
}
// Shaw Tower frame: x along the long axis toward the north-east, y toward Beach Road.
const vec2 SHAW_U = vec2(${n1(SHAW.u[0])}, ${n1(SHAW.u[1])}), SHAW_V = vec2(${n1(-SHAW.u[1])}, ${n1(SHAW.u[0])});
vec2 kShaw(vec2 xz) { vec2 d = xz - vec2(${n1(SHAW.c[0])}, ${n1(SHAW.c[1])}); return vec2(dot(d, SHAW_U), dot(d, SHAW_V)); }
float kLift(float a) { return ${n1(SHAW.rise)} * clamp((a - ${n1(SHAW.step - SHAW.ramp)}) / ${n1(SHAW.ramp)}, 0.0, 1.0); }
vec3 kTemp(float t) { t = clamp(t, 0.0, 1.0); return t < 0.5 ? mix(vec3(0.86, 0.95, 1.08), vec3(1.04, 0.96, 0.86), t * 2.0) : mix(vec3(1.04, 0.96, 0.86), vec3(1.16, 0.86, 0.58), t * 2.0 - 1.0); }

// Blend from the earlier, denser night look toward the photo fit.
float kF(float was, float fit) { return mix(was, fit, kNight.w); }
// Duo, Midtown Bay and Midtown Modern keep enough city light on their frames, and enough lit rooms,
// that the facade reads at race distance. x: frame fill, y: lit share, z: window gain, w: fill in unlit panes.
const vec4 LIFT_DUO = vec4(0.038, 0.15, 1.05, 0.012);
const vec4 LIFT_BAY = vec4(0.018, 0.14, 0.80, 0.006);
const vec4 LIFT_MOD = vec4(0.032, 0.18, 0.95, 0.008);
// Crown strips take their fitted shape early, so a partial fit does not blur them.
float kShape() { return min(kNight.w * 1.6, 1.0); }
// Light of one window cell. share of all cells are lit, gathered into runs of len cells on act of the floors.
float kLit(vec2 id, float seed, float share, float len, float act) {
  act = clamp(max(act, share * 1.15), 0.05, 1.0);
  // Shuffled ranks in each group of seven floors keep every stretch of facade near its share.
  float grp = floor(id.y / 7.0), k = id.y - grp * 7.0;
  float rank = mod(k * (1.0 + floor(kH(vec2(grp, seed + 41.0)) * 5.99)) + floor(kH(vec2(grp, seed + 42.0)) * 6.99), 7.0);
  float row = (rank + kH(vec2(id.y, seed + 43.0))) / 7.0;
  float q = share / act, spread = min(min(q, 1.0 - q), 0.4);
  q += (kH(vec2(id.y, seed + 53.0)) * 2.0 - 1.0) * spread;
  float off = floor(kH(vec2(id.y, seed + 47.0)) * len);
  vec2 run = vec2(floor((id.x + off) / len), id.y) + seed * 1.37;
  float on = step(row, act) * step(kH(run + 13.0), q) * step(0.001, share);
  return on * mix(0.6, 1.3, kH(run + 23.0)) * mix(0.55, 1.2, kH(id + seed + 3.3));
}
// Floors merge in pairs once a storey nears a pixel, so runs stay runs at distance.
float kLights(vec2 g, vec2 w, float seed, float share, float len, float act) {
  share = clamp(share, 0.0, 0.8);
  float lod = clamp(log2(max(w.y, 1e-3) / 0.5), 0.0, 3.0);
  float l0 = floor(lod), t = smoothstep(0.3, 1.0, fract(lod)), acc = 0.0;
  for (int i = 0; i < 2; i++) {
    float wt = i == 0 ? 1.0 - t : t;
    if (wt <= 0.0) continue;
    float k = l0 + float(i), sc = exp2(k);
    vec2 c = g / vec2(max(1.0, sc * 0.75), sc);
    // Merged floors spread their light a little wider, so a far tower keeps a few readable runs.
    float farK = min(k, 1.0);
    acc += kLit(floor(c), seed + k * 17.0, mix(share, max(share, min(share * 1.3, 0.4)), farK), mix(len, min(len, 3.0), farK), mix(act, max(act, 0.5), farK)) * wt;
  }
  return acc;
}
// Shaw Tower: strength of the light bands, brightest at the south-west end and fading toward the fin.
float kShawBand(float x, float fl, float seed) {
  float reach = mix(-2.0, 14.0, kH(vec2(fl, seed + 5.0)));
  float taper = 1.0 - smoothstep(reach - 24.0, reach + 6.0, x);
  float was = mix(1.0, 0.38, smoothstep(${n1(SHAW.step - 1)}, ${n1(SHAW.step + 1)}, x));
  return kF(was, mix(0.26, 1.3, taper));
}
// A few lit office runs behind Shaw Tower's glass, placed as in the November 2026 night photo.
float kShawRun(float x, float fl, bool upper, float w) {
  vec2 r = vec2(99.0, 99.0);
  if (upper) {
    if (fl == 13.0) r = vec2(22.0, 33.0);
    else if (fl == 10.0) r = vec2(22.0, 34.0);
    else if (fl == 9.0) r = vec2(-10.0, 8.0);
    else if (fl == 7.0) r = vec2(20.0, 29.0);
    else if (fl == 5.0) r = vec2(28.0, 38.0);
    else if (fl == 1.0) r = vec2(-34.0, -12.0);
  } else {
    if (fl == 11.0) r = vec2(-36.0, -16.0);
    else if (fl == 4.0) r = vec2(-30.0, -14.0);
  }
  return kBox(x, r.x, r.y, max(w, 0.5));
}

// Interior mapping: a room box behind the glass. p in metres inside the room, d = ray (x, y, depth).
float kRoom(vec2 p, vec3 d, vec3 R, float seed, float office) {
  vec3 o = vec3(p, 0.0);
  vec3 inv = (step(0.0, d) * 2.0 - 1.0) / max(abs(d), vec3(1e-4));
  vec3 tb = (step(0.0, d) * R - o) * inv;
  float t = max(min(min(tb.x, tb.y), tb.z), 0.0);
  vec3 h = o + d * t;
  float c;
  if (t == tb.y) {
    if (d.y > 0.0) {
      vec2 q = abs(fract(h.xz / vec2(3.0, 2.4)) - 0.5);
      float lamp = office > 0.5 ? (1.0 - smoothstep(0.04, 0.1, q.y)) * step(q.x, 0.38) : exp(-dot(h.xz - R.xz * 0.5, h.xz - R.xz * 0.5) * 0.8);
      c = 0.85 + 1.6 * lamp;
    } else c = 0.3;
  } else {
    c = (t == tb.z ? 0.7 : 0.55) * (0.6 + 0.6 * h.y / R.y);
    float u = t == tb.z ? h.x : h.z;
    c *= 0.8 + 0.35 * kH(vec2(floor(u / 3.0), seed));
  }
  // Furniture at mid depth.
  float zf = R.z * 0.45, tf = zf / max(d.z, 1e-3);
  if (tf < t) {
    vec2 q = (o + d * tf).xy;
    float hh = 0.6 + 0.7 * kH(vec2(floor(q.x / 2.2), seed + 4.0));
    if (q.y < hh) c = 0.22;
  }
  return c * (1.2 - 0.5 * clamp(h.z / R.z, 0.0, 1.0));
}

// Distance to the edge of a honeycomb cell and its id.
vec3 kHex(vec2 p) {
  const vec2 r = vec2(1.0, 1.7320508);
  vec2 a = mod(p, r) - r * 0.5, b = mod(p - r * 0.5, r) - r * 0.5;
  vec2 q = dot(a, a) < dot(b, b) ? a : b;
  vec2 id = p - q;
  q = abs(q);
  return vec3(0.5 - max(dot(q, vec2(0.5, 0.8660254)), q.x), id);
}

vec3 kEnv(vec3 d, float r) {
#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
  return textureLod(envMap, envMapRotation * d, roughnessToMip(r)).rgb * envMapIntensity;
#else
  return mix(vec3(0.7, 0.77, 0.85), vec3(0.24, 0.4, 0.72), sqrt(max(d.y, 0.0)));
#endif
}
`;

export const FRAG_MAIN = /* glsl */ `
KOut ko;
ko.alb = vC.rgb; ko.f0 = vec3(0.04); ko.glass = 0.0; ko.emit = vec3(0.0); ko.ao = vS.z; ko.sun = 1.0; ko.rough = 0.75; ko.metal = vC.a; ko.tilt = vec2(0.0); ko.clean = 0.0; ko.fill = 1.0;
vec3 kN = normalize(vN);
vec3 kT = abs(kN.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(kN.z, 0.0, -kN.x));
vec3 kToE = cameraPosition - vW;
float kDist = length(kToE);
vec3 kV = kToE / kDist;
#ifdef SR_LIT
float kNightK = smoothstep(0.15, 0.6, srNight);
float kLate = smoothstep(0.75, 1.0, srNight);
float kEx = 1.0 / max(srExposure, 1.0);
vec3 kSunD = srLightDir;
#else
float kNightK = 0.0; float kLate = 1.0; float kEx = 1.0; vec3 kSunD = normalize(vec3(-0.6, 0.6, 0.4));
#endif
{
  int st = int(vS.x + 0.5);
  float seed = floor(vS.y + 0.5);
  vec2 p = vF.xy, fw = max(fwidth(p), vec2(1e-3));
  float L = vF.z, H = vF.w, hag = vW.y - 4.0;
  vec3 base = vC.rgb;
  vec3 acc = vec3(0.0);
  float glow = vS.w;
  // Ray and sun in facade space.
  vec3 rd = vec3(-dot(kV, kT), -kV.y, max(dot(kV, kN), 0.08));
  vec3 ld = vec3(dot(kSunD, kT), kSunD.y, dot(kSunD, kN));

  if (st == 0) {
    ko.rough = mix(0.8, 0.4, ko.metal);
    acc = (seed == 1.0 ? vec3(1.25, 0.88, 0.55) * 1.5 : kTemp(0.75)) * (base * 0.6 + 0.1) * glow * 0.4;
    if (seed == 2.0) {
      // Shaw Tower slab edges up close carry the same light as the bands.
      vec2 q = kShaw(vW.xz);
      bool upper = hag > 108.0;
      float fl = floor((hag - (upper ? ${n1(SHAW.high[0])} : ${n1(SHAW.low[0])})) / ${n1(SHAW.floor)} + 0.5);
      acc = mix(acc, vec3(0.92, 0.99, 1.05) * 1.2 * kShawBand(q.x, fl, upper ? 23.0 : 11.0), kNight.w);
    } else if (seed == 3.0) {
      // White light line over the top and down one corner of Shaw Tower's roof plant.
      vec2 q = kShaw(vW.xz);
      float face = step(0.7, dot(kN.xz, SHAW_V));
      acc = vec3(0.95, 1.0, 1.02) * face * max(kLine(H - p.y - 0.5, 0.45, fw.y), kLine(q.x - 14.6, 0.5, fw.x)) * 1.3 * kNight.w;
    } else if (seed == 4.0) {
      acc *= kF(1.0, 0.35);
    } else if (seed == 5.0 || seed == 6.0) {
      // Guoco Midtown crown: faint spill on the reveals beside the lit piers.
      float d = seed == 5.0 ? 7.0 - p.x : p.x, t = p.y / 15.0;
      float spill = exp(-d / 1.5) * mix(0.5, 0.1, t);
      acc = mix(acc, vec3(1.12, 0.93, 0.72) * (spill + 0.02) * mix(0.2, 1.0, kLate), kShape());
    } else if (seed == 7.0) {
      acc *= kF(1.0, 0.0);
    } else if (seed == 8.0) {
      acc = vec3(0.97, 0.98, 1.0) * LIFT_DUO.x * 0.6 * kNight.w;
    } else if (seed == 9.0) {
      acc = vec3(0.95, 0.97, 1.0) * LIFT_BAY.x * 0.8 * kNight.w;
    } else if (seed == 10.0) {
      acc = vec3(1.08, 0.95, 0.84) * LIFT_MOD.x * 0.9 * kNight.w;
    }
    if (glow == 0.0 && ko.metal > 0.2) ko.fill = kF(1.0, seed == 8.0 ? 1.0 : 0.6);
  } else if (st == 12) {
    float n = kNoise(p * 1.3) * 0.6 + kNoise(p * 4.0) * 0.4;
    ko.alb = base * (0.6 + 0.8 * n); ko.rough = 0.9;
  } else if (st == 13 || st == 15) {
    float n = kNoise(p * 0.15) * 0.6 + kNoise(p * 0.9) * 0.4;
    if (st == 13) {
      vec2 c = floor(p / 6.0);
      ko.alb = base * (0.7 + 0.4 * n) * mix(0.8, 1.1, kH(c));
      ko.alb *= 1.0 - 0.25 * kPulse(p.x / 6.0, 0.06, fw.x / 6.0);
    } else {
      float path = smoothstep(0.55, 0.62, kNoise(p * 0.08 + 3.0));
      ko.alb = mix(base * (0.6 + 0.8 * n), vec3(0.32, 0.3, 0.27), path);
      acc = kTemp(0.8) * vec3(kLum(ko.alb)) * 0.12 * path;
    }
    ko.rough = 0.9;
  } else if (st == 10) {
    // Dark screen hung with creepers.
    float hang = kNoise(vec2(p.x * 0.35, p.y * 0.06 + seed));
    float n = kNoise(p * vec2(1.2, 0.5));
    float leafK = smoothstep(0.35, 0.6, hang + (p.y / max(H, 1.0) - 0.5) * 0.5 + (n - 0.5) * 0.3);
    float grid = max(kPulse(p.x / 3.0, 0.05, fw.x / 3.0), kPulse(p.y / 4.0, 0.04, fw.y / 4.0));
    vec3 wall = base * (1.0 + grid);
    ko.alb = mix(wall, vec3(0.07, 0.11, 0.03) * (0.6 + 0.8 * n), leafK);
    acc = kTemp(0.8) * ko.alb * (0.5 * exp(-p.y / 10.0) + 0.15);
    acc += kTemp(0.7) * kBox(p.y, 1.0, 5.0, fw.y) * kPulse(p.x / 6.0, 0.8, fw.x / 6.0) * 0.5 * step(20.0, H);
  } else if (st == 11) {
    // Back wall of an open floor.
    float mull = kPulse(p.x / 3.0, 0.12, fw.x / 3.0);
    float v = 0.6 + 0.6 * kH(vec2(floor(p.x / 6.0), seed));
    ko.alb = base * (0.5 + 0.5 * v) * (1.0 - 0.5 * mull);
    ko.f0 = vec3(0.06); ko.glass = 0.5 * (1.0 - mull);
    float fall = 0.55 + 0.6 * exp(-p.y / max(H * 0.5, 1.0));
    float wash = kPulse(p.x / 4.5, 0.35, max(fw.x, 0.8) / 4.5);
    acc = kTemp(0.85) * glow * fall * v * (1.0 - 0.6 * mull) * (0.25 + 0.7 * wash) * 0.6;
    if (seed == 6.0 && hag > 100.0) acc *= mix(1.0, 0.12, kShape()) * mix(0.2, 1.0, kLate);
    else if (seed == 9.0) acc *= kF(1.0, 0.55);
  } else if (st == 16) {
    // Shaw Tower core: plain grey wall with one warm-lit slot beside the columns.
    vec2 q = kShaw(vW.xz);
    float face = step(0.7, abs(dot(kN.xz, SHAW_V)));
    float slot = kBox(q.x, -15.0, -8.0, fw.x) * face;
    float y0 = hag > 90.0 ? ${n1(SHAW.low[1])} + kLift(q.x) : 21.0;
    float y1 = hag > 90.0 ? ${n1(SHAW.high[0])} + kLift(q.x) : ${n1(SHAW.low[0])};
    float t = clamp((hag - y0) / (y1 - y0), 0.0, 1.0);
    ko.alb = mix(base * (0.95 + 0.1 * kNoise(q * 0.3 + hag * 0.2)), vec3(0.12, 0.11, 0.08), slot);
    ko.ao = mix(1.0, 0.8, smoothstep(0.6, 1.0, t));
    acc = vec3(1.15, 1.0, 0.62) * slot * (0.55 + 0.6 * t) * 1.3 + vec3(1.0, 0.97, 0.92) * (1.0 - slot) * 0.07;
  } else if (st == 17) {
    acc = vec3(3.0, 0.25, 0.15);
  } else if (st == 14) {
    float sl = kPulse(p.y / 0.6, 0.5, fw.y / 0.6), fr = kPulse(p.x / 3.0, 0.1, fw.x / 3.0);
    ko.alb = base * mix(0.55, 1.1, sl) * (1.0 + 0.3 * fr); ko.metal = 0.3; ko.rough = 0.5;
    acc = kTemp(0.4) * glow * (0.25 + 0.75 * kPulse(p.x / 3.0, 0.12, fw.x / 3.0)) * 0.8;
  } else {
    // ---- glazed facades
    vec2 C = vec2(3.0, 4.0);      // bay width, storey
    float cov = 0.7;              // glazed share
    vec3 wall = base, f0 = vec3(0.2);
    float occ = 0.3, warm = 0.5, cluster = 0.8, gain = 1.0, office = 1.0, relief = 0.3, inK = 1.0;
    float len = 4.0, act = 0.6, farMin = 0.9, seeThru = 0.0;
    float wallGlass = 0.0, shade = 1.0, roomW = 9.0;
    vec2 litR = vec2(0.25, 0.85);
    vec3 sheen = vec3(0.0), frameL = vec3(0.0);
    float farFill = 1.0;
    float clean = 0.0;
    vec2 g;
    float edge = min(p.x, L - p.x);
    if (st == 1) {
      // Shaw Tower: dark navy glass with one thin white band per floor and a single fin at the step.
      vec2 q = kShaw(vW.xz);
      bool upper = seed > 20.0;
      float y0 = upper ? ${n1(SHAW.high[0])} : ${n1(SHAW.low[0])};
      float bot = y0 + (upper ? kLift(q.x) : 0.0), top = upper ? ${n1(SHAW.high[1])} : ${n1(SHAW.low[1])} + kLift(q.x);
      C = vec2(3.0, ${n1(SHAW.floor)});
      float u = q.x + q.y;
      g = vec2(u, hag - y0) / C;
      vec2 w = fw / C;
      float bw = mix(0.12, 0.16, smoothstep(0.08, 0.4, w.y));
      float band = kRows(g.y + bw * 0.5, 0.0, bw, w.y);
      float rim = max(kLine(hag - bot - 0.4, 0.45, fw.y), kLine(top - hag - 0.4, 0.45, fw.y));
      float longF = step(0.7, abs(dot(kN.xz, SHAW_V)));
      float fin = kLine(q.x - ${n1(SHAW.step)}, 0.6, fw.x) * longF;
      float solidK = clamp(max(max(band, rim), fin), 0.0, 1.0);
      cov = 1.0 - solidK;
      wall = vec3(0.6, 0.65, 0.74);
      f0 = vec3(0.055, 0.085, 0.17) * mix(0.8, 1.0, smoothstep(40.0, 180.0, hag));
      occ = kF(0.2, 0.0); len = 4.0; act = 0.8; warm = 0.35; cluster = 1.0; relief = 0.4; ko.metal = 0.0; litR = vec2(0.35, 0.75); gain = 0.25; inK = 0.5;
      clean = 1.0;
      // Continuous cool-white light on every band, tapering toward the fin and dimmer past it.
      float fl = floor(g.y + 0.5);
      float dim = kShawBand(q.x, fl, seed);
      float tk = clamp((dim - 0.26) / 1.04, 0.0, 1.0);
      float lw = min(max(kF(0.2, mix(0.13, 0.28, tk)), w.y * kF(1.0, mix(0.85, 1.2, tk))), kF(0.42, 0.46));
      float led = kBand(g.y + lw * 0.5, 0.0, lw, w.y * kF(0.7, 0.55));
      led = max(led, rim);
      vec3 cool = vec3(0.9, 0.98, 1.06);
      // Bands keep their punch at race distance.
      float punch = mix(1.0, 1.5, smoothstep(0.1, 0.3, w.y));
      acc = cool * (led * kF(1.5, 1.8 * punch) * dim + fin * kF(0.3, 0.12)) + cool * cov * kF(0.025, 0.004) * dim;
      // One lit column of windows beside the fin.
      float row = floor(g.y);
      float colOn = upper ? step(0.5, row) * step(row, 7.5) : step(0.15, kH(vec2(row, 9.0)));
      float col = kBox(q.x, ${n1(SHAW.step - 8)}, ${n1(SHAW.step - 4.5)}, fw.x) * longF * colOn * kBand(g.y, 0.3, 0.8, w.y * 0.8);
      acc += vec3(1.05, 0.98, 0.86) * col * mix(0.9, 0.6, smoothstep(0.1, 0.3, w.y)) * kNight.w;
      float run = kShawRun(q.x, row, upper, fw.x) * longF * kBand(g.y, 0.3, 0.8, w.y * 0.8) * (1.0 - 0.5 * kPulse(q.x / 3.0, 0.2, fw.x / 3.0));
      acc += mix(vec3(0.95, 1.0, 0.97), vec3(1.12, 0.96, 0.78), kH(vec2(row, seed + 2.0))) * run * mix(0.75, 0.45, smoothstep(0.1, 0.3, w.y)) * kNight.w;
      ko.fill = kF(1.0, 0.6);
      shade = 1.0 - 0.3 * kBand(g.y, 0.8, 0.95, w.y);
    } else if (st == 2) {
      // Guoco Midtown: blue-grey curtain wall with close vertical fins.
      C = vec2(3.6, 4.6); g = p / C; vec2 w = fw / C;
      float fx = p.x / 1.8, fwx = fw.x / 1.8;
      float oblique = clamp(abs(rd.x) / rd.z, 0.0, 2.0);
      float fin = kRows(fx, 0.0, min(0.14 + 0.22 * oblique, 0.6), fwx);
      float major = kPulse(p.x / 10.8, 0.07, fw.x / 10.8);
      float slab = kRows(g.y, 0.0, 0.16, w.y);
      float solidK = max(fin, major);
      cov = (1.0 - solidK) * (1.0 - slab);
      wall = mix(vec3(0.05, 0.06, 0.08), vec3(0.12, 0.15, 0.2), solidK / max(1.0 - cov, 1e-3));
      wallGlass = 0.7 * (1.0 - solidK / max(1.0 - cov, 1e-3));
      f0 = vec3(0.1, 0.14, 0.22); occ = kF(0.34, 0.32); len = kF(3.0, 4.0); act = kF(0.9, 0.75); warm = 0.3; clean = 0.7; cluster = 0.85; relief = 0.4; ko.metal = 0.3; litR = vec2(0.25, 0.92); gain = kF(1.1, 1.6);
      farMin = kF(0.6, 1.15); seeThru = kF(0.0, 0.9) * (1.0 - slab);
      if (p.y > 184.0) {
        cov *= 0.3; occ = 0.0;
        acc = kTemp(0.2) * kBox(p.x, 4.0, 16.0, fw.x) * kBox(p.y, 187.0, 190.5, fw.y) * step(30.0, L) * 1.2;
      } else if (p.y > 169.0) {
        occ = 0.0;
        // Uplit strip on each crown pier, brightest at its foot.
        float pitch = L * 0.23125, u = mod(p.x + 0.5, pitch) - 0.5, pw = L * 0.075, t = clamp((p.y - 170.0) / 15.0, 0.0, 1.0);
        float strip = step(20.0, L) * kBox(u, pw * 0.22, pw * 0.78, fw.x) * kBox(p.y, 170.5, 184.0, fw.y);
        float was = 0.12 * (1.0 - (p.y - 170.0) / 20.0);
        acc = mix(kTemp(0.8) * was, vec3(1.12, 0.93, 0.72) * strip * mix(2.4, 0.7, sqrt(t)) * mix(0.2, 1.0, kLate), kShape());
      } else if (p.y < 50.0) occ = 0.0;
    } else if (st == 3) {
      // The Gateway: silver spandrels and continuous ribbon windows.
      C = vec2(3.0, 150.0 / 37.0); g = p / C; vec2 w = fw / C;
      float rib = kRows(g.y, 0.45, 0.9, w.y);
      float mull = kPulse(g.x * 2.0, 0.07, w.x * 2.0);
      cov = rib * (1.0 - mull);
      wall = base * 1.0 * (1.0 - 0.25 * kBand(g.y, 0.2, 0.26, w.y));
      f0 = vec3(0.2, 0.22, 0.25); occ = kF(0.34, 0.15); len = kF(3.0, 6.0); act = kF(0.9, 0.32); warm = kF(0.5, 0.15); cluster = 0.9; gain = kF(0.95, 1.1); ko.fill = kF(1.0, 0.6); farMin = kF(0.8, 1.4); seeThru = kF(0.0, 0.6); inK = 1.8; relief = 0.3; ko.metal = 0.25; litR = vec2(0.45, 0.9);
      shade = 1.0 - 0.4 * kBand(g.y, 0.8, 0.92, w.y);
      cov *= smoothstep(0.0, 1.0, H - p.y);
    } else if (st == 4) {
      // Duo: silver honeycomb over grey glass.
      bool hotel = glow > 0.5;
      C = vec2(3.4, hotel ? 4.3 : 3.6);
      if (seed > 39.0) C = vec2(3.4, 4.0);
      g = p / C; vec2 w = fw / C;
      vec2 hp = vec2(p.x / C.x, p.y / C.y * 0.866);
      float hw = max(fw.x / C.x, fw.y / C.y * 0.866);
      vec3 hx = kHex(hp);
      float cell = clamp((hx.x - 0.07) / max(hw, 1e-3) + 0.5, 0.0, 1.0);
      float far = kRows(g.y, 0.22, 0.92, w.y) * kPulse(g.x + 0.5 * floor(g.y), 0.86, w.x);
      cov = mix(cell, far, smoothstep(0.08, 0.25, hw));
      if (hw < 0.2) g = vec2(hx.y, hx.z / 0.866) + 0.5;
      f0 = vec3(0.17, 0.2, 0.24); ko.metal = 0.3; relief = 0.8; inK = 1.5;
      shade = 0.75 + 0.25 * cell;
      office = hotel && p.y < 110.0 ? 1.0 : 0.0;
      if (office > 0.5) { occ = kF(0.35, 0.25); len = kF(3.0, 5.0); act = kF(0.9, 0.5); warm = kF(0.7, 0.25); cluster = 0.9; gain = kF(0.8, LIFT_DUO.z); }
      else { occ = kF(hotel ? 0.28 : 0.26, LIFT_DUO.y); len = 1.5; act = kF(1.0, 0.85); warm = kF(hotel ? 0.7 : 0.8, 0.65); cluster = 0.2; gain = kF(0.8, LIFT_DUO.z); }
      if (seed < 39.0) {
        farMin = kF(0.9, 1.4); seeThru = kF(0.0, 0.7); farFill = 1.5;
        // City light catches the silver comb, with a soft gradient across each curved face.
        frameL = vec3(0.97, 0.98, 1.0) * LIFT_DUO.x * (0.7 + 0.6 * kNoise(vec2(p.x * 0.05, hag * 0.012) + seed)) * kNight.w;
        sheen = vec3(0.96, 0.98, 1.02) * LIFT_DUO.w * kNight.w;
      } else ko.fill = kF(1.0, 0.6);
      roomW = office > 0.5 ? 10.0 : 3.4;
      if (seed > 39.0) { occ = kF(0.55, 0.4); len = 3.0; act = 1.0; warm = 0.75; cluster = 0.5; gain = 0.6; }
    } else if (st == 5) {
      // Duo end walls: close vertical fins.
      C = vec2(3.6, 3.8); g = p / C; vec2 w = fw / C;
      float fin = kRows(p.x / 1.8, 0.0, 0.4, fw.x / 1.8);
      cov = (1.0 - fin) * kBand(g.y, 0.15, 0.9, w.y);
      f0 = vec3(0.12, 0.14, 0.17); occ = kF(0.2, 0.08); len = 1.0; act = kF(1.0, 0.7); warm = 0.6; cluster = 0.6; ko.metal = 0.35; relief = 0.5; gain = kF(0.7, LIFT_DUO.z * 0.8);
      acc = kTemp(0.25) * (0.03 + 0.14 * fin) * (0.6 + 0.4 * p.y / H) * kF(1.0, 0.0);
      farMin = kF(0.9, 1.3); seeThru = kF(0.0, 0.6); farFill = 1.5;
      frameL = vec3(0.97, 0.98, 1.0) * LIFT_DUO.x * (0.35 + 0.5 * fin) * kNight.w;
      sheen = vec3(0.96, 0.98, 1.02) * LIFT_DUO.w * 0.6 * kNight.w;
    } else if (st == 6) {
      // Midtown Bay: dark frame, staggered balconies.
      C = vec2(3.5, 3.4); g = p / C; vec2 w = fw / C;
      vec2 id = floor(g);
      float res = (1.0 - smoothstep(0.3, 0.8, max(w.x, w.y)));
      float k = kH(vec2(floor(id.x / 2.0), floor(id.y / 3.0)) + seed);
      float stag = kH(vec2(floor((id.x + mod(id.y, 2.0)) / 2.0), id.y) + seed + 9.0);
      float pier = kPulse(g.x / 4.0, 0.16, w.x / 4.0);
      float win = kRows(g.y, 0.3, 0.92, w.y) * kPulse(g.x, 0.82, w.x);
      float bal = mix(0.5, step(0.45, stag), res);
      float rail = kBand(g.y, 0.3, 0.55, w.y) * bal;
      cov = win * (1.0 - pier) * (1.0 - 0.5 * rail);
      wall = mix(base, base * 2.6, mix(0.3, step(0.7, k), res));
      wall = mix(wall, vec3(0.22, 0.23, 0.24), kBand(g.y, 0.0, 0.14, w.y));
      f0 = vec3(0.11, 0.13, 0.15); occ = kF(0.3, LIFT_BAY.y); len = 1.5; act = kF(1.0, 0.85); warm = kF(0.75, 0.55); cluster = 0.2; office = 0.0; roomW = 3.5; relief = 1.2; gain = kF(0.95, LIFT_BAY.z);
      farMin = kF(0.9, 1.6); seeThru = kF(0.0, 0.8) * (1.0 - pier); farFill = 2.5;
      // Slab edges, piers and the paler panels carry most of the fill.
      frameL = vec3(0.97, 0.98, 1.0) * LIFT_BAY.x * (0.7 + 0.45 * kBand(g.y, 0.0, 0.22, w.y) + 0.5 * pier + 0.5 * mix(0.3, step(0.7, k), res)) * kNight.w;
      sheen = vec3(0.97, 0.98, 1.0) * LIFT_BAY.w * kNight.w;
      shade = mix(0.8, mix(1.0, 0.6, bal), res);
    } else if (st == 7) {
      // The M: a main frame of 8-12 m bays filled with an irregular secondary grid.
      C = vec2(3.3, 3.2); g = p / C; vec2 w = fw / C;
      vec2 M = vec2(p.x / 10.0, p.y / 9.6), mw = fw / vec2(10.0, 9.6);
      float mainF = max(kPulse(M.x, 0.08, mw.x), kPulse(M.y, 0.08, mw.y));
      float k = kH(floor(M) + seed);
      float res = (1.0 - smoothstep(0.3, 0.8, max(w.x, w.y)));
      float sub = k < 0.5 ? kRows(g.y, 0.25, 0.9, w.y) * kPulse(g.x, 0.75, w.x) : kRows(g.y, 0.15, 0.95, w.y) * kPulse(g.x * 1.5, 0.6, w.x * 1.5);
      cov = sub * (1.0 - mainF);
      wall = mix(base * mix(0.6, 1.3, mix(0.5, kH(floor(g / 2.0) + seed), res)), vec3(0.55, 0.53, 0.5), mainF);
      f0 = vec3(0.1, 0.12, 0.13); occ = kF(0.3, 0.12); len = 1.5; act = kF(1.0, 0.6); warm = kF(0.75, 0.6); cluster = 0.2; office = 0.0; roomW = 3.3; relief = 0.8; gain = 0.85;
      acc = kTemp(0.6) * mainF * kF(0.5, 0.0);
    } else if (st == 8) {
      // Midtown Modern: brown masonry piers and deep recesses.
      C = vec2(3.6, 3.2); g = p / C; vec2 w = fw / C;
      float pier = kRows(g.x, 0.0, 0.3, w.x);
      float res = (1.0 - smoothstep(0.3, 0.8, max(w.x, w.y)));
      float k = kH(vec2(floor(g.x), floor(g.y / 4.0)) + seed);
      cov = (1.0 - pier) * kRows(g.y, 0.28, 0.92, w.y);
      float n = kNoise(p * vec2(0.4, 0.1));
      wall = base * (0.8 + 0.4 * n) * mix(1.0, mix(0.75, 1.25, k), res);
      f0 = vec3(0.1, 0.11, 0.12); occ = kF(0.3, LIFT_MOD.y); len = 1.5; act = kF(1.0, 0.9); warm = kF(0.8, 0.7); cluster = 0.2; office = 0.0; roomW = 3.6; relief = 1.0; gain = kF(0.9, LIFT_MOD.z);
      farMin = kF(0.9, 1.4); seeThru = kF(0.0, 0.8) * (1.0 - pier); farFill = 1.5;
      // Masonry piers read lighter than the spandrels between them.
      frameL = vec3(1.08, 0.95, 0.84) * LIFT_MOD.x * (0.6 + 0.6 * pier) * (0.8 + 0.4 * n) * mix(1.0, mix(0.8, 1.2, k), res) * kNight.w;
      sheen = vec3(1.0, 0.97, 0.94) * LIFT_MOD.w * kNight.w;
      shade = 0.8;
    } else {
      // Podium glazing.
      C = vec2(4.0, 4.2); g = p / C; vec2 w = fw / C;
      cov = kRows(g.y, 0.3, 0.9, w.y) * kPulse(g.x, 0.92, w.x);
      f0 = vec3(0.1, 0.13, 0.14); occ = kF(0.6, 0.4); len = 3.0; act = 1.0; warm = 0.7; cluster = 0.6; gain = 0.65; inK = 1.6;
      if (seed < 5.0) acc = kTemp(0.3) * kBand(g.y, 0.1, 0.18, w.y) * 0.8;
    }
    cov = clamp(cov, 0.0, 1.0);
    vec2 w = fw / C, id = floor(g), fr = fract(g);
    float res = 1.0 - smoothstep(0.25, 0.7, max(w.x, w.y));
    float fs = seed + floor(atan(kN.z, kN.x) * 1.3 + 8.0) * 7.0;
    if (st == 1 || st == 4 || st >= 6) fs = seed;

    // Interior.
    float room = 0.62;
    if (res > 0.0) {
      vec3 R = vec3(roomW, C.y * 0.85, office > 0.5 ? 10.0 : 5.0);
      vec2 rp = vec2(mod(p.x, roomW), clamp(fr.y * C.y, 0.01, R.y - 0.01));
      room = mix(room, kRoom(rp, rd, R, floor(p.x / roomW) + id.y * 13.0 + fs, office), res);
    }
    float blind = mix(0.15, step(0.82, kH(id + fs + 5.5)) * step(fr.y, 1.0) * step(0.45, fr.y), res);
    float vary = mix(1.0, 0.75 + 0.5 * kH(vec2(floor(id.x / 2.0), id.y) + fs + 1.7), res);

    // Shadow cast into the recess by the frame above.
    float sh = 1.0;
    if (ld.z > 0.05) {
      float drop = clamp(relief * ld.y / max(ld.z, 0.2) / C.y, 0.0, 0.5);
      sh = 1.0 - 0.7 * kBand(g.y, 0.95 - drop, 0.95, w.y) / max(cov, 0.3);
    }
    vec3 inside = (vec3(0.06) * room * vary * inK + vec3(0.1, 0.1, 0.1) * blind) * shade;
    float cw = 1.0 - cov;
    float weather = 0.92 + 0.16 * kNoise(vec2(p.x * 0.08, hag * 0.03) + seed);
    // Broad reflection structure that survives at distance.
    float broad = 0.85 + 0.3 * kNoise(vec2(p.x * 0.03 + hag * 0.02, hag * 0.02) + seed) + 0.35 * smoothstep(60.0, 200.0, hag) - 0.1;
    ko.alb = wall * weather * cw * (1.0 - wallGlass * 0.6) * kDay.y * kDay.z + inside * cov;
    ko.glass = cov + wallGlass * cw;
    broad = mix(broad, 1.0, clean);
    ko.f0 = f0 * kDay.x * broad * mix(0.75, 1.0, shade) * mix(1.0, 0.92 + 0.16 * kH(id + fs + 8.1), res);
    ko.tilt = (vec2(kH(id + fs), kH(id + fs + 2.0)) - 0.5) * 0.025 * res + sin(vec2(p.y * 0.043 + p.x * 0.021 + seed, p.y * 0.031 - p.x * 0.017 + seed * 1.3)) * 0.02;
    ko.tilt *= 1.0 - 0.7 * clean; ko.clean = clean;
    ko.sun = mix(1.0, clamp(sh, 0.2, 1.0), cov);
    ko.ao *= mix(1.0, 0.85, cov * min(relief, 1.0));
    ko.rough = mix(0.6, 0.4, ko.metal); ko.metal *= cw;
    if (kNightK > 0.0) {
      // Fewer windows are on at dusk.
      float Lt = kLights(g, w, fs, occ * mix(kF(1.0, 0.55), 1.0, kLate), len, act);
      float grad = mix(0.95, 0.4 + 1.1 * clamp((fr.y - litR.x) / (litR.y - litR.x), 0.0, 1.0), res * 0.8);
      float far = smoothstep(0.12, 0.4, w.y);
      float lit = mix(cov, max(cov, seeThru), st == 2 ? 0.5 + 0.5 * far : far) * min(1.2, kBand(g.y, litR.x, litR.y, w.y) / max(litR.y - litR.x, 0.3) * 0.7) * kPulse(g.x, 0.8, w.x);
      float tenant = kH(vec2(floor(id.y / 3.0), fs + 1.0));
      vec3 tint = kTemp(warm + (mix(kH(id + fs + 4.4), tenant, cluster) - 0.5) * 0.4);
      float inner = mix(1.0, 0.45 + 0.9 * min(room, 1.6), res);
      float farK = mix(1.0, farMin, smoothstep(0.15, 0.5, w.y));
      ko.emit = tint * Lt * lit * grad * inner * gain * mix(1.0, 0.6, blind) * 1.1 * farK * kNight.x;
      // Faint spill in unlit panes keeps the grid readable.
      // Fill falls off up the tower, differs between faces and grows once storeys near a pixel.
      float lift = mix(1.0, farFill, smoothstep(0.2, 0.4, w.y));
      float fall = (0.8 + 0.5 * exp(-max(hag, 0.0) / 70.0)) * (0.8 + 0.25 * dot(kN.xz, vec2(-0.6, 0.8)));
      ko.emit += (vec3(0.008) * tint + sheen * lift) * cov * kNight.z;
      ko.emit += frameL * cw * fall * lift * mix(1.0, shade, 0.5) * kNight.z;
    }
  }
  // City light on the mass, so the structure reads between lit windows.
  float body = (0.055 + 0.1 * exp(-max(hag, 0.0) / 60.0)) * (abs(kN.y) > 0.7 ? 0.4 : 0.75 + 0.25 * dot(kN.xz, vec2(-0.6, 0.8)));
  vec3 em = ko.emit + acc * kNight.y + (min(ko.alb, vec3(0.5)) + ko.f0 * ko.glass * 0.15) * vec3(1.0, 0.97, 0.93) * body * kNight.z * ko.fill;
  em = max(mix(vec3(kLum(em)), em, kMisc.x), 0.0);
  // Soft knee holds peaks under the bloom threshold.
  float pk = max(em.r, max(em.g, em.b));
  if (st != 17) em *= 1.0 / pow(1.0 + pow(pk / kMisc.w, 3.0), 1.0 / 3.0);
  ko.emit = em * kEx * kNightK;
  // Neighbours shade the lower floors.
  float open = smoothstep(0.0, 70.0, hag);
  ko.ao *= mix(0.7, 1.0, open);
}
diffuseColor.rgb = max(ko.alb, 0.0);
roughnessFactor = ko.rough;
metalnessFactor = ko.metal * (1.0 - ko.glass);
totalEmissiveRadiance = ko.emit;
#ifdef SR_LIT
srAO = ko.ao; srWetMask = 0.3; srPorosity = 0.4;
#endif
`;

export const FRAG_PHYS = /* glsl */ `
material.specularColor *= 1.0 - ko.glass;
material.specularColorBlended *= 1.0 - ko.glass;
material.specularF90 *= 1.0 - ko.glass;
`;

export const FRAG_AO = /* glsl */ `
{
  reflectedLight.directDiffuse *= ko.sun * mix(1.0, 0.4, ko.glass);
  reflectedLight.directSpecular *= 1.0 - 0.7 * kNightK;
  reflectedLight.indirectDiffuse *= mix(1.0, kNight.z * ko.fill, kNightK);
#ifdef SR_LIT
  reflectedLight.indirectDiffuse += material.diffuseContribution * srLightColor * srLightIntensity * 0.318 * max(kSunD.y, 0.0) * 0.1 * (1.0 - kNightK) * ko.ao * (1.0 - ko.glass);
#endif
  if (ko.glass > 0.001) {
    float fill = 1.0;
    vec3 sunC = vec3(1.0);
#ifdef SR_LIT
    fill = srEnv[16].w > 0.5 ? srEnv[16].x : 1.0;
    sunC = srLightColor * srLightIntensity * 0.318;
#endif
    vec3 amb = irradiance * RECIPROCAL_PI / max(fill * ko.ao, 0.2);
    vec3 R = reflect(-kV, normalize(kN + kT * ko.tilt.x + vec3(0.0, ko.tilt.y, 0.0)));
    float el = R.y;
    vec2 rh = R.xz + vec2(1e-5, 0.0);
    vec3 sky = kEnv(normalize(vec3(rh.x, max(el, 0.0) * 0.9 + 0.13 * length(rh), rh.y)), 0.08);
    sky *= mix(1.2, 0.75, smoothstep(0.02, 0.5, el));
    vec3 ambN = amb * fill;
    float day = 1.0 - kNightK;
    // Clouds and neighbouring towers in the glass.
    vec3 cp = vW + R * (500.0 / (0.7 + max(el, 0.0)));
    float cn = kNoise((cp.xz + vec2(cp.y * 0.6, -cp.y * 0.5)) / 260.0) * 0.7 + kNoise(cp.xz / 90.0 + cp.y / 70.0) * 0.3;
    sky = mix(sky, amb * 1.1 + sunC * 0.7, smoothstep(0.55, 0.8, cn) * 0.3 * day * (1.0 - ko.clean)) * mix(0.85 + 0.3 * cn, 0.95 + 0.1 * cn, ko.clean);
    vec2 rn = normalize(rh);
    vec3 Hh = vW + vec3(rn.x, R.y / max(length(R.xz), 0.2), rn.y) * 180.0;
    float u = (abs(rn.x) > abs(rn.y) ? Hh.z : Hh.x) / 55.0, tid = floor(u), tf = fract(u);
    float th = kH(vec2(tid, 13.0)), tw = 0.4 + 0.45 * kH(vec2(tid, 7.0));
    float top = 30.0 + 170.0 * th;
    float soft = 2.0 + kDist * 0.004;
    float tc = (1.0 - smoothstep(top - soft, top + soft, Hh.y)) * (1.0 - smoothstep(tw * 0.5 - 0.05, tw * 0.5 + 0.05, abs(tf - 0.5)));
    float side = step(0.5 + (th - 0.5) * 0.4, tf);
    vec3 tow = (ambN * (0.12 + 0.3 * kH(vec2(tid, 3.0))) + sunC * 0.08 * side * day) * mix(0.7, 1.1, side);
    tow *= 0.85 + 0.3 * kPulse(Hh.y / 8.0, 0.5, soft / 8.0);
    tow += vec3(1.0, 0.9, 0.8) * 0.05 * kNightK * kEx * step(0.6, kH(floor(vec2(u * 6.0, Hh.y / 8.0))));
    float below = 1.0 - smoothstep(-0.2, 0.05, el);
    vec3 env = mix(sky, ambN * vec3(0.45, 0.47, 0.5) + sunC * 0.05, below * 0.75);
    env = mix(env, tow, tc * mix(0.7, 0.25, ko.clean));
    float c1 = 1.0 - clamp(dot(kN, kV), 0.0, 1.0), c2 = c1 * c1;
    vec3 F = ko.f0 / kDay.z + max(vec3(0.9) - ko.f0, 0.0) * (c2 * c2 * c1) * mix(0.4, 0.12, ko.clean);
    vec3 refl = env * F;
    float sd = dot(R, kSunD);
    if (sd > 0.9 && ko.clean < 0.5) refl += mix(sunC, vec3(kLum(sunC)), 0.5) * (pow(sd, 40.0) * 1.2 + pow(sd, 300.0) * 2.0) * (1.0 - tc) * (1.0 - below) * (0.3 + F) * day;
    refl /= 1.0 + max(refl.g - 1.5, 0.0) * 0.6;
    reflectedLight.indirectSpecular += refl * ko.glass * mix(1.0, ko.ao, 0.7) * mix(1.0, kNight.z * ko.fill, kNightK);
  }
}
`;
