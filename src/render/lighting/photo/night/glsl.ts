export const PN_KARTS = 8, PN_LIGHTS = 12, PN_KSTRIDE = 4, PN_REACH = 3;
/** [0] karts, lights, weight, sheen. [1] box xz. [2] shadow, contact, live gain, live ceiling. [3] throw, softness, ambient share, exposure. [4] shade tint. */
export const PN_HEAD = 5, PN_LBASE = PN_HEAD + PN_KARTS * PN_KSTRIDE, PN_SIZE = PN_LBASE + PN_LIGHTS * 3;

export const PHOTO_NIGHT_GLSL = /* glsl */ `
#ifndef PHOTO_NIGHT
#define PHOTO_NIGHT
uniform vec4 uPN[${PN_SIZE}];
const vec3 PN_Y = vec3(0.2126, 0.7152, 0.0722);
float pnBox(vec2 p, vec2 h, float r) { vec2 b = abs(p) - h + r; return length(max(b, 0.0)) + min(max(b.x, b.y), 0.0) - r; }
// Occlusion under a kart, fitted to a path-traced kart shadow: a tight core under the chassis and
// tyres that fades within about a wheel's width. l is in kart space, blur widens the falloff.
float pnCore(vec2 l, float blur) {
  float d = pnBox(l, vec2(0.65, 0.9), 0.35);
  float core = 1.0 - smoothstep(-0.32 - blur, 0.32 + blur, d);
  float tyre = 1.0 - smoothstep(-0.28 - blur, 0.28 + blur, length(abs(l) - vec2(0.51, 0.55)) - 0.35);
  float skirt = 0.55 * exp(-max(d, 0.0) / (0.2 + blur));
  return 1.0 - (1.0 - max(core, tyre)) * (1.0 - skirt);
}
// Faint, short shadow thrown away from one bank of lamps.
float pnCast(vec2 l, vec2 thr, float soft, float blur) {
  float t = clamp(dot(l, thr) / max(dot(thr, thr), 1e-3), 0.0, 0.7);
  float pen = 0.15 + blur + t * soft;
  return (1.0 - smoothstep(-pen, pen, pnBox(l - thr * t, vec2(0.55, 0.8) * (1.0 - 0.4 * t), 0.35))) * (1.0 - 0.8 * t);
}
// x: share of the key light that reaches p. y: share of all light left by contact occlusion.
vec2 pnShade(vec3 p, vec3 n) {
  float key = 1.0, occ = 1.0;
  int count = int(uPN[0].x);
  float level = smoothstep(0.5, 0.9, n.y);
  for (int i = 0; i < ${PN_KARTS}; i++) {
    if (i >= count) break;
    int o = ${PN_HEAD} + i * ${PN_KSTRIDE};
    vec4 K = uPN[o];
    vec2 r = p.xz - K.xz;
    float h = p.y - K.y;
    float r2 = dot(r, r);
    if (r2 > ${(PN_REACH + 1.2) ** 2}) continue;
    vec4 F = uPN[o + 1], W = uPN[o + 3];
    // F.w is the ramp rise under the kart and W.w the height of a ramp nearby. Any level surface
    // between the road and the top of that ramp is ground.
    float air = min(F.z, 4.0), reach = ${PN_REACH.toFixed(1)} + 0.3 * air;
    float up = clamp(h, 0.0, W.w) * level;
    h -= mix(F.w, up, level);
    if (r2 < reach * reach && h > -0.6 && h < 1.2) {
      vec4 D = uPN[o + 2];
      vec2 S = vec2(-F.y, F.x), l = vec2(dot(r, S), dot(r, F.xy)) / W.z;
      float ground = 1.0 - smoothstep(0.25, 0.6, h);
      // Aloft the shadow stays under the kart, spreading and softening.
      float edge = 1.0 - smoothstep(reach - 0.8, reach, sqrt(r2)) * min(air * 4.0, 1.0);
      float c = pnCore(l / (1.0 + 0.12 * air), air * 0.14);
      c = 1.0 - (1.0 - c) * (1.0 - 0.6 * c);
      if (air > 0.0) {
        vec2 e = l / (vec2(0.9, 1.2) * (1.0 + 0.1 * air));
        float e2 = dot(e, e);
        c = mix(c, exp(-e2 * (0.6 + 0.4 * e2)), smoothstep(0.1, 1.2, air));
      }
      c *= ground * K.w * edge;
      occ = min(occ, 1.0 - clamp(c * uPN[2].y, 0.0, 0.95));
      float soft = uPN[3].y, lift = 0.6 * (1.0 - exp(-air / 0.6)) - max(h, 0.0), blur = 0.12 * air, s = 0.0;
      if (W.x > 0.01) { vec2 t = vec2(dot(D.xy, S), dot(D.xy, F.xy)) * uPN[3].x; s = pnCast(l - t * lift, t, soft, blur) * W.x; }
      if (W.y > 0.01) { vec2 t = vec2(dot(D.zw, S), dot(D.zw, F.xy)) * uPN[3].x; s = 1.0 - (1.0 - s) * (1.0 - pnCast(l - t * lift, t, soft * 1.3, blur) * W.y); }
      // Upright faces take the shadow only when turned toward the kart.
      float face = mix(clamp(dot(n.xz, -normalize(r + 1e-4)) * 2.0, 0.0, 1.0) * (1.0 - smoothstep(0.6, 1.1, h)), 1.0, level);
      key = min(key, 1.0 - clamp(s * face * edge * K.w * uPN[2].x, 0.0, 0.95));
    }
  }
  return vec2(key, occ);
}
// Light of the live sources at p. 1.0 adds about as much as the typical baked light of the surface.
vec3 pnLive(vec3 p, vec3 n, float grain) {
  vec3 sum = vec3(0.0);
  int count = int(uPN[0].y);
  float up = smoothstep(0.55, 0.9, n.y);
  vec3 V = normalize(cameraPosition - p);
  for (int i = 0; i < ${PN_LIGHTS}; i++) {
    if (i >= count) break;
    int o = ${PN_LBASE} + i * 3;
    vec4 A = uPN[o];
    vec3 d = A.xyz - p;
    float d2 = dot(d, d), q = d2 * A.w;
    if (q < 1.0) {
      vec4 B = uPN[o + 1], C = uPN[o + 2];
      vec3 L = d * inversesqrt(max(d2, 1e-4));
      float win = 1.0 - q, nl = dot(n, L);
      win *= win;
      float e;
      if (C.w > 0.5 && C.w < 1.5) {
        // Headlight: a wide low beam lying on the road.
        vec3 rel = -d, D = C.xyz;
        float along = dot(rel, D), f = max(along, 0.0);
        vec3 S = normalize(vec3(-D.z, 0.0, D.x) + vec3(1e-5, 0.0, 0.0));
        float u = dot(rel, S) / (1.3 + f * 0.42), g = f / 10.0, y = dot(rel, cross(S, D));
        e = exp(-u * u * 1.5) * smoothstep(0.0, 3.5, f) / (1.0 + g * g) * (1.0 - smoothstep(0.0, 1.6 + f * 0.12, y)) * (1.0 - smoothstep(3.0, 8.0, -y));
        e *= mix(clamp(nl, 0.0, 1.0) * 0.5, 1.0, up);
      } else {
        e = B.w / (d2 + B.w);
        if (C.w > 1.5) e *= 0.15 + 0.85 * smoothstep(-0.3, 0.7, dot(-L, C.xyz));
        // Low sources graze the road, so level ground keeps a broad response.
        e *= mix(clamp(nl * 0.8 + 0.2, 0.0, 1.0), 0.6 + 0.4 * clamp(nl, 0.0, 1.0), up);
        // A broad sheen stretched toward the eye, broken up by the grain of the photograph.
        if (uPN[0].w > 0.0 && up > 0.0) {
          vec2 fw = normalize(-V.xz + vec2(1e-5, 0.0));
          vec2 m = vec2(dot(d.xz, fw), dot(d.xz, vec2(-fw.y, fw.x)));
          float stretch = m.x > 0.0 ? 1.2 : 0.5;
          float sh = exp(-(m.x * m.x) / (stretch * stretch) - (m.y * m.y) / 0.2);
          e += sh * uPN[0].w * up * grain;
        }
      }
      sum += B.rgb * (e * win);
    }
  }
  return sum;
}
// Split form for hosts that compose their own output. baked is the photograph's radiance in exposed
// linear units, ref the typical radiance of this kind of surface and gain its response to live light.
// shade multiplies baked and add is added after it. Returns false, with shade 1 and add 0, away from
// every kart and live light. bakedLit 0..1 scales thrown shadows when the host knows the baked light; pass -1 to infer it.
bool photoNightParts(vec3 baked, vec3 p, vec3 n, float ref, float gain, float bakedLit, out vec3 shade, out vec3 add) {
  shade = vec3(1.0); add = vec3(0.0);
  vec4 box = uPN[1];
  if (uPN[0].z <= 0.0 || p.x < box.x || p.z < box.y || p.x > box.z || p.z > box.w) return false;
  float L = dot(baked, PN_Y), rel = L / ref;
  vec2 sh = pnShade(p, n);
  // Where the photograph is already in shade there is little key light left to block.
  float lit = mix(0.5, 1.0, bakedLit >= 0.0 ? clamp(bakedLit, 0.0, 1.0) : smoothstep(0.15, 0.6, rel));
  float dark = (1.0 - sh.x) * lit * (1.0 - uPN[3].z);
  float vis = min(1.0 - dark, sh.y);
  shade = vis * mix(vec3(1.0), uPN[4].rgb, 1.0 - vis);
  float tex = pow(clamp(rel, 0.25, 3.0), 0.65);
  vec3 E = pnLive(p, n, tex) * (uPN[2].z * gain);
  float e = max(E.r, max(E.g, E.b));
  if (e > 1e-4) {
    // Keep the photograph's texture and paint, and drop most of its baked level and colour cast.
    vec3 hue = mix(vec3(1.0), min(baked / max(L, 1e-4), vec3(2.5)), 0.4);
    vec3 l = hue * E * (ref * tex * mix(1.0, sh.y, 0.7));
    // Roll the addition off, sooner on surfaces the baked light already fills, and spare emitters.
    float cap = uPN[2].w * ref / (1.0 + 0.35 * max(rel - 0.5, 0.0));
    float a = max(l.r, max(l.g, l.b));
    add = l / sqrt(1.0 + (a * a) / (cap * cap)) * (1.0 - smoothstep(4.0, 8.0, rel));
  }
  shade = mix(vec3(1.0), shade, uPN[0].z); add *= uPN[0].z;
  return true;
}
// Form for surfaces whose reflectance is known. lit is the exposed radiance the static light gives
// them, albedo their linear reflectance and typical the usual reflectance of this kind of surface.
bool photoNightAlbedo(vec3 lit, vec3 albedo, vec3 p, vec3 n, float ref, float typical, float gain, out vec3 shade, out vec3 add) {
  shade = vec3(1.0); add = vec3(0.0);
  vec4 box = uPN[1];
  if (uPN[0].z <= 0.0 || p.x < box.x || p.z < box.y || p.x > box.z || p.z > box.w) return false;
  float L = dot(lit, PN_Y), A = max(dot(albedo, PN_Y), 0.02), E0 = L / A;
  vec2 sh = pnShade(p, n);
  float dark = (1.0 - sh.x) * mix(0.5, 1.0, smoothstep(0.2, 0.8, E0)) * (1.0 - uPN[3].z);
  float vis = min(1.0 - dark, sh.y);
  shade = mix(vec3(1.0), vis * mix(vec3(1.0), uPN[4].rgb, 1.0 - vis), uPN[0].z);
  vec3 E = pnLive(p, n, 1.0) * (uPN[2].z * gain);
  if (max(E.r, max(E.g, E.b)) > 1e-4) {
    // E = 1 lights the surface about as brightly as its typical static light.
    vec3 l = min(albedo, vec3(0.8)) * E * (ref / typical) * mix(1.0, sh.y, 0.7);
    float cap = uPN[2].w * ref / (1.0 + 0.35 * max(L / ref - 0.5, 0.0));
    float a = max(l.r, max(l.g, l.b));
    add = l / sqrt(1.0 + (a * a) / (cap * cap)) * uPN[0].z;
  }
  return true;
}
// With no kart or light near, baked comes back unchanged.
vec3 photoNight(vec3 baked, vec3 p, vec3 n, float ref, float gain) {
  vec3 shade, add;
  return photoNightParts(baked, p, n, ref, gain, -1.0, shade, add) ? baked * shade + add : baked;
}
// Normal from screen derivatives, for shells that carry none.
vec3 pnFlatNormal(vec3 p) {
  vec3 c = cross(dFdx(p), dFdy(p));
  vec3 n = dot(c, c) > 1e-14 ? normalize(c) : vec3(0.0, 1.0, 0.0);
  return dot(n, cameraPosition - p) < 0.0 ? -n : n;
}
#endif
`;
