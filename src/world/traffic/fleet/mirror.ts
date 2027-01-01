/** GLSL for the surroundings mirrored in paint and glass. */
import { FAC_W, SLOTS, SLOT_ROWS } from './surroundConst';

const f = (n: number) => n.toFixed(4);

export const MIRROR_PARS = /* glsl */ `
uniform sampler2D uFacade;
#ifndef FL_FAR
uniform highp sampler2D uRing;
vec4 ringMeta(int i) { return texelFetch(uRing, ivec2(i, (flSlot - 1) * ${SLOT_ROWS} + 2), 0); }
vec4 ringAt(vec2 d, float row) {
  float u = atan(d.y, d.x) * 0.15915494;
  return textureLod(uRing, vec2(u, (float((flSlot - 1) * ${SLOT_ROWS}) + row + 0.5) / ${f(SLOTS * SLOT_ROWS)}), 0.0);
}
#endif
/** Facade and foliage pattern at a point on a wall; w is the blur in metres. */
vec4 facadeAt(vec2 p, float w) { return textureLod(uFacade, p / vec2(48.0, 28.0), max(log2(w * ${f(FAC_W / 48)}), 0.0)); }

vec3 wallTone(float fam, float tone) {
  float warm = smoothstep(1.5, 2.0, fam) * (1.0 - smoothstep(2.0, 2.6, fam));
  return mix(mix(vec3(1.0, 0.96, 0.9), vec3(0.88, 0.9, 0.93), tone), vec3(1.05, 0.95, 0.82), warm * 0.6);
}
/** Radiance of a facade. nrm faces the viewer. */
vec3 wallLight(vec2 p, float w, float fam, float tone, vec2 nrm, vec3 amb, vec3 sky) {
  float sunlit = sat(dot(nrm, normalize(uSun.xz + 1e-4)) * 0.9 + 0.25) * (1.0 - uEnv.y);
  vec3 lit = amb * mix(0.55, 1.5, sunlit);
  vec4 t = facadeAt(p, w);
  float glassy = 1.0 - smoothstep(0.3, 0.7, abs(fam - 1.0));
  float pat = mix(t.r, t.g, glassy);
  float albedo = mix(0.32, 0.6, tone);
  vec3 wall = lit * wallTone(fam, tone) * albedo * (0.25 + 1.0 * pat);
  vec3 c = mix(wall, mix(lit * 0.12, sky * 0.5, 0.6) * (0.3 + 1.8 * pat), glassy * 0.6);
  // shopfronts under a darker canopy line
  float shop = 1.0 - smoothstep(3.6 - w, 4.2 + w, p.y);
  c *= mix(1.0, 0.55, shop) * mix(0.8, 1.0, sat(p.y / 14.0));
  if (uEnv.y > 0.01) c += uEnv.y * uEnv.z * vec3(1.0, 0.8, 0.55) * (t.a * 0.35 + shop * 0.3 * (0.4 + t.r));
  return c;
}

/** Plain street for vehicles without a measured ring. */
vec3 plainStreet(vec3 R, vec3 W, float fp, vec3 amb, vec3 sky) {
  float hc = cos(vRot.x), hs = sin(vRot.x);
  vec2 side = vec2(hc, -hs), fwd = vec2(-hs, -hc);
  float rs = dot(R.xz, side), rf = dot(R.xz, fwd), sg = rs < 0.0 ? -1.0 : 1.0;
  float t = min(24.0 / max(abs(rs), 0.05), 80.0);
  float along = dot(W.xz, fwd) + rf * t + sg * 300.0, h = max(vLocal.y, 0.1) + R.y * t;
  float w = 0.2 + fp * t;
  float hb = h21(vec2(floor(along / 30.0), 3.1));
  float top = 8.0 + hb * hb * 45.0;
  float cover = 1.0 - smoothstep(top - w, top + w, h);
  if (cover <= 0.0) return sky;
  return mix(sky, wallLight(vec2(along, h), w, hb > 0.6 ? 1.0 : 0.0, fract(hb * 7.3), -sg * side, amb, sky), cover);
}

#ifndef FL_FAR
/** Distance along a ray from offset o to a cylinder of radius r around the ring's centre. */
float toRing(vec2 o, vec2 d, float r) {
  float a = max(dot(d, d), 1e-4), b = dot(o, d), c = dot(o, o) - r * r;
  return max((-b + sqrt(max(b * b - a * c, 0.0))) / a, 0.5);
}
vec3 localStreet(vec3 R, vec3 W, float fp, vec3 amb, vec3 sky) {
  vec4 C = ringMeta(0);
  vec2 o = W.xz - C.xz;
  float y0 = W.y - C.y;
  // one lookup on a shell of middling radius keeps the picture free of folds
  vec2 look = o + R.xz * toRing(o, R.xz, 30.0);
  vec4 a = ringAt(look, 0.0), b = ringAt(look, 1.0);
  float t = toRing(o, R.xz, max(a.x, 6.0));
  float h = y0 + R.y * t, w = 0.06 + fp * t, wv = w + 0.25;
  float cover = (1.0 - smoothstep(a.y - w, a.y + w, h)) * smoothstep(1.0, 4.0, a.y);
#ifndef FL_DETAIL
  // one layer stands for both
  if (a.w * a.x > a.y * a.z) { cover = max(cover, (1.0 - smoothstep(a.w - w, a.w + w, y0 + R.y * a.z)) * smoothstep(1.0, 6.0, a.w)); }
#endif
  vec3 c = sky;
  vec2 nrm = -normalize(look);
  float ang = atan(look.y, look.x);
  #ifdef FL_DETAIL
  if (cover < 1.0 && a.w > 1.0) {
    float t2 = toRing(o, R.xz, max(a.z, 10.0));
    float h2 = y0 + R.y * t2, w2 = 0.1 + fp * t2;
    float c2 = (1.0 - smoothstep(a.w - w2, a.w + w2, h2)) * smoothstep(1.0, 6.0, a.w);
    if (c2 > 0.0) c = mix(c, wallLight(vec2(ang * 48.0 * 1.90986, h2), w2, 1.0, 0.4, nrm, amb, sky), c2);
  }
#endif
  if (cover > 0.0) c = mix(c, wallLight(vec2(ang * 48.0 * 0.63662 , h), wv, b.z, b.w, nrm, amb, sky), cover);

  // trees, with a broken outline
  if (b.y > 1.0) {
    float tt = toRing(o, R.xz, max(b.x, 5.0));
    float th_ = y0 + R.y * tt, tw = 0.05 + fp * tt;
    float along = ang * 48.0 * 0.31831;
    float leaf = facadeAt(vec2(along, th_ * 1.8), tw * 1.4).b;
    if (flFill.w > 0.5) leaf = leaf * 0.75 + facadeAt(vec2(along * 3.0, th_ * 5.4), tw * 4.0).b * 0.25;
    float rel = th_ / max(b.y, 1.0);
    float body = smoothstep(0.15, 0.32, rel) * (1.0 - smoothstep(0.9, 1.2, rel)) * smoothstep(1.5, 4.5, b.y);
    float edge = 0.04 + min(tw * 0.1, 0.4);
    float cov = smoothstep(0.5 - edge, 0.5 + edge, body * (0.5 + leaf));
    float sunlit = sat(dot(nrm, normalize(uSun.xz + 1e-4)) * 0.7 + 0.4) * (1.0 - uEnv.y);
    vec3 fol = amb * vec3(0.11, 0.12, 0.095) * mix(0.55, 1.3, sunlit) * (0.45 + 1.3 * leaf * leaf) * mix(0.75, 1.25, sat(rel));
    // trunks under the crowns
    float trunk = stripe(along / 3.0, 0.1, tw / 3.0) * step(rel, 0.4) * smoothstep(4.0, 7.0, b.y);
    c = mix(c, amb * vec3(0.07, 0.065, 0.06), trunk * 0.8);
    c = mix(c, fol, cov);
  }
#ifdef FL_DETAIL
  if (uEnv.y > 0.01) {
    // street lamps standing over the kerbs
    float hc = cos(vRot.x), hs = sin(vRot.x);
    vec2 side = vec2(hc, -hs), fwd = vec2(-hs, -hc);
    float rs = dot(R.xz, side), rf = dot(R.xz, fwd);
    vec4 K = ringMeta(1);
    float lat = rs < 0.0 ? max(K.x, -14.0) : min(K.y, 14.0);
    float tl = min(max(abs(lat - vLocal.x), 2.0) / max(abs(rs), 0.05), 90.0);
    float lx = (fract((dot(W.xz, fwd) + rf * tl) / 30.0) - 0.5) * 30.0, ly = y0 + R.y * tl - 9.0;
    float lw = 0.35 + fp * tl;
    c += uEnv.y * uEnv.z * vec3(1.0, 0.85, 0.7) * exp(-(lx * lx + ly * ly) / (lw * lw)) * 0.6 / (lw * lw);
  }
#endif
  return c;
}

#ifdef FL_NEAR
/** Light from another vehicle's headlamps on this bodywork. n and r are in the vehicle's frame. */
vec3 beamLight(vec3 n, vec3 r, vec3 diff, float gloss) {
  vec4 S = ringMeta(6);
  if (S.w <= 0.0) return vec3(0.0);
  float gap = ringMeta(7).z;
  vec3 to = S.xyz - vLocal, L = normalize(to);
  // dipped beams: strongest around lamp height, with a soft patch from each lamp
  float hy = (vLocal.y - 0.58) / 0.26;
  float band = 0.08 + 0.92 * exp(-hy * hy);
  float side = (abs(vLocal.x - clamp(S.x * 0.05, -0.3, 0.3)) - gap * 0.6) / 0.42;
  float spot = exp(-side * side);
  float nl = sat(dot(n, L));
  vec3 across = vec3(L.z, 0.0, -L.x) * (vLocal.x < 0.0 ? -gap : gap) + vec3(0.0, 0.12 * length(to), 0.0);
  float rl = sat(dot(r, normalize(to + across)));
  float g2 = rl * rl; g2 *= g2; g2 *= g2; g2 *= g2; g2 *= g2; g2 *= g2; g2 *= g2; // ^128
  float g3 = g2 * g2; g3 *= g3; g3 *= g3; g3 *= g3; g3 *= g3; // ^4096
  return (diff / (1.0 + 2.5 * dot(diff, vec3(0.33))) * 1.25 * band * (0.1 + 0.9 * spot) * 1.1 + (g3 * 1.5 + g2 * 0.03) * gloss) * vec3(1.0, 0.95, 0.88) * (nl * S.w * uEnv.z);
}

#endif

/** A vehicle in the next lane, mirrored in the doors. Returns coverage. */
float neighbour(vec3 R, vec3 amb, float fp, out vec3 col) {
  col = vec3(0.0);
  float hc = cos(vRot.x), hs = sin(vRot.x);
  vec3 r = vec3(R.x * hc - R.z * hs, R.y, R.x * hs + R.z * hc);
  int i = r.x < 0.0 ? 2 : 4;
  vec4 n = ringMeta(i);
  if (n.w <= 0.0 || abs(r.x) < 0.05) return 0.0;
  float face = n.x - sign(n.x) * 0.9;
  float t = (face - vLocal.x) / r.x;
  if (t <= 0.0) return 0.0;
  vec3 p = vLocal + r * t;
  float dz = abs(p.z - n.y), w = 0.03 + fp * t * 1.5;
  float top = n.w < 1.9 ? mix(n.w, 0.95, smoothstep(n.z * 0.35, n.z * 0.75, dz)) - 0.2 * smoothstep(n.z * 0.8, n.z, dz) : n.w;
  float cov = (1.0 - smoothstep(n.z - w, n.z + w, dz)) * (1.0 - smoothstep(top - w, top + w, p.y)) * smoothstep(0.15 - w, 0.15 + w, p.y);
  vec3 paint = ringMeta(i + 1).rgb;
  float glass = n.w < 1.9 ? smoothstep(0.97 - w, 0.97 + w, p.y) : n.w > 2.8 ? smoothstep(1.2, 1.35, p.y) * (1.0 - smoothstep(2.2, 2.35, p.y)) + smoothstep(3.0, 3.15, p.y) * (1.0 - smoothstep(n.w - 0.4, n.w - 0.25, p.y)) : smoothstep(1.2, 1.3, p.y) * (1.0 - smoothstep(n.w - 0.3, n.w - 0.2, p.y));
  col = amb * mix(mix(paint, vec3(dot(paint, vec3(0.33))), 0.25) * mix(0.3, 0.75, sat(p.y / 1.2)), vec3(0.04), glass);
  col *= smoothstep(0.1, 0.4, p.y) * 0.7 + 0.3;
  return cov;
}
#endif

/** Road below the horizon: asphalt, the kerbs beside this vehicle and its lane lines. */
vec3 roadway(vec3 R, vec3 W, float fp, vec3 gnd, vec3 amb) {
  float down = max(-R.y, 0.015);
  vec3 c = gnd * mix(1.2, 0.7, sat(down * 2.5));
#ifndef FL_FAR
#ifdef FL_DETAIL
  if (flSlot > 0) {
    vec4 K = ringMeta(1);
    float known = ringMeta(0).w;
    float hc = cos(vRot.x), hs = sin(vRot.x);
    vec2 side = vec2(hc, -hs), fwd = vec2(-hs, -hc);
    float t = max(vLocal.y, 0.15) / down;
    float lat = dot(R.xz, side) * t + vLocal.x;
    float w = 0.012 + fp * t / max(down, 0.1);
    float near = 1.0 - smoothstep(15.0, 45.0, t);
    if (known > 0.0) {
      float out_ = max(K.x - lat, lat - K.y);
      float along = dot(W.xz, fwd) + dot(R.xz, fwd) * t;
      // footway beyond the kerb, then verge
      float verge = smoothstep(-w, w, out_);
      vec3 walk = amb * mix(vec3(0.3, 0.29, 0.27), vec3(0.13, 0.14, 0.11), smoothstep(3.0 - w, 3.0 + w + 0.1, out_));
      // double yellow line inside the kerb
      float yl = max(aa(abs(out_ + 0.3) - 0.05, w), aa(abs(out_ + 0.5) - 0.05, w)) * min(1.0, 0.12 / w);
      c = mix(c, gnd * vec3(2.2, 1.9, 1.2), yl * 0.6 * near);
      if (known > 0.75) {
        float ln = aa(abs(fract((lat - K.z) / K.w + 0.5) - 0.5) * K.w - 0.06, w) * min(1.0, 0.15 / w);
        ln *= stripe(along / 9.0, 0.4, w / 9.0) * step(out_, -1.0);
        c = mix(c, gnd * 3.0, ln * 0.8 * near);
      }
      c = mix(c, mix(gnd, walk, 0.7), verge);
    }
  }
#endif
#endif
  return c;
}
`;
