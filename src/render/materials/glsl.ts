import { SR_GLSL } from '../lighting/shared/shader';

/** Library-internal copy. Private `srm` names cannot collide with functions in other teams' global hooks. */
export const glslInternal = /* glsl */ `${SR_GLSL}
#ifndef SRM_INTERNAL
#define SRM_INTERNAL

float srmHash12(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
vec2 srmHash22(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
vec3 srmHash32(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yzz) * q.zyx);
}
// Repeat the cell domain so hashes stay stable kilometres from the origin.
float srmCell(vec2 i) { return srmHash12(mod(i, 1024.0)); }

/** Smooth value noise 0..1. */
float srmNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(srmCell(i), srmCell(i + vec2(1, 0)), f.x), mix(srmCell(i + vec2(0, 1)), srmCell(i + vec2(1, 1)), f.x), f.y);
}
/** Three-octave fbm 0..1. */
float srmFbm(vec2 p) {
  const mat2 R = mat2(0.8, 0.6, -0.6, 0.8);
  float v = srmNoise(p) * 0.55;
  p = R * p * 2.13 + 7.1; v += srmNoise(p) * 0.3;
  p = R * p * 2.07 + 3.7; v += srmNoise(p) * 0.15;
  return v;
}

/** 0..1. Each seed (0..1) switches on at its own point through dusk; all are on at night = 1. */
float srmNightGateAt(float seed, float night) {
  float t = mix(0.15, 0.85, clamp(seed, 0.0, 1.0));
  return smoothstep(t - 0.04, t + 0.04, night);
}
float srmNightGate(float seed) { return srmNightGateAt(seed, srNight); }

/** Vertical rain streak mask 0..1 for a wall point in metres (x along wall, y up). Irregular and sparse. */
float srmRainStreaks(vec2 m) {
  float warp = srmNoise(vec2(m.x * 0.21, 3.7));
  float x = m.x + warp * 2.5;
  float cluster = smoothstep(0.45, 0.8, srmNoise(vec2(m.x * 0.27 + 40.0, m.y * 0.09)));
  // Each drip starts at its own height and fades downward.
  float lane = floor(m.x / 2.5);
  float yy = m.y / 7.0 + srmCell(vec2(lane, 4.0));
  float band = floor(yy), v = fract(yy);
  cluster *= sin(fract(m.x / 2.5) * 3.14159);
  float cols = srmNoise(vec2(x * 2.3, band * 7.0 + m.y * 0.7));
  float fine = srmNoise(vec2(x * 7.0, m.y * 1.5 + 5.0));
  return smoothstep(0.5, 0.95, cols * 0.7 + fine * 0.3 + (v - 0.5) * 0.35) * cluster * smoothstep(1.0, 0.93, v);
}

/** Fresnel (Schlick). */
vec3 srmFresnel(vec3 f0, float ndv) { return f0 + (1.0 - f0) * pow(1.0 - clamp(ndv, 0.0, 1.0), 5.0); }

/** Cheap analytic sky for surfaces with no environment map. */
vec3 srmFakeEnv(vec3 R) {
  vec3 sky = mix(srHorizonColor, srSkyColor, smoothstep(0.0, 0.6, R.y));
  vec3 gnd = srHorizonColor * vec3(0.16, 0.155, 0.15) + srLightColor * srLightIntensity * 0.02;
  return mix(gnd, sky, smoothstep(-0.05, 0.05, R.y));
}

/**
 * Parallax room interior. Returns radiance-like colour normalised around 0.5 (multiply by your light level).
 * uv: position in the room's front opening, 0..1. ray: view ray in room space (x right, y up, z > 0 into the room).
 * size: room width, height, depth in metres. warm: 0 cool office .. 1 warm home.
 */
vec3 srmInterior(vec2 uv, vec3 ray, vec3 size, float seed, float warm) {
  bool home = warm > 0.6;
  vec3 h = srmHash32(vec2(floor(seed * 997.0), 17.0));
  vec3 ro = vec3(uv * size.xy, 0.0);
  vec3 rd = normalize(vec3(ray.xy, max(ray.z, 0.03)));
  rd.xy = mix(rd.xy, vec2(1e-4), vec2(lessThan(abs(rd.xy), vec2(1e-4))));
  vec3 lim = vec3(rd.x > 0.0 ? size.x : 0.0, rd.y > 0.0 ? size.y : 0.0, size.z);
  vec3 tt = (lim - ro) / rd;
  float t = min(min(tt.x, tt.y), tt.z);
  vec3 p = ro + rd * t;
  // Light sources on the ceiling fall off with distance from them.
  vec3 wall = mix(vec3(0.60, 0.60, 0.58), home ? vec3(0.66, 0.57, 0.47) : vec3(0.55, 0.57, 0.58), h.x);
  float fade = mix(1.0, 0.6, p.z / size.z);
  vec3 c;
  vec2 pitch = home ? size.xz : vec2(size.x / max(1.0, floor(size.x / 2.4 + 0.5)), size.z / max(1.0, floor(size.z / 2.4)));
  if (tt.y <= min(tt.x, tt.z)) {
    vec2 lp = (fract(p.xz / pitch) - 0.5) * pitch;
    if (rd.y > 0.0) {
      float halo = exp(-dot(lp, lp) * (home ? 0.35 : 1.2));
      c = vec3(0.50 + 0.35 * halo);
      vec2 fs = home ? vec2(0.28) : vec2(0.45, 0.09);
      vec2 e = abs(lp) - fs;
      float fit = home ? 1.0 - smoothstep(0.22, 0.3, length(lp)) : 1.0 - smoothstep(-0.02, 0.04, max(e.x, e.y));
      c += vec3(2.2) * fit;
    } else {
      c = (home ? mix(vec3(0.42, 0.31, 0.22), vec3(0.5, 0.47, 0.43), step(0.5, h.y)) : vec3(0.24, 0.245, 0.26));
      c *= 0.8 + 0.2 * sin(p.x * 1.3 + h.z * 6.0) * 0.5;
    }
  } else {
    bool back = tt.z < tt.x;
    float along = back ? p.x : p.z;
    float span = back ? size.x : size.z;
    float lift = 0.55 + 0.55 * (p.y / size.y);
    c = wall * lift * (back ? 1.0 : 0.78);
    float edge = min(min(along, span - along), min(p.y, size.y - p.y));
    c *= 0.7 + 0.3 * smoothstep(0.0, 0.6, edge);
    if (back) {
      // One feature on the back wall.
      float cx = size.x * mix(0.3, 0.7, h.y), w = min(size.x * 0.3, 1.4);
      float dx = abs(p.x - cx);
      if (h.z < 0.4) { if (dx < w && p.y < 0.9) c = wall * vec3(0.45, 0.4, 0.36); if (dx < w * 0.7 && abs(p.y - 1.6) < 0.35) c = mix(vec3(0.3, 0.34, 0.38), vec3(0.55, 0.45, 0.35), h.x); }
      else if (h.z < 0.7) { if (dx < 0.45 && p.y < 2.1) c = vec3(0.32, 0.27, 0.23); }
      else if (dx < w * 1.2 && p.y > 0.8 && p.y < 2.0) c = wall * 1.25;
      if (p.y < 0.1) c *= 0.7;
    }
  }
  c *= fade;
  if (!home) {
    // A row of workstations part-way into the room.
    float zm = min(size.z * 0.45, 3.0);
    float tm = zm / rd.z;
    vec2 m = ro.xy + rd.xy * tm;
    if (tm < t && m.y < 1.25 && h.y < 0.8) {
      float k = fract(m.x / 1.8 + h.z);
      if (m.y < 0.74 && m.y > 0.7) c = vec3(0.3);
      else if (m.y < 1.2 && k > 0.15 && k < 0.9) c = vec3(0.27, 0.28, 0.3);
    }
  } else if (h.x < 0.6) {
    float zm = size.z * 0.55, tm = zm / rd.z;
    vec2 m = ro.xy + rd.xy * tm;
    float cx = size.x * 0.5;
    if (tm < t && m.y < 0.75 && abs(m.x - cx) < min(1.0, size.x * 0.3)) c = mix(vec3(0.3, 0.26, 0.22), vec3(0.26, 0.3, 0.3), h.z);
  }
  return c;
}

/** Light colour for a room: warm 0..1. */
vec3 srmRoomLight(float warm, float seed) {
  float w = clamp(warm + (seed - 0.5) * 0.5, 0.0, 1.0);
  vec3 cool = vec3(0.78, 0.98, 1.12), mid = vec3(1.12, 0.93, 0.68), hot = vec3(1.3, 0.74, 0.32);
  return w < 0.5 ? mix(cool, mid, w * 2.0) : mix(mid, hot, w * 2.0 - 1.0);
}

#endif
`;

/**
 * Paste into a fragment shader. Includes SR_GLSL; pair with `bindSharedUniforms` or `extendMaterial`.
 * float srHash12(vec2), vec2 srHash22(vec2), vec3 srHash32(vec2), float srNoise(vec2), float srFbm(vec2),
 * float srNightGate(seed), float srNightGateAt(seed, night), float srRainStreaks(metres),
 * vec3 srFresnel(f0, ndv), vec3 srFakeEnv(R), vec3 srInterior(uv, ray, size, seed, warm), vec3 srRoomLight(warm, seed).
 */
export const glsl = glslInternal.replace(/SRM_INTERNAL/g, 'SR_MAT_GLSL').replace(/\bsrm(?=[A-Z])/g, 'sr');
