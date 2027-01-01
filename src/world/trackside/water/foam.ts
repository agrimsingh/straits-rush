// Foam, wakes and reflections drawn inside the kit's decal batch, so they add no draw call or program.

/** Lays a reflection streak from the foot of an object toward the viewer. */
export const FOAM_VERT = /* glsl */ `
if (aMat.x > 15.5) {
  vec2 toCam = cameraPosition.xz - transformed.xz;
  float D = max(length(toCam), 0.01);
  vec2 fw0 = toCam / D, rt = vec2(-fw0.y, fw0.x);
  float H = max(cameraPosition.y - transformed.y, 0.3);
  float len = min(D * aMat.z / (H + aMat.z) * 1.15, min(D * 0.8, 14.0));
  transformed.xz += fw0 * (aMat.y * 0.6 + aUv.y * len) + rt * aUv.x * aMat.y * 1.5;
}`;

export const FOAM_HEAD = /* glsl */ `
// Lacy foam: two scales of noise, thresholded by coverage.
float wfLace(vec2 q, float cover, float far) {
  float n = texture(uMacro, q / 2.2).a * 0.55 + texture(uMacro, q.yx / 0.8 + 0.31).a * 0.45;
  float fine = texture(uGrain, q / 0.9).a - 0.5;
  float lace = smoothstep(0.7 - cover * 0.46, 0.86 - cover * 0.46, n + fine * 0.45 * (1.0 - far));
  return mix(lace * smoothstep(0.0, 0.25, cover) * (0.7 + 0.3 * cover), cover * 0.5, far);
}
`;

