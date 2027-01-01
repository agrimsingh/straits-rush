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
  float room = mix(0.2, 0.55 + 0.9 * fract(r * 7.0), step(0.15, r)) * (0.45 + 1.2 * run);
  float ceil = 0.35 + 1.2 * smoothstep(0.1, 0.95, o.y);
  float slab = bayCov(g.y, 0.42, px / 5.2) * bayCov(g.x, 0.46, px / 9.0) * (0.55 + 0.45 * bayCov(g.x * 3.0, 0.45, px / 3.0));
  float k = 0.65 * room * ceil * mix(0.06, 1.0, slab) * mix(0.6, 1.4, clamp(detail * 2.0, 0.0, 1.0));
  vec3 lamp = mix(BAY_AMBER, BAY_GOLD, smoothstep(0.05, 0.3, k));
  lamp = mix(lamp, BAY_CREAM, smoothstep(0.4, 0.9, k) * 0.6);
  return bayCap(bayLamp(lamp, k), 0.7, 1.2);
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

export const BAY_TOWER_CODE = /* glsl */`
  bayKind = kind;
  bayA = vec4(fw, kind == 3 ? t1.x : t5.y, 0.0);
`;

export const BAY_TOWER_LIT = bayLit(/* glsl */`
    vec2 uv = vLmUv;
    float h = vLmWorld.y - 4.0;
    float far = smoothstep(200.0, 550.0, distance(vLmWorld, cameraPosition));
    float l = bayL(c);
    vec3 flood = bayFlood();
    if (bayKind <= 2 || (bayKind == 21 && bayA.z < 0.5)) {
      // Dark glass with small golden windows.
      vec3 w = phK > 0.0 ? phC * 1.4 : bayShow(totalEmissiveRadiance) * (bayKind == 0 && phOn() > 0.0 ? 0.06 : 1.0);
      float lit = smoothstep(0.02, 0.09, bayL(w));
      // Each room keeps its own strength, so the lit windows do not read as identical blocks.
      float vary = mix(0.7 + 0.6 * lmH(floor(uv / vec2(2.75, 3.0)) + 11.0), 0.6 + 0.9 * lmH(floor(uv / vec2(2.75, 3.0)) + 11.0), far);
      vec3 win = bayCap(bayWarm(w * mix(1.15, 1.2, far) * vary, 0.8), 0.45, 0.9);
      vec3 dark = BAY_DARK * (0.8 + 0.5 * lmN(uv * vec2(0.08, 0.05)));
      c = mix(dark, win + dark, lit);
    } else if (bayKind == 26) {
      c = BAY_DARK + bayWarm(phK > 0.0 ? phC : c * 0.2, 0.9) * 0.5;
    } else if (bayKind == 4) {
      // End walls: an even pearl flood, brighter toward one edge and warmer at the foot.
      float wid = floor((uv.x + 10.0) / 100.0), wx = uv.x - wid * 100.0;
      bool ret = wx > 40.0;
      float a = ret ? 0.5 : clamp(wx / 15.0, 0.0, 1.0);
      if (mod(wid, 2.0) > 0.5) a = 1.0 - a;
      float up = max(uv.y, 0.0);
      float tex = clamp(0.6 + 1.3 * l, 0.75, 1.25);
      float shape = (0.45 + 0.85 * a) * (0.75 + 0.5 * exp(-up / 60.0) + 0.2 * exp(-max(172.0 - up, 0.0) / 25.0));
      vec3 lamp = mix(BAY_STONE, flood, smoothstep(10.0, 60.0, up));
      c = lamp / bayL(lamp) * mix(0.15, 0.11, BAY_ALT) * shape * tex * (ret ? 0.6 : 1.0) * (0.9 + 0.2 * lmH(vec2(wid, 3.1)));
    } else if (bayKind == 3) {
      // Hull: a soft, continuous wash with gentle swells over the towers.
      float hs = uv.x > 390.0 ? 0.0 : uv.x;
      float swell = 0.35 + 1.0 * max(mbBell((hs - 41.3) / 38.0), max(mbBell((hs - 147.4) / 38.0), mbBell((hs - 252.0) / 38.0)));
      float around = clamp(uv.y / max(bayA.z, 1.0), 0.0, 1.0), side = abs(around * 2.0 - 1.0);
      float beams = 0.95 + 0.1 * mbBell((fract(hs / 13.0) - 0.5) * 3.0);
      vec3 lamp = mix(flood, BAY_LILAC, 0.15 * (1.0 - BAY_ALT));
      c = bayLamp(lamp, mix(0.17, 0.1, BAY_ALT) * swell * beams * mix(1.5, 0.45, side) * (0.85 + 0.3 * lmN(vec2(hs / 9.0, around * 2.0))));
    } else if (bayKind == 20) {
      c = bayCap(bayWarm(c * 1.3, 0.7), 0.5, 0.9);
    } else if (h > 178.0 && bayKind == 22) {
      c = bayCap(bayTint(c, flood, 0.7) * 0.7, 0.12, 0.25);
    } else if (bayKind == 21 || bayKind == 24 || bayKind == 25) {
      c = bayCap(bayWarm(c, 0.8), 0.5, 0.9);
    } else {
      c = mix(bayCap(bayWarm(c, 0.7), 0.2, 0.45), bayCap(bayWarm(c * 0.5, 1.0), 0.08, 0.2), far);
    }
`);

