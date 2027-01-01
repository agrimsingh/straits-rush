/** Additions to the diners' shader that light them from the lamps of the place after dusk. By day, and outside the lit venues, the shader is unchanged. */

const VARY = /* glsl */ `
varying vec4 vL0; // direction to the lamps, strength (0 where lamplight is off)
varying vec4 vL1; // direction to the stalls, strength, warmth
`;

export const LAMP_VERT = VARY + /* glsl */ `
attribute vec4 dJ;
attribute vec4 dK;
`;
export const LAMP_PASS = 'vL0 = dJ; vL1 = dK;';

export const LAMP_PARS = VARY + /* glsl */ `
uniform vec4 lLook;  // evening, its gain, its saturation, modelling
uniform vec4 lLook2; // spill from stalls, share of the live dusk light, warmth of skin, fill outdoors
uniform vec4 lLook3; // lift of dim places, roll-off, contrast, 0
const vec3 LW = vec3(0.2126, 0.7152, 0.0722);
vec3 lRaw; vec3 lKey; vec3 lKeyC; float lOwn = 0.0;
vec3 lSat(vec3 c, float k) { return max(mix(vec3(dot(c, LW)), c, k), 0.0); }
// Red carries further round the terminator in skin.
vec3 lWrap(float nl, float w, float sk) {
  vec3 ww = w + sk * vec3(0.16, 0.08, 0.05);
  return clamp((nl + ww) / (1.0 + ww), 0.0, 1.0);
}
`;

/** The light the scene gives, before the diners' own shaping. */
export const LAMP_RAW = 'lRaw = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;';

const LIGHT = /* glsl */ `
  float eve = vL0.w > 0.0 ? lLook.x : 0.0;
  if (eve > 0.0) {
    vec3 alb = diffuseColor.rgb;
    float sk = tSkin * vD3, m = lLook.w;
    // The key comes from the side of the leading lamps, low enough to give faces a lit and a shaded side.
    vec2 kh = normalize(vec2(vL0.x + 1e-3, vL0.z));
    lKey = normalize(vec3(kh.x, 0.0, kh.y) * 0.75 + vec3(0.0, 0.66, 0.0));
    vec3 S = normalize(vec3(vL1.x, 0.3, vL1.y) + vec3(1e-4, 0.0, 0.0));
    vec3 room = vT2.rgb * 0.318 / dLook.w;
    float inside = smoothstep(0.05, 0.4, dot(room, LW)) * smoothstep(0.05, 0.2, vT2.w);
    // Level of the light here, free of the surface's own facing indoors.
    vec3 keyL = normalize(vec3(0.6, 0.8, 0.35) + vec3(vT1.y, 0.0, vT1.x) * 0.35);
    float shaped = (0.22 + 1.3 * clamp(dot(tN, keyL) * 0.8 + 0.25, 0.0, 1.0)) * mix(0.55, 1.1, smoothstep(0.0, 1.8, vT3.y)) * tTune.z;
    vec3 scene = min(lRaw * tTune.x / dLook.w / max(alb, vec3(0.02)), vec3(6.0));
    vec3 hall = max(scene - room * shaped, 0.0) + room * 0.75;
    vec3 base = mix(lSat(scene, 0.6), lSat(hall, 0.5), inside);
    float str = max(mix(1.0, min(vL0.w, 1.2), 0.6), 0.2);
    vec3 sideC = mix(vec3(0.96, 0.99, 1.04), vec3(1.06, 0.99, 0.9), vL1.w);
    // Light from overhead falls off down the body.
    float high = mix(0.6, 1.0, smoothstep(0.3, 1.15, vT3.y)) * mix(1.0, mix(0.85, 1.06, smoothstep(0.6, 1.3, vT3.y)), vD3);
    vec3 occ = mix(vec3(tAO), pow(vec3(max(tAO, 0.02)), vec3(0.86, 1.0, 1.06)), sk);
    vec3 amb = vec3(0.95, 0.98, 1.03) * max(mix(0.6, 0.36, m), 0.05) * (0.8 + 0.2 * tN.y) * 1.25;
    vec3 key = vec3(1.0, 0.98, 0.95) * lWrap(dot(tN, lKey), 0.15, sk) * mix(0.7, 1.15, m) * str;
    vec3 side = sideC * lWrap(dot(tN, S), 0.25, sk) * 0.4 * min(vL1.z, 1.2) * lLook2.x;
    vec3 bounce = vec3(1.0, 0.94, 0.88) * 0.1 * clamp(0.3 - tN.y, 0.0, 1.0);
    vec3 E = (amb + bounce) * occ + (key + side) * mix(vec3(1.0), occ, 0.8);
    // Only the brightest halls are held back fully. Outdoors a little fill keeps people readable between lamps.
    float held = smoothstep(1.0, 1.65, dot(room, LW));
    vec3 lvl = (base * lLook.y * mix(lLook3.x, 1.0, held) + vec3(1.0, 0.95, 0.88) * lLook2.w * (1.0 - inside)) * vec3(1.04, 1.0, 0.95);
    float facing = clamp(dot(tN, normalize((vec4(vViewPosition, 0.0) * viewMatrix).xyz)), 0.0, 1.0);
    E *= mix(1.0, mix(0.85, 1.04, smoothstep(0.0, 0.7, facing)), vD3);
    // The loudest cloth reads a little quieter under lamps.
    float hi = max(alb.r, max(alb.g, alb.b)), chroma = (hi - min(alb.r, min(alb.g, alb.b))) / max(hi, 1e-3);
    float loud = smoothstep(0.45, 0.9, chroma) * vD3 * (1.0 - tSkin) * (1.0 - dHair);
    alb = lSat(alb, 1.0 - 0.11 * loud) * (1.0 - 0.04 * loud) * mix(1.2, 1.0, vD3);
    vec3 n = alb * lvl * E * high;
    // Skin keeps its colour under the lamps.
    n *= mix(vec3(1.0), vec3(1.08, 0.99, 0.86), sk * lLook2.z);
    // Where the live dusk light models people itself, keep most of it.
    lOwn = eve * (1.0 - 0.7 * lLook2.y * (1.0 - inside));
    o = mix(o, n, lOwn);
    lKeyC = min(lvl * str * 1.3, vec3(3.0));
  }
`;

