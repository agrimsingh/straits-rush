// GLSL for interior-mapped restaurant glazing for the close-up level of One Fullerton.
import { ORIGIN } from './plan';

export const STOREFRONT = /* glsl */`
{
  float g = clamp(lmGlass, 0.0, 1.0);
  vec3 V = normalize(vViewPosition);
  vec3 rd = vec3(dot(-V, lmTg), dot(-V, lmBt), max(dot(V, lmN0), 0.12));
  // Rooms 12.8 m wide, 4.2 m high, 9 m deep; the floor sits at street level.
  vec3 size = vec3(12.8, 4.2, 9.0);
  vec3 ro = vec3(vLmUv.x, vLmWorld.y - ${ORIGIN[1].toFixed(1)}, 0.0);
  float id = floor(ro.x / size.x);
  vec3 p = vec3(fract(ro.x / size.x), clamp(ro.y / size.y, 0.001, 0.999), 0.0);
  vec3 d = rd / size;
  vec3 tw = (step(0.0, d) - p) / (d + 1e-5);
  tw.xy = max(tw.xy, 0.0);
  float t = min(tw.x, min(tw.y, tw.z));
  vec3 h = p + d * t;
  float tone = lmH(vec2(id, 7.0)), kind = lmH(vec2(id, 3.0));
  // Each tenancy has its own finish: timber, pale stone or dark green.
  vec3 wallC = kind < 0.4 ? vec3(0.72, 0.46, 0.25) : kind < 0.75 ? vec3(0.62, 0.58, 0.5) : vec3(0.3, 0.42, 0.36);
  vec3 c;
  if (tw.y <= tw.x && tw.y <= tw.z) {
    if (d.y > 0.0) { // ceiling with lamp rows
      vec2 q = fract(vec2(h.x * 4.0, h.z * 3.0)) - 0.5;
      c = vec3(0.5, 0.42, 0.33) + vec3(3.0, 2.2, 1.5) * smoothstep(0.08, 0.05, length(q));
    } else { // floor boards
      c = vec3(0.22, 0.15, 0.1) * (0.8 + 0.4 * lmH(vec2(floor(h.x * 40.0), id)));
    }
  } else if (tw.z <= tw.x) { // back wall with a bar and a lit shelf
    float bar = step(0.15, h.x) * step(h.x, 0.85);
    c = wallC * mix(0.5, 1.3, smoothstep(0.2, 1.0, h.y));
    c = mix(c, wallC * (0.5 + 0.8 * lmN(vec2(h.x * 60.0 + id, h.y * 20.0))), bar * step(0.34, h.y) * step(h.y, 0.6));
    c += vec3(1.2, 0.8, 0.4) * bar * smoothstep(0.015, 0.0, abs(h.y - 0.61));
    c *= mix(1.0, 0.4, bar * step(h.y, 0.26));
  } else c = wallC * 0.6 * (0.7 + 0.5 * h.y);
  c *= 1.0 - 0.45 * h.z;
  // A nearer layer of tables, chair backs and pendant lamps.
  for (int i = 0; i < 2; i++) {
    float depth = i == 0 ? 5.0 : 2.4;
    vec2 q = ro.xy + rd.xy / rd.z * depth;
    if (depth / rd.z < t) {
      float cellX = floor(q.x / 2.6), f = fract(q.x / 2.6) - 0.5;
      float r = lmH(vec2(cellX, float(i) + 3.0));
      float dx = abs(f) * 2.6;
      float table = step(dx, 0.55) * step(abs(q.y - 0.78), 0.04);
      float chair = step(abs(dx - 0.8), 0.18) * step(q.y, 0.95) * step(0.05, q.y) * max(step(abs(dx - 0.92), 0.06), step(abs(q.y - 0.46), 0.04));
      c = mix(c, vec3(0.06, 0.045, 0.035) + 0.08 * table, max(table, chair) * step(kind < 0.75 ? 0.2 : 0.7, r));
      // Display shelving in the shops.
      c = mix(c, wallC * (0.3 + 0.6 * step(0.5, fract(q.y * 2.0))), step(0.75, kind) * step(dx, 0.9) * step(q.y, 1.8) * step(0.3, r));
      c += vec3(3.0, 2.0, 1.1) * smoothstep(0.2, 0.14, length(vec2(f * 2.6, (q.y - 2.4) * 1.3) * 2.0)) * step(0.3, r);
    }
  }
  vec3 tint = mix(vec3(1.0, 0.62, 0.34), vec3(1.0, 0.84, 0.66), tone);
  float on = mix(0.25, 0.6 + 0.7 * lmH(vec2(id, 5.0)), step(0.12, lmH(vec2(id, 1.0))));
  vec3 glowC = c * tint * on * 0.7 * uLmNight * uLmGlow;
  // By day the interior shows only as albedo.
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.5 + min(c, vec3(1.0)) * 0.12, g);
  totalEmissiveRadiance = glowC * g;
}`;

