// Patterns of the place-matched surfaces, shared by the scanned and procedural road shaders.

export const PLACE_HEAD = /* glsl */ `
float plBand(float d, float hw, float aa) { return clamp((min(d + aa, hw) - max(d - aa, -hw)) / (2.0 * aa), 0.0, 1.0); }
float plIn(float x, float edge, float aa) { return 1.0 - smoothstep(edge - aa, edge + aa, x); }
// Distance to the nearest joint of a row of cells.
float plJoint(float x, float c) { return (0.5 - abs(fract(x / c) - 0.5)) * c; }

// Drain grate centred at the origin. Returns (cover, slot).
vec2 plGrate(vec2 q, vec2 hs, vec2 aa) {
  vec2 e = abs(q) - hs; float m = max(e.x, e.y), a = max(aa.x, aa.y) * 0.5 + 0.004;
  float slot = mix(plBand(plJoint(q.y, 0.1), 0.022, aa.y), 0.44, smoothstep(0.03, 0.08, aa.y)) * step(m, -0.04);
  return vec2(plIn(m, 0.0, a), slot);
}

struct Placed { float tone; vec3 tint; float joint; float hole; float paint; vec2 bump; };

/**
 * id 13 concrete path, 14 pedestrian street asphalt.
 * p = (across, along), edge = metres inside the edge, hw = half width.
 */
Placed plSurface(int id, vec2 p, float edge, float hw, vec2 aa) {
  Placed o = Placed(1.0, vec3(1.0), 0.0, 0.0, 0.0, vec2(0.0));
  float on = step(0.5, hw), side = p.x > 0.0 ? 0.0 : 0.5;
  if (id == 13) {
    // Smooth cast concrete inside a paler edge strip.
    const float STRIP = 0.75;
    float strip = plIn(edge, STRIP, aa.x) * on;
    o.joint = plBand(edge - STRIP, 0.012, aa.x) * on * 0.6;
    o.tone = mix(o.tone, 1.12, strip);
    o.tint = mix(vec3(1.0), vec3(0.98, 1.0, 1.03), strip);
    vec2 g = plGrate(vec2(edge - 0.4, (fract(p.y / 27.0 + side) - 0.5) * 27.0), vec2(0.24, 0.5), aa);
    o.tone *= 1.0 - 0.35 * g.x * on; o.hole = g.x * g.y * on;
    if (edge < -0.02 && hw > 0.5) { o.tone = 0.92; o.joint = 0.0; }
  } else {
    // Smooth asphalt between two slotted drain channels, with short yellow marks.
    float ch = plIn(abs(edge - 0.55), 0.16, aa.x) * on;
    vec2 g = plGrate(vec2(edge - 0.55, p.y), vec2(0.16, 1e5), aa);
    o.tone = mix(mix(1.0, 1.18, plIn(edge, 0.38, aa.x) * on), 0.55, ch);
    o.hole = ch * g.y * 0.8;
    o.joint = max(plBand(abs(edge - 0.55) - 0.17, 0.012, aa.x), plBand(plJoint(p.y, 1.0), 0.01, aa.y) * ch) * on;
    float ci = floor(p.y / 16.0 + side), cy = (fract(p.y / 16.0 + side) - 0.5) * 16.0;
    float has = step(0.35, tsH2(vec2(ci, side + 2.0)));
    o.paint = max(plBand(edge - 1.0, 0.06, aa.x) * plIn(abs(cy), 1.6, aa.y), plBand(abs(cy) - 1.6, 0.06, aa.y) * plIn(abs(edge - 1.4), 0.45, aa.x)) * has * on;
  }
  return o;
}
`;
