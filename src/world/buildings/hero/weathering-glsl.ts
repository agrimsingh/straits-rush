// Weathering for heroes with `finish`: streaks, grime and worn edges placed by each face's own edges.

export const WEATHER_PARS = /* glsl */ `
// Vertical run-off. x across, y up, in metres.
float wStreak(vec2 p, float lod) {
  float a = textureLod(hNoise, vec2(p.x / 5.3, p.y / 23.0), lod).g;
  float b = textureLod(hNoise, vec2(p.x / 2.3 + 0.37, p.y / 9.0), lod + 1.0).g;
  return a * 0.6 + b * 0.4;
}
`;

/** Inside the opaque branch, after `ho` is filled. */
export const WEATHER_SURF = /* glsl */ `
if (mi != 22 && mi != 18 && mi != 20 && mi != 19) {
  float wk = fCfg.y * (fWear >= 0.0 ? fWear : 0.55 + wear * 1.5) * (1.0 - indoor * 0.85);
  float lod = max(log2(max(foot, 1e-4) * 40.0), 0.0);
  vec4 w1 = textureLod(hNoise, wp / 7.3, lod), w2 = textureLod(hNoise, wp / 1.37 + 0.21, lod + 2.0);
  float fine = 1.0 - smoothstep(0.01, 0.05, foot);
  bool faced = fSize.x > 0.0;
  float small = min(fSize.x, fSize.y);
  vec2 e2 = min(fAt, fSize - fAt);
  float edge = min(e2.x, e2.y);
  float grime = 0.0, worn = 0.0;
  // each panel ages a little differently
  if (faced && small > 0.25) ho.alb *= 1.0 + (fSeed - 0.5) * 0.1 * min(wk, 1.0);
  if (horiz) {
    float blot = smoothstep(0.5, 0.85, w1.r * 0.65 + w2.b * 0.35);
    grime = blot * (N.y > 0.0 ? 0.55 : 0.25);
    if (faced && small > 0.3) grime += (1.0 - smoothstep(0.0, 0.25 + 0.5 * w1.b, edge)) * 0.5;
  } else {
    float st = wStreak(wp, lod);
    float run = smoothstep(0.5, 0.75, st) * smoothstep(0.25, 0.6, w1.b);
    // small cladding panels share one run-off pattern with the wall they cover
    bool tall = faced && fSize.y > 1.5;
    float drop = tall ? fSize.y - fAt.y : 1.0;
    float len = 0.4 + 2.6 * textureLod(hNoise, vec2(wp.x / 11.0, 0.3), 0.0).r;
    grime = run * (tall ? 0.2 + 0.9 * exp(-drop / len) : 0.8);
    grime += (1.0 - smoothstep(0.0, 0.3 + 0.9 * w1.r, hag)) * (0.5 + 0.5 * w2.a);
    if (tall) grime += (1.0 - smoothstep(0.0, 0.06 + 0.2 * w1.b, fAt.y)) * 0.45;
    grime += smoothstep(0.75, 0.3, vHLight.a) * 0.4 * (0.5 + w2.r);
  }
  if (faced) {
    float chip = w2.a * 0.6 + textureLod(hNoise, wp / 0.41, lod + 3.0).b * 0.4;
    if (small < 0.07) worn = smoothstep(0.45, 0.75, chip) * 0.6; // chamfers and lips catch the knocks
    else if (small > 0.15) worn = (1.0 - smoothstep(0.004, 0.012 + 0.05 * chip * chip, edge)) * smoothstep(0.35, 0.6, chip);
    worn *= fine;
  }
  grime = clamp(grime * wk, 0.0, 0.85) * (1.0 - fMirror * 0.8);
  worn = clamp(worn * wk, 0.0, 1.0) * (1.0 - fMirror);
  vec3 dirt = ho.alb * vec3(0.52, 0.5, 0.45) + vec3(0.012, 0.011, 0.009);
  ho.alb = mix(ho.alb, dirt, grime * 0.8);
  ho.rough = mix(ho.rough, max(ho.rough, 0.85), grime * 0.6);
  bool metalish = (mi >= 8 && mi <= 12);
  vec3 bare = metalish ? mix(ho.alb, vec3(0.42, 0.41, 0.4), 0.55) : min(ho.alb * 1.35 + 0.03, vec3(0.9));
  ho.alb = mix(ho.alb, bare, worn * 0.7);
  ho.rough = mix(ho.rough, metalish ? 0.3 : 0.9, worn * 0.6);
  if (metalish) ho.metal = mix(ho.metal, 0.8, worn * 0.5);
  // handling and weather leave gloss uneven even on well-kept surfaces
  float brk = fGlass3.y * (1.0 - fMirror * 0.7);
  if (brk > 0.0) {
    ho.rough = clamp(ho.rough + brk * ((w1.b - 0.5) * 0.3 + (w2.r - 0.5) * 0.2 + (faced ? (fSeed - 0.5) * 0.15 : 0.0) + 0.05), 0.05, 1.0);
    ho.alb *= 1.0 + brk * ((w1.r - 0.5) * 0.12 + (faced && small > 0.25 ? (fSeed - 0.5) * 0.12 : 0.0));
  }
  // smudges on polished metal
  fSmudge = smoothstep(0.55, 0.9, w1.r * 0.5 + w2.b * 0.5) * min(wk, 1.0);
}
`;

/** Inside the window branch, after `alb` and `emit` exist. */
export const WEATHER_GLASS = /* glsl */ `
if (fSize.x > 0.0) {
  float lod = max(log2(max(pw, 1e-4) * 40.0), 0.0);
  vec2 gpw = vec2(dot(vHWorld, T), vHWorld.y);
  float gk = fGlass2.x * (groundRoom ? 0.5 : 1.0) * (0.6 + 0.8 * hH1(fSeed * 91.0 + 3.0));
  float broad = textureLod(hNoise, gpw / 23.0, lod).r;
  float st = wStreak(gpw + fSeed * 7.0, lod);
  float sill = 1.0 - smoothstep(0.0, 0.08 + 0.25 * st, fAt.y);
  float rim = 1.0 - smoothstep(0.0, 0.1, min(fAt.x, fSize.x - fAt.x));
  float drip = smoothstep(0.55, 0.85, st) * exp(-(fSize.y - fAt.y) / (0.3 + 0.9 * broad));
  fDirt = clamp((sill * 0.8 + rim * 0.35 + drip * 0.5 + smoothstep(0.4, 0.9, broad) * 0.35) * gk, 0.0, 1.0);
  alb = mix(alb, vec3(0.16, 0.155, 0.145), fDirt * 0.35);
  emit *= 1.0 - fDirt * 0.4;
}
`;