const SHEEN = /* glsl */ `
    if (lOwn > 0.0) { Lk = normalize(mix(Lk, lKey, lOwn)); Hh = normalize(Lk + V); lit = mix(lit, lKeyC, lOwn); }
`;

const FINISH = /* glsl */ `
  if (eve > 0.0) {
    o = 0.18 * pow(max(o, vec3(0.0)) / 0.18, vec3(mix(dLook.x, lLook3.z, eve)));
    // Brightly lit surfaces roll off before they clip.
    float sl = dot(o, LW), rolled = sl > 0.32 ? 0.32 + (sl - 0.32) / (1.0 + (sl - 0.32) * 2.5) : sl;
    o *= mix(1.0, rolled / max(sl, 1e-4), max(tSkin * vD3, 0.8) * eve * lLook3.y);
    o = lSat(o, mix(dLook.y, lLook.z + 0.12 * tSkin * vD3 * lLook2.z, eve));
  } else {
    o = 0.18 * pow(max(o, vec3(0.0)) / 0.18, vec3(dLook.x));
    o = max(mix(vec3(dot(o, LW)), o, dLook.y), 0.0);
  }
`;

/** The diners' grading with lamplight worked in, or null when its source has changed shape. */
export function lampGrade(src: string): string | null {
  const edits: [RegExp, string][] = [
    [/  if \(vD3 > 0\.5\) \{/, `${LIGHT}  if (vD3 > 0.5) {`],
    [/(    vec3 lit = o \/ max\(dLum, 0\.03\);\n)/, `$1${SHEEN}`],
    [/(vec3\(0\.06, 0\.02, 0\.008\) \* min\(lit, vec3\(3\.0\)\) \* dLook3\.z);/, '$1 * (1.0 - lOwn);'],
    [/(dLook\.z \* k \* tAO);/, '$1 * (1.0 - lOwn);'],
    [/  o = 0\.18 \* pow[^\n]*\n[^\n]*dLook\.y\), 0\.0\);\n/, FINISH],
  ];
  let out = src;
  for (const [re, to] of edits) {
    if (!re.test(out)) return null;
    out = out.replace(re, to);
  }
  return out;
}
