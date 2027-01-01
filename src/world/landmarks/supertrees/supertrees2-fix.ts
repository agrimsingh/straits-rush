// Keeps the Supertree canopies from washing out white at night. Measured on night and dusk photographs from 2022 to
// 2025: the core holds its show colour over most of its face and pales only toward a small centre, steel crossing in
// front of it stays dark and tinted, the lattice beside it keeps its colour, and trunk light gathers low. Runs inside
// and after SL_CODE, at night only.

export const FX_PARS = /* glsl */`
// Display-linear colour in and out of the shoulder of sfScene.
vec3 fxShow(vec3 c) { vec3 y = max(c, 0.0); return mix(y * 0.95, 0.57 + 0.25 * (1.0 - exp(-(y - 0.6) / 0.4)), step(0.6, y)); }
vec3 fxBack(vec3 d) { d = clamp(d, 0.0, 0.815); return mix(d / 0.95, 0.6 - 0.4 * log(max(1.0 - (d - 0.57) / 0.25, 0.02)), step(0.57, d)); }
// Rolls the brightest channel off under a ceiling and scales the others with it, so the hue holds.
vec3 fxHold(vec3 c, float top) {
  float m = max(max(c.r, c.g), c.b), knee = top * 0.7;
  if (m <= knee) return c;
  float r = top - knee;
  return c * ((knee + r * (1.0 - exp(-(m - knee) / r))) / m);
}
// Hue at unit peak, lifted for deep hues so that every show colour reads about equally bright.
vec3 fxHue(vec3 c, float s) {
  c = max(c, 0.0) / max(max(max(c.r, c.g), c.b), 1e-3);
  c = max(mix(vec3(dot(c, ST_LUM)), c, s), 0.0);
  return c * clamp(pow(0.5 / max(dot(c, ST_LUM), 0.1), 0.5), 0.8, 1.3);
}
`;

/** Reach of the light through the lattice, in SL_CODE. */
export const FX_REACH = 'fall *= 0.95;';

/** Inside the lattice branch of SL_CODE: which members cross in front of the core. */
export const FX_FRONT = /* glsl */`
      float fxIn = inFront;
      if (!obs) {
        float fcr = G.w, fub = 0.0, fxf = 0.0;
        for (int i = 0; i < 3; i++) {
          float zc = sqrt(max(fcr * fcr - sx * sx, 0.0));
          float f = (dist - zc) / max(dist - toward, 1.0);
          fxf = abs(sx) * f; fub = (camY + (y - camY) * f - rb.y) / H; fcr = slConeR(G, fub) + 0.3;
        }
        fxIn = step(-0.2, toward) * (1.0 - smoothstep(0.97, 1.06, fxf / fcr)) * smoothstep(-0.05, 0.1, fub) * (1.0 - smoothstep(1.04, 1.1, fub));
        fxIn = max(fxIn, inFront);
      }
`;

/** Inside the lattice branch of SL_CODE, before the trim. */
export const FX_TRIM = /* glsl */`
        trim = mix(0.15 * smoothstep(0.0, 0.6, o), 0.45 + 0.15 * smoothstep(0.06, 0.2, px), fxIn) * (1.0 - smoothstep(0.25, 0.5, px));
`;

/** End of the lattice branch of SL_CODE. */
export const FX_LATTICE = /* glsl */`
      {
        float open = k / mix(1.0, 0.3, inFront);
        float fk = open * mix(1.2, silver ? 1.15 : 1.05, smoothstep(0.0, 0.8, inner));
        vec3 fc;
        if (silver) fc = mix(A, vec3(0.6), 0.15 * (1.0 - inner));
        else {
          vec3 ft = mix(vec3(2.3, 0.4, 1.05), nA, clamp(0.35 + 0.3 * inner + 0.4 * live + 0.3 * slCool, 0.0, 1.0));
          fc = mix(vec3(1.0), ft, 0.9);
          fc = mix(fc, vec3(1.0, 0.97, 1.0), 0.15 * inner * inner * (1.0 - 0.5 * live));
          if (lmU0.y > 1.5) fc = mix(fc, vec3(1.0, 0.95, 1.0), 0.4) * 0.5;
          else if (lmU0.y > 0.5) fc = mix(fc, vec3(1.0, 0.95, 1.0), 0.6) * 0.6;
        }
        fc = fxHold(fc * fk * w * 0.95, 0.5);
        // Members grazing the flanks of the core take less light, so the edge of the glow stays clean.
        if (!obs) fc *= mix(0.75, 1.0, max(smoothstep(0.0, 0.25, o), 1.0 - smoothstep(-0.3, 0.3, toward / max(rad, 0.1))));
        // Across the core the steel shows its own paint, darker than the panels behind.
        vec3 paint = silver ? sfNorm(A) : mix(nA, vec3(2.4, 0.35, 0.85), 0.85 * (1.0 - 0.5 * live));
        float sk = mix(0.03, 0.12, smoothstep(0.05, 0.25, px)) * (0.6 + 0.8 * seed) * (silver ? 0.7 : 1.0);
        fc = mix(fc, paint * sk * rnd, fxIn);
        if (role == 26) fc = fc * 0.9 + nB * 0.05 * (0.1 + 0.6 * live) * step(0.3, pr);
        e = fxBack(fc);
        rbBoost = 1.0;
      }
`;

