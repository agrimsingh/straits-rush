import { scanIndex } from '../pbr/catalog';
import { SCAN_LAYERS } from '../pbr/table';
import { WEAR_CLASSES, WEAR_PRESETS } from './presets';

export const WEAR_ZONES = 8;
export const WEAR_AUTO = 8;

/** Presets packed three vec4s per class. A uniform array, since indexed constant arrays are slow on some GPUs. */
export const WEAR_TABLE = WEAR_CLASSES.flatMap((c) => {
  const p = WEAR_PRESETS[c];
  return [p.floor, p.breakup, 1 / p.scale, p.tone, p.panel, p.tilt, p.walk, p.smudge, p.scuff, p.dust, p.grime, scanIndex(p.scan)];
});

/**
 * Roughness breakup and wear. Bind `wearUniforms`. Adds no sampler; when `pbrGlsl` comes first in the
 * same shader it reuses the shared scan masks. A host may instead define WEAR_HOST_MASKS(uv, fp) to supply
 * four masks from its own texture. Guard optional use with `#ifdef WEAR_API`.
 */
export const wearGlsl = /* glsl */ `
#ifndef WEAR_API
#define WEAR_API
${WEAR_CLASSES.map((c, i) => `#define WEAR_${c.toUpperCase()} ${i}`).join('\n')}
#define WEAR_AUTO ${WEAR_AUTO}
#define WEAR_NONE -1
uniform vec4 wearState; // x strength, y quality 0..3, z active zones
uniform vec4 wearZones[${WEAR_ZONES * 2}]; // a.xyz, radius | b.xyz, kind + strength
uniform vec4 WEAR_T[${WEAR_TABLE.length / 4}];

struct WearIn {
  int cls;       // WEAR_* class, WEAR_AUTO or WEAR_NONE
  float k;       // strength, 1 = well kept
  float satin;   // multiplier on the class gloss limit; above 1 for honed stone or terrazzo
  vec3 pos;      // world position, used for placed zones
  vec3 n;        // geometric normal in the same space as the pattern
  vec2 m;        // pattern coordinates in metres; m.y runs up walls
  vec2 dx; vec2 dy;
  vec3 T; vec3 B;
  float above;   // metres above the floor, < 0 unknown
  float walk;    // 0..1 foot traffic
  float touch;   // 0..1 hand contact
  float corner;  // 0..1 closeness to an inside corner
  float dust;    // extra dust 0..1
  vec3 panel;    // panel width, height in metres and row offset; x = 0 none
  vec2 cell;     // own per-panel id when panel.x < 0
  float indoor;  // 0 outdoors .. 1 indoors
  float zones;   // 1 to read placed zones
};
struct WearOut {
  vec3 tilt;     // offset to add to the normal
  float haze;    // 0..1 film, for glass opacity
  float spec;    // reflectance multiplier
  float dRough;  // change in roughness
};

vec3 wearHash3(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
float wearNoise(vec2 p) {
  vec2 i = floor(p), t = fract(p); t = t * t * (3.0 - 2.0 * t);
  vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7))) + vec4(0.0, 127.1, 311.7, 438.8)) * 43758.5453);
  return mix(mix(h.x, h.y, t.x), mix(h.z, h.w, t.x), t.y);
}
// Four masks around 0.5: broad, streaks along y, medium, second broad. One unit is one tile.
// fp is the footprint in tiles. An explicit level avoids anisotropic filtering.
vec4 wearMasks(vec2 uv, float fp) {
  #ifdef WEAR_HOST_MASKS
  return WEAR_HOST_MASKS(uv, fp);
  #elif defined(PBR_API)
  if (pbrState.x > 0.0) {
    return textureLod(pbrData, vec3(uv, ${SCAN_LAYERS}.0), log2(max(fp * 512.0, 1.0)));
  }
  #endif
  #ifndef WEAR_HOST_MASKS
  vec2 q = uv * 4.0;
  float a = wearNoise(q), b = wearNoise(q * 2.7 + 17.0);
  #ifdef WEAR_LITE
  return vec4(a, b, b, 1.0 - a * 0.6 - b * 0.4) * 0.7 + 0.15;
  #else
  return vec4(mix(a, b, 0.3), wearNoise(uv * vec2(24.0, 3.0)), b, wearNoise(q * 0.8 + 41.0)) * 0.7 + 0.15;
  #endif
  #endif
}
float wearLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

