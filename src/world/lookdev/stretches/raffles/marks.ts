// Street paint of Raffles Avenue, fitted across the race corridor. Positions along the route come
// from the surveyed markings; the carriageway itself lies a few metres south of the route.

/** Left edge of the first lane and lane width. Four lanes, the leftmost a full-day bus lane. */
export const LANE_L = 8.3, LANE_W = 3.8;

// 5x7 glyphs B U S L A N E, four rows then three rows.
const GLYPHS = [1001022, 31281, 575025, 14897, 475663, 30753, 541200, 32272, 1033774, 17969, 644913, 17969, 999967, 32272];

export const MARKS_GLSL = /* glsl */ `
const float TM_L = ${LANE_L.toFixed(2)}, TM_W = ${LANE_W.toFixed(2)};
const int tmGlyph[14] = int[14](${GLYPHS.join(', ')});
float tmIn(float s, float a, float b) { return step(a, s) * step(s, b); }
// Filtered dash along s.
float tmDash(float s, float period, float on, float aa) { return tsBand(mod(s, period) - period * 0.5, on * 0.5, aa); }
float tmSeg(vec2 p, vec2 a, vec2 b, float r) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)) - r; }
// Arrow head with its tip at t, pointing along dir.
float tmHead(vec2 p, vec2 t, vec2 dir, float l, float w) {
  vec2 q = p - t; float y = -dot(q, dir), x = abs(dot(q, vec2(dir.y, -dir.x)));
  return max(max(-y, y - l), (x - y * w) / sqrt(1.0 + w * w));
}
// x to the driver's right, y forward, centred on the arrow.
float tmArrow(vec2 p, bool right) {
  float o = right ? -0.3 : 0.0;
  float d = min(tmSeg(p, vec2(o, -3.0), vec2(o, 1.2), 0.08), tmHead(p, vec2(o, 3.0), vec2(0.0, 1.0), 2.0, 0.2));
  if (right) {
    vec2 a = vec2(o, -2.0), b = vec2(o + 0.45, -0.6), dir = normalize(b - a);
    d = min(d, min(tmSeg(p, a, b, 0.07), tmHead(p, b + dir * 1.3, dir, 1.5, 0.22)));
  }
  return d;
}
float tmBit(int g, ivec2 c) {
  if (c.x < 0 || c.x > 4 || c.y < 0 || c.y > 6) return 0.0;
  int w = c.y < 4 ? tmGlyph[g * 2] >> (c.y * 5) : tmGlyph[g * 2 + 1] >> ((c.y - 4) * 5);
  return float((w >> (4 - c.x)) & 1);
}
// One word; uv in glyph cells with y down.
float tmWord(vec2 uv, int first, int n) {
  if (uv.x < 0.0 || uv.x >= float(n * 6) || uv.y < -1.0 || uv.y > 8.0) return 0.0;
  int k = int(uv.x / 6.0), g = first + k;
  vec2 c = vec2(uv.x - float(k * 6), uv.y) - 0.5; ivec2 i = ivec2(floor(c)); vec2 f = fract(c);
  float v = mix(mix(tmBit(g, i), tmBit(g, i + ivec2(1, 0)), f.x), mix(tmBit(g, i + ivec2(0, 1)), tmBit(g, i + ivec2(1, 1)), f.x), f.y);
  return smoothstep(0.35, 0.65, v);
}

// Coverage of white, yellow and red paint. wheel returns tyre wear in the lanes.
vec3 tmMarks(float d, float s, float hw, vec2 aa, out float wheel) {
  vec3 c = vec3(0.0);
  float x = TM_L - d;                       // metres right of the left lane edge
  float lane = floor(x / TM_W), lx = x - (lane + 0.5) * TM_W;
  float R = 4.0 * TM_W;
  float ax = aa.x * 0.6 + 0.002, ay = aa.y * 0.6 + 0.002, am = max(ax, min(ay, ax * 3.0));
  float inside = step(0.0, x) * step(x, R);
  wheel = inside * exp(-sq((abs(lx) - 0.85) / 0.35));

  float cross_ = tmIn(s, 57.0, 62.2);
  float run = tmIn(s, 3.0, 300.0) * (1.0 - cross_);
  // Full-day bus lane: broad yellow line with a red one inside it.
  float broken = max(tmIn(s, 117.0, 159.0), tmIn(s, 196.0, 276.0));
  float bk = mix(1.0, tmDash(s, 2.0, 1.0, ay), broken);
  c.g = tsBand(x - TM_W, 0.15, ax) * bk * run;
  c.b = tsBand(x - TM_W + 0.3, 0.08, ax) * bk * run;
  // Lane lines.
  float dense = max(tmIn(s, 18.0, 57.0), tmIn(s, 256.0, 300.0));
  float dash = mix(tmDash(s, 9.0, 3.0, ay), tmDash(s, 3.0, 2.0, ay), dense);
  c.r = max(tsBand(x - 2.0 * TM_W, 0.07, ax), tsBand(x - 3.0 * TM_W, 0.07, ax)) * dash * run;
  // Double yellow along the right kerb line, zigzags where surveyed.
  float zig = abs(fract(s / 6.0) - 0.5) * 0.6 - 0.15;
  float zr = tmIn(s, 191.0, 300.0), zl = tmIn(s, 126.0, 221.0);
  c.g = max(c.g, max(tsBand(x - R - 0.1 - zig * zr, 0.06, ax), tsBand(x - R - 0.32 - zig * zr, 0.06, ax)) * run);
  c.g = max(c.g, max(tsBand(x - 0.05 - zig * zl, 0.06, ax), tsBand(x - 0.27 - zig * zl, 0.06, ax)) * run);
  // Hatched margin on the right.
  float m0 = R + 0.7, m1 = TM_L + hw - 0.45;
  float margin = tsBand(x - 0.5 * (m0 + m1), 0.5 * (m1 - m0), ax) * run;
  if (margin > 0.0) c.r = max(c.r, max(tsBand(x - m1, 0.07, ax) * run, margin * tmDash(s + (x - m0) * 1.6, 6.0, 0.45, ay)));

  // Signalised crossing: stop line and two rows of studs.
  if (s > 54.0 && s < 64.0) {
    c.r = max(c.r, tsBand(s - 56.8, 0.15, ay) * inside);
    float studs = tmDash(x, 0.8, 0.4, ax) * inside;
    c.r = max(c.r, max(tsBand(s - 58.4, 0.15, ay), tsBand(s - 62.0, 0.15, ay)) * studs);
  }
  // Arrows.
  if (lane > 0.5 && lane < 3.5) {
    float a = s < 65.0 ? 30.0 : s < 130.0 ? 106.0 : s < 230.0 ? 196.0 : 273.0;
    if (abs(s - a) < 3.8) c.r = max(c.r, 1.0 - smoothstep(-am, am, tmArrow(vec2(lx, s - a), lane > 2.5 && a == 196.0)));
  }
  // BUS LANE legend, read from the near word up.
  if (lane == 0.0) {
    float a = s < 60.0 ? 36.0 : s < 190.0 ? 150.0 : 262.0;
    float y = s - a;
    if (y > -0.5 && y < 7.0) {
      float near_ = 1.0 - smoothstep(0.08, 0.3, aa.y);
      float w = max(tmWord(vec2((lx + 0.95) / 0.112, (2.6 - y) / 0.37), 0, 3), tmWord(vec2((lx + 1.15) / 0.1, (6.4 - y) / 0.37), 3, 4));
      c.g = max(c.g, w * near_);
    }
  }
  return c * (1.0 - smoothstep(285.0, 300.0, s));
}
`;