const FOAM = /* glsl */ `} else if (k == 16) {
  // Broken reflection of an object the water does not mirror. vExt.x is the taper, vExt.y the glow at night.
  float wob = sin(p.y * 38.0 - uTime * 2.6 + vExt.z * 9.0) * 0.5 + (texture(uMacro, vec2(p.y * 1.7 + uTime * 0.05, vExt.z)).r - 0.5) * 2.0;
  float w = 0.6 * (1.0 - vExt.x * p.y);
  float x = abs(p.x + wob * (0.06 + 0.2 * p.y)) / w;
  float brk = 0.55 + 0.45 * smoothstep(-0.6, 0.8, sin(p.y * 61.0 + uTime * 3.1 + wob * 3.0));
  brk = mix(brk, 0.8, smoothstep(0.01, 0.05, fw));
  float body = (1.0 - smoothstep(0.55, 1.05, x)) * (1.0 - smoothstep(0.35, 1.0, p.y)) * brk * (1.0 - smoothstep(0.8, 1.0, abs(p.x)));
  float glowK = vExt.y * uNight;
  a = body * mix(0.55, 0.65, glowK) * (1.0 - smoothstep(80.0, 160.0, dist));
  em = alb * glowK * 0.8;
  alb = alb * 0.6; retro = 0.0; wear = 1.0; rgh = 1.0;
} else if (k >= 13) {
  float far = smoothstep(0.03, 0.2, fw), foam = 0.0, dark = 0.0;
  vec2 drift = vec2(uTime * 0.12, uTime * 0.07);
  if (k == 13) {
    // Contact foam and shade around a float. h is the half extent of its waterline, vExt.x the reach.
    float reach = vExt.x, rr = min(h.x, h.y) * vExt.y;
    vec2 b = abs(p) - h + rr;
    float e = length(max(b, 0.0)) + min(max(b.x, b.y), 0.0) - rr;
    float u = clamp(e / reach, 0.0, 1.0);
    float n = texture(uMacro, vW.xz / 4.0 + drift * 0.2).r;
    float lap = 0.5 + 0.5 * sin(uTime * 1.7 + vExt.z * 6.28);
    float collar = (1.0 - smoothstep(0.02, 0.16 + 0.3 * n + 0.06 * lap, u)) * (0.65 + 0.6 * n);
    float wave = 0.5 + 0.5 * sin((u * 2.2 - uTime * 0.3 + vExt.z) * 6.2832 + n * 4.0);
    float rings = smoothstep(0.7, 1.0, wave) * sq(1.0 - u) * smoothstep(0.35, 0.65, n);
    foam = max(wfLace(vW.xz + drift, collar, far) * 0.62, rings * 0.14);
    dark = sq(1.0 - u) * 0.7;
    foam *= 1.0 - smoothstep(70.0, 160.0, dist); dark *= 1.0 - smoothstep(50.0, 120.0, dist);
  } else if (k == 14) {
    // Broken froth trailing along a line of floats. h.x is the floats' half width, h.y the reach.
    float u = clamp((abs(p.x) - h.x) / h.y, 0.0, 1.0);
    float n = texture(uMacro, vec2(p.y / 9.0, 0.37 + vExt.z)).r;
    foam = wfLace(vW.xz + drift, (1.0 - smoothstep(0.0, 0.5, u)) * smoothstep(0.35, 0.7, n) * 0.9, far) * 0.42;
    dark = sq(1.0 - u) * 0.4;
    float fade = 1.0 - smoothstep(50.0, 120.0, dist); foam *= fade; dark *= fade;
  } else {
    // Wake. p.x across, p.y aft of the hull centre. h = half beam, half length; vExt.x = wake length, vExt.y = strength.
    float L = vExt.x, t = p.y - h.y, u = clamp(t / L, 0.0, 1.0), ax = abs(p.x);
    vec2 flow = vec2(p.x, p.y - uTime * 2.5);
    // Churned water behind the stern, widening and thinning.
    float cw = h.x * (0.7 + 0.9 * u);
    float churn = (1.0 - smoothstep(cw * 0.15, cw, ax + (texture(uMacro, flow / 3.0).r - 0.5) * cw)) * smoothstep(-0.6, 0.3, t) * pow(1.0 - u, 1.6);
    // Diverging arms from the bow at about the Kelvin angle.
    float fromBow = max(p.y + h.y * 0.8, 0.0);
    float arm = h.x * 0.6 + fromBow * 0.3, aw = 0.18 + fromBow * 0.05;
    float crest = exp(-sq((ax - arm) / aw)) + 0.5 * exp(-sq((ax - arm * 0.78 + 0.3) / aw));
    float feather = 0.65 + 0.35 * sin(fromBow * 3.0 - ax * 4.0 - uTime * 5.0);
    float arms = crest * feather * smoothstep(0.0, 1.0, fromBow) * pow(1.0 - u, 1.3) * 0.8;
    // Bow wave hugging the hull.
    float hullW = h.x * sqrt(clamp((p.y + h.y) / (h.y * 0.9), 0.0, 1.0));
    float side = (1.0 - smoothstep(0.0, 0.5, abs(ax - hullW))) * step(-h.y, p.y) * (1.0 - smoothstep(h.y * 0.6, h.y, p.y));
    float cover = clamp(max(max(churn, arms), side * 0.8), 0.0, 1.0) * vExt.y;
    foam = wfLace(flow * vec2(1.0, 0.6), cover * 1.05, far) * (0.45 + 0.45 * cover);
    foam = max(foam, churn * vExt.y * 0.25);
    dark = (1.0 - smoothstep(0.0, 1.2, length(max(abs(p) - h * vec2(0.8, 0.9), 0.0)))) * 0.4;
    float fade = 1.0 - smoothstep(150.0, 300.0, dist); foam *= fade; dark *= fade;
  }
  foam = clamp(foam, 0.0, 1.0) * mix(1.0, 0.38, uNight);
  a = foam + dark * (1.0 - foam);
  vec3 fc = alb * (foam / max(a, 1e-3));
  // Foam keeps a little of the sky and city light after dark.
  em = fc * mix(0.04, 0.07, uNight);
  alb = fc * mix(1.0, 0.6, uNight); retro = 0.0; wear = 1.0; rgh = 0.9;
`;

const END = '\n}\nalpha = a * wear * vMat.w;';
export const waterDecals = (src: string) => src.replace(END, '\n' + FOAM + '}\nalpha = a * wear * vMat.w;');