/** Soft band along the segment a-b, 1 on the axis. */
float wearLine(vec2 p, vec2 a, vec2 b, float width) {
  vec2 ab = b - a; float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
  return 1.0 - smoothstep(width * 0.15, width * 0.6, length(p - a - ab * t));
}
float wearSpot(vec3 p, vec3 c, float r) { return 1.0 - smoothstep(r * 0.2, r, distance(p, c)); }
/** Metres above the nearest floor at or below y, or -1. */
float wearAbove(float y, vec4 floors) {
  vec4 d = y - floors; d = mix(vec4(1e4), d, step(-0.05, d));
  float a = min(min(d.x, d.y), min(d.z, d.w));
  return a > 60.0 ? -1.0 : max(a, 0.0);
}

int wearGuess(float rough, float metal) {
  if (metal > 0.5) return WEAR_METAL;
  if (rough < 0.1) return WEAR_GLASS;
  if (rough < 0.32) return WEAR_STONE;
  return rough < 0.7 ? WEAR_PAINT : WEAR_CONCRETE;
}

/** Start a lookup. Takes derivatives, so call it outside branches. */
WearIn wearInput(int cls, vec3 pos, vec3 n) {
  WearIn w;
  w.cls = cls; w.k = 1.0; w.satin = 1.0; w.pos = pos; w.n = n;
  if (abs(n.y) > 0.7) { w.T = vec3(1, 0, 0); w.B = vec3(0, 0, -sign(n.y)); }
  else { w.T = dot(n.xz, n.xz) > 1e-6 ? normalize(vec3(n.z, 0.0, -n.x)) : vec3(1, 0, 0); w.B = cross(n, w.T); }
  vec3 px = dFdx(pos), py = dFdy(pos);
  w.m = vec2(dot(pos, w.T), dot(pos, w.B));
  w.dx = vec2(dot(px, w.T), dot(px, w.B)); w.dy = vec2(dot(py, w.T), dot(py, w.B));
  w.above = -1.0; w.walk = 0.0; w.touch = 0.0; w.corner = 0.0; w.dust = 0.0;
  w.panel = vec3(0.0); w.cell = vec2(0.0); w.indoor = 0.0; w.zones = 1.0;
  return w;
}

/** Ease roughness up so that nothing sits below lo. */
float wearCeil(float r, float lo) {
  float hi = lo * 1.5;
  if (r >= hi) return r;
  float t = max(r, 0.0) / hi;
  return lo + (hi - lo) * t * t;
}
/** Polished surfaces vary in proportion to their roughness. */
float wearRel(float r) { return clamp(0.15 + r * 2.6, 0.25, 1.1); }