/** End of the core branch of SL_CODE. fxPre is the emission of the panels before SL_CODE. */
export const FX_CORE = /* glsl */`
      {
        float u = clamp((y - rb.y) / H, 0.0, 1.0);
        float farC = smoothstep(0.08, 0.3, px);
        // Distance from the middle of the glow: partly round, partly following the funnel.
        float domeR = length(vec2(xb / (G.w * 0.95), (cv - 0.58) / 0.65));
        float side = clamp(xb / max(rad, 0.5), 0.0, 1.2);
        float funR = length(vec2(side * 0.95, (u - 0.62) / 0.775));
        float cr = mix(domeR, funR, 0.6);
        float body = 1.0 - smoothstep(0.3, 1.25, cr);
        // Each bay between ribs carries its own beam, brightest up its middle.
        float bay = ang / 6.2832 * rb.w + lmU0.z;
        float mid = 1.0 - abs(fract(bay) - 0.5) * 2.0;
        float res = 1.0 - smoothstep(0.15, 0.5, px * rb.w / (6.2832 * rad));
        float vary = lmH(vec2(mod(floor(bay), rb.w), id * 1.3)) - 0.5;
        float beams = mix(1.0, 0.7 + 0.45 * smoothstep(0.0, 0.9, mid) + 0.3 * vary, res);
        float fdet = mix(1.0, clamp(dot(fxPre, ST_LUM) / 0.75, 0.5, 1.3), 0.6 * (1.0 - 0.7 * smoothstep(0.9, 1.0, u)));
        float spread = 1.0 + 0.15 * clamp((slT.x - 0.95) * 3.0, -0.6, 0.4);
        float hs = 0.64 * (big ? 0.9 : 1.0) + 0.15 * farC;
        float hot = 1.0 - smoothstep(hs * 0.2, hs * 1.2, cr * mix(1.0, 1.15 - 0.3 * mid - 0.5 * vary, res));
        // The lip keeps the show colour.
        hot *= 1.0 - 0.5 * smoothstep(0.8, 1.0, u) * (1.0 - 0.6 * farC);
        float fk = mix(0.48, 1.0, body) * mix(0.5, 1.0, smoothstep(0.0, 0.4, u)) * fdet * beams * breathe * spread * mix(1.0, 1.2, farC);
        vec3 hue = silver ? fxHue(mix(A, vec3(0.35, 0.5, 1.0), id > 16.5 ? 0.4 : 0.0), 1.4) : fxHue(A, 1.2);
        float pale = clamp(0.1 + 0.8 * hot * (1.0 - 0.35 * live) * (1.0 - 0.3 * slCool) * clamp(1.0 + 2.0 * (spread - 1.0), 0.7, 1.1), 0.0, 0.92);
        if (silver) {
          // Silver Garden holds a full wash of one colour, with a gentler lift toward the middle.
          float sb = 1.0 - smoothstep(0.15, 1.1, cr);
          pale = clamp(0.3 * (0.25 + 1.2 * hot), 0.0, 1.0);
          fk = mix(0.4, 1.0, sb) * mix(0.6, 1.0, smoothstep(0.0, 0.4, u)) * fdet * beams * breathe;
        }
        vec3 fc = mix(hue, vec3(1.0, 0.98, 1.0), pale) * fk;
        // Keep the hue through the shoulder, letting only the centre run toward white.
        fc = mix(fxHold(fc, 0.8), fxShow(fc * 1.2), hot * (silver ? 0.4 : 0.7));
        if (lmU0.y > 0.0) fc *= mix(0.65, 1.0, smoothstep(lmU0.y, lmU0.y + 0.08, mid));
        e = fxBack(fc);
        rbBoost = 1.0 + 0.2 * hot;
      }
`;

/** After SL_CODE, for the ribs, the observatory, the lamps and the trunks. */
export const FX_REST = /* glsl */`
  if (night) {
    if (role == 23 && !silver) {
      if (uLmNight > 0.35 && vLmUv.x > 2990.0 && abs(vLmUv.x - 3000.0) > 1.0 - 0.45 * (1.0 - smoothstep(0.2, 0.45, px))) discard;
      float l = dot(e, ST_LUM);
      e = fxBack(mix(mix(vec3(2.2, 0.4, 0.9), nA, 0.3) * l, e, 0.8) * 0.4);
    } else if (role == 23) {
      e = fxBack(A * 0.12);
    } else if (role == 27 || role == 28) {
      float l = dot(e, ST_LUM);
      e = fxBack(fxHold(mix(mix(fxHue(A, 1.1), vec3(1.0), 0.3), vec3(1.2, 0.9, 0.7), 0.25) * l * 1.17, 0.75));
      rbBoost = 1.0;
    } else if (role == 30) e = fxBack(fxShow(e * 0.9));
    else if (role == 29) e = fxBack(mix(nA, vec3(1.0), 0.2) * dot(e, ST_LUM) * 0.9);
    else if ((role == 20 || role == 21 || role == 25) && !silver) {
      // Planting: calmer light that gathers low on the trunk, with its highlights rolled off.
      float hy = clamp(y / rb.x, 0.0, 1.0);
      vec3 c = e * 0.8 * mix(1.135, 0.55, smoothstep(0.1, 0.9, hy)) * mix(0.85, 1.05, smoothstep(0.03, 0.12, px));
      if (role != 25) c = mix(c, vec3(1.25, 0.95, 0.72) * dot(c, ST_LUM), 0.3);
      e = fxBack(fxHold(fxShow(c), 0.5));
    } else if (role == 20 || role == 21) e = fxBack(fxShow(e * 1.15));
  }
`;
