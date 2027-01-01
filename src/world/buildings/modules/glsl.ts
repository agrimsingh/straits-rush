// Shading for baked modules. Sky visibility, bounce and night fill follow render/glsl.ts so modules sit in the same light as kit walls.

export const VERT_PARS = /* glsl */ `
attribute float mdH; attribute float mdF; attribute vec4 mdTint; attribute vec4 mdAux;
varying vec4 vMdTint; varying vec4 vMdAux; varying vec3 vMdW; varying vec4 vMdN; varying vec2 vMdF;
`;
export const VERT_MAIN = /* glsl */ `
vMdTint = vec4(mdTint.rgb * mdTint.rgb * 2.0, mdTint.a * 2.0); vMdAux = mdAux;
vMdW = (modelMatrix * vec4(transformed, 1.0)).xyz;
vMdN = vec4(normalize(mat3(modelMatrix) * objectNormal), mdH);
vMdF = vec2(cos(mdF * 3.14159), sin(mdF * 3.14159));
`;
export const FRAG_PARS = /* glsl */ `
uniform sampler2D mdLight; uniform sampler2D mdAmb;
uniform vec4 mdEnv; uniform vec3 mdSun; uniform vec4 mdGain; uniform vec2 mdScale;
varying vec4 vMdTint; varying vec4 vMdAux; varying vec3 vMdW; varying vec4 vMdN; varying vec2 vMdF;
float mdForm; float mdAo; float mdSky; float mdOpen; float mdShade; float mdDusk;
float mdLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float mdCity(vec2 xz) {
  vec2 q = (xz - vec2(-180.0, 120.0)) * vec2(1.0 / 750.0, 1.0 / 900.0);
  vec2 m = (xz - vec2(550.0, -1050.0)) * vec2(1.0 / 600.0, 1.0 / 450.0);
  return max(clamp(1.8 - dot(q, q) * 0.8, 0.0, 1.0), 0.7 * clamp(1.4 - dot(m, m) * 0.7, 0.0, 1.0));
}
vec3 mdWarm(float t) { return t < 0.5 ? mix(vec3(0.86, 0.98, 1.22), vec3(1.0), t * 2.0) : mix(vec3(1.0), vec3(1.18, 0.9, 0.62), t * 2.0 - 1.0); }
`;
export const FRAG_MAIN = /* glsl */ `
{
  vec3 N = normalize(vMdN.xyz);
  float hag = vMdN.w, night = mdEnv.x, dist = length(cameraPosition - vMdW);
  float inside = step(0.5, vMdAux.w), shelter = clamp((vMdAux.w - inside * 0.502) * 2.0, 0.0, 1.0);
  float r = texture2D(normalMap, vMapUv).z;
  vec3 amb = texture2D(mdAmb, vMapUv).rgb;
  vec3 tint = mix(vec3(1.0), vMdTint.rgb * mdScale.y, amb.b);
  vec3 alb = min(diffuseColor.rgb * tint * mdGain.w, vec3(0.95));
  mdAo = mix(0.3, 1.0, amb.r);
  // form stays readable in shade: tops catch sky, undersides fall off, and the two sides of a reveal differ
  vec2 F = normalize(vMdF + 1e-5); float lat = dot(N.xz, vec2(-F.y, F.x));
  mdForm = 1.0 + 0.16 * N.y + 0.14 * lat - 0.08 * (1.0 - abs(dot(N.xz, F))) * (1.0 - abs(N.y));
  mdOpen = mix(mdGain.z, 1.0, amb.g);
  // under an arcade the light falls off toward the ceiling
  mdShade = 1.0 - shelter * mix(0.4, 0.62, smoothstep(0.5, 4.5, hag)) * (1.0 - 0.5 * inside);
  // pale finishes are held down from dusk on, so they sit in the scene
  mdDusk = smoothstep(0.05, 0.5, night) * smoothstep(0.12, 0.6, mdLum(alb));
  float dens = mdCity(vMdW.xz), ct = clamp(hag / mix(25.0, 100.0, dens), 0.0, 1.0);
  mdSky = mix(mix(0.76, mix(0.58, 0.34, smoothstep(80.0, 400.0, dist)), dens), 1.0, ct * (1.6 - 0.6 * ct));
  if (N.y > 0.7) mdSky = mix(mdSky, 1.0, 0.5);
  else mdAo *= mix(0.8, 1.0, smoothstep(-0.2, 2.5, hag));
  float bakeC = 0.0;
#if defined(SR_BAKE_API) && defined(SR_LIT)
  bakeC = srBakeCover(vMdW);
  mdSky = mix(mdSky, 1.0, bakeC);
#endif
  float on = smoothstep(0.15, 0.6, night);
  float keep = max(on * mdGain.x, max(vMdAux.y, inside * 0.3) * mdGain.y);
  vec3 e = vec3(0.0);
  if (keep > 0.0 && vMdTint.a > 0.0) {
    vec3 L = texture2D(mdLight, vMapUv).rgb; L *= L * mdScale.x;
    e = L * tint * mdWarm(vMdAux.z) * vMdTint.a;
    // broad washes roll off early; the fittings themselves stay crisp
    float pk = max(max(e.r, e.g), e.b);
    if (vMdAux.y < 0.05) e *= mdForm * mix(0.6, 1.0, mdAo) / (1.0 + pk * mix(5.0, 3.5, inside)); else e *= 1.0 / (1.0 + pk * 0.3);
    e *= keep * mdEnv.z;
  }
  if (night > 0.5 && abs(N.y) < 0.5) e += alb * vec3(0.95, 0.9, 0.86) * 0.03 * exp(-max(hag, 0.0) / 12.0) * smoothstep(0.5, 1.0, night) * (1.0 - bakeC) * mdShade * mdForm * mdAo;
  totalEmissiveRadiance = e;
  diffuseColor.rgb = alb * mix(0.75, 1.0, mdAo);
  roughnessFactor = max(r, 0.08); metalnessFactor = vMdAux.x;
#ifdef SR_LIT
  srWetMask = 1.0 - shelter; srPorosity = vMdAux.x > 0.3 ? 0.1 : 0.6; srPuddleMask = 0.3;
  srSkyVis = mdSky * mdOpen;
#ifdef SR_BAKE_API
  srAO = mdAo;
#endif
#endif
}
`;
export const FRAG_POST = /* glsl */ `
{
#if !(defined(SR_BAKE_API) && defined(SR_LIT))
  reflectedLight.indirectDiffuse *= mdAo;
  reflectedLight.indirectSpecular *= mdAo;
#endif
#ifndef SR_LIT
  reflectedLight.indirectDiffuse *= mdSky * mdOpen;
#endif
  reflectedLight.directDiffuse *= mix(1.0, mdSky, 0.5) * mix(0.75, 1.0, mdAo) * mix(1.0, mdShade, 0.6);
  reflectedLight.indirectDiffuse *= mdShade * mdForm; reflectedLight.indirectSpecular *= mdShade;
  if (mdEnv.x < 0.9) {
    float up = clamp(0.4 - normalize(vMdN.xyz).y * 0.6, 0.0, 1.0);
#ifdef SR_LIT
    vec3 sc = srLightColor * srLightIntensity * 0.318;
#else
    vec3 sc = vec3(1.15, 1.06, 0.94);
#endif
    vec3 bounce = mix(vec3(mdLum(sc)), sc, 0.6) * max(mdSun.y, 0.0) * 0.05 * up * (1.0 - mdEnv.x);
#if defined(SR_BAKE_API) && defined(SR_LIT)
    bounce *= 1.0 - srBakeCover(vMdW);
#endif
    reflectedLight.indirectDiffuse += material.diffuseContribution * bounce * mdAo * mdAo * mdShade;
  }
  float dk = 1.0 - 0.5 * mdDusk;
  reflectedLight.indirectDiffuse *= dk; reflectedLight.indirectSpecular *= dk;
  vec3 dd = reflectedLight.directDiffuse * dk;
  reflectedLight.directDiffuse = dd / (1.0 + mdLum(dd) * 2.5 * mdDusk);
  vec3 dsp = reflectedLight.directSpecular * (1.0 - mdEnv.x * 0.8);
  reflectedLight.directSpecular = dsp / (1.0 + max(max(dsp.r, dsp.g), dsp.b) * 0.2);
}
`;
export const GLASS_OUT = /* glsl */ `
{
  float fr = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
  float a = mix(0.16, 0.6, fr * fr * fr);
  outgoingLight = min(reflectedLight.indirectSpecular / a, vec3(4.0)) + reflectedLight.indirectDiffuse + reflectedLight.directDiffuse * 0.3;
  diffuseColor.a = a;
}
`;
