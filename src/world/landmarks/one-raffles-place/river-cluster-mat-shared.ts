// Shared daylight helpers for the river cluster's materials (One Raffles Place
// and the Asian Civilisations Museum). Each landmark's own river-cluster-mat.ts adjusts the
// lit colour of its surfaces in display-linear units. Dusk and night are left alone.

/** Camera x, z, spread and log gain at points along river-run. */
const COMP: [number, number, number, number][] = [
  [-375.0, -537.0, 900.0, 0.000],
  [-364.0, -514.0, 400.0, -0.051],
  [-342.0, -500.0, 400.0, -0.051],
  [-321.0, -487.0, 400.0, -0.020],
  [-299.0, -474.0, 400.0, 0.000],
  [-278.0, -462.0, 150.0, 0.000],
  [-269.0, -457.0, 100.0, -0.030],
  [-264.0, -454.0, 60.0, -0.446],
  [-261.0, -452.0, 60.0, -0.755],
  [-256.0, -449.0, 100.0, -0.916],
  [-247.0, -444.0, 200.0, -0.994],
  [-228.0, -428.0, 600.0, -1.022],
  [-223.0, -400.0, 900.0, -1.139],
  [-247.0, -365.0, 900.0, -1.204],
  [-280.0, -340.0, 900.0, -1.273],
  [-320.0, -311.0, 900.0, -0.916],
  [-342.0, -295.0, 900.0, -0.868],
  [-365.0, -280.0, 900.0, -0.755],
];
const f = (v: number) => v.toFixed(3);
const COMP_GLSL = COMP.map(([x, z, r, g]) => `d = eye.xz - vec2(${f(x)}, ${f(z)}); w = exp(-dot(d, d) / ${f(r)}); sw += w; sg += w * ${f(g)};`).join('\n  ');

export const RC_PARS = /* glsl */`
float rcK = 0.0;
float rcL(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float rcCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  float d = hi - lo;
  vec2 i = floor(s) * d + min(fract(s), d);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float rcIn(float x, float lo, float hi, float w) { return clamp(min(x - lo, hi - x) / max(w, 1e-4) + 0.5, 0.0, 1.0); }
// Weight of the daylight treatment: full in clear daylight, none at dusk, at night or in rain.
float rcDay() {
#ifdef SR_LIT
  if (srBound) return (1.0 - uLmNight) * smoothstep(0.1, 0.35, srSunDir.y) * (1.0 - smoothstep(0.3, 0.8, max(srOvercast, srRain)));
#endif
  return (1.0 - uLmNight);
}
vec3 rcSun() {
#ifdef SR_LIT
  return srSunDir;
#else
  return normalize(vec3(0.67, 0.62, 0.41));
#endif
}
vec3 rcEye() {
#ifdef SR_LIT
  if (srBound) return srMainCam;
#endif
  return cameraPosition;
}
// Display-linear colour to scene radiance and back, matching the kit's bbShow and bbScene.
float rcEx() {
#ifdef SR_LIT
  return srBound ? 1.0 / max(srExposure, 0.5) : 0.6;
#else
  return 0.6;
#endif
}
vec3 rcShow(vec3 c) { vec3 x = pow(max(c, 0.0) / (1.08 * rcEx()), vec3(1.45)); return x / (0.3334 + 0.9927 * x); }
vec3 rcInv(vec3 c) {
  vec3 y = clamp(c, 0.0, 0.97);
  return pow(0.3334 * y / (1.0 - 0.9927 * y), vec3(0.6897)) * 1.08 * rcEx();
}
// The camera's adaptive tone lifts the same radiance on the near stretch of river-run. Returns the gain that undoes it.
float rcComp() {
  vec3 eye = rcEye();
  float sw = 0.02, sg = 0.0, w;
  vec2 d;
  ${COMP_GLSL}
  return exp(sg / sw * (1.0 - smoothstep(30.0, 80.0, eye.y)));
}
`;

/** Opens the lit block: rcD is the lit colour in display-linear units, rcC the result. */
export const RC_HEAD = /* glsl */`
if (rcK > 0.0) {
vec3 rcOld = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;
vec3 rcD = rcShow(rcOld);
vec3 rcC = rcD;
`;

export const RC_TAIL = /* glsl */`
// Carry the change back as a ratio so untouched surfaces keep their exact level.
vec3 rcN = mix(rcD, max(rcC, vec3(0.0)), rcK);
vec3 rcA = rcInv(rcD), rcB = rcInv(rcN);
vec3 rcO = rcOld * min(rcB / max(rcA, vec3(1e-5)), vec3(12.0));
rcO = mix(rcB, rcO, step(vec3(0.004), rcD) * step(rcB, rcA * 12.0));
reflectedLight.directDiffuse = vec3(0.0); reflectedLight.indirectDiffuse = vec3(0.0);
reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0);
totalEmissiveRadiance = rcO;
}
`;
