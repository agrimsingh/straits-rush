// Further patterns in the range of the built-feature shader, and the dimming of lit chevrons in shade.

const B = 384;
export const D2 = { poly: B + 13, chequer: B + 15, start: B + 16, mat: B + 17, lamp: B + 19, cushion: B + 21, chase: B + 22 } as const;

export const MORE_HEAD = /* glsl */ `uniform float sdDim; float sdLit = 0.0;\n`;

export const MORE_BODY = /* glsl */ `} else if (id == 13) {
    // Moulded polyethylene. ex is the water level, par: 1 grip studs on top, 2 moulded grooves.
    float lum = dot(alb, vec3(0.333));
    alb = mix(alb, vec3(lum) * 1.08 + 0.01, 0.12 + 0.15 * M1.r) * (0.9 + 0.18 * M2.a) * (1.0 + grain * 0.18);
    if (par > 1.5) {
      float c = sdC(uv.x, 0.24), gr = sdL(c, 0.025, fa.x) * side;
      alb *= 1.0 - 0.3 * gr; bmp.x += sign(c) * gr * 1.2; ao *= 1.0 - 0.3 * gr;
      float sc = dist < 60.0 ? tsScuff(uv, 3.0, 0.45, 0.25, 0.05, 0.5, seed + 1.0) * side : 0.0;
      alb = mix(alb, vec3(0.04), sc * 0.55);
      alb *= mix(vec3(0.7, 0.66, 0.6), vec3(1.0), mix(1.0, smoothstep(0.0, 0.2 + 0.15 * M1.a, uv.y), side));
    } else if (par > 0.5) {
      vec2 c = fract(uv / 0.08) - 0.5; float k = (1.0 - smoothstep(0.012, 0.035, fp)) * (1.0 - side);
      float st = 1.0 - smoothstep(0.2, 0.32, length(c));
      alb *= mix(1.0, 0.88 + 0.25 * st, k); bmp += c * st * 2.0 * k;
    }
    float h = vW.y - ex + (M2.a - 0.5) * 0.12;
    float wet = 1.0 - smoothstep(0.05, 0.3, h), alg = 1.0 - smoothstep(0.0, 0.16, h);
    alb = mix(alb, vec3(0.07, 0.075, 0.04), alg * 0.65) * mix(1.0, 0.7, wet);
    rgh = mix(clamp(rgh + (M2.a - 0.5) * 0.2, 0.35, 0.9), 0.3, wet);
    bmp += (M2.rg - 0.5) * 0.25; sdSpec = 0.8;
  } else if (id == 15) {
    // Chequered cloth; par is the square size.
    float q = par > 0.02 ? par : 0.25;
    vec2 c = uv / q, w = fa / q + 1e-3;
    vec2 i2 = 2.0 * (abs(fract((c - 0.5 * w) * 0.5) - 0.5) - abs(fract((c + 0.5 * w) * 0.5) - 0.5)) / w;
    float ch = 0.5 - 0.5 * i2.x * i2.y;
    alb = mix(vec3(0.025), alb, ch) * (0.88 + 0.18 * M1.r);
    bmp = (M2.rg - 0.5) * 0.4; rgh = 0.7; fill = 1.1;
  } else if (id == 16) {
    // Start lamp lens. uv -1..1, ex the lamp's place in the row, par its strength.
    float r = length(uv), on = ex > 8.0 ? 0.0 : uStart < -0.5 ? 1.0 : step(ex + 0.5, uStart);
    vec3 c = uStart < -0.5 ? vec3(0.1, 1.0, 0.3) : vec3(1.0, 0.04, 0.015);
    vec2 cell = fract(uv * 4.0) - 0.5;
    float dots = mix(0.75, 1.0 - smoothstep(0.25, 0.5, length(cell)), close);
    float disc = 1.0 - smoothstep(0.92, 1.0, r);
    alb = mix(vec3(0.015), mix(vec3(0.16, 0.02, 0.015), c * 0.5, on) * (0.6 + 0.6 * dots), disc);
    em = c * par * on * disc * (0.7 + 0.5 * dots) * (1.1 - 0.4 * r);
    rgh = 0.25; form = 0.0; sdSpec = 1.2;
  } else if (id == 17) {
    // Floating mat of linked modules. uv = (across from the centre, along), sz = (half width, length), ex = cue.
    float hw = sz.x, L = sz.y;
    vec2 n = max(vec2(1.0), floor(vec2(hw * 2.0, L) / vec2(0.75, 0.75) + 0.5)), cs = vec2(hw * 2.0, L) / n;
    vec2 q = (uv + vec2(hw, 0.0)) / cs, ci = floor(q), f = q - ci, d2 = min(f, 1.0 - f) * cs;
    float ph = tsH2(ci + seed), e = min(d2.x, d2.y);
    float gap = max(sdL(d2.x, 0.018, fa.x), sdL(d2.y, 0.018, fa.y));
    vec2 c = fract(uv / 0.1) - 0.5; float k = 1.0 - smoothstep(0.015, 0.04, fp), st = 1.0 - smoothstep(0.2, 0.32, length(c));
    alb *= (0.86 + 0.26 * ph) * mix(1.0, 0.88 + 0.3 * st, k) * (0.9 + 0.2 * M1.r);
    float tone = (0.9 + 0.15 * ph) * mix(1.0, 0.9 + 0.2 * st, k);
    float cw = min(hw - 0.6, 2.0), th = 0.6, rise = cw * 0.6, span = max(L - 1.2 - rise - th, 0.0);
    float cnt = max(1.0, floor(span / 2.0 + 0.5) + 1.0), pitch = cnt > 1.0 ? span / (cnt - 1.0) : 99.0;
    float cy0 = uv.y - 0.6 - rise - th * 0.5 + abs(uv.x) * 0.6, ci0 = clamp(floor(cy0 / pitch + 0.5), 0.0, cnt - 1.0);
    float chev = sdL(cy0 - ci0 * pitch, th * 0.5, fa.y + fa.x * 0.5) * clamp((cw - abs(uv.x)) / fa.x + 0.5, 0.0, 1.0);
    vec3 cue = sdCalm(sdCue(ex, uBoost), 0.3);
    float wear = smoothstep(0.6, 0.9, M2.a * 0.8 + grain * 0.5) * 0.5;
    alb = mix(alb, cue * tone * 0.9, chev * (1.0 - wear * 0.4));
    em = cue * chev * mix(0.4, 0.3, uNight) * (1.0 - gap) * (1.0 - wear * 0.5) * calm;
    sdLit = 1.0;
    float wet = smoothstep(0.35, 0.7, M1.a * 0.6 + M2.r * 0.6);
    alb *= (1.0 - 0.8 * gap) * mix(1.0, 0.75, wet) * mix(0.8, 1.0, smoothstep(0.0, 0.08, e));
    ao *= 1.0 - 0.6 * gap;
    bmp = c * st * 1.8 * k + (1.0 - smoothstep(vec2(0.0), vec2(0.05), d2)) * sign(f - 0.5) * 1.0 * mid + (vec2(ph, fract(ph * 7.0)) - 0.5) * 0.12;
    rgh = mix(0.6, 0.28, wet); sdSpec = 0.8; form = 0.5;
  } else if (id == 19) {
    // Lamp lens. par is its strength; ex > 0.5 blinks, ex < -0.5 stays on by day.
    float on = ex < -0.5 ? 1.0 : uNight;
    if (ex > 0.5) on = (0.25 + 0.75 * smoothstep(0.3, 0.5, fract(uTime * 1.1 + seed))) * mix(0.7, 1.0, uNight);
    alb = vColor.rgb * 0.55 * (0.9 + 0.2 * M2.a);
    em = vColor.rgb * par * on * (ex < -0.5 ? mix(0.6, 1.0, uNight) : 1.0);
    rgh = 0.3; form = 0.3;
  } else if (id == 21) {
    // Padded impact cushion with stitched seams; par is the panel length.
    float p = par > 0.05 ? par : 1.0, c = sdE(uv.x, p), seam = sdL(c, 0.012, fa.x);
    float bulge = (fract(uv.x / p) - 0.5) * 2.0;
    alb *= (0.88 + 0.2 * M1.r) * (1.0 - 0.5 * seam) * (1.0 + grain * 0.2);
    float sc = dist < 50.0 ? tsScuff(uv, 2.5, 0.5, 0.3, 0.06, 0.5, seed + 5.0) : 0.0;
    alb = mix(alb, vec3(0.04), sc * 0.5);
    bmp = vec2(bulge * 0.5 * mid, 0.0) + (M2.rg - 0.5) * 0.5; ao *= 1.0 - 0.4 * seam;
    rgh = 0.6; sdSpec = 0.7;
  } else if (id == 22) {
    // Chevrons climbing along +u on a dark field. par is the glow.
    float p = max(sz.y, 0.3) * 0.9, ay = abs(uv.y - sz.y * 0.5);
    float a = sdL(sdC(uv.x + ay * 0.9, p), p * 0.2, fp) * clamp((sz.y * 0.42 - ay) / fp + 0.5, 0.0, 1.0);
    float run = 0.75 + 0.35 * sq(0.5 + 0.5 * sin(uv.x * 2.5 - uTime * 6.0));
    vec3 c = sdCalm(vColor.rgb, 0.35);
    alb = mix(vec3(0.03), c * 0.7, a) * (0.9 + 0.15 * M1.r);
    retro = 0.4 * a; em = c * a * par * run * mix(0.3, 0.9, uNight) * calm; sdLit = 1.0;
  `;

/** Runs once the light on the fragment is known. */
export const MORE_AFTER = /* glsl */ `
#if defined(SR_LIT) && defined(SR_OPEN_SUN)
if (sdDim > 0.0 && sdLit > 0.0 && uNight < 0.95) {
  float sdDay = sdDim * sdLit * (1.0 - uNight) * smoothstep(0.03, 0.2, srSunDir.y);
  float sdSh = sdDay > 0.0 ? smoothstep(0.15, 0.7, 1.0 - srOpenSun(vW, 2.8)) * sdDay : 0.0;
  totalEmissiveRadiance *= 1.0 - 0.78 * sdSh;
  reflectedLight.indirectDiffuse *= 1.0 - 0.3 * sdSh;
  reflectedLight.indirectSpecular *= 1.0 - 0.4 * sdSh;
}
#endif
`;
