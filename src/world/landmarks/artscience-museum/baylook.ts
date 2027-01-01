// Shared night scheme for the resort and the museum beside it. Colours are display-referred linear values
// matched to night photographs from across the bay. An identical copy of this block lives in both landmarks.
const f4 = (n: number) => n.toFixed(4);
const srgb = (r: number, g: number, b: number) => `vec3(${[r, g, b].map((v) => f4((v / 255) ** 2.2)).join(', ')})`;

/** `?baylook=off` restores the earlier lighting; `?baylook=warm` selects the alternate scheme. */
const pick = (typeof location !== 'undefined' ? new URLSearchParams(location.search).get('baylook') : null) ?? 'pearl';
export const BAY_OFF = pick === 'off';
const BAY_ALT = pick === 'warm';

export const BAY_PARS = /* glsl */`
const float BAY_ALT = ${BAY_ALT ? '1.0' : '0.0'};
// One palette for the whole complex.
const vec3 BAY_GOLD = ${srgb(255, 204, 138)};
const vec3 BAY_AMBER = ${srgb(255, 190, 122)};
const vec3 BAY_CREAM = ${srgb(255, 226, 184)};
const vec3 BAY_STONE = ${srgb(255, 218, 200)};
const vec3 BAY_PEARL = ${srgb(222, 220, 255)};
const vec3 BAY_LILAC = ${srgb(150, 150, 255)};
const vec3 BAY_CHAMP = ${srgb(255, 196, 140)};
const vec3 BAY_COBALT = ${srgb(70, 100, 255)};
const vec3 BAY_WHITE = ${srgb(206, 218, 255)};
const vec3 BAY_FOOT = ${srgb(255, 226, 196)};
const vec3 BAY_DARK = ${srgb(14, 17, 24)};
int bayKind = -1;
vec4 bayA = vec4(0.0);
float bayOn() { return ${BAY_OFF ? '0.0' : '1.0'} * smoothstep(0.3, 0.9, uLmNight) * min(uLmGlow, 1.0); }
float bayL(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float bayExp() {
#ifdef SR_LIT
  if (srBound) return max(srExposure, 0.5);
#endif
  return 1.8;
}
vec3 bayShow(vec3 x) { vec3 p = pow(max(x, 0.0) * bayExp() / 1.08, vec3(1.45)); return p / (0.3334 + 0.9927 * p) / 0.7; }
vec3 bayScene(vec3 c) {
  // The game's night grade lifts mid tones, so authored values are scaled down.
  vec3 y = max(c, 0.0) * 0.7; y = mix(y, 0.7 + 0.25 * (1.0 - exp(-(y - 0.7) / 0.25)), step(0.7, y));
  return pow(0.3334 * y / (1.0 - 0.9927 * y), vec3(0.6897)) * 1.08 / bayExp();
}
// Pulls a colour toward a lamp colour of the same brightness.
vec3 bayTint(vec3 c, vec3 lamp, float k) { return mix(c, lamp * (bayL(c) / bayL(lamp)), k); }
// Soft limit on brightness that keeps the hue.
vec3 bayCap(vec3 c, float knee, float top) {
  float l = bayL(c);
  if (l <= knee) return c;
  float r = top - knee;
  return c * ((knee + r * (1.0 - exp(-(l - knee) / r))) / l);
}
// Warm interior light: amber in the shade, cream at the fittings.
vec3 bayWarm(vec3 c, float k) {
  float l = bayL(c);
  vec3 lamp = mix(mix(BAY_AMBER, BAY_GOLD, smoothstep(0.03, 0.25, l)), BAY_CREAM, smoothstep(0.5, 1.3, l));
  return bayTint(c, lamp, k);
}
vec3 bayLamp(vec3 lamp, float k) { return lamp * (k / bayL(lamp)); }
// Floodlight on pale surfaces: pearl by default, champagne in the alternate scheme.
vec3 bayFlood() { return mix(BAY_PEARL, BAY_CHAMP, BAY_ALT); }
// Antialiased coverage of a band of half width h around 0.5 in each cell.
float bayCov(float x, float h, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - 0.5 + h) + vec2(-0.5, 0.5) * w;
  vec2 i = floor(s) * 2.0 * h + min(fract(s), 2.0 * h);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
// Position along the curved waterfront, in metres.
float bayAlong() { vec2 q = vLmWorld.xz - vec2(369.7, -288.9); return (0.729548 - atan(q.y, q.x)) * 538.0; }
// Glazed halls seen across the water: storeys of golden rooms under bright ceilings, grouped into brighter and quieter runs.
vec3 bayHall(float detail, float px) {
  float a = bayAlong(), h = vLmWorld.y - 4.5;
  vec2 g = vec2(a / 9.0, h / 5.2), id = floor(g), o = fract(g);
  float r = lmH(id + 5.0), run = smoothstep(0.25, 0.75, lmN(vec2(a / 50.0, 1.7 + id.y * 0.4)));
  float room = mix(0.2, 0.55 + 0.9 * fract(r * 7.0), step(0.15, r)) * (0.6 + 0.9 * run);
  float ceil = 0.35 + 1.2 * smoothstep(0.1, 0.95, o.y);
  float slab = bayCov(g.y, 0.42, px / 5.2) * bayCov(g.x, 0.46, px / 9.0) * (0.55 + 0.45 * bayCov(g.x * 3.0, 0.45, px / 3.0));
  float k = 0.5 * room * ceil * mix(0.06, 1.0, slab) * mix(0.6, 1.4, clamp(detail * 2.0, 0.0, 1.0));
  vec3 lamp = mix(BAY_AMBER, BAY_GOLD, smoothstep(0.05, 0.3, k));
  lamp = mix(lamp, BAY_CREAM, smoothstep(0.4, 0.9, k) * 0.6);
  return bayCap(bayLamp(lamp, k), 0.6, 1.0);
}
#define baySum() (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance)
`;