export const BAY_PODIUM_CODE = /* glsl */`
  bayKind = kind;
  bayA = vec4(fw, glassK, t3.b > t3.r * 1.5 ? 1.0 : 0.0);
`;

export const BAY_PODIUM_LIT = bayLit(/* glsl */`
    vec2 uv = vLmUv;
    float h = max(vLmWorld.y - 4.0, 0.0);
    float dist = distance(vLmWorld, cameraPosition);
    float far = smoothstep(150.0, 450.0, dist);
    float px = dist * 0.001;
    float l = bayL(c);
    float blue = smoothstep(1.3, 3.0, c.b / max(c.r, 1e-3));
    float along = bayAlong();
    if ((bayKind == 5 || bayKind == 6) && bayA.w > 0.5) {
      // Deep cobalt roofs, continuous along their length; low amber in the alternate scheme.
      float e = bayShow(totalEmissiveRadiance).b;
      float swell = 0.75 + 0.5 * lmN(vec2(along / 40.0, 3.0));
      // Lit fabric bays: each panel swells over its fitting and falls off toward the seams.
      float bay = along / 14.0, bi = floor(bay), bo = fract(bay) - 0.5;
      float panel = 0.5 + 1.1 * exp(-bo * bo * 7.0) * (0.7 + 0.6 * lmH(vec2(bi, 4.0)));
      float seam = mix(0.55, 1.0, bayCov(bay, 0.47, max(px / 14.0, 0.01)));
      float rib = mix(0.85, 1.05, bayCov(along / 3.5, 0.4, max(px / 3.5, 0.05)));
      float k = (0.35 + 0.55 * smoothstep(0.1, 1.2, e)) * swell * panel * seam * rib * (bayKind == 6 ? 0.8 : 1.0);
      c = mix(mix(BAY_COBALT, BAY_PEARL, 0.1 * smoothstep(0.7, 1.4, k)) * k, bayLamp(BAY_AMBER, 0.1 * k), BAY_ALT);
    } else if (bayKind == 14) {
      c = mix(bayCap(c, 0.3, 0.6), bayCap(bayWarm(c, 1.0), 0.3, 0.6), BAY_ALT);
    } else if (bayKind == 13) {
      c = bayCap(c, 0.4, 0.7);
    } else if (bayKind == 7) {
      // The glass sphere stays dark, with a faint warm glow inside.
      c = BAY_DARK * 0.6 + bayCap(bayWarm(bayShow(totalEmissiveRadiance), 0.9) * 0.2, 0.04, 0.08);
    } else if (bayKind == 19) {
      // Crystal pavilion: each facet glows at its own strength, brightest low down.
      float facet = 0.3 + 1.1 * smoothstep(-0.6, 0.8, dot(lmWorldN, normalize(vec3(-0.5, -0.3, -0.8)))) * (0.75 + 0.5 * lmH(floor(lmWorldN.xz * 4.0) + 3.0));
      float grid = 0.45 + 0.55 * bayCov(uv.y / 2.2, 0.42, px / 2.2) * (0.7 + 0.3 * bayCov(along / 3.0, 0.44, px / 3.0));
      vec3 f = bayLamp(mix(BAY_GOLD, BAY_CREAM, 0.6), 0.4 * facet * grid * (1.3 - 0.6 * smoothstep(2.0, 16.0, h)));
      c = mix(bayCap(bayWarm(c * 0.8, 0.9), 0.35, 0.7), f, far);
    } else if (bayKind == 9) {
      c = mix(bayCap(bayWarm(c, 0.65), 0.3, 0.6), bayCap(bayWarm(c * 0.4, 1.0), 0.06, 0.15), far);
    } else if (bayA.z > 0.0 || bayKind == 2 || bayKind == 3 || bayKind == 4 || bayKind == 8 || bayKind == 12 || bayKind >= 16) {
      // Interiors: one golden family.
      vec3 nearC = bayCap(bayWarm(c, 0.65), 0.45, 0.9);
      float d = bayL(phK > 0.0 ? c : bayShow(totalEmissiveRadiance));
      vec3 farC = bayKind == 17 ? bayLamp(BAY_CREAM, 0.9) : bayHall(d, px);
      if (bayKind == 12) farC *= 0.6;
      c = mix(nearC, farC, far);
    } else if (bayKind > 0) {
      // Cladding, soffits and paving take the warm spill of the rooms.
      vec3 nearC = bayCap(mix(bayWarm(c, 0.7), c, blue * (1.0 - BAY_ALT)), 0.2, 0.45);
      float alb = clamp(bayL(vLmColor.rgb) * 2.2, 0.3, 1.2);
      float run = 0.5 + 1.0 * smoothstep(0.25, 0.75, lmN(vec2(along / 50.0, 1.7)));
      float k = (0.035 + 0.28 * min(l, 0.4)) * alb * run;
      if (bayKind == 10 || lmWorldN.y < -0.5) k = 0.2 * alb * run * (0.4 + 1.2 * bayCov(along / 7.5, 0.25, max(px / 7.5, 0.3)));
      else if (bayKind == 15 || lmWorldN.y > 0.6) k *= 0.6;
      else k *= 0.6 + 0.8 * exp(-h / 8.0);
      c = mix(nearC, bayCap(bayLamp(BAY_GOLD, k), 0.2, 0.4), far);
    } else {
      c = mix(bayCap(bayWarm(c, mix(0.5, 1.0, far)), 0.4, 0.9), c, blue * (1.0 - BAY_ALT));
    }
`);
