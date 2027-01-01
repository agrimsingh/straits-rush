/** Carries fitted bodies on a moving hull and lights them under its roof. Patched over the pedestrians' shader. */

export const RD_ROW = 3;

const VARY = /* glsl */ `
varying vec3 vRdP;        // position on the hull
varying vec3 vRdN;        // normal on the hull
flat varying vec4 vRdK;   // sun direction on the hull, 1 on a catamaran
flat varying vec4 vRdS;   // shelter, lamps, crowding, unused
`;

export const RD_VERT = VARY + /* glsl */ `
uniform highp sampler2D rdInst;
void rdCarry() {
  vec4 q = texelFetch(rdInst, ivec2(0, pfRow), 0), o = texelFetch(rdInst, ivec2(1, pfRow), 0);
  vRdP = gP; vRdN = gN;
  vRdK = vec4(pfQ(vec4(-q.xyz, q.w), pfToSun), o.w);
  vRdS = texelFetch(rdInst, ivec2(2, pfRow), 0);
  gP = o.xyz + pfQ(q, gP); gN = pfQ(q, gN);
}
`;

/** rdLook: daylight under the roof, sun through the openings, sky kept under the roof, cabin lamps. */
export const RD_PARS = VARY + /* glsl */ `
uniform vec4 rdLook; uniform vec4 rdLamp;
float rdSun = 1.0, rdSide = 0.0;
/** How much sun reaches p through the openings of the cabin. */
float rdThrough(vec3 p, vec3 L) {
  vec3 D = L + vec3(1e-4, 0.0, 1e-4);
  if (vRdK.w > 0.5) {
    vec2 h = p.xz + D.xz * ((2.36 - p.y) / max(D.y, 0.05));
    vec2 e = vec2(1.8, 4.2) - abs(h);
    return 1.0 - smoothstep(-0.15, 0.15, min(e.x, e.y));
  }
  float tx = (1.8 * sign(D.x) - p.x) / D.x, tz = ((D.z < 0.0 ? -5.1 : 4.2) - p.z) / D.z;
  if (p.z > 4.0) {
    // On the aft deck the cabin stands in the way of a sun ahead.
    if (D.z > 0.0) return 1.0;
    vec3 h = p + D * ((4.0 - p.z) / D.z);
    return 1.0 - (1.0 - smoothstep(1.7, 2.0, abs(h.x))) * (1.0 - smoothstep(2.3, 2.6, h.y));
  }
  float t = max(min(tx, tz), 0.0);
  vec3 h = p + D * t;
  float win = smoothstep(1.18, 1.3, h.y) * (1.0 - smoothstep(2.2, 2.32, h.y));
  if (tx < tz && h.z > -3.73) {
    float c = abs(fract((h.z + 5.0) / 1.2714 + 0.5) - 0.5) * 1.2714;
    win *= smoothstep(0.04, 0.14, c) * (1.0 - 0.7 * (1.0 - smoothstep(0.02, 0.08, abs(h.y - 1.9))));
  } else if (tx >= tz) win *= 0.6;
  return win;
}
float rdFit(vec3 p, vec3 n, vec3 c, float r) {
  vec3 d = c - p; float q = dot(d, d), f = 1.0 / (1.0 + q / (r * r));
  return f * f * (0.25 + 0.75 * max(dot(n, d * inversesqrt(q + 1e-4)), 0.0));
}
`;

/** After the pedestrians' own light setup. */
export const RD_LIGHT = /* glsl */ `
vec3 rdN = normalize(vRdN);
float rdIn = vRdS.x;
vec3 rdGlow = vec3(0.0);
#ifdef SR_LIT
{
  rdSun = rdThrough(vRdP, vRdK.xyz) * mix(1.0, rdLook.y, rdIn);
  // Daylight enters from the open sides, so faces turned out to them are brightest.
  float ax = abs(vRdP.x), outw = rdN.x * sign(vRdP.x + 1e-3);
  rdSide = saturate(0.5 + 0.5 * outw);
  float near = smoothstep(0.2, 1.6, ax);
  float low = mix(0.45, 1.0, smoothstep(vRdK.w > 0.5 ? 0.7 : 0.8, vRdK.w > 0.5 ? 1.4 : 1.35, vRdP.y));
  float open = (0.35 + 0.65 * rdSide) * mix(0.55, 1.15, near) + 0.25 * abs(rdN.z) + 0.1 * max(rdN.y, 0.0);
  if (vRdK.w > 0.5) open = 0.6 + 0.5 * rdSide * near + 0.3 * abs(rdN.z);
  open *= low * (1.0 - 0.3 * vRdS.z * (1.0 - rdSide));
  float day = 1.0 - rdLamp.w;
  vec3 sky = mix(srHorizonColor, srSkyColor, 0.3);
  sky = mix(vec3(dot(sky, vec3(0.3, 0.6, 0.1))), sky, 0.5) * vec3(1.04, 1.0, 0.95);
  // Warm bounce off the timber.
  vec3 wood = vRdK.w > 0.5 ? vec3(0.9, 0.85, 0.82) : vec3(1.0, 0.72, 0.55);
  rdGlow = (sky * open + sky * wood * 0.18 * saturate(0.6 - rdN.y) * low) * rdLook.x * rdIn * day;
  srSkyVis = mix(1.0, rdLook.z * mix(0.7, 1.2, rdSide) * low, rdIn);
}
#endif
`;

export const RD_POST = /* glsl */ `
{
  float lamps = rdLamp.w * vRdS.y;
  if (lamps > 0.0) {
    float l = 0.0; vec3 tint;
    if (vRdK.w > 0.5) {
      for (int i = 0; i < 4; i++) l += rdFit(vRdP, rdN, vec3(0.0, 2.2, -3.15 + 2.1 * float(i)), 1.1);
      l = l * 2.2 + 0.12; tint = vec3(1.0, 0.74, 0.5);
    } else if (vRdP.z < 3.95) {
      for (int i = 0; i < 3; i++) l += rdFit(vRdP, rdN, vec3(0.0, 2.2, -1.82 + 2.543 * float(i)), 1.3);
      l = l * 2.0 + 0.16 * mix(0.6, 1.0, smoothstep(-5.0, -3.2, vRdP.z)); tint = vec3(1.0, 0.82, 0.64);
    } else { l = 1.2 * rdFit(vRdP, rdN, vec3(0.0, 2.3, 4.6), 1.6) + 0.05; tint = vec3(1.0, 0.82, 0.62); }
    totalEmissiveRadiance += diffuseColor.rgb * tint * l * lamps * rdLamp.x * rdLook.w * cAO;
  }
}
`;