export const bayLit = (body: string) => /* glsl */`
{
  float bayW = bayOn();
  if (bayW > 0.0) {
    vec3 src = baySum();
    vec3 c = bayShow(src);
    ${body}
    totalEmissiveRadiance = mix(src, bayScene(c), bayW);
    reflectedLight.directDiffuse = vec3(0.0); reflectedLight.indirectDiffuse = vec3(0.0);
    reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0);
  }
}
`;

export const BAY_SHELL_CODE = /* glsl */`
bayKind = asK;
`;
export const BAY_SHELL_CODE2 = /* glsl */`
  bayA = vec4(emit, occ);
`;

export const BAY_SHELL_LIT = bayLit(/* glsl */`
    vec3 P = vAsP;
    float e = bayL(bayA.rgb);
    if (bayKind >= 11 && bayKind <= 14) {
      // Each petal takes its own soft flood from below, held bright enough to read across the bay.
      float t = vLmColor.g;
      float s = vLmColor.r - 0.5;
      float far = smoothstep(200.0, 550.0, distance(vLmWorld, cameraPosition));
      float k = 0.2 + 0.6 * e;
      if (bayKind == 11) {
        float pi = clamp(floor(vLmInfo.z / 1000.0), 0.0, 9.0);
        float b = asB[int(pi + 0.5)];
        vec2 ax = vec2(sin(b), -cos(b)), sd = vec2(-ax.y, ax.x);
        // Every projector leans the same way, so neighbouring petals meet lit edge to shaded edge.
        float facing = smoothstep(-0.2, 0.85, dot(lmWorldN, normalize(vec3(ax.x + sd.x * 0.9, -0.7, ax.y + sd.y * 0.9))));
        float across = mix(0.45, 1.15, smoothstep(-0.5, 0.35, s));
        float rise = smoothstep(0.1, 0.4, t);
        float fall = 0.15 + 0.85 * exp(-max(t - 0.42, 0.0) / mix(0.22, 0.4, far));
        float level = mix(0.7, 1.15, clamp((asLv[int(pi + 0.5)] - 0.48) / 0.47, 0.0, 1.0));
        float edge = min(vLmColor.r, 1.0 - vLmColor.r) * max(vLmInfo.y, 0.5);
        float seam = mix(0.6, 1.0, smoothstep(0.0, 2.5, edge));
        k = 0.05 + 0.55 * rise * fall * across * level * mix(0.6, 1.15, facing) * seam + 0.5 * e * (1.0 - rise);
      } else if (bayKind == 12) k = 0.1 + 0.6 * e;
      else if (bayKind == 13) k = 0.04 + 0.3 * e + 0.04 * (1.0 - t);
      k *= mix(1.0, 1.35, far) * (bayKind == 14 ? 1.0 : mix(0.5, 1.0, bayA.a));
      // A gently warm white, held a little below the cool default.
      vec3 lamp = mix(BAY_FOOT, ${srgb(255, 236, 214)}, smoothstep(10.0, 24.0, P.y));
      c = bayCap(bayLamp(lamp, k * 0.85), mix(0.4, 0.62, far), mix(0.62, 0.98, far));
    } else if (bayKind == 17 || bayKind == 25 || bayKind == 24) {
      c = bayWarm(c, 0.3);
    } else if ((bayKind >= 18 && bayKind <= 20) || bayKind == 22 || bayKind == 23) {
      c = bayCap(bayWarm(c, 0.7), 0.45, 0.85);
    } else {
      c = bayCap(bayWarm(c * 0.8, 0.8), 0.2, 0.4);
    }
`);
