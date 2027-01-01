/** GLSL for wear, panel variation and small fittings. Depends on the helpers in glsl.ts. */
export const WEAR_PARS = /* glsl */ `
/** How used this vehicle looks, 0..1. Most are kept clean. */
float wearOf(float seed) { float r = fract(seed * 5.31 + 0.17); return 0.35 + 0.5 * r * r * (3.0 - 2.0 * r); }
const vec3 DUST = vec3(0.2, 0.18, 0.155);

/** Position on a screen: x across in metres, y up the glass in metres from its base. len is the glass length. */
vec2 onScreen(vec3 p, float halfL, vec4 sc, out float len) {
  vec2 a = sc.xy, d = sc.zw - sc.xy;
  len = max(length(d), 0.1);
  return vec2(p.x, dot(vec2(p.z + halfL, p.y) - a, d / len));
}
/** 1 inside the area a wiper sweeps. */
float swept(vec2 q, vec2 piv, float r, float w) {
  vec2 e = q - piv; float l = length(e);
  return (1.0 - smoothstep(r - w, r + w, l)) * smoothstep(0.1, 0.16, l) * smoothstep(-0.02, 0.06, e.y);
}

#ifdef FL_DETAIL
/** Soft rubbed patches, drawn out along the body. */
float scuffs(vec2 p, float px) {
  float l = max(log2(px * 300.0), 0.0);
  float a = textureLod(uGrain, vec2(p.x * 0.6, p.y * 2.6 + p.x * 0.15), l).g;
  float b = textureLod(uGrain, vec2(p.x * 0.9 + 0.3, p.y * 1.3), max(l - 1.5, 0.0)).r;
  return smoothstep(0.55, 0.85, a) * smoothstep(0.5, 0.7, b);
}

/** Simple invented emblem inside a chrome ring. q in -1..1. Returns chrome coverage. */
float emblem(vec2 q, float kind, float w) {
  float r = length(q);
  float ring = smoothstep(0.72 - w, 0.72 + w, r);
  float k = mod(kind, 4.0), e;
  if (k < 0.5) e = abs(q.y - abs(q.x) * 0.9 + 0.25) - 0.16;            // chevron
  else if (k < 1.5) e = abs(q.x + q.y * 0.5) - 0.16;                    // slash
  else if (k < 2.5) e = abs(q.x) + abs(q.y) * 0.8 - 0.45;              // lozenge
  else e = abs(q.y + abs(q.x) * 0.8 - 0.2) - 0.15;                      // wings
  return max(ring, aa(e, w));
}

/** Small labels stuck inside the glass. Returns coverage. */
float glassSticker(vec2 q, float halfW, float len, bool rearS, float seed, float w, out vec3 col) {
  col = vec3(0.0);
  float pick = fract(seed * 7.77 + 0.31);
  if (rearS) {
    if (pick > 0.3) return 0.0;
    // round or square permit in a lower corner
    vec2 c = q - vec2((pick < 0.15 ? 1.0 : -1.0) * (halfW - 0.2), 0.14);
    float d = pick < 0.2 ? length(c) - 0.04 : sdBox(c, vec2(0.05, 0.03)) - 0.005;
    vec3 ink = pick < 0.1 ? vec3(0.5, 0.08, 0.06) : pick < 0.22 ? vec3(0.1, 0.2, 0.45) : vec3(0.55, 0.42, 0.08);
    float band = aa(abs(c.y) - 0.012, w) * aa(abs(c.x) - 0.035, w);
    col = mix(vec3(0.45), ink, max(band, smoothstep(-0.012, -0.006, d)));
    return aa(d, w);
  }
  // permit label low on the passenger side
  if (pick < 0.7) return 0.0;
  vec2 c = q - vec2(-halfW + 0.18, 0.09);
  float d = sdBox(c, vec2(0.04, 0.025));
  col = mix(vec3(0.4), pick > 0.85 ? vec3(0.12, 0.35, 0.2) : vec3(0.15, 0.25, 0.5), step(0.008, c.y));
  return aa(d, w);
}
#endif

/** Artwork for stickers on bodywork. */
float stickerArt(vec2 uv, float kind, float w, out vec3 col) {
  vec2 q = uv * 2.0 - 1.0;
  if (kind < 0.5 || kind > 1.5) {
    // round speed-limit label: white ring and the figures 60, or 70 for kind 2, on black
    float r = length(q);
    float ring = aa(abs(r - 0.86) - 0.06, w);
    vec2 a = (q - vec2(-0.27, 0.0)) / vec2(0.2, 0.36), b = (q - vec2(0.27, 0.0)) / vec2(0.2, 0.36);
    float ww = w * 3.5;
    float zero = aa(abs(length(b) - 0.8) - 0.22, ww);
    float bowl = aa(abs(length((a - vec2(0.0, -0.4)) / vec2(1.0, 0.6)) - 0.78) - 0.26, ww);
    float stem = aa(abs(length(a) - 0.8) - 0.22, ww) * step(a.x, 0.3) * step(-0.4, a.y);
    float lead = max(bowl, stem);
    if (kind > 1.5) lead = max(aa(max(abs(a.y - 0.85) - 0.14, abs(a.x) - 1.0), ww), aa(max(abs(a.x - 0.1 - a.y * 0.75) - 0.28, abs(a.y) - 1.0), ww));
    col = mix(vec3(0.015), vec3(0.7), max(ring, max(zero, lead)));
    return aa(r - 1.0, w);
  }
  // yellow notice with lines of print
  float lines = stripe(uv.y * 5.0, 0.45, w * 2.5) * aa(sdBox(q, vec2(0.75, 0.65)), w);
  col = mix(vec3(0.62, 0.5, 0.1), vec3(0.05), lines * 0.75);
  return 1.0;
}
`;
