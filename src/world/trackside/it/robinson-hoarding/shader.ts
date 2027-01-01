// Surfaces of the calmer Robinson Road wall ride, inside the stunt patterns. Code 279 is the last one `wallfix` reserved.

export const CALM_CODE = 279;
/** Kinds carried in vMat.w. */
export const KIND = { road: 0, roadChev: 1, clad: 2, hoard: 3, hoardCued: 4 } as const;

const BODY = /* glsl */ `} else if (id == 23) {
    // Calm Robinson frontage.
    float x = uv.x, y = uv.y;
    float wearN = smoothstep(0.5, 0.9, M2.a * 0.7 + M1.r * 0.4 + grain * 0.4);
    float runs = smoothstep(0.45, 0.9, textureGrad(uMacro, vec2(wq.x / 3.0, wq.y / 14.0), dx / 6.0, dy / 6.0).g);
    if (par < 1.5) {
      // Asphalt laid over the ramp. uv = (across from the centre, + toward the open side; along), sz = (half width, length).
      float hw = sz.x, L = sz.y, ax = abs(x);
      SnS s = snGrit(wq * 1.6, dx * 1.6, dy * 1.6);
      float tone = dot(s.rel, vec3(0.333));
      alb *= mix(1.0, tone, 0.45) * (0.95 + 0.1 * M1.r) * (0.97 + 0.06 * M2.g) * (1.0 + grain * 0.5 * close);
      vec2 tsz = vec2(1.9, 8.0);
      float ty = snTyre(vec2((x + 0.2) / tsz.x + 0.5, y / tsz.y + 0.02), dx / tsz, dy / tsz);
      // A solid line on the open side and a broken bar across the lip.
      float line = snL(hw - 0.25 - x, 0.1, fa.x) * snIn(y, 0.3, L - 0.2, fa.y);
      float lip = snIn(y, L - 0.55, L - 0.2, fa.y) * step(ax, hw - 0.15) * snIn(fract(x / 1.0 + 0.25), 0.0, 0.6, fa.x);
      float cue;
      if (par < 0.5) {
        // One lane arrow behind a row of hump triangles.
        float ay = (y - 2.3) / 3.6;
        float head = clamp((0.75 * (1.0 - ay) / 0.42 - ax) / fa.x + 0.5, 0.0, 1.0) * snIn(ay, 0.58, 1.0, fa.y / 3.6);
        float shaft = snL(x, 0.2, fa.x) * snIn(ay, 0.0, 0.6, fa.y / 3.6);
        float tx = abs(fract(x / 1.0 + 0.5) - 0.5), tyy = (y - 0.6) / 1.2;
        float teeth = clamp((0.36 * (1.0 - tyy) - tx) / fa.x + 0.5, 0.0, 1.0) * snIn(tyy, 0.0, 1.0, fa.y / 1.2) * step(ax, 2.0);
        cue = max(max(head, shaft), teeth);
      } else {
        float cy0 = y - 2.6 + ax * 0.7, ci0 = clamp(floor(cy0 / 2.2 + 0.5), 0.0, 1.0);
        cue = snL(cy0 - ci0 * 2.2, 0.2, fa.y + fa.x * 0.5) * clamp((1.25 - ax) / fa.x + 0.5, 0.0, 1.0);
      }
      float worn = (1.0 - 0.35 * wearN) * (1.0 - 0.4 * ty), paint = max(cue, line) * worn;
      alb = mix(alb, vec3(0.62, 0.62, 0.6) * mix(1.0, tone, 0.3), paint * 0.9);
      alb = mix(alb, vec3(0.6, 0.4, 0.07) * mix(1.0, tone, 0.3), lip * worn * 0.9);
      retro = max(paint, lip) * 0.35;
      alb = mix(alb, vec3(0.025), ty * 0.3);
      bmp = s.n * 0.3; rgh = 0.9; snSpec = 0.3; form = 0.5; fillK = 0.55;
    } else if (par < 2.5) {
      // Trapezoidal profiled cladding. uv = (along, up), sz = (rib pitch, sheet height).
      float p = sz.x, f = fract(x / p), k = exp(-3.5 * (fa.x / p) * (fa.x / p));
      float ci = floor(x / (p * 4.0)), h = tsH2(vec2(ci, seed));
      SnS s = snMetal(uv + h * 5.0, dx, dy);
      // Each pitch: a wide pan, a sloping web, a narrow crown and the web back down.
      float w1 = snIn(f, 0.5, 0.64, fa.x / p), crown = snIn(f, 0.64, 0.8, fa.x / p), w2 = snIn(f, 0.8, 0.94, fa.x / p);
      float prof = 0.97 + 0.22 * w1 + 0.1 * crown - 0.42 * w2 - 0.15 * (1.0 - smoothstep(0.0, 0.15, f));
      float j = snL(snE(x, p * 4.0), 0.01, fa.x);
      float tone = mix(1.0, dot(s.rel, vec3(0.333)), 0.3) * (0.94 + 0.1 * h) * (0.9 + 0.2 * M1.r) * mix(1.0, prof, k);
      tone *= (1.0 - 0.3 * j) * (1.0 - 0.12 * runs * smoothstep(sz.y * 0.2, sz.y, y));
      alb *= tone;
      // Fixing screws in rows.
      vec2 sq = vec2((f - 0.3) * p, (fract(y / 1.2 + 0.5) - 0.5) * 1.2);
      alb *= 1.0 - 0.4 * (1.0 - smoothstep(0.008, 0.016, length(sq))) * close;
      ao *= mix(1.0, 1.0 - 0.15 * w2, k);
      bmp = vec2((w1 - w2) * 0.9 * k, 0.0) + s.n * 0.25;
      rgh = clamp(rgh + s.r * 0.5, 0.6, 0.95); snSpec = 0.4; form = 0.6;
    } else {
      // Plain painted hoarding. uv = (along, up), sz = (sheet width, height).
      float sw = sz.x, ci = floor(x / sw), f = x / sw - ci, h = tsH2(vec2(ci, seed));
      SnS s = snMetal(uv + h * 5.0, dx, dy);
      float e = min(f, 1.0 - f) * sw, j = snL(e, 0.007, fa.x);
      float tone = mix(1.0, dot(s.rel, vec3(0.333)), 0.35) * (0.96 + 0.07 * h) * (0.93 + 0.14 * M1.r);
      alb *= tone * (1.0 - 0.4 * j) * (1.0 - 0.1 * runs);
      alb *= mix(vec3(0.72, 0.71, 0.69), vec3(1.0), smoothstep(0.0, 0.35 + 0.4 * M1.a, y));
      float scuff = smoothstep(0.62, 0.9, textureGrad(uMacro, vec2(wq.x / 9.0, wq.y / 1.2), dx / 4.0, dy / 4.0).a) * (1.0 - smoothstep(0.3, 1.0, y));
      alb *= 1.0 - 0.2 * scuff;
      if (par > 3.5) {
        // One small grey chevron every fourth sheet.
        float sp = sw * 4.0, ca = abs(y - sz.y * 0.55), cd = (fract(x / sp) - 0.5) * sp - 0.3 + ca * 1.5, fc = fa.x + fa.y * 1.5;
        float chev = snL(cd, 0.2, fc) * clamp((0.42 - ca) / fa.y + 0.5, 0.0, 1.0);
        alb = mix(alb, vec3(0.04, 0.043, 0.048) * tone, chev * (0.92 - 0.15 * wearN));
      }
      ao *= 1.0 - 0.3 * j;
      bmp = s.n * 0.35 + vec2((1.0 - smoothstep(0.0, 0.03, e)) * sign(f - 0.5) * 0.7 * mid1 + (h - 0.5) * 0.08, (M2.g - 0.5) * 0.2);
      rgh = clamp(rgh + s.r * 0.5, 0.5, 0.9); snSpec = 0.55; form = 0.6;
    }
`;

/** Inserts these surfaces into a shader that already carries the stunt patterns. */
export function calmShader(src: string): string {
  const at = '} else {\n    // Chevron board with arrows along +u.';
  return src.includes('// Calm Robinson frontage.') ? src : src.replace(at, () => BODY + '  ' + at);
}