void wearReadZones(inout WearIn w) {
  int count = int(wearState.z);
  for (int i = 0; i < ${WEAR_ZONES}; i++) {
    if (i >= count) break;
    vec4 A = wearZones[i * 2], Bz = wearZones[i * 2 + 1];
    vec3 ab = Bz.xyz - A.xyz;
    vec3 d = w.pos - A.xyz - ab * clamp(dot(w.pos - A.xyz, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
    float kind = floor(Bz.w), s = (Bz.w - kind) * 2.0;
    if (kind < 0.5) {
      float v = (1.0 - smoothstep(A.w * 0.3, A.w * 1.2, length(d.xz))) * (1.0 - smoothstep(0.3, 0.6, abs(d.y)));
      w.walk = max(w.walk, v * s);
    } else {
      float v = (1.0 - smoothstep(A.w * 0.25, A.w, length(d))) * s;
      if (kind < 1.5) w.touch = max(w.touch, v);
      else if (kind < 2.5) w.corner = max(w.corner, v);
      else w.dust = max(w.dust, v);
    }
  }
}

/** Lean path for low and medium: one mask lookup. */
void wearLean(WearIn w, vec4 P0, vec4 P1, vec4 P2, float kn, float fp, bool glass, inout vec3 alb, float rough, inout float metal, inout float r, inout WearOut o) {
  float s1 = P0.z * 0.5;
  vec4 A = wearMasks(vec2(w.m.x * 0.8 - w.m.y * 0.6, w.m.x * 0.6 + w.m.y * 0.8) * s1, fp * s1) * 2.5 - 1.25;
  float brk = clamp(A.x * 0.7 + A.z * 0.6, -1.0, 1.0);
  float rel = wearRel(r), polish = clamp(2.0 - rough * 3.33, 0.0, 1.0);
  float up = step(0.75, w.n.y), wall = step(abs(w.n.y), 0.55);
  float known = step(0.0, w.above), h = max(w.above, 0.0);
  float kept = mix(1.2, 0.35, w.indoor);
  float tone = A.w * P0.w, dr = brk * P0.y * rel;
  vec2 tl = A.xw * (0.4 * polish * up);
  if (w.panel.x != 0.0) {
    vec2 id = w.cell; float vis = 1.0;
    if (w.panel.x > 0.0) {
      vec2 g = w.m / w.panel.xy; g.x += floor(g.y) * w.panel.z; id = floor(g);
      float side = min(w.panel.x, w.panel.y);
      vis = clamp(1.4 - fp / side * 2.8, 0.0, 1.0) * clamp(0.4 + side * 0.7, 0.55, 1.0);
    }
    vec3 hh = wearHash3(mod(id, 509.0) + 0.5) * 2.0 - 1.0;
    tone += hh.x * P1.x * vis; dr += hh.y * P1.x * 0.6 * rel * vis;
    tl += hh.zx * vis;
  }
  o.tilt = (w.T * tl.x + w.B * tl.y) * (P1.y * kn);
  float ledge = known * clamp(h * 2.5 - 0.5, 0.0, 1.0);
  float walk = min(w.walk * P1.z, 1.2) * up * (1.0 - ledge) * (0.75 + A.x * 0.4) * kn;
  float hand = known * clamp(1.6 - abs(h - 1.15) * 3.2, 0.0, 1.0);
  float sm = min(P1.w * max(w.touch, hand * kept), 1.5) * polish * clamp(A.z + A.w * 0.6, 0.0, 1.0) * kn;
  float dust = P2.y * (up * max(mix(0.3, ledge, known), w.corner * 0.6) * kept + w.dust) * (0.6 + A.x * 0.4) * kn;
  float foot = known * wall * clamp(1.0 - h * 5.0 + A.z * 0.3, 0.0, 1.0);
  float grime = min(P2.z * max(w.corner * mix(1.0, 0.6, w.indoor), foot * kept) * (0.7 + A.z * 0.4) * kn, 1.0);
  r += dr * kn + (walk * 0.025 + sm * 0.08) * polish + max(0.8 - r, 0.0) * min(dust * 0.3 + grime * 0.35, 0.8);
  if (!glass) alb = max(alb * (1.0 + tone * kn - walk * 0.025) * (1.0 - grime * vec3(0.22, 0.24, 0.28)), vec3(0.0));
  o.haze = clamp(sm * 0.5 + (dust + grime) * 0.3, 0.0, 1.0);
  o.spec = 1.0 - walk * 0.06 * polish - sm * 0.15 - brk * 0.08 * min(kn, 1.5);
}

/** Apply breakup and wear to a surface. */
WearOut wearApply(WearIn w, inout vec3 alb, inout float rough, inout float metal) {
  WearOut o; o.tilt = vec3(0.0); o.haze = 0.0; o.spec = 1.0; o.dRough = 0.0;
  float k = w.k * wearState.x;
  if (k <= 0.0 || w.cls < 0) return o;
  int c = w.cls >= ${WEAR_AUTO} ? wearGuess(rough, metal) : w.cls;
  vec4 P0 = WEAR_T[c * 3] * vec4(w.satin, 1.0, 1.0, 1.0), P1 = WEAR_T[c * 3 + 1], P2 = WEAR_T[c * 3 + 2];
  float r0 = rough;
  float r = mix(r0, wearCeil(r0, P0.x), min(k, 1.0));
  float fp = sqrt(sqrt(dot(w.dx, w.dx) * dot(w.dy, w.dy)));
  #ifdef WEAR_LITE
  const float reachM = 0.025;
  #else
  float reachM = wearState.y > 1.5 ? 0.2 : 0.025;
  #endif
  float near = 1.0 - smoothstep(reachM * 0.5, reachM, fp);
  #ifdef WEAR_LITE
  if (w.n.y < -0.7) near = 0.0; // ceilings keep only the gloss limit
  #endif
  #ifdef SR_SHARED
  if (srSecondary > 0.5) near = 0.0;
  #endif
  if (near <= 0.0) { rough = r; o.dRough = r - r0; return o; }
  float kn = k * near;
  bool glass = c == WEAR_GLASS;
  if (w.zones > 0.5 && wearState.z > 0.5) wearReadZones(w);
  #ifndef WEAR_LITE
  if (wearState.y < 1.5)
  #endif
  {
    wearLean(w, P0, P1, P2, kn, fp, glass, alb, rough, metal, r, o);
    rough = clamp(max(r, P0.x * 0.85 * min(k, 1.0)), 0.04, 1.0);
    o.dRough = rough - r0;
    return o;
  }
  #ifndef WEAR_LITE
  float up = smoothstep(0.6, 0.9, w.n.y), wall = 1.0 - smoothstep(0.4, 0.7, abs(w.n.y));
  float fine = 1.0 - smoothstep(0.006, 0.025, fp);
  float polish = 1.0 - smoothstep(0.3, 0.6, r0), rel = wearRel(r);

  // Multi-scale breakup. Masks have a spread of about 0.2.
  float s1 = P0.z * 0.3;
  const mat2 R1 = mat2(0.8, 0.6, -0.6, 0.8);
  vec4 A = (wearMasks(R1 * w.m * s1, fp * s1) - 0.5) * 2.5;
  vec4 Bm = vec4(0.0);
  float s2 = s1 * 4.3;
  if (fine > 0.0) Bm = (wearMasks(w.m * s2 + 0.37, fp * s2) - 0.5) * 2.5 * fine;
  float brk = clamp(A.x * 0.5 + A.z * 0.45 + Bm.x * 0.5 + Bm.z * 0.3, -1.6, 1.6);
  r += brk * P0.y * rel * kn;
  float tone = (A.w * 0.7 + Bm.w * 0.3) * P0.w * kn;
  // Gentle waviness of polished floors.
  vec2 tl = A.xw * (0.4 * polish * up);

  // Fine grain from the shared scan breaks up highlights on polished stone.
  float grain = 0.0;
  #ifdef PBR_API
  if (fine > 0.0 && !glass && P2.w >= 0.0) {
    int id = int(P2.w + 0.5);
    vec4 t0 = PBR_T[id * 4], t1 = PBR_T[id * 4 + 1], t2 = PBR_T[id * 4 + 2];
    float sc = t1.w * 0.8;
    float d = textureLod(pbrData, vec3(w.m * sc + 0.21, mod(t0.w, 64.0)), log2(max(fp * sc * 512.0, 1.0))).z - t2.y;
    grain = clamp(d * 10.0, -1.0, 1.0) * fine * pbrState.x;
  }
  #else
  grain = clamp(Bm.z, -1.0, 1.0) * 0.6;
  #endif
  r += grain * 0.04 * rel * kn;

  // Panel to panel.
  if (w.panel.x != 0.0) {
    vec2 id = w.cell; float vis = 1.0;
    if (w.panel.x > 0.0) {
      vec2 g = w.m / w.panel.xy; g.x += floor(g.y) * w.panel.z; id = floor(g);
      float side = min(w.panel.x, w.panel.y);
      vis = (1.0 - smoothstep(0.15, 0.5, fp / side)) * mix(0.55, 1.0, smoothstep(0.25, 0.9, side));
    }
    vec3 h = wearHash3(mod(id, 509.0) + 0.5) * 2.0 - 1.0;
    float pk = P1.x * vis * kn;
    tone += h.x * pk; r += h.y * pk * 0.6 * rel;
    tl += vec2(h.z, fract(h.x * 7.31) * 2.0 - 1.0) * vis;
  }
  o.tilt = (w.T * tl.x + w.B * tl.y) * P1.y * kn;
  vec3 col = alb * (1.0 + tone);

  bool known = w.above >= 0.0;
  float onFloor = known ? 1.0 - smoothstep(0.05, 0.25, w.above) : 1.0;
  float hand = known ? smoothstep(0.7, 0.95, w.above) * (1.0 - smoothstep(1.35, 1.65, w.above)) : 0.2;
  float kick = known ? 1.0 - smoothstep(0.1, 0.4, w.above) : 0.0;
  // Maintained interiors show far less dirt than open air. Placed zones keep their strength.
  float kept = mix(1.2, 0.35, w.indoor);

  // Walking lines slightly dull polished floors.
  float walk = clamp(w.walk * P1.z, 0.0, 1.5) * up * onFloor * kn * clamp(0.75 + A.x * 0.5 + Bm.x * 0.3, 0.2, 1.3);
  if (walk > 0.0) {
    r += walk * 0.025 * polish;
    col *= 1.0 - walk * 0.025;
    o.spec *= 1.0 - min(walk, 1.2) * 0.06 * polish;
  }

  // Smudges on smooth surfaces within reach.
  float smoothK = 1.0 - smoothstep(0.35, 0.6, r0);
  float reach = max(w.touch, hand * kept * (1.0 - up * onFloor));
  float smudge = clamp(P1.w * reach * smoothK, 0.0, 1.5) * kn;
  if (smudge > 0.0) {
    float sm = smudge * smoothstep(0.0, 1.1, A.z + A.w * 0.6 + Bm.x * 0.7);
    r += sm * 0.08;
    col = mix(col, col * 0.92 + 0.015, sm * 0.5);
    o.haze += sm * 0.5;
    o.spec *= 1.0 - sm * 0.15;
  }

  // Scuffs: sparse short rubs at hand and kick height.
  float scuff = clamp(P2.x * max(w.touch, max(hand, kick * 0.8) * (known ? kept : 0.0)), 0.0, 1.5) * wall * kn;
  if (scuff > 0.0 && fine > 0.0) {
    vec2 q = w.m * vec2(1.6, 14.0);
    vec2 cid = floor(q); vec3 h = wearHash3(mod(cid, 503.0) + 3.5);
    vec2 l = fract(q) - 0.5; l.y += l.x * (h.y - 0.5) * 0.6;
    float len = 0.12 + 0.3 * h.z;
    float mark = (1.0 - smoothstep(len * 0.4, len, abs(l.x))) * (1.0 - smoothstep(0.03, 0.12 + fp * 10.0, abs(l.y)));
    mark *= step(0.8, h.x) * smoothstep(-0.3, 0.8, A.w) * scuff * fine;
    float L = wearLum(col);
    col = mix(col, L > 0.25 ? col * 0.75 : col * 1.4 + 0.015, clamp(mark * 0.7, 0.0, 0.8));
    r += mark * (r0 < 0.5 ? 0.08 : -0.06);
  }

  // Dust settles on upward faces nobody walks on.
  float ledge = known ? smoothstep(0.2, 0.6, w.above) : 0.3;
  float dust = clamp(P2.y * (up * max(ledge, w.corner * 0.6) * kept + w.dust), 0.0, 1.5) * kn * clamp(0.6 + A.x * 0.5 + Bm.z * 0.3, 0.0, 1.2);
  dust *= 1.0 - clamp(w.walk, 0.0, 1.0);
  if (dust > 0.0) {
    col = mix(col, vec3(0.36, 0.34, 0.31), clamp(dust * 0.14, 0.0, 0.4));
    r = mix(r, max(r, 0.85), clamp(dust * 0.3, 0.0, 0.7));
    metal *= 1.0 - clamp(dust * 0.15, 0.0, 0.5);
    o.haze += dust * 0.3;
  }

  // Light grime in corners and along wall feet.
  float foot = known ? (1.0 - smoothstep(0.0, 0.14 + 0.1 * (A.z + 0.5), w.above)) * wall * kept : 0.0;
  float grime = clamp(P2.z * max(w.corner * mix(1.0, 0.6, w.indoor), foot), 0.0, 1.5) * kn * clamp(0.7 + A.z * 0.4 + Bm.x * 0.4, 0.2, 1.3);
  if (grime > 0.0) {
    col *= mix(vec3(1.0), vec3(0.78, 0.76, 0.72), clamp(grime, 0.0, 1.0));
    r = mix(r, max(r, 0.7), clamp(grime * 0.35, 0.0, 0.8));
    o.haze += grime * 0.3;
  }

  o.haze = clamp(o.haze, 0.0, 1.0);
  o.spec *= 1.0 - (clamp(brk, -1.0, 1.0) * 0.08 + grain * 0.12 * polish) * min(kn, 1.5);
  alb = glass ? alb : max(col, vec3(0.0));
  rough = clamp(max(r, P0.x * 0.85 * min(k, 1.0)), 0.04, 1.0);
  o.dRough = rough - r0;
  return o;
  #endif
}
#endif
`;
