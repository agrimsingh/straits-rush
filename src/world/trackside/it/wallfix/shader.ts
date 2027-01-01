// Surfaces of the Robinson Road wall ride, added inside the stunt patterns so they share its scans and add no program.
// Codes 274–279 lie in the unused end of the stunt range.

import { calmShader } from '../robinson-hoarding/shader';

const B = 274;
export const W = { hoard: B, clad: B + 1, cast: B + 2, deck: B + 3, kerb: B + 4 } as const;

/** Goes ahead of the last branch of the stunt patterns and reads its locals. */
export const FIX_BODY = /* glsl */ `} else if (id >= 18 && id <= 22) {
    float x = uv.x, y = uv.y;
    float runs = smoothstep(0.5, 0.9, textureGrad(uMacro, vec2(wq.x / 4.0, wq.y / 12.0), dx / 7.0, dy / 7.0).g);
    float wearN = smoothstep(0.55, 0.9, M2.a * 0.7 + M1.r * 0.4 + grain * 0.4);
    vec3 paintC = vec3(0.72, 0.72, 0.7); float deckK = 1.0;
    if (id == 18) {
      // Flat site hoarding: painted steel sheets between folded joints. par is the sheet width.
      float sw = par > 0.1 ? par : 1.2, ci = floor(x / sw), f = x / sw - ci, h = tsH2(vec2(ci, seed));
      SnS s = snMetal(uv + h * 5.0, dx, dy);
      float e = min(f, 1.0 - f) * sw, j = snL(e, 0.008, fa.x);
      alb *= mix(1.0, dot(s.rel, vec3(0.333)), 0.35) * (0.95 + 0.09 * h) * (0.93 + 0.14 * M1.r);
      alb *= (1.0 - 0.55 * j) * (1.0 - 0.12 * runs);
      alb *= mix(vec3(0.74, 0.73, 0.71), vec3(1.0), smoothstep(0.0, 0.5 + 0.4 * M1.a, y));
      ao *= 1.0 - 0.4 * j;
      bmp = s.n * 0.4 + vec2((1.0 - smoothstep(0.0, 0.03, e)) * sign(f - 0.5) * 0.8 * mid1 + (h - 0.5) * 0.08, (M2.g - 0.5) * 0.2);
      rgh = clamp(rgh + s.r * 0.5, 0.45, 0.9); snSpec = 0.6; form = 0.6;
    } else if (id == 19) {
      // Profiled metal cladding with upright ribs. par is the rib pitch; sz = (chevron spacing, chevron height) when marked.
      float p = par > 0.05 ? par : 0.25, ph = x / p * 6.2832, k = exp(-4.0 * (fa.x / p) * (fa.x / p));
      float rib = cos(ph), slope = sin(ph);
      float ci = floor(x / (p * 5.0)), h = tsH2(vec2(ci, seed));
      SnS s = snMetal(uv + h * 5.0, dx, dy);
      float j = snL(snE(x, p * 5.0), 0.012, fa.x);
      float tone = mix(1.0, dot(s.rel, vec3(0.333)), 0.3) * (0.95 + 0.08 * h) * (0.92 + 0.16 * M1.r) * (0.94 + 0.12 * (rib * 0.6 + slope * 0.6) * k);
      tone *= (1.0 - 0.4 * j) * (1.0 - 0.14 * runs);
      alb *= tone;
      if (panelled) {
        // A pair of charcoal chevrons, drawn out along the wall so they read at a grazing angle.
        float ca = abs(y - sz.y), cd = (fract(x / sz.x) - 0.5) * sz.x - 0.6 + ca * 1.4, fc = fa.x + fa.y * 1.4;
        float chev = max(snL(cd, 0.36, fc), snL(cd + 1.15, 0.36, fc)) * clamp((0.72 - ca) / fa.y + 0.5, 0.0, 1.0);
        alb = mix(alb, vec3(0.03, 0.032, 0.036) * tone, chev * (0.97 - 0.12 * wearN));
      }
      ao *= 0.95 + 0.08 * rib * k;
      bmp = vec2(slope * 0.8 * k, 0.0) + s.n * 0.3;
      rgh = clamp(rgh + s.r * 0.5, 0.45, 0.9); snSpec = 0.7; form = 0.6;
    } else if (id == 20) {
      // Cast concrete in panels with tie holes and scuffs. par is the panel width.
      float sw = par > 0.1 ? par : 2.4; vec2 cs = vec2(sw, 1.2), c = uv / cs, ci = floor(c), f = c - ci;
      float h = tsH2(ci + seed);
      SnS s = snConc(uv + h * 7.0, dx, dy);
      vec2 e2 = min(f, 1.0 - f) * cs;
      float j = max(snL(e2.x, 0.012, fa.x), snL(e2.y, 0.01, fa.y));
      alb *= s.rel * (0.9 + 0.18 * h) * (0.9 + 0.2 * M1.r) * (1.0 - 0.6 * j) * (1.0 - 0.2 * runs);
      alb *= mix(vec3(0.7, 0.69, 0.67), vec3(1.0), smoothstep(0.0, 0.5 + 0.4 * M1.a, y));
      vec2 tq = (fract(f * vec2(4.0, 2.0)) - 0.5) * cs / vec2(4.0, 2.0);
      alb *= 1.0 - 0.6 * (1.0 - smoothstep(0.012, 0.02, length(tq))) * close;
      float scuff = smoothstep(0.6, 0.9, textureGrad(uMacro, vec2(wq.x / 9.0, wq.y / 1.5), dx / 4.0, dy / 4.0).a) * (1.0 - smoothstep(0.4, 1.4, y));
      alb = mix(alb, vec3(0.04), scuff * 0.45);
      ao *= (1.0 - 0.5 * j) * s.ao;
      bmp = s.n * 1.1 + (1.0 - smoothstep(vec2(0.0), vec2(0.04), e2)) * sign(f - 0.5) * 0.7 * mid1;
      rgh = clamp(rgh + s.r, 0.65, 1.0); snSpec = 0.6; form = 0.7;
    } else if (id == 21) {
      // Ramp deck. uv = (across from the centre, along), sz = (half width, length). par 0 concrete, 1 steel plate.
      float hw = sz.x, L = sz.y, ax = abs(x), steel = step(0.5, par);
      vec2 cs = steel > 0.5 ? vec2(hw * 2.0 / 4.0, L / 3.0) : vec2(hw, L / 3.0);
      vec2 c = vec2(x + hw, y) / cs, ci = floor(c), f = c - ci; float h = tsH2(ci + seed);
      vec2 e2 = min(f, 1.0 - f) * cs;
      float gap = max(steel * snL(e2.x, 0.01, fa.x), snL(e2.y, 0.01, fa.y) * mix(0.6, 1.0, steel));
      SnS s;
      if (steel > 0.5) s = snGrit(uv + h * 9.0, dx, dy); else s = snConc(uv * 0.8 + h * 7.0, dx * 0.8, dy * 0.8);
      float tone = mix(1.0, dot(s.rel, vec3(0.333)), mix(0.6, 1.0, steel)) * (1.0 + (h - 0.5) * mix(0.05, 0.18, steel));
      alb *= tone * (0.92 + 0.16 * M1.r) * (0.95 + 0.1 * M2.g) * (1.0 - 0.65 * gap);
      ao *= 1.0 - 0.5 * gap;
      // Broomed or pressed grip grooves across the deck.
      float gp = steel > 0.5 ? 0.25 : 0.12, gf = fract(y / gp) - 0.5, groove = snL(gf * gp, gp * 0.1, fa.y) * step(0.12, e2.y) * step(ax, hw);
      alb *= 1.0 - 0.12 * groove;
      bmp = s.n * 0.8 + vec2(0.0, groove * sign(gf) * 0.7) + (1.0 - smoothstep(vec2(0.0), vec2(0.03), e2)) * sign(f - 0.5) * 0.6 * mid1;
      vec2 tsz = vec2(1.9, 8.0);
      float ty = snTyre(vec2((x + 0.2) / tsz.x + 0.5, y / tsz.y + 0.02), dx / tsz, dy / tsz);
      float cw = 1.5, th = 0.45, cy0 = y - 1.8 + ax * 0.7, pitch = 1.9, ci0 = clamp(floor(cy0 / pitch + 0.5), 0.0, 2.0);
      float chev = snL(cy0 - ci0 * pitch, th * 0.5, fa.y + fa.x * 0.5) * clamp((cw - ax) / fa.x + 0.5, 0.0, 1.0);
      float lines = snL(hw - 0.3 - ax, 0.09, fa.x) * snIn(y, 0.3, L - 0.8, fa.y);
      float paint = max(chev, lines) * (1.0 - gap * 0.8) * (1.0 - 0.4 * wearN) * (1.0 - 0.5 * ty);
      alb = mix(alb, paintC * mix(1.0, tone, 0.5), paint * 0.92);
      float lip = snIn(y, L - 0.6, L - 0.15, fa.y) * step(ax, hw), hz = step(0.5, fract((x + y) / 0.8));
      alb = mix(alb, mix(vec3(0.03), vec3(0.55, 0.36, 0.06) * mix(1.0, tone, 0.5), hz), lip * 0.9 * (1.0 - 0.3 * wearN));
      retro = max(paint, lip * hz) * 0.4;
      alb = mix(alb, vec3(0.025), ty * 0.6);
      rgh = 0.85; snSpec = 0.35; bmp *= 0.5; form = 0.5; deckK = mix(0.6, 1.0, steel);
    } else {
      // Black and white kerb paint; par is the block length.
      float p = par > 0.05 ? par : 1.0;
      float s = mix(snL((fract(x / (p * 2.0)) - 0.5) * p * 2.0, p * 0.5, fa.x), 0.5, smoothstep(p * 0.5, p * 1.5, fa.x));
      SnS c = snConc(wq, dx, dy);
      alb = mix(vec3(0.03), alb, s) * mix(1.0, dot(c.rel, vec3(0.333)), 0.5) * (0.88 + 0.2 * M1.r);
      alb = mix(alb, vec3(0.2, 0.2, 0.19), wearN * 0.35);
      bmp = c.n * 0.6; rgh = 0.75; snSpec = 0.5; form = 0.7;
    }
    fillK = deckK;
`;

/** Inserts these surfaces into a shader that already carries the stunt patterns. */
export function fixShader(src: string): string {
  const at = '} else {\n    // Chevron board with arrows along +u.';
  return calmShader(src.includes('// Flat site hoarding') ? src : src.replace(at, () => FIX_BODY + '  ' + at));
}
