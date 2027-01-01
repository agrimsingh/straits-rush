/**
 * Night light of the Esplanade shells, fitted to recent photos: a dim bronze-grey lattice with light gathered
 * in a few broad zones, a bright band above the eave and rows of small fittings. Read only after dark.
 */
export const FIX_PARS = /* glsl */`
float fxPool(float deg, float t, vec4 P) {
  float a = radians(deg - P.x); a = degrees(atan(sin(a), cos(a))) / (P.z * 1.05);
  float b = (t - P.y) / P.w;
  return exp(-(a * a + b * b));
}
float fxT(EgD D, vec3 p) {
  float u = clamp(p.x / D.ext.x, -1.0, 1.0);
  float crest = D.id < 0.5 ? 43.0 - 2.0 * u * u : 42.5 - 3.5 * u - 1.5 * u * u;
  return clamp(egH(D, p) / max(crest - eBase(D, p.x), 8.0), 0.0, 1.0);
}
// Lit zones: angle, height share, width in degrees, height radius.
// deg 0 = outer end. Each flank has one tall lit shoulder, one lower pool and a wide unlit shoulder.
float fxZones(EgD D, float deg, float t) {
  float k;
  if (D.id < 0.5) {
    // South flank as seen from Jubilee Bridge: lit toward the west end, dark under the eastern crown.
    k = fxPool(deg, t, vec4(-18.0, 0.68, 26.0, 0.3)) + 0.85 * fxPool(deg, t, vec4(-56.0, 0.66, 10.0, 0.2))
      + 0.7 * fxPool(deg, t, vec4(-30.0, 0.22, 22.0, 0.22)) + 0.9 * fxPool(deg, t, vec4(-96.0, 0.24, 13.0, 0.24))
      + 0.4 * fxPool(deg, t, vec4(-126.0, 0.12, 12.0, 0.15))
      + 0.9 * fxPool(deg, t, vec4(-175.0, 0.5, 22.0, 0.35))
      + 1.0 * fxPool(deg, t, vec4(125.0, 0.62, 22.0, 0.32)) + 0.9 * fxPool(deg, t, vec4(88.0, 0.3, 16.0, 0.26))
      + 0.9 * fxPool(deg, t, vec4(40.0, 0.55, 20.0, 0.32));
  } else {
    k = fxPool(deg, t, vec4(148.0, 0.66, 24.0, 0.32)) + 0.8 * fxPool(deg, t, vec4(122.0, 0.62, 8.0, 0.2))
      + 0.8 * fxPool(deg, t, vec4(145.0, 0.22, 20.0, 0.24)) + 0.85 * fxPool(deg, t, vec4(104.0, 0.25, 13.0, 0.24))
      + 0.5 * fxPool(deg, t, vec4(76.0, 0.15, 12.0, 0.16))
      + 1.0 * fxPool(deg, t, vec4(12.0, 0.62, 22.0, 0.32)) + 0.85 * fxPool(deg, t, vec4(-38.0, 0.25, 18.0, 0.26))
      + 0.6 * fxPool(deg, t, vec4(-20.0, 0.6, 9.0, 0.2))
      + 1.0 * fxPool(deg, t, vec4(-140.0, 0.62, 22.0, 0.32)) + 0.85 * fxPool(deg, t, vec4(-100.0, 0.25, 16.0, 0.24));
  }
  return min(k, 1.2);
}
vec3 fxNight(vec3 c, EgD D, vec3 p, int part, float px, float seed, float ao, float side, float dist, float crown, float tr, float mouth) {
  float deg = degrees(egAng(D, p)), h = max(egH(D, p), 0.0), t = fxT(D, p);
  vec3 W3 = vec3(0.3, 0.6, 0.1);
  // Crown LEDs read cool white in the photos.
  vec3 led = mix(c, dot(c, W3) * vec3(0.95, 1.0, 1.12), 0.8);
  if (part == 4) return led * 0.9;
  float arc = egArc(D, p);
  float nz = lmN(vec2(arc / 14.0, h / 9.0 + D.id * 7.0)) - 0.5;
  float far = smoothstep(100.0, 210.0, dist);
  float pt = fxZones(D, deg + nz * 8.0 * 0.8, t + nz * 0.2 * 0.8);
  pt = mix(pt, smoothstep(0.2, 0.8, pt), 0.6);
  float pz = mix(pt, 0.45, 0.4 * (1.0 - far));
  float fall = exp(-t * 1.0);
  float band = exp(-t / 0.18) * (0.65 + 0.35 * smoothstep(0.0, 0.6, pt + 0.4 * (lmN(vec2(arc / 25.0, D.id * 4.0)) - 0.5)));
  float lit = 0.65 * pz + 0.9 * band;
  float k = 0.32 * fall + lit;
  bool glass = part == 0;
  float pk = glass || part == 6 ? 1.0 : part == 2 ? 1.0 : part == 5 ? 0.7 : part == 7 ? 1.3 : 1.0 * mix(0.7, 1.0, side);
  float dk = mix(1.05, 0.36, far);
  // The concert hall's south flank carries the most light in the bake.
  float sk = D.id < 0.5 ? mix(1.0, 0.6, smoothstep(0.6, 0.1, sin(radians(deg))) * smoothstep(-175.0, -140.0, deg)) : 1.0;
  float gk = (D.id > 0.5 ? 0.85 * dk : 0.8 * mix(1.0, dk, 0.5)) * sk;
  float trk = glass ? 1.0 - 0.45 * tr : 1.0;
  vec3 o = c * k * pk * gk * trk;
  float l = dot(o, W3);
  vec3 tint = mix(vec3(1.08, 1.0, 0.84), vec3(1.12, 1.02, 0.6), mix(0.4, 1.0, far));
  o = mix(o, l * tint, 0.55);
  float body = part == 5 ? 0.15 : glass ? trk * (0.75 + 0.5 * seed) : part == 6 ? 0.7 : part == 2 ? (1.3 - 0.8 * mouth) * (0.7 + 0.6 * seed) : part == 7 ? 0.2 + 0.3 * seed : (0.25 + 0.9 * side) * (0.6 + 0.8 * mouth) * (0.65 + 0.7 * seed) * (0.5 + 0.5 * ao);
  o += mix(vec3(1.0, 0.9, 0.66), vec3(1.0, 0.68, 0.34), 0.6) * (0.16 * pz + 0.3 * band) * body;
  // Amber timber glow low in the lit zones.
  float amb2 = 0.3 * smoothstep(0.4, 0.65, lmN(vec2(arc / 18.0, 5.0 + D.id * 3.0))) * smoothstep(0.08, 0.2, t) * (1.0 - smoothstep(0.3, 0.5, t));
  o = mix(o, dot(o, W3) * vec3(1.4, 0.88, 0.45), amb2);
  l = dot(o, W3);
  o *= clamp(pow(max(l, 1e-4) / 0.15, 1.1 - 1.0), 0.5, 2.0);
  l = dot(o, W3);
  float kn = 0.37;
  if (l > kn) o *= (kn + (l - kn) / (1.0 + (l - kn) / kn)) / l;
  // Faint bronze body so unlit flanks stay readable.
  float fb = part == 5 ? 0.35 : glass ? 0.45 * trk : part == 2 ? 0.55 : part == 6 ? 0.7 : (0.55 + 0.7 * max(side, part == 7 ? 0.4 : 0.0)) * (0.65 + 0.7 * seed) * (0.5 + 0.5 * ao);
  o += vec3(1.0, 0.86, 0.68) * 0.037 * fb;
  // Single plates catching a fitting.
  if (part == 1 || part == 3 || part == 2) {
    float r = fract(seed * 17.31);
    float sp = step(1.0 - 0.12, r) * (part == 2 ? 0.5 : side) * (0.5 + fract(r * 91.7)) * (part == 3 ? 1.4 : 0.3 + 1.2 * mouth * mouth);
    o += vec3(1.0, 0.93, 0.8) * sp * 0.35 * mix(0.4, 1.0, min(pt + band, 1.0)) * mix(1.0, 0.6, far);
  }
  // Rows of small fittings hung behind the lattice.
  if (part != 7 && part != 5) {
    float n = 64.0, sp = 260.0 / n;
    for (int i = 0; i < 2; i++) {
      float g = i == 0 ? 1.0 : 0.6;
      float rowY = mix(eBase(D, p.x), eBase(D, 0.0), 0.5) + 11.0 + float(i) * 6.0;
      float q = arc / sp + float(i) * 0.5, id = mod(floor(q), n);
      vec2 cc = vec2((fract(q) - 0.5) * sp, p.y - rowY);
      float rad = 0.42, W = max(rad, px * 0.8);
      float on = step(0.15, lmH(vec2(id, D.id + 3.0 + float(i) * 9.0))) * smoothstep(0.1, 0.45, pt);
      float dotL = (1.0 - smoothstep(W * 0.5, W * 1.3, length(cc))) * pow(rad / W, 0.7);
      o += vec3(1.0, 0.93, 0.8) * (dotL * 1.5 + exp(-dot(cc, cc) / 2.5) * 0.05) * on * g * 1.4;
    }
  }
  if (part == 6) o = mix(o, led * 0.5, crown);
  return o;
}
`;
